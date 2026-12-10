import { describe, expect, it } from "vitest";
import { COMBO } from "./constants.js";
import { comboMove, createCombo } from "./combo.js";
import { COSMETIC_HIT_STOP, cosmeticHitStopFor, hitStopFor, startHitStop, stepHitStop } from "./hit-stop.js";
import { FX } from "../../render/effects/fx.js";

describe("the tuning knobs of #338", () => {
  it("perfectHitStopMs is 60 ms (min 0 / typical 60 / max 100)", () => {
    expect(COMBO.perfectHitStopMs).toBe(60);
    expect(COMBO.perfectHitStopMs).toBeGreaterThanOrEqual(0);
    expect(COMBO.perfectHitStopMs).toBeLessThanOrEqual(100);
  });

  it("stumbleStyleLoss is 0.25 (min 0 / typical 0.25 / max 0.5)", () => {
    expect(COMBO.stumbleStyleLoss).toBe(0.25);
  });

  it("a stumble drops the style meter by stumbleStyleLoss", () => {
    const c = { ...createCombo(), style: 0.75 };
    const out = comboMove(c, { move: "air", name: "Japan Grab", points: 200, landing: "stumble" });
    expect(out.style).toBeCloseTo(0.75 - COMBO.stumbleStyleLoss, 9);
    for (const loss of [0, 0.25, 0.5]) {
      const k = { ...COMBO, stumbleStyleLoss: loss };
      expect(comboMove(c, { move: "air", name: "Japan Grab", points: 200, landing: "stumble" }, k).style).toBeCloseTo(0.75 - loss, 9);
    }
    // A clean landing keeps the meter.
    expect(comboMove(c, { move: "air", name: "Japan Grab", points: 200 }).style).toBe(0.75);
  });
});

describe("the PERFECT hit stop (#338)", () => {
  const perfect = { beatTag: "PERFECT", landing: "clean" };
  it("starts at a PERFECT link only", () => {
    expect(hitStopFor([perfect])).toBe(60);
    expect(hitStopFor([{ beatTag: "GOOD", landing: "clean" }])).toBe(0);
    expect(hitStopFor([{ beatTag: null, landing: "clean" }])).toBe(0);
    expect(hitStopFor([{ beatTag: "PERFECT", landing: "stumble" }])).toBe(0);
    expect(hitStopFor([])).toBe(0);
    expect(hitStopFor(null)).toBe(0);
    expect(hitStopFor([{ beatTag: null }, perfect])).toBe(60);
  });

  it("uses the knob: 0 turns it off, 100 is the max", () => {
    expect(hitStopFor([perfect], { ...COMBO, perfectHitStopMs: 0 })).toBe(0);
    expect(hitStopFor([perfect], { ...COMBO, perfectHitStopMs: 100 })).toBe(100);
  });

  it("stops the sim for the wall time of the hit stop, then gives back the rest of the frame", () => {
    expect(stepHitStop(60, 16)).toEqual({ left: 44, simMs: 0 });
    expect(stepHitStop(44, 16)).toEqual({ left: 28, simMs: 0 });
    expect(stepHitStop(28, 16)).toEqual({ left: 12, simMs: 0 });
    expect(stepHitStop(12, 16)).toEqual({ left: 0, simMs: 4 });
    expect(stepHitStop(0, 16)).toEqual({ left: 0, simMs: 16 });
    expect(stepHitStop(60, 60)).toEqual({ left: 0, simMs: 0 });
  });

  it("the sim loses exactly perfectHitStopMs of time, at any frame rate", () => {
    for (const frame of [4, 8.3, 16.7, 33.3, 100]) {
      let left = startHitStop(0, 60);
      let sim = 0;
      for (let i = 0; i < 40; i += 1) {
        const r = stepHitStop(left, frame);
        left = r.left;
        sim += r.simMs;
      }
      expect(sim).toBeCloseTo(40 * frame - 60, 6);
    }
  });

  it("a new hit stop does not add to one that runs", () => {
    expect(startHitStop(30, 60)).toBe(60);
    expect(startHitStop(80, 60)).toBe(80);
    expect(startHitStop(0, 0)).toBe(0);
  });
});

describe("the cosmetic hit stop (#502)", () => {
  const air = (over = {}) => ({ state: "air", airFrom: "jump", airTime: 0.5, velocity: [6, -5, 0], ...over });
  const landed = { state: "rolling", justLanded: true };

  it("a grind start gives grindMs", () => {
    expect(cosmeticHitStopFor(air(), { state: "grind", justSnapped: true })).toBe(COSMETIC_HIT_STOP.grindMs);
    expect(cosmeticHitStopFor({ state: "grind" }, { state: "grind" })).toBe(0);
  });

  it("a hard landing gives hardLandMs: a long air or a fast fall", () => {
    expect(cosmeticHitStopFor(air({ airTime: 0.9 }), landed)).toBe(COSMETIC_HIT_STOP.hardLandMs);
    expect(cosmeticHitStopFor(air({ velocity: [0, -7, 0] }), landed)).toBe(COSMETIC_HIT_STOP.hardLandMs);
    // A hop is not a peak.
    expect(cosmeticHitStopFor(air(), landed)).toBe(0);
    expect(cosmeticHitStopFor(air({ airTime: 2 }), { state: "air" })).toBe(0);
  });

  it("has the limits of the impact frame", () => {
    expect(COSMETIC_HIT_STOP.hardAirTime).toBe(FX.impact.hardAirTime);
    expect(COSMETIC_HIT_STOP.hardFallSpeed).toBe(FX.impact.hardFallSpeed);
  });

  it("the touchdown of a fall off a rail starts none", () => {
    expect(cosmeticHitStopFor(air({ airFrom: "fall", airTime: 1.2, velocity: [0, -9, 0] }), landed)).toBe(0);
  });

  it("0 ms turns a peak off, and it does not change the skater", () => {
    const k = { ...COSMETIC_HIT_STOP, grindMs: 0, hardLandMs: 0 };
    expect(cosmeticHitStopFor(air({ airTime: 1 }), landed, k)).toBe(0);
    expect(cosmeticHitStopFor(air(), { justSnapped: true }, k)).toBe(0);
    expect(cosmeticHitStopFor(null, landed)).toBe(0);
    const prev = Object.freeze(air({ airTime: 1, velocity: Object.freeze([0, -8, 0]) }));
    expect(() => cosmeticHitStopFor(prev, Object.freeze({ ...landed }))).not.toThrow();
  });

  it("is short: at most 120 ms", () => {
    expect(COSMETIC_HIT_STOP.grindMs).toBeLessThanOrEqual(80);
    expect(COSMETIC_HIT_STOP.hardLandMs).toBeLessThanOrEqual(120);
  });
});
