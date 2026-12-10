import { describe, expect, it } from "vitest";
import { createInput } from "../../input/input.js";
import { createTouchTricks, touchTrickDown, touchTrickUp, touchTricksFrame } from "../../input/flick.js";
import { TRICK_INPUT } from "../../input/trick-constants.js";
import { GRIND, SKATE } from "./constants.js";
import { createSkater, stepSkater } from "./skater.js";
import { DT, rig, straightGrindable } from "./trick-rig.js";

// #478: the grind tap buffer (GRIND.buffer, 0.15 s), the re-snap cooldown
// (GRIND.resnapCooldown, 0.4 s) and the edge-ahead gate (GRIND.minAhead,
// 0.3 m), measured tick for tick at 60 Hz with the trick input on.
//
// The rail is 6 m long along +x at x 0 to 6. The skater comes from -x.
// "First tick" is the snap tick of a press that is down when the skater
// comes in range.
//
// Measured limits:
// - A tap 0 to 9 ticks before the first tick snaps on the first tick
//   (0 ms to 150 ms). A tap 10 ticks before does not snap. The limit of
//   9 ticks is exact only because 0.15 - 9 / 60 is 2e-17 in binary floating
//   point, not 0 (the same property as SKATE.jumpBuffer, #472).
// - After an exit, the first snap is 25 ticks later (417 ms): 0.4 - 24 / 60
//   is 1e-16, not 0.
// - A held press at the end of an edge: before the gate, the skater snapped
//   again at the end that she rode off, after each cooldown, for a grind of
//   0 m. The gate skips an edge with less than minAhead m ahead of her.

const BAL = GRIND.balanceDrift / GRIND.balanceCorrect;
const rail = () => straightGrindable("rail:test", 0, 6);

// The events of a ride on the trick rig. `input(frame, rig)` gives the input.
function ride(speed, input, { frames = 400, position = [-3.5, 0, 0] } = {}) {
  const r = rig({ grindables: [rail()], speed, position });
  const ev = [];
  for (let i = 1; i <= frames; i += 1) {
    r.step((f) => input(f, r));
    const s = r.s;
    if (s.justSnapped) ev.push({ type: "snap", tick: i, s: s.grind.s });
    if (s.justExited) ev.push({ type: `exit:${s.exitReason}`, tick: i, meters: s.endedGrind?.distance ?? 0 });
    if (s.justFell) ev.push({ type: "fall", tick: i });
  }
  return ev;
}
const snaps = (ev) => ev.filter((e) => e.type === "snap");
const onRail = (r) => r.s.state === "grind";
// GRIND down from 2.6 m before the rail: the snap is on the first tick in range.
const heldFromNear = (f, r) => ({ grind: r.s.position[0] > -2.6, ...(onRail(r) ? { steer: BAL } : {}) });

describe("the grind tap buffer (#478)", () => {
  for (const speed of [3, 6, 12]) {
    it(`at ${speed} m/s: a tap 0 to 9 ticks early snaps on the first tick; 10 ticks early does not`, () => {
      const first = snaps(ride(speed, heldFromNear))[0].tick;
      for (let n = 0; n <= 9; n += 1) {
        const ev = ride(speed, (f, r) => (onRail(r) ? { steer: BAL } : { grind: f === first - n }));
        expect(snaps(ev).map((e) => e.tick), `${n} ticks early`).toEqual([first]);
      }
      for (const n of [10, 11, 15]) {
        const ev = ride(speed, (f, r) => (onRail(r) ? { steer: BAL } : { grind: f === first - n }));
        expect(snaps(ev), `${n} ticks early`).toEqual([]);
      }
    });
  }

  it("a consumed buffer gives no second snap: a tap, a grind to the end, and no press after it", () => {
    for (const speed of [3, 6, 12]) {
      const ev = ride(speed, (f, r) => (onRail(r) ? { steer: BAL } : { grind: r.s.position[0] > -1.5 && r.s.position[0] < -1.2 }));
      expect(snaps(ev), `${speed} m/s`).toHaveLength(1);
      expect(ev.find((e) => e.type === "exit:end"), `${speed} m/s`).toBeTruthy();
    }
  });

  it("a crosswise pass with GRIND held does not snap", () => {
    for (const speed of [4, 6, 12]) {
      // Across the middle of the rail, from -z to +z (yaw -90 degrees).
      const r = rig({ grindables: [rail()], speed, position: [3, 0, -3], yaw: -Math.PI / 2 });
      r.steps(150, { grind: true });
      expect(r.s.stats.snaps, `${speed} m/s`).toBe(0);
      expect(r.s.position[2]).toBeGreaterThan(1);
    }
  });
});

describe("rail re-entry (#478)", () => {
  it("a held press at the end of the rail gives one snap, at each speed", () => {
    for (const speed of [2.5, 3, 4, 6, 12]) {
      const ev = ride(speed, (f, r) => ({ grind: r.s.position[0] > -2.6, ...(onRail(r) ? { steer: BAL } : {}) }), { frames: 600 });
      expect(snaps(ev), `${speed} m/s`).toHaveLength(1);
      expect(ev.filter((e) => e.type.startsWith("exit")).every((e) => e.meters > 1), `${speed} m/s`).toBe(true);
    }
  });

  it("reproduces the stray end snap without the gate (minAhead 0), and the gate removes it", () => {
    const count = (grind) => {
      let s = createSkater(null, { position: [-2.5, 0, 0], yaw: 0 });
      s.speed = 3;
      const env = { grindables: [rail()] };
      const k = { skate: { ...SKATE, coastDecel: 0, coastDrag: 0 }, grind };
      const out = [];
      for (let i = 0; i < 600; i += 1) {
        s = stepSkater(s, s.state === "grind" ? { grind: true, steer: BAL } : { grind: true }, DT, undefined, env, k);
        if (s.justSnapped) out.push(+s.grind.s.toFixed(2));
      }
      return out;
    };
    const before = count({ ...GRIND, minAhead: 0 });
    expect(before.length).toBeGreaterThan(3); // the first snap, then one at the end after each cooldown
    expect(before.slice(1).every((at) => at > 5.9)).toBe(true);
    expect(count(GRIND)).toHaveLength(1);
  });

  it("an intentional re-entry: a jump off the middle of the rail with GRIND held snaps again 25 ticks later", () => {
    // At 12 m/s the air of the jump (0.5 s) is longer than the 6 m rail.
    for (const speed of [4, 6, 9]) {
      let jumped = false;
      const ev = ride(speed, (f, r) => {
        if (onRail(r) && !jumped && r.s.grind.s > 1) {
          jumped = true;
          return { grind: true, jump: true };
        }
        return { grind: r.s.position[0] > -2.6, ...(onRail(r) ? { steer: BAL } : {}) };
      });
      const exit = ev.find((e) => e.type === "exit:jump");
      const again = snaps(ev)[1];
      expect(exit, `${speed} m/s`).toBeTruthy();
      expect(again, `${speed} m/s`).toBeTruthy();
      expect(again.tick - exit.tick, `${speed} m/s`).toBe(25);
    }
  });

  it("the gate: 0.25 m of rail ahead does not snap, 0.35 m does", () => {
    for (const [left, want] of [[0.25, 0], [0.35, 1]]) {
      const r = rig({ grindables: [rail()], speed: 3, position: [6 - left - 0.05, 0, 0.5] });
      r.step({ grind: true });
      expect(r.s.stats.snaps, `${left} m ahead`).toBe(want);
    }
  });
});

// The input devices: the keyboard (KeyF) and the touch GRIND button go
// through createInput() as in the game loop. Each device gives the same
// snap tick as the sim input, and a held press gives one snap.
const target = () => {
  const on = {};
  return { on, addEventListener: (type, fn) => (on[type] = fn), removeEventListener() {} };
};
function touchStub() {
  let st = createTouchTricks();
  const api = {
    events: [],
    touching: false,
    sample(t) {
      for (const e of api.events) st = e(st, t * 1000);
      api.events = [];
      const f = touchTricksFrame(st, t * 1000, TRICK_INPUT, (DT * 1000) / 2);
      st = f.state;
      return { steer: 0, push: false, brake: false, jump: false, grind: f.out.grind, style1: false, style2: false, switch: false, flick: f.out.flick, grindFlick: f.out.grindFlick, balance: 0 };
    },
  };
  return api;
}

// `press(frame)` / `release(frame)` act on the device before the frame samples.
function deviceRide(speed, device, pressAt, releaseAt) {
  const r = rig({ grindables: [rail()], speed, position: [-3.5, 0, 0] });
  const keys = target();
  const touch = touchStub();
  const input = createInput({ target: keys, getGamepads: () => [], touch: device === "touch" ? touch : null });
  const down = () => (device === "touch" ? touch.events.push((s, t) => touchTrickDown(s, "grind", 1, 0, 0, t)) : keys.on.keydown({ code: "KeyF", preventDefault() {} }));
  const up = () => (device === "touch" ? touch.events.push((s, t) => touchTrickUp(s, 1, t)) : keys.on.keyup({ code: "KeyF", preventDefault() {} }));
  const ticks = [];
  for (let i = 1; i <= 400; i += 1) {
    if (i === pressAt) down();
    if (i === releaseAt) up();
    const f = input.sample(r.s.time + DT);
    r.step({ ...f, ...(onRail(r) ? { steer: BAL } : {}) });
    if (r.s.justSnapped) ticks.push(i);
  }
  return ticks;
}

describe("keyboard and touch (#478)", () => {
  for (const device of ["keyboard", "touch"]) {
    it(`${device}: a press 9 ticks early snaps on the first tick, 10 ticks early does not, a held press gives one snap`, () => {
      for (const speed of [3, 6, 12]) {
        const first = snaps(ride(speed, heldFromNear))[0].tick;
        expect(deviceRide(speed, device, first - 9, first - 8), `${speed} m/s`).toEqual([first]);
        expect(deviceRide(speed, device, first - 10, first - 9), `${speed} m/s`).toEqual([]);
        expect(deviceRide(speed, device, first - 2, null), `${speed} m/s held`).toEqual([first]);
      }
    });
  }
});
