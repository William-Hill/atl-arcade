import { describe, expect, it } from "vitest";
import { fillRun } from "./fx-fill.mjs";
import { FILL_BUDGET } from "../src/render/effects/fx-fill.js";

// The fill of the busy sequence (#495). The numbers are parts of the screen
// from the instance arrays, with no GPU.
describe("the fill budget of the busy sequence (#495)", () => {
  const phone = fillRun({ tier: "phone" });

  it("the phone tier is in its budget", () => {
    expect(phone.peak.fill).toBeLessThanOrEqual(FILL_BUDGET.phone.peak);
    expect(phone.mean).toBeLessThanOrEqual(FILL_BUDGET.phone.mean);
    expect(phone.mean).toBeGreaterThan(0.01);
    expect(phone.clipped).toBe(0);
  });

  it("the phone tier fills less than the high tier", () => {
    const high = fillRun({ tier: "high" });
    expect(phone.mean).toBeLessThan(high.mean * 0.7);
    expect(phone.peak.fill).toBeLessThan(high.peak.fill);
  });

  it("the quad trim cuts the mean fill by a fifth or more, and the wall sparks to a fifth", () => {
    const full = fillRun({ tier: "phone", trim: false });
    expect(phone.mean).toBeLessThan(full.mean * 0.8);
    expect(phone.meanByShape.spark).toBeCloseTo(full.meanByShape.spark / 5, 4);
    // The shapes with no trim do not change.
    for (const shape of ["streak", "ribbon", "screen"]) expect(phone.meanByShape[shape]).toBeCloseTo(full.meanByShape[shape], 6);
    expect(phone.maxInstances).toBe(full.maxInstances);
  });

  it("an isolated toggle draws one effect, and the parts add up to the total", () => {
    const kinds = ["lines", "impact", "burst", "dust", "sparks", "claim", "petals", "grindSparks", "carveSparks", "trails", "landRing", "skid"];
    let sum = 0;
    for (const kind of kinds) {
      const r = fillRun({ tier: "phone", only: [kind] });
      expect(r.mean, kind).toBeGreaterThan(0);
      sum += r.mean;
    }
    expect(sum).toBeCloseTo(phone.mean, 3);
    const dust = fillRun({ tier: "phone", only: ["dust"] });
    expect(dust.meanByShape.puff).toBeCloseTo(dust.mean, 5);
  });

  it("the landing dust has the most fill of one frame, and its candidate cap gives about 64 % of it", () => {
    const peaks = Object.fromEntries(["burst", "dust", "sparks", "claim", "petals", "landRing", "skid"].map((k) => [k, fillRun({ tier: "phone", only: [k] }).peak.fill]));
    expect(Math.max(...Object.values(peaks))).toBe(peaks.dust);
    const capped = fillRun({ tier: "phone", only: ["dust"], cap: ["dust"] });
    // 0.8 × 0.8 of the area. The screen edge cuts the largest puffs, so the
    // part of one frame is a little more.
    expect(capped.peak.fill / peaks.dust).toBeGreaterThan(0.62);
    expect(capped.peak.fill / peaks.dust).toBeLessThan(0.7);
    // The cap is not on by default.
    expect(fillRun({ tier: "phone", only: ["dust"] }).cap).toBe(null);
  });

  it("reduced motion and the low tier have no fill", () => {
    expect(fillRun({ tier: "phone", reduced: true }).peak.fill).toBe(0);
    expect(fillRun({ tier: "low" }).peak.fill).toBe(0);
  });
});
