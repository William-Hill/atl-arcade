import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { beforeAll, expect, it } from "vitest";
import { LEVELS } from "../../src/level/levels.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { createPeds, stepPeds, PED_COUNT, PED_RADIUS, PEDS } from "../../src/sim/peds.js";
import { createSkateState, stepSkate } from "../../src/sim/skate/controller.js";
import zone1 from "../../reports/eastside-zone-1/replay.json";

let level, env;
beforeAll(async () => {
  level = await LEVELS["beltline-eastside"]();
  env = createLevelEnv(level);
});

// The Ponce branch puts a group in the middle of the walk on phone and
// talking walkers in the rider's lane on high. Neither is a crowd bump.
it.each(["phone", "high"])("clears Ponce and resumes walking on %s", tier => {
  const { start, script } = zone1.rides.ponce;
  const options = {
    seed: 1, count: PED_COUNT[tier], radius: PED_RADIUS[tier], props: env.props,
    heightAt: (x, z) => env.sampleGround(x, z).height,
  };
  const stock = createPeds(level, options);
  const trial = createPeds(level, { ...options, pathYield: true });
  expect(trial.peds).toEqual(stock.peds);
  const passing = new Map();
  let closest = Infinity, original = Infinity, step = 0;
  let rider = createSkateState(start);
  for (const { frames, input } of script) for (let i = 0; i < frames; i++) {
    rider = stepSkate(rider, input, 1 / 60, env);
    const [x, y, z] = rider.position;
    for (const state of [stock, trial]) {
      stepPeds(state, 1 / 60, { nia: rider.position, focus: [x, z] });
      for (const p of state.peds) {
        if (!p.live || Math.abs(p.y - y) >= 1) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (state === stock) {
          original = Math.min(original, d);
          continue;
        }
        closest = Math.min(closest, d);
        const prev = passing.get(p.id);
        if (prev) step = Math.max(step, Math.hypot(p.x - prev.x, p.z - prev.z));
        if (prev || (p.yieldSide && d < PEDS.giveWay)) {
          passing.set(p.id, { x: p.x, z: p.z, spawn: prev?.spawn ?? p.spawns });
        }
      }
    }
  }
  expect(original).toBeLessThan(PEDS.radius + PEDS.niaRadius);
  expect(closest).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
  expect(step).toBeLessThan(PEDS.radius);
  expect(passing.size).toBeGreaterThan(0);
  // Let the rider leave. A walker at the end can still be yielding.
  for (let i = 0; i < 120; i++) stepPeds(trial, 1 / 60);
  for (const [id, { spawn }] of passing) {
    const p = trial.peds[id];
    expect(p.live).toBe(true);
    expect(p.spawns).toBe(spawn);
    expect(p.yieldSide).toBe(0);
    expect(p.speed).toBeGreaterThan(0);
  }
});

// #477 4-steel-at-grade-access. Replay the opening stick inputs, including
// the push through the carve, then coast until the jogger has walked on.
it("keeps the Highland Steel jogger outside Nia's turn at tick 145", () => {
  const start = { position: [257.07, 26.437, 263.552], yaw: -2.204888715876815 };
  const options = {
    seed: 1, count: PED_COUNT.high, radius: PED_RADIUS.high, props: env.props,
    heightAt: (x, z) => env.sampleGround(x, z).height,
  };
  const stock = createPeds(level, options);
  const trial = createPeds(level, { ...options, pathYield: true });
  const turn = [0.02, 0.17, 0.32, 0.46, 0.6, 0.74, 0.88];
  let rider = createSkateState(start);
  const k = skateFor(bodyFor("nia"));
  let min = Infinity, largest = 0, prev;
  for (let t = 1; t <= 290; t++) {
    const push = t <= 48 || (t > 52 && t <= 76) || (t > 134 && t <= 158);
    const steer = t === 92 || t === 100 ? 0.01 : turn[t - 105] ?? (t >= 112 && t <= 159 ? 1 : 0);
    rider = stepSkate(rider, { push, steer }, 1 / 60, env, k);
    const [x, , z] = rider.position;
    // The initial scatter is centered on the chase camera.
    const focus = t <= 5 ? [260.3877, 259.0406] : [x, z];
    for (const state of [stock, trial]) stepPeds(state, 1 / 60, { nia: rider.position, focus });
    const p = trial.peds[15];
    if (t === 140) expect(p.speed).toBe(0);
    if (t === 145) {
      const q = stock.peds[15];
      expect(Math.hypot(q.x - x, q.z - z)).toBeCloseTo(0.072, 3);
      expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(PEDS.trailClear);
    }
    min = Math.min(min, Math.hypot(p.x - x, p.z - z));
    if (prev) largest = Math.max(largest, Math.hypot(p.x - prev.x, p.z - prev.z));
    prev = { x: p.x, z: p.z };
  }
  expect(min).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
  expect(largest).toBeLessThan(PEDS.radius);
  expect(trial.peds[15].speed).toBeCloseTo(trial.peds[15].cruise);
});
