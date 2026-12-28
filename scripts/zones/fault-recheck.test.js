// Keep the exact #647 reproduction independent of browser frame timing.
import { beforeAll, expect, it } from "vitest";
import { LEVELS } from "../../src/level/levels.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { PED_COUNT, PEDS } from "../../src/sim/peds.js";
import { junctionPass } from "./fault-recheck.mjs";

let level, env;
beforeAll(async () => {
  level = await LEVELS["beltline-eastside"]();
  env = createLevelEnv(level);
});

it.each([
  ["phone", 3, false], // walker 34 would enter the branch just ahead of the turn
  ["phone", 1, true],  // walker 39 stopped to cheer on the line
  ["high", 3, true],   // walker 59 stopped to cheer on the line
])("keeps the Willoughby entrance clear on %s, seed %i, bank %s", (tier, seed, bank) => {
  const r = junctionPass(level, env, tier, seed, "Willoughby", "turn", bank);
  expect(r.population).toBe(PED_COUNT[tier]);
  expect(r.bumps).toBe(0);
  expect(r.overlaps).toEqual([]);
  expect(r.closest.gap).toBeGreaterThan(0);
  if (bank) expect(r.cheers).toBeGreaterThan(0);
});

it.each(["continue", "turn"])("walks into single file at Freedom without snapping sideways on %s", decision => {
  const r = junctionPass(level, env, "high", 3, "Freedom", decision, false);
  expect(r.population).toBe(PED_COUNT.high);
  expect(r.overlaps).toEqual([]);
  expect(r.largest.step).toBeLessThan(PEDS.radius);
});
