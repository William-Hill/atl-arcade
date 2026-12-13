// The rides of the event order test (e2e/event-order.spec.js, #479), planned
// in the pure simulation with the level, env and skater constants of the
// page, and the trick input on as on the page. The page replays each input
// script tick for tick.
//
// The planner reads the grind edges from the level, so a new placement of
// the skate objects gives a new ride with no edit here. It takes the first
// grind edge of the first Ponce block that gives the wanted event order.

import { simTricks } from "../src/input/trick-constants.js";
import { GRIND } from "../src/sim/skate/constants.js";
import { yawFromHeading } from "../src/sim/skate/controller.js";
import { traceRun } from "../src/sim/skate/event-trace.js";
import { findSnap } from "../src/sim/skate/grind.js";
import { createRun, stepRun } from "../src/sim/skate/run.js";
import { world as baseWorld } from "./skate-objects-ride.js";

const BALANCE = GRIND.balanceDrift / GRIND.balanceCorrect;
const DT = 1 / 60;
const RUN_UP = 7; // m from the start to the grind edge
const CRUISE = 6; // m/s, the planner pushes under this speed

let made = null;
export function world() {
  if (!made) {
    const w = baseWorld();
    made = { ...w, skaterEnv: { ...w.skaterEnv, tricks: simTricks({}) } };
  }
  return made;
}

export const eventTypes = (events) => events.map((e) => (e.type === "move" ? `move:${e.move}` : e.type)).join(" ");

function compress(inputs) {
  const script = [];
  for (const input of inputs) {
    const key = JSON.stringify(input);
    if (script.length && JSON.stringify(script[script.length - 1].input) === key) script[script.length - 1].frames += 1;
    else script.push({ frames: 1, input });
  }
  return script;
}

// The grind edges of the skate objects that are 3 m or longer, each in both directions.
function approaches() {
  const { env, skaterEnv } = world();
  const out = [];
  for (const g of skaterEnv.grindables) {
    if (!g.id.includes(":object:") || g.total < 2.9) continue;
    for (const [a, b] of [[g.points[0], g.points[g.points.length - 1]], [g.points[g.points.length - 1], g.points[0]]]) {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const dir = [(b[0] - a[0]) / len, (b[2] - a[2]) / len];
      const from = [a[0] - dir[0] * RUN_UP, a[2] - dir[1] * RUN_UP];
      const ground = env.sampleGround(from[0], from[1]);
      if (ground) out.push({ id: g.id, start: { position: [from[0], ground.height, from[1]], yaw: yawFromHeading(dir[0], dir[1]) } });
    }
  }
  return out;
}

// Plays decide(run, t) from `start` and returns the script and its trace.
function plan(start, decide, ticks) {
  const { level, env, skaterEnv } = world();
  let run = createRun(level, start);
  const inputs = [];
  for (let t = 0; t < ticks; t += 1) {
    const input = decide(run, t) ?? {};
    inputs.push(input);
    run = stepRun(run, input, DT, env, skaterEnv);
  }
  const script = compress(inputs);
  return { start, script, ticks, trace: traceRun(createRun(level, start), script, { env, skaterEnv }) };
}

const clean = (ride) => ride.trace.faults.length === 0 && ride.trace.run.skater.stats.bonks === 0 && ride.trace.run.skater.stats.respawns === 0;
const tickOf = (ride, type, n = 0) => ride.trace.events.filter((e) => e.type === type)[n]?.tick ?? -1;

// The line: push, hold GRIND from snap range, hop off after `meters` on the
// edge, land, press SPIN, roll until the combo banks.
function lineOn({ id, start }) {
  const { skaterEnv } = world();
  let exit = null;
  let landed = null;
  let banked = null;
  const ride = plan(start, (run, t) => {
    const s = run.skater;
    if (s.justExited) exit = t;
    if (s.justLanded && exit !== null && landed === null) landed = t;
    if (run.banked && banked === null) banked = t;
    if (s.state === "grind") return s.grind.distance >= 2 ? { steer: BALANCE, jump: true } : { grind: true, steer: BALANCE };
    if (exit === null) return { ...(Math.abs(s.speed) < CRUISE ? { push: true } : {}), ...(findSnap(skaterEnv.grindables, s) ? { grind: true, steer: BALANCE } : {}) };
    if (landed !== null && t - landed >= 10 && t - landed < 12) return { style2: true };
    return {};
  }, 420);
  if (eventTypes(ride.trace.events) !== "snap move:grind exit move:air land move:style bank" || !clean(ride)) return null;
  if (ride.trace.events[0].id !== id) return null;
  const end = tickOf(ride, "bank") + 20;
  const cut = plan(start, (run, t) => flat(ride.script)[t], end);
  return { ...cut, id, marks: { approach: tickOf(cut, "snap") - 30, grind: tickOf(cut, "snap") + 8, air: tickOf(cut, "exit") + 6, landing: tickOf(cut, "land") + 2, dance: tickOf(cut, "land") + 40, banked: tickOf(cut, "bank") + 1 } };
}

const flat = (script) => script.flatMap((e) => Array.from({ length: e.frames }, () => e.input));

// The bail branch: a hop at tick `hop` gives pending points, then the skater
// leans off the edge (a fall). TRICK is down in the fall: it starts no grab.
function bailOn({ id, start }, hop) {
  const { skaterEnv } = world();
  let fell = null;
  let landed = null;
  const ride = plan(start, (run, t) => {
    const s = run.skater;
    if (s.justFell) fell = t;
    if (s.justLanded && fell !== null && landed === null) landed = t;
    if (fell !== null) return landed === null && t - fell >= 6 ? { style1: true } : {};
    if (s.state === "grind") return { grind: true, steer: -1 };
    if (t === hop) return { push: true, jump: true };
    return { ...(Math.abs(s.speed) < CRUISE ? { push: true } : {}), ...(t > hop && s.state === "rolling" && findSnap(skaterEnv.grindables, s) ? { grind: true } : {}) };
  }, 300);
  if (eventTypes(ride.trace.events) !== "jump move:air land snap bail fall land" || !clean(ride)) return null;
  if (ride.trace.events.find((e) => e.type === "snap").id !== id) return null;
  const end = tickOf(ride, "land", 1) + 40;
  const cut = plan(start, (run, t) => flat(ride.script)[t], end);
  return { ...cut, id, marks: { hop: tickOf(cut, "jump") + 8, grind: tickOf(cut, "snap") + 6, fall: tickOf(cut, "fall") + 4, after: tickOf(cut, "land", 1) + 20 } };
}

function first(make) {
  for (const a of approaches()) {
    const ride = make(a);
    if (ride) return ride;
  }
  throw new Error("event-order-ride: no grind edge of the block gives the wanted event order");
}

let rides = null;
// { line, bail }: each is { id, start, script, ticks, trace, marks }.
export function eventOrderRides() {
  if (!rides) {
    rides = {
      line: first(lineOn),
      bail: first((a) => {
        for (let hop = 5; hop < 60; hop += 1) {
          const ride = bailOn(a, hop);
          if (ride) return ride;
        }
        return null;
      }),
    };
  }
  return rides;
}
