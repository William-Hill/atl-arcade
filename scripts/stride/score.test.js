import { expect, it } from "vitest";
import { score } from "./score.mjs";

function run(yaw, lift = false) {
  return [0, 1, 2, 3].map(tick => ({
    hip: tick ** 2 / 7200,
    feet: [
      { yaw, x: tick / 60, z: 0, gap: lift ? 0.01 : 0 },
      { yaw: 0, x: tick / 60, z: 0, gap: 0 },
    ],
  }));
}

it("scores motion across each skate's rolling axis and measures lateral hip acceleration", () => {
  const straight = run(0);
  const sideways = run(Math.PI / 2);
  expect(score([straight], [straight]).slip).toBe(0);
  const result = score([sideways], [straight]);
  expect(result.slip).toBeCloseTo(0.5);
  expect(result.hip95).toBeCloseTo(1);
});

it("keeps baseline contacts in the slip score when a treatment lifts the sliding foot", () => {
  const result = score([run(Math.PI / 2, true)], [run(0)]);
  expect(result.liveSlip).toBe(0);
  expect(result.slip).toBeCloseTo(0.5);
  expect(result.lost).toBe(0.5);
});
