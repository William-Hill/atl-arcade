import { isDeepStrictEqual } from "node:util";
import { expect, it } from "vitest";
import { LEVELS } from "../level/levels.js";
import { createLevelEnv } from "../level/ground.js";
import { createSurfaceIndex } from "../level/geo/geo-ground.js";
import { createCrowd, stepCrowd } from "./npc/crowd.js";
import { createPath, pathOffsetPoint, pathTangent, samplePathPose } from "./npc/path.js";
import { createPedSpawner, stepPeds } from "./peds.js";

it("reuses the offset tangent without writing through a path endpoint", () => {
  const points = [[-3, 4], [0, 0], [0, 0], [2, 16]].map(p => Object.freeze(p));
  const path = createPath(points);
  const pose = [];
  for (const s of [-1, 0, 1, 4, 5, 6, 20, path.length, 50]) {
    for (const offset of [-1, 0, 0.75]) {
      expect(samplePathPose(path, s, offset, pose)).toBe(pose);
      expect(pose).toStrictEqual([...pathOffsetPoint(path, s, offset), ...pathTangent(path, s)]);
    }
  }
});

it.each([[true, false], [false, true], [true, true]])(
  "matches Eastside interactions at every step with path reuse %s and compact ground %s",
  async (reuse, compactGround) => {
    const level = await LEVELS["beltline-eastside"]();
    const seed = 123;
    function start(reusePath, compact) {
      const surfaceIndex = createSurfaceIndex(level, undefined, { compact });
      const { sampleGround: ground, props } = createLevelEnv(level, { surfaceIndex });
      const spawn = createPedSpawner(level, {
        seed, surfaceIndex, count: 45, radius: 150, props, pathYield: true, reusePath,
        heightAt: (x, z, y) => ground(x, z, y)?.height ?? 0,
      });
      return { crowd: createCrowd(level, { seed, ground }), walkers: spawn(), ground, reusePath };
    }
    const before = start(false, false), after = start(reuse, compactGround);
    const initial = after.crowd.npcs.map(person => ({ ...person }));
    const original = after.crowd.npcs;
    for (let tick = 0; tick < 360; tick++) {
      const { x, z } = before.crowd.npcs[tick < 180 ? 0 : 5];
      const nia = [x + 0.5, before.ground(x, z).height, z + (tick % 180 - 90) / 10];
      const focus = [nia[0], nia[2]];
      const others = [{ x, z, radius: 0.55, vx: 1, vz: 0 }];
      for (const state of [before, after]) {
        state.crowd = stepCrowd(state.crowd, 1 / 60, nia, others, { focus, reusePath: state.reusePath });
        stepPeds(state.walkers, 1 / 60, { focus, nia, others: state.crowd.npcs });
      }
      expect(after.crowd.bumps).toBe(before.crowd.bumps);
      expect(isDeepStrictEqual(after.crowd.npcs, before.crowd.npcs), "crowd tick " + tick).toBe(true);
      expect(isDeepStrictEqual(after.walkers.peds, before.walkers.peds), "walker tick " + tick).toBe(true);
    }
    expect(original).toStrictEqual(initial);
  }, 20000,
);
