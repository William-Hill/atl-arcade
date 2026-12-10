import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createInput } from "../../input/input.js";
import { mapTouch } from "../../input/touch-map.js";
import { bodyFor, skateFor } from "./body.js";
import { SKATE } from "./constants.js";
import { FLAT_GROUND, createSkateState, stepSkate, yawFromHeading } from "./controller.js";
import { createSkater, stepSkater } from "./skater.js";
import { withSkateparkGround } from "../../level/skatepark.js";

// #480: push cadence, coast and ramp carry. The stroke clock
// (`pushCooldown`) runs only while push is held, so the thrust depends only
// on the held time. Before, the clock also ran after a release: a short press
// once per stroke got only the start of a stroke, where the half sine gives
// almost no thrust, and the skater did not move (measured with Nia: a 100 ms
// press every 400 ms gave 0.15 m/s after 1 s and 0 m/s after 2 s).

const DT = 1 / 60;
const NIA = skateFor(bodyFor("nia"));

// Steps on flat ground. `push(t)` is the push button on tick t. Returns the speed at the end of each second.
function cadence(push, { seconds = 4, k = NIA } = {}) {
  let s = createSkateState();
  const out = [];
  for (let t = 0; t < seconds * 60; t += 1) {
    s = stepSkate(s, { push: push(t) }, DT, FLAT_GROUND, k);
    if ((t + 1) % 60 === 0) out.push(s.speed);
  }
  return out;
}
const taps = (down, period) => (t) => t % period < down;

describe("push cadence (#480)", () => {
  it("does not change a held push: Nia reaches 6.38 m/s in 1 s and 11.07 m/s in 2 s", () => {
    const v = cadence(() => true);
    expect(v[0]).toBeCloseTo(6.38, 2);
    expect(v[1]).toBeCloseTo(11.07, 2);
    expect(v[3]).toBeLessThanOrEqual(NIA.maxSpeed);
  });

  it("with no friction, short presses give the same speed as one hold of the same total time", () => {
    const k = { ...SKATE, coastDecel: 0, coastDrag: 0 };
    for (const [down, period] of [[3, 12], [6, 24], [6, 30], [12, 30]]) {
      const n = 4 * Math.round(k.pushCooldown / DT); // 4 strokes of held time
      let a = createSkateState();
      let b = createSkateState();
      let held = 0;
      for (let t = 0; held < n; t += 1) {
        const on = t % period < down;
        if (on) held += 1;
        a = stepSkate(a, { push: on }, DT, FLAT_GROUND, k);
      }
      for (let t = 0; t < n; t += 1) b = stepSkate(b, { push: true }, DT, FLAT_GROUND, k);
      expect(a.speed, `${down}/${period} ticks`).toBeCloseTo(b.speed, 9);
    }
  });

  it("moves her with one short press for each stroke (100 ms every 400 ms and every 500 ms)", () => {
    const every400 = cadence(taps(6, 24));
    const every500 = cadence(taps(6, 30));
    expect(every400[1]).toBeGreaterThan(1);
    expect(every400[3]).toBeGreaterThan(2.5);
    expect(every500[3]).toBeGreaterThan(1.5);
    // A longer press each stroke: 300 ms every 500 ms.
    expect(cadence(taps(18, 30))[3]).toBeGreaterThan(9);
  });

  it("keeps the release rule: no thrust on a tick with push up", () => {
    let s = createSkateState();
    for (let t = 0; t < 70; t += 1) s = stepSkate(s, { push: true }, DT, FLAT_GROUND, NIA);
    const next = stepSkate(s, {}, DT, FLAT_GROUND, NIA);
    expect(next.speed).toBeLessThan(s.speed);
    expect(next.pushing).toBe(false);
    expect(next.pushCooldown).toBe(s.pushCooldown); // the stroke waits for the next press
  });
});

// The keyboard (KeyW) and the touch stick (up) through the input layer.
const target = () => {
  const on = {};
  return { on, addEventListener: (type, fn) => (on[type] = fn), removeEventListener() {} };
};
function keyboardCadence(down, period, seconds = 4) {
  const keys = target();
  const input = createInput({ target: keys, getGamepads: () => [] });
  let s = createSkateState();
  for (let t = 0; t < seconds * 60; t += 1) {
    if (t % period === 0) keys.on.keydown({ code: "KeyW", preventDefault() {} });
    if (t % period === down) keys.on.keyup({ code: "KeyW", preventDefault() {} });
    s = stepSkate(s, input.sample((t + 1) * DT), DT, FLAT_GROUND, NIA);
  }
  return s.speed;
}
function touchCadence(down, period, seconds = 4) {
  let s = createSkateState();
  for (let t = 0; t < seconds * 60; t += 1) {
    const stick = t % period < down ? { x: 0, y: -1 } : null;
    s = stepSkate(s, mapTouch({ stick, buttons: {} }), DT, FLAT_GROUND, NIA);
  }
  return s.speed;
}

describe("keyboard and touch push (#480)", () => {
  it("gives the speed of the sim input for each cadence", () => {
    for (const [down, period] of [[6, 24], [12, 24], [18, 30]]) {
      const want = cadence(taps(down, period)).at(-1);
      expect(keyboardCadence(down, period), `keyboard ${down}/${period}`).toBeCloseTo(want, 9);
      expect(touchCadence(down, period), `touch ${down}/${period}`).toBeCloseTo(want, 9);
    }
  });
});

// The kicker of the skate feature set on flat ground at x 0; its face goes
// up toward -z. The skater comes from +z.
const FEATURES = JSON.parse(readFileSync(new URL("../../../assets/skate-features/features.json", import.meta.url), "utf8")).features;
const PARK = { placements: [{ id: "ramp_kicker", name: "ramp_kicker", position: [0, 0, 0], yaw: 0, feature: FEATURES.ramp_kicker }] };
const ENV = { sampleGround: withSkateparkGround(FLAT_GROUND.sampleGround, PARK) };

// A run-up of `back` m to the kicker with `push(t, s)`, then no input.
// Returns the speed at the foot, the launch, the landing and the roll-out.
export function kickerLine(back, push) {
  let s = createSkater(null, { position: [0, 0, back], yaw: yawFromHeading(0, -1) });
  const skaterEnv = { grindables: [], skate: NIA };
  const out = { foot: null, launch: null, land: null, after5: null, stop: null };
  let air = 0;
  let landAt = null;
  for (let t = 0; t < 900; t += 1) {
    const prev = s;
    s = stepSkater(s, { push: push(t, s) }, DT, ENV, skaterEnv);
    if (out.foot === null && s.state === "rolling" && s.groundNormal[1] < 0.999) out.foot = Math.abs(prev.speed);
    if (!out.launch && prev.state === "rolling" && s.state === "air") out.launch = { from: s.airFrom, up: s.velocity[1], along: Math.hypot(s.velocity[0], s.velocity[2]) };
    if (s.state === "air") air += 1;
    if (out.launch && !out.land && s.justLanded) {
      out.land = { speed: s.speed, air: air * DT };
      landAt = [...s.position];
    }
    if (landAt && out.after5 === null && Math.hypot(s.position[0] - landAt[0], s.position[2] - landAt[2]) >= 5) out.after5 = s.speed;
    if (landAt && s.speed === 0) {
      out.stop = Math.hypot(s.position[0] - landAt[0], s.position[2] - landAt[2]);
      break;
    }
  }
  return out;
}

describe("ramp carry on the kicker (#480)", () => {
  // Measured with Nia, a push to a target speed and a release 3 m before the foot:
  // | push to | at the foot | launch (up, along) | landing | 5 m later | roll-out to stop |
  // | 5 m/s   | 4.07 m/s    | none, she rolls back | -     | -         | -                |
  // | 6 m/s   | 5.20 m/s    | 1.63, 1.97 m/s     | 1.97 m/s | -      | 1.5 m            |
  // | 10 m/s  | 9.14 m/s    | 5.02, 6.06 m/s     | 6.06 m/s | 4.17 m/s | 11.2 m         |
  // | held to the lip | 11.60 m/s | 6.66, 8.03 m/s | 8.03 m/s | 6.22 m/s | 16.7 m       |
  it("a low entry under about 5 m/s does not clear the kicker; 6 m/s and up does", () => {
    expect(kickerLine(25, (t, s) => s.speed < 5 && s.position[2] > 3).launch).toBeNull();
    const six = kickerLine(25, (t, s) => s.speed < 6 && s.position[2] > 3);
    expect(six.launch.from).toBe("launch");
    const high = kickerLine(25, (t, s) => s.position[2] > 1);
    expect(high.launch.from).toBe("launch");
    expect(high.foot).toBeGreaterThan(11);
    expect(high.land.speed).toBeGreaterThan(7.5);
    expect(high.after5).toBeGreaterThan(6);
  });

  it("a keyboard tap cadence (300 ms every 500 ms) still clears the kicker", () => {
    const tapped = kickerLine(25, (t, s) => s.position[2] > 1 && t % 30 < 18);
    expect(tapped.launch?.from).toBe("launch");
    expect(tapped.land).not.toBeNull();
  });
});
