import { describe, expect, it } from "vitest";
import { brakeTicks, CONTINUITY, endSample, packageBreaks, rideBreaks } from "./continuity-check.js";

// A straight ride along +x at `speed` m/s, one sample for each 5 ticks.
// `edit(sample, tick)` changes a sample.
function ride({ ticks = 600, speed = 6, edit = () => {} } = {}) {
  const samples = [];
  let x = 0;
  for (let tick = 0; tick <= ticks; tick += 5) {
    const sample = { tick, position: [x, 10, 0], yaw: 0, ground: 10, bonks: 0, slides: 0, falls: 0, respawns: 0, speed };
    edit(sample, tick);
    samples.push(sample);
    x = sample.position[0] + (sample.speed * 5) / 60;
  }
  return samples;
}
const push = (frames) => [{ frames, input: { push: true, steer: 0 } }];
const endOf = (samples) => samples[samples.length - 1].position;

describe("brakeTicks", () => {
  it("gives one flag for each tick of the script", () => {
    expect(brakeTicks([{ frames: 2, input: { push: true } }, { frames: 3, input: { brake: true, steer: 1 } }])).toEqual([false, false, true, true, true]);
  });
});

describe("rideBreaks", () => {
  it("finds no break in a ride that reaches its end", () => {
    const samples = ride();
    const { breaks, summary } = rideBreaks(samples, { script: push(600), expected: endOf(samples) });
    expect(breaks).toEqual([]);
    expect(summary).toMatchObject({ ticks: 600, seconds: 10, finishError: 0, bonks: 0, longestStall: 0, firstBonk: null });
    expect(summary.meters).toBeCloseTo(60, 0);
  });

  it("finds a stop: no brake input, and no movement for more than the limit", () => {
    // The skater stands from tick 200 to tick 500 (5 s) and counts bonks.
    const samples = ride({ edit: (s, tick) => {
      if (tick >= 200 && tick < 500) s.speed = 0;
      if (tick > 200) s.bonks = Math.min(tick - 200, 300);
    } });
    const { breaks, summary } = rideBreaks(samples, { script: push(600), expected: endOf(samples) });
    expect(breaks.map((b) => b.kind)).toEqual(["stop"]);
    // The stop starts where the skater moves less than 1 m in the next 2 s.
    expect(breaks[0].tick).toBeGreaterThan(200 - CONTINUITY.stopSeconds * 60);
    expect(breaks[0].tick).toBeLessThanOrEqual(200);
    expect(Math.abs(breaks[0].position[0] - 20)).toBeLessThan(1.01);
    expect(summary.longestStall).toBeGreaterThan(4);
    expect(summary.bonks).toBe(300);
    expect(summary.firstBonk.tick).toBe(205);
  });

  it("does not call a stop with the brake held a break", () => {
    const samples = ride({ edit: (s, tick) => {
      if (tick >= 200 && tick < 500) s.speed = 0;
    } });
    const script = [{ frames: 200, input: { push: true } }, { frames: 300, input: { brake: true, steer: 1 } }, { frames: 100, input: { push: true } }];
    expect(rideBreaks(samples, { script, expected: endOf(samples) }).breaks).toEqual([]);
  });

  it("does not call a stop of less than the limit a break", () => {
    const samples = ride({ edit: (s, tick) => {
      if (tick >= 200 && tick < 260) s.speed = 0;
    } });
    expect(rideBreaks(samples, { script: push(600), expected: endOf(samples) }).breaks).toEqual([]);
  });

  it("finds a fall through the ground, one time for each fall", () => {
    const samples = ride({ edit: (s, tick) => {
      if (tick >= 300 && tick < 400) s.position[1] = 10 - 3;
    } });
    const { breaks } = rideBreaks(samples, { script: push(600), expected: endOf(samples) });
    expect(breaks.map((b) => b.kind)).toEqual(["fall-through"]);
    expect(breaks[0].tick).toBe(300);
    expect(breaks[0].detail).toMatch(/3 m under the ground/);
  });

  it("does not call a jump or a small step a fall through the ground", () => {
    const samples = ride({ edit: (s, tick) => {
      if (tick >= 300 && tick < 330) s.position[1] = 10 + 1.2;
      if (tick >= 400 && tick < 410) s.position[1] = 10 - 0.4;
    } });
    expect(rideBreaks(samples, { script: push(600), expected: endOf(samples) }).breaks).toEqual([]);
  });

  it("finds a place with no ground and a respawn", () => {
    const noGround = ride({ edit: (s, tick) => {
      if (tick >= 300) s.ground = null;
    } });
    expect(rideBreaks(noGround, { script: push(600), expected: endOf(noGround) }).breaks.map((b) => b.kind)).toEqual(["fall-through"]);
    const respawn = ride({ edit: (s, tick) => {
      if (tick >= 300) s.respawns = 1;
    } });
    const { breaks, summary } = rideBreaks(respawn, { script: push(600), expected: endOf(respawn) });
    expect(breaks.map((b) => [b.kind, b.tick])).toEqual([["fall-through", 300]]);
    expect(summary.respawns).toBe(1);
  });

  it("finds a ride that ends far from the planned end", () => {
    const samples = ride();
    const [x, y, z] = endOf(samples);
    expect(rideBreaks(samples, { script: push(600), expected: [x + 1.5, y, z] }).breaks).toEqual([]);
    const { breaks, summary } = rideBreaks(samples, { script: push(600), expected: [x + 30, y + 5, z + 40] });
    expect(breaks.map((b) => b.kind)).toEqual(["short"]);
    // The distance is on the ground plane.
    expect(summary.finishError).toBe(50);
    expect(breaks[0].position).toEqual([x, y, z].map((v) => Math.round(v * 100) / 100));
  });

  it("gives the position, the heading and the time of a break", () => {
    const samples = ride({ edit: (s, tick) => {
      s.yaw = 1.25;
      if (tick >= 120) s.speed = 0;
    } });
    const [first] = rideBreaks(samples, { script: push(600), expected: endOf(samples) }).breaks;
    expect(first).toMatchObject({ kind: "stop", yaw: 1.25 });
    expect(first.seconds).toBeCloseTo(first.tick / 60, 2);
    expect(first.position).toHaveLength(3);
  });

  it("calls a ride with no samples a break", () => {
    expect(rideBreaks([], { script: push(10), expected: [0, 0, 0] }).breaks.map((b) => b.kind)).toEqual(["short"]);
  });
});

describe("packageBreaks", () => {
  it("lists the failed packages and the packages that did not finish", () => {
    const log = [
      { tick: 0, packages: { "zone3/freedom": "loading", "zone3/skatepark": "idle", "zone7/west": "disabled", "zone4/steel": "idle" } },
      { tick: 60, packages: { "zone3/freedom": "failed", "zone3/skatepark": "loading", "zone7/west": "disabled", "zone4/steel": "loading" } },
      { tick: 120, packages: { "zone3/freedom": "ready", "zone3/skatepark": "ready", "zone7/west": "disabled", "zone4/steel": "loading" } },
    ];
    expect(packageBreaks(log)).toEqual({ failed: ["zone3/freedom"], loadingAtEnd: ["zone4/steel"], ready: ["zone3/freedom", "zone3/skatepark"] });
  });

  it("gives empty lists for an empty log", () => {
    expect(packageBreaks([])).toEqual({ failed: [], loadingAtEnd: [], ready: [] });
  });
});

describe("endSample", () => {
  it("takes the counters and the ground of the end state, not of a sample before or after it", () => {
    const previous = { tick: 595, position: [0, 0, 59.5], yaw: 0, ground: 0, bonks: 2, slides: 1, falls: 0, respawns: 0 };
    // The skater respawned on the last tick of the script.
    const end = { tick: 600, position: [0, 0, 5], ground: 0.2, bonks: 2, slides: 1, falls: 0, respawns: 1 };
    // A sample after the end of the script has one more bonk. It is not used.
    const later = { ...end, tick: 605, bonks: 3 };
    const sample = endSample(previous, end);
    expect(sample).toMatchObject({ tick: 600, position: [0, 0, 5], ground: 0.2, bonks: 2, respawns: 1, yaw: 0 });
    expect(sample.bonks).not.toBe(later.bonks);
  });
});
