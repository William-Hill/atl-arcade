import { describe, expect, it } from "vitest";
import { COMBO, GRIND } from "./constants.js";
import { FLAT_GROUND } from "./controller.js";
import { eventDiff, orderFaults, replayAtCadence, tickEvents, traceRun } from "./event-trace.js";
import { createRun, stepRun } from "./run.js";
import { findSnap } from "./grind.js";
import { createSkaterEnv } from "./skater.js";
import { GREYBOX } from "../../level/greybox.js";
import { createGroundSampler } from "../../level/ground.js";

// #479: the order of the grind, air, landing and style events, at each
// render rate. The line is the repeatable line of the greybox level: push,
// grind, hop off, land, dance. The bail branch falls off the rail.

const env = { sampleGround: createGroundSampler(GREYBOX), bounds: GREYBOX.bounds, spawn: GREYBOX.spawn };
const TRICKS = { oneButton: false, relaxed: false };
const skaterEnv = { ...createSkaterEnv(GREYBOX), tricks: TRICKS };
const BAL = GRIND.balanceDrift / GRIND.balanceCorrect;
const opts = { env, skaterEnv };

// The start: in line with the straight rail (12 m long, from x -20 to x -8).
const start = () => createRun(GREYBOX, { position: [-26, 0, -2], yaw: 0 });

// A closed loop planner: decide(run, t) gives the input of each tick, and the
// result is a plain script of one entry for each tick.
function plan(decide, ticks) {
  let run = start();
  const script = [];
  for (let t = 0; t < ticks; t += 1) {
    const input = decide(run, t) ?? {};
    script.push({ frames: 1, input });
    run = stepRun(run, input, 1 / 60, env, skaterEnv);
  }
  return script;
}
const inRange = (run) => Boolean(findSnap(skaterEnv.grindables, run.skater));

// Push to the rail, hold GRIND from snap range, hop off after 3 m, land, press SPIN.
function lineScript() {
  let exit = null;
  let landed = null;
  return plan((run, t) => {
    const s = run.skater;
    if (s.justExited) exit = t;
    if (s.justLanded && exit !== null) landed = t;
    if (s.state === "grind") return s.grind.distance >= 3 ? { steer: BAL, jump: true } : { grind: true, steer: BAL };
    if (exit === null) return inRange(run) ? { grind: true, steer: BAL } : { push: true };
    if (landed !== null && t - landed >= 10 && t - landed < 12) return { style2: true };
    return {};
  }, 420);
}
// A hop at tick `hop` gives pending points; then the skater leans off the
// rail: a fall. The hop tick is the first one that lands with the rail in
// snap range inside the link window.
function bailScript(hop) {
  let fell = false;
  return plan((run, t) => {
    const s = run.skater;
    if (s.justFell) fell = true;
    if (fell) return {};
    if (s.state === "grind") return { grind: true, steer: -1 };
    if (t === hop) return { push: true, jump: true };
    return inRange(run) && s.state === "rolling" && t > hop ? { grind: true } : { push: true };
  }, 420);
}
function findBail() {
  for (let hop = 5; hop < 200; hop += 1) {
    const script = bailScript(hop);
    const got = types(traceRun(start(), script, opts).events).join(" ");
    if (got === "jump move:air land snap bail fall land") return script;
  }
  throw new Error("no hop tick gives the bail branch");
}
const types = (events) => events.map((e) => (e.type === "move" ? `move:${e.move}` : e.type));
const LINE = lineScript();
const BAIL = findBail();

// A rail 3 m over flat ground, for the cases that need a long fall.
const highRail = { id: "rail:high", kind: "rail", points: [[0, 3, 0], [40, 3, 0]], total: 40 };
const lowRail = { id: "rail:low", kind: "rail", points: [[0, 0.3, 0.5], [40, 0.3, 0.5]], total: 40 };

describe("the line: push, grind, hop off, land, dance (#479)", () => {
  const trace = traceRun(start(), LINE, opts);

  it("has the state changes in order", () => {
    expect(trace.transitions.map((t) => `${t.from}>${t.to}:${t.by}`)).toEqual(["rolling>grind:snap", "grind>air:jump", "air>rolling:land"]);
  });

  it("has each event one time, in order, and banks three links", () => {
    expect(types(trace.events)).toEqual(["snap", "move:grind", "exit", "move:air", "land", "move:style", "bank"]);
    const moves = trace.events.filter((e) => e.type === "move");
    expect(moves.map((m) => m.name)).toEqual(["Rail Grind", "Hop", "Cross Step"]);
    const pending = moves.reduce((n, m) => n + m.earned, 0);
    expect(trace.events.at(-1)).toMatchObject({ type: "bank", points: pending * 3 });
    expect(trace.run.combo).toMatchObject({ active: false, score: pending * 3, bails: 0 });
    // The grind link is on the exit tick, and the air link is on the landing tick.
    const at = (type) => trace.events.find((e) => e.type === type).tick;
    expect(moves[0].tick).toBe(at("exit"));
    expect(moves[1].tick).toBe(at("land"));
  });

  it("has no order fault", () => {
    expect(trace.faults).toEqual([]);
  });

  it("gives the same trace at 60, 30, 20 and 12 frames a second, and through a render stall", () => {
    const stall = [...Array(60).fill(1 / 60), 0.4, 1 / 60];
    for (const [name, frameSeconds] of [["60", [1 / 60]], ["30", [1 / 30]], ["20", [1 / 20]], ["12", [1 / 12]], ["stall", stall]]) {
      const got = replayAtCadence(start(), LINE, frameSeconds, opts);
      expect(eventDiff(trace.events, got.events, 0), name).toBeNull();
      expect(got.transitions, name).toEqual(trace.transitions);
      expect(got.states, name).toEqual(trace.states);
      expect(got.faults, name).toEqual([]);
      expect(Math.max(...got.frames.map((f) => f.steps)), name).toBeLessThanOrEqual(5);
    }
    // The cadences are different: the steps of a frame go from 1 to 5, and the stall drops time.
    expect(Math.max(...replayAtCadence(start(), LINE, [1 / 60], opts).frames.map((f) => f.steps))).toBe(1);
    expect(replayAtCadence(start(), LINE, [1 / 12], opts).frames.some((f) => f.steps === 5)).toBe(true);
    const stalled = replayAtCadence(start(), LINE, stall, opts);
    expect(stalled.frames[60]).toMatchObject({ steps: 5 });
    expect(stalled.frames[60].dropped).toBeGreaterThan(0.25);
  });
});

describe("the bail branch (#479)", () => {
  const trace = traceRun(start(), BAIL, opts);

  it("banks the bail share of the pending points and resets the combo", () => {
    expect(types(trace.events)).toEqual(["jump", "move:air", "land", "snap", "bail", "fall", "land"]);
    expect(trace.transitions.map((t) => `${t.from}>${t.to}:${t.by}`)).toEqual(["rolling>air:jump", "air>rolling:land", "rolling>grind:snap", "grind>air:fall", "air>rolling:land"]);
    const hop = trace.events.find((e) => e.type === "move");
    expect(trace.run.combo).toMatchObject({ active: false, links: [], pending: 0, multiplier: 1, bails: 1, score: Math.round(hop.earned * COMBO.bailBank) });
    expect(trace.faults).toEqual([]);
  });

  it("is the same at each render rate", () => {
    for (const frameSeconds of [[1 / 30], [1 / 12], [...Array(150).fill(1 / 60), 0.5, 1 / 60]]) {
      const got = replayAtCadence(start(), BAIL, frameSeconds, opts);
      expect(eventDiff(trace.events, got.events, 0)).toBeNull();
      expect(got.states).toEqual(trace.states);
    }
  });

  it("gives no grab and no link in the air of the bail", () => {
    // Fault before #479: a TRICK press in the fall started a grab, and the
    // landing added a "Mute Grab" link of 88 points to the reset combo.
    const tall = { grindables: [highRail], tricks: TRICKS };
    let run = createRun(null, { position: [1, 3.2, 0], yaw: 0 });
    run.skater.state = "air";
    run.skater.velocity = [6, 0, 0];
    run.skater.airFrom = "jump";
    let fell = null;
    const events = [];
    for (let t = 0; t < 200; t += 1) {
      const prev = run;
      const input = fell === null ? { grind: true } : t - fell >= 8 && t - fell < 20 ? { style1: true } : {};
      run = stepRun(run, input, 1 / 60, FLAT_GROUND, tall);
      if (run.skater.justFell) fell = t;
      events.push(...tickEvents(run));
      expect(orderFaults(prev, run)).toEqual([]);
      if (fell !== null) expect(run.skater.grab).toBeNull();
    }
    expect(types(events)).toEqual(["snap", "bail", "fall", "land"]);
    expect(run.combo).toMatchObject({ active: false, links: [], pending: 0, bails: 1 });
  });
});

describe("two events on one tick (#479)", () => {
  it("a jump press on the snap tick gives the snap and no jump event", () => {
    // Fault before #479: the tick had a jump event, with the skater on the rail and no air.
    const low = { grindables: [lowRail], tricks: TRICKS };
    let run = createRun(null, { position: [1, 0, 0], yaw: 0 });
    run.skater.speed = 5;
    const first = stepRun(run, { grind: true, jump: true }, 1 / 60, FLAT_GROUND, low);
    expect(first.skater).toMatchObject({ state: "grind", justSnapped: true, justJumped: false, jumpBuffer: 0 });
    expect(types(tickEvents(first))).toEqual(["snap"]);
    expect(orderFaults(run, first)).toEqual([]);
    // The held jump does not take her off the rail on the next ticks.
    run = first;
    for (let i = 0; i < 20; i += 1) run = stepRun(run, { grind: true, jump: true, steer: BAL }, 1 / 60, FLAT_GROUND, low);
    expect(run.skater.state).toBe("grind");
  });

  it("a touchdown on the snap tick gives one landing, then the snap, and the air link is before the grind link", () => {
    const low = { grindables: [lowRail], tricks: TRICKS };
    let run = createRun(null, { position: [1, 0.02, 0], yaw: 0 });
    Object.assign(run.skater, { state: "air", velocity: [5, -3, 0], airFrom: "jump", airTime: 0.4 });
    const events = [];
    for (let t = 0; t < 30; t += 1) {
      const prev = run;
      run = stepRun(run, t < 29 ? { grind: true, steer: BAL } : { jump: true }, 1 / 60, FLAT_GROUND, low);
      events.push(...tickEvents(run));
      expect(orderFaults(prev, run)).toEqual([]);
    }
    expect(types(events)).toEqual(["move:air", "snap", "land", "move:grind", "exit"]);
    expect(events.filter((e) => e.type === "land" || e.type === "snap").map((e) => e.tick)).toEqual([1, 1]);
    expect(run.combo.links.map((l) => l.move)).toEqual(["air", "grind"]);
  });
});

// A small seeded random number source (mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("random input (#479)", () => {
  it("gives no order fault in 216000 ticks, with the old rules, the trick input and one-button mode", () => {
    const count = { snaps: 0, lands: 0, falls: 0, exits: 0, styles: 0, respawns: 0 };
    const faults = [];
    const modes = [undefined, TRICKS, { oneButton: true, relaxed: true }];
    modes.forEach((tricks, mode) => {
      const fuzzEnv = { ...createSkaterEnv(GREYBOX), tricks };
      for (let seed = 1; seed <= 40; seed += 1) {
        const r = rng(seed * 7919 + mode);
        let run = createRun(GREYBOX);
        let input = {};
        let hold = 0;
        for (let t = 0; t < 1800; t += 1) {
          if (hold <= 0) {
            hold = 1 + Math.floor(r() * 40);
            const onRail = run.skater.state === "grind";
            input = { push: r() < 0.7, steer: onRail && r() < 0.8 ? BAL : r() < 0.4 ? r() * 2 - 1 : 0, jump: r() < 0.25, grind: r() < 0.5, style1: r() < 0.2, style2: r() < 0.2, brake: r() < 0.05, switch: r() < 0.05 };
          }
          hold -= 1;
          const prev = run;
          run = stepRun(run, input, 1 / 60, env, fuzzEnv);
          const s = run.skater;
          count.snaps += s.justSnapped ? 1 : 0;
          count.lands += s.justLanded ? 1 : 0;
          count.falls += s.justFell ? 1 : 0;
          count.exits += s.justExited ? 1 : 0;
          count.styles += s.justStyled ? 1 : 0;
          count.respawns += s.respawned ? 1 : 0;
          for (const fault of orderFaults(prev, run)) faults.push(`mode ${mode} seed ${seed} tick ${run.tick}: ${fault}`);
        }
      }
    });
    expect(faults.slice(0, 5)).toEqual([]);
    // The random input reaches each event.
    for (const key of Object.keys(count)) expect(count[key], key).toBeGreaterThan(0);
  });
});
