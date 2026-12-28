import { beforeAll, expect, it } from "vitest";
import { LEVELS } from "../../src/level/levels.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { followLineScript } from "../../src/playtest/trail-script.js";
import { createSkateState, stepSkate, yawFromHeading } from "../../src/sim/skate/controller.js";
import { CROWD } from "../../src/sim/npc/crowd.js";
import { createPeds, stepPeds, PEDS, PED_COUNT, PED_RADIUS } from "../../src/sim/peds.js";

let level, env;
beforeAll(async () => {
  level = await LEVELS["beltline-eastside"]();
  env = createLevelEnv(level);
});

// Use the #615 Lake approach, including push strokes through the bend.
it.each(["high", "phone"])("clears the Lake Avenue bend at skating speed on %s", tier => {
  const line = level.strips.find(s => s.id === "w742982443").points.slice(5, -3).toReversed();
  const [[x, z], [u, v]] = line;
  const start = { position: [x, env.sampleGround(x, z).height, z], yaw: yawFromHeading(u - x, v - z) };
  let rider = createSkateState(start);
  rider.speed = 2.6;
  const { script } = followLineScript(line, start, env, {
    startSpeed: rider.speed, cruise: 5.2, lookAhead: 2.2, finishPushStrokes: true, frames: 1660,
  });
  const state = createPeds(level, {
    lakeYield: true, seed: 3, props: env.props, count: PED_COUNT[tier], radius: PED_RADIUS[tier],
    heightAt: (x, z) => env.sampleGround(x, z).height,
  });
  const last = new Map();
  let closest = Infinity, largest = 0;
  for (const { input, frames } of script) for (let i = 0; i < frames; i++) {
    rider = stepSkate(rider, input, 1 / 60, env);
    const [x, y, z] = rider.position;
    stepPeds(state, 1 / 60, { focus: [x, z], nia: rider.position });
    for (const p of state.peds) {
      if (!p.live || Math.abs(y - p.y) >= 1) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > 25) continue;
      closest = Math.min(closest, d);
      const prev = last.get(p.id);
      if (prev?.tick === state.tick - 1) largest = Math.max(largest, Math.hypot(p.x - prev.x, p.z - prev.z));
      last.set(p.id, { tick: state.tick, x: p.x, z: p.z });
    }
  }
  expect(state.peds.filter(p => p.live)).toHaveLength(PED_COUNT[tier]);
  expect(closest).toBeLessThan(2);
  expect(closest).toBeGreaterThan(PEDS.radius + CROWD.niaRadius);
  expect(largest).toBeLessThan(PEDS.radius);
});
