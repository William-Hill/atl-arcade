import { isDeepStrictEqual } from "node:util";
import { expect, it } from "vitest";
import { LEVELS } from "../level/levels.js";
import { createLevelEnv } from "../level/ground.js";
import { terrainOf } from "../level/geo/terrain.js";
import { streetHeightSampler } from "./traffic/traffic.js";
import { createGeoGroundSampler, createSurfaceIndex, GEO_CELL } from "../level/geo/geo-ground.js";
import { createCrowd, stepCrowd } from "./npc/crowd.js";
import { createPath, pathOffsetPoint, pathTangent, samplePathPose } from "./npc/path.js";
import { PED_COUNT, PED_RADIUS, createPedSpawner, stepPeds } from "./peds.js";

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
    const seed = 123, terrain = terrainOf(level);
    function start(reusePath, compact) {
      const surfaceIndex = createSurfaceIndex(level, undefined, { compact });
      const { sampleGround: ground, props } = createLevelEnv(level, { surfaceIndex });
      const heightAt = streetHeightSampler(
        createGeoGroundSampler({ ...level, buildings: [] }, GEO_CELL, { surfaceIndex }),
        (x, z) => terrain.flat ? 0 : terrain.height(x, z),
      );
      const spawn = createPedSpawner(level, {
        seed, surfaceIndex, compact, count: PED_COUNT.phone, radius: PED_RADIUS.phone, props, pathYield: true, reusePath,
        heightAt,
      });
      return { crowd: createCrowd(level, { seed, ground }), walkers: spawn(), ground, heightAt, reusePath };
    }
    const before = start(false, false), after = start(reuse, compactGround);
    // Compare both elevations at actual Eastside bridge points. Walkers
    // entering from the street and walkers on the tagged deck differ.
    const bridges = level.strips.filter(s => s.bridge);
    expect(bridges.length).toBeGreaterThan(0);
    let splitLevels = 0;
    for (const strip of bridges) {
      const lane = { stripIds: new Set([strip.id]) };
      for (const [x, z] of strip.points) {
        const y = terrain.height(x, z);
        const street = before.heightAt(x, z, y);
        const deck = before.heightAt(x, z, undefined, lane);
        if (deck > street + 1) splitLevels++;
        expect(after.heightAt(x, z, y)).toBe(street);
        expect(after.heightAt(x, z, undefined, lane)).toBe(deck);
        expect(after.heightAt(x, z, y + 8)).toBe(before.heightAt(x, z, y + 8));
      }
    }
    expect(splitLevels).toBeGreaterThan(0);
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
