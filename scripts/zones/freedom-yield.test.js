import { beforeAll, expect, it } from "vitest";
import { LEVELS } from "../../src/level/levels.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { zone3Ways } from "../../src/level/geo/zone3/park.js";
import { followLineScript } from "../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { createSkateState, stepSkate, yawFromHeading } from "../../src/sim/skate/controller.js";
import { createPath } from "../../src/sim/npc/path.js";
import { slicePath } from "../../src/sim/npc/line-check.js";
import { createCrowd, stepCrowd, CROWD } from "../../src/sim/npc/crowd.js";

let level, env;
beforeAll(async () => {
  level = await LEVELS["beltline-eastside"]();
  env = createLevelEnv(level);
});

// Reverse the branch of the #647 turn. The walker on the adjoining
// skatepark path would step across the rider before the trail junction.
it.each(["nia", "marcus"])("keeps the east entry clear for %s on the return to Freedom", skater => {
  const path = createPath(zone3Ways(level).westConnector.points.toReversed());
  const line = slicePath(path, 0, 40).reverse();
  const [[x, z], [u, v]] = line;
  const start = { position: [x, env.sampleGround(x, z).height, z], yaw: yawFromHeading(u - x, v - z) };
  const k = skateFor(bodyFor(skater));
  let rider = createSkateState(start);
  rider.speed = 7;
  const { script } = followLineScript(line, start, env, {
    k, startSpeed: rider.speed, cruise: 7, lookAhead: 3.6, frames: 200, finishPushStrokes: true,
  });
  const options = { seed: 3, ground: env.sampleGround };
  let crowd = createCrowd(level, { ...options, freedomYield: true });
  expect(crowd.npcs).toEqual(createCrowd(level, options).npcs);
  let gap = Infinity;
  for (const { input, frames } of script) for (let i = 0; i < frames; i++) {
    rider = stepSkate(rider, input, 1 / 60, env, k);
    const [x, , z] = rider.position;
    crowd = stepCrowd(crowd, 1 / 60, rider.position, [], { focus: [x, z] });
    for (const n of crowd.npcs) gap = Math.min(gap, Math.hypot(n.x - x, n.z - z) - n.radius - CROWD.niaRadius);
  }
  expect(crowd.bumps).toBe(0);
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(2);
  expect(crowd.npcs.find(n => n.id === 33).speed).toBeGreaterThan(0);
});
