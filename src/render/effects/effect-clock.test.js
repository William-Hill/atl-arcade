import { describe, expect, it } from "vitest";
import { EFFECT_CLOCK, createEffectClock, effectTimeMode, setEffectClockMode, steppedTime, stepEffectClock, stopEffectClock } from "./effect-clock.js";

// Runs `frames` frames of `dt` s. Returns the clock and the effect dt of each frame.
function run(clock, frames, dt) {
  const dts = [];
  let c = clock;
  for (let i = 0; i < frames; i += 1) {
    const step = stepEffectClock(c, dt);
    c = step.clock;
    dts.push(step.dt);
  }
  return { clock: c, dts };
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

describe("steppedTime (#502)", () => {
  it("is floor(t * 12) / 12", () => {
    expect(EFFECT_CLOCK.fps).toBe(12);
    for (const t of [0, 0.01, 0.05, 0.1, 0.34, 0.99, 1.5, 7.77]) expect(steppedTime(t)).toBeCloseTo(Math.floor(t * 12) / 12, 12);
    expect(steppedTime(0.08)).toBe(0);
    expect(steppedTime(0.09)).toBeCloseTo(1 / 12, 12);
    expect(steppedTime(1)).toBe(1);
  });

  it("never goes back and never goes ahead of the time", () => {
    let last = 0;
    for (let i = 0; i <= 600; i += 1) {
      const t = i / 60;
      const s = steppedTime(t);
      expect(s).toBeGreaterThanOrEqual(last);
      expect(s).toBeLessThanOrEqual(t + 1e-9);
      expect(t - s).toBeLessThan(1 / 12 + 1e-9);
      last = s;
    }
  });

  it("takes another rate", () => {
    expect(steppedTime(0.3, 8)).toBe(0.25);
  });
});

describe("the effect clock (#502)", () => {
  it("smooth: each frame gives its own time", () => {
    const { clock, dts } = run(createEffectClock(), 60, 1 / 60);
    for (const d of dts) expect(d).toBeCloseTo(1 / 60, 12);
    expect(clock.shown).toBeCloseTo(1, 9);
    expect(clock.shown).toBe(clock.time);
  });

  it("stepped: at 60 frames a second each picture holds for 5 frames, and no time is lost", () => {
    const { clock, dts } = run(createEffectClock("stepped"), 120, 1 / 60);
    const steps = dts.filter((d) => d > 0);
    expect(steps).toHaveLength(24);
    for (const d of steps) expect(d).toBeCloseTo(1 / 12, 9);
    expect(dts.filter((d) => d === 0)).toHaveLength(96);
    expect(sum(dts)).toBeCloseTo(2, 9);
    expect(clock.time).toBeCloseTo(2, 9);
    expect(clock.shown).toBeCloseTo(steppedTime(clock.time), 9);
  });

  it("stepped: a slow frame gives a whole number of steps", () => {
    const step = stepEffectClock(createEffectClock("stepped"), 0.3);
    expect(step.dt).toBeCloseTo(3 / 12, 12);
    // 8 frames a second: slower than the steps, so each frame moves.
    const slow = run(createEffectClock("stepped"), 16, 1 / 8);
    expect(slow.dts.every((d) => d > 0)).toBe(true);
    expect(sum(slow.dts)).toBeCloseTo(2, 9);
  });

  it("a hit stop holds the time for its length, then the time goes on", () => {
    for (const mode of ["smooth", "stepped"]) {
      const start = stopEffectClock(run(createEffectClock(mode), 30, 1 / 60).clock, 50);
      expect(start.stopLeft).toBe(50);
      expect(start.stops).toBe(1);
      // 3 frames of 16.67 ms: the first 50 ms give no time.
      const held = run(start, 3, 1 / 60);
      expect(sum(held.dts)).toBeCloseTo(0, 9);
      expect(held.clock.time).toBeCloseTo(start.time, 9);
      expect(held.clock.stopLeft).toBeCloseTo(0, 6);
      const after = run(held.clock, 60, 1 / 60);
      expect(after.clock.time).toBeCloseTo(start.time + 1, 9);
    }
  });

  it("a frame longer than the hit stop keeps the time after the stop", () => {
    const step = stepEffectClock(stopEffectClock(createEffectClock(), 50), 0.08);
    expect(step.dt).toBeCloseTo(0.03, 9);
    expect(step.clock.stopLeft).toBe(0);
  });

  it("a new hit stop does not add to one that runs, and 0 ms starts none", () => {
    const a = stopEffectClock(createEffectClock(), 80);
    expect(stopEffectClock(a, 50).stopLeft).toBe(80);
    expect(stopEffectClock(a, 120).stopLeft).toBe(120);
    expect(stopEffectClock(a, 0)).toBe(a);
    expect(stopEffectClock(a, undefined)).toBe(a);
  });

  it("a mode change never moves the shown time back", () => {
    const smooth = run(createEffectClock(), 7, 1 / 60).clock;
    const stepped = setEffectClockMode(smooth, "stepped");
    const next = run(stepped, 12, 1 / 60);
    for (const d of next.dts) expect(d).toBeGreaterThanOrEqual(0);
    expect(next.clock.shown).toBeGreaterThanOrEqual(smooth.shown);
    expect(setEffectClockMode(smooth, "smooth")).toBe(smooth);
    expect(setEffectClockMode(smooth, "other").mode).toBe("smooth");
  });

  it("does not change its input", () => {
    const c = Object.freeze(createEffectClock("stepped"));
    expect(() => stepEffectClock(c, 0.1)).not.toThrow();
    expect(() => stopEffectClock(c, 50)).not.toThrow();
    expect(c.time).toBe(0);
  });
});

describe("the setting (#502)", () => {
  it("selects smooth or stepped; the default is smooth", () => {
    expect(effectTimeMode("stepped")).toBe("stepped");
    expect(effectTimeMode("smooth")).toBe("smooth");
    expect(effectTimeMode(null)).toBe("smooth");
    expect(effectTimeMode(undefined)).toBe("smooth");
    expect(effectTimeMode("12")).toBe("smooth");
  });

  it("is smooth with prefers-reduced-motion", () => {
    expect(effectTimeMode("stepped", { reducedMotion: true })).toBe("smooth");
  });
});
