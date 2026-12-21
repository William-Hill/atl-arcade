import { describe, expect, it } from "vitest";
import { costStats } from "./cost-stats.js";

describe("costStats", () => {
  it("gives the count, the mean, the median and the maximum", () => {
    expect(costStats([3, 1, 2])).toEqual({ count: 3, mean: 2, median: 2, max: 3 });
    expect(costStats([4, 1, 3, 2])).toEqual({ count: 4, mean: 2.5, median: 2.5, max: 4 });
  });

  it("keeps the median when the computer stops some frames (#714)", () => {
    // 300 frames of 0.6 ms. The scheduler stops 6 of them for 25 ms each,
    // as on a computer with a high load.
    const samples = Array.from({ length: 300 }, (_, i) => (i % 50 === 7 ? 25.6 : 0.6));
    const stats = costStats(samples);
    expect(stats.mean).toBeGreaterThan(1);
    expect(stats.median).toBeCloseTo(0.6, 10);
    expect(stats.max).toBe(25.6);
  });

  it("does not change the samples, and ignores values that are not numbers", () => {
    const samples = [2, Number.NaN, 1, Infinity];
    expect(costStats(samples)).toEqual({ count: 2, mean: 1.5, median: 1.5, max: 2 });
    expect(samples).toEqual([2, Number.NaN, 1, Infinity]);
  });

  it("gives zeros for no samples", () => {
    expect(costStats([])).toEqual({ count: 0, mean: 0, median: 0, max: 0 });
  });
});
