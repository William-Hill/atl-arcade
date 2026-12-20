import { describe, expect, it } from "vitest";
import { spreadOf } from "./player-controls.js";

// #700: the animation lab reads the lowest and the highest wheel of each
// skate. Wheels 0 to 3 are on the left skate, and 4 to 7 are on the right.
describe("spreadOf", () => {
  it("gives the lowest and the highest wheel of each skate", () => {
    const ids = [0, 0, 1, 2, 3, 4, 5, 6, 7, 7];
    const heights = [0.03, 0.001, 0.002, 0.004, 0.003, -0.01, 0.02, 0, 0.05, 0.01];
    const [left, right] = spreadOf(ids, heights);
    expect(left).toEqual({ low: 0.001, high: 0.004 });
    expect(right).toEqual({ low: -0.01, high: 0.02 });
  });

  it("shows a skate that does not tilt on a slope", () => {
    // The lowest wheel touches, but the wheels up the slope are in the ramp.
    const [left] = spreadOf([0, 1, 2, 3], [0.0005, 0.0005, -0.09, -0.09]);
    expect(left.high).toBe(0.0005);
    expect(left.low).toBe(-0.09);
  });

  it("ignores a vertex with no ground and gives null for a skate with no wheel", () => {
    const [left, right] = spreadOf([0, 1], [NaN, 0.01]);
    expect(left).toEqual({ low: 0.01, high: 0.01 });
    expect(right).toBeNull();
  });
});
