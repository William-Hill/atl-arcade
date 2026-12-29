import { isDeepStrictEqual } from "node:util";
import { expect, it } from "vitest";
import { LEVELS } from "../level/levels.js";
import { createLevelEnv } from "../level/ground.js";
import { createSurfaceIndex } from "../level/geo/geo-ground.js";
import { createPedSpawner, stepPeds } from "./peds.js";

it("keeps exact Eastside candidate order, prop cells, seeded walkers and restarts", async () => {
  const level = await LEVELS["beltline-eastside"]();
  const surfaceIndex = createSurfaceIndex(level);
  const { props, sampleGround } = createLevelEnv(level, { surfaceIndex });
  for (const reusePath of [true, false]) {
    const options = {
      seed: 123, count: 45, radius: 150, props, surfaceIndex, reusePath, pathYield: true,
      heightAt: (x, z, y) => sampleGround(x, z, y)?.height ?? 0,
    };
    const packed = createPedSpawner(level, { ...options, compact: true });
    const regular = createPedSpawner(level, options);
    const a = regular(), b = packed();
    expect(a.built.candidates.grid).toBeInstanceOf(Map);
    expect(b.built.candidates.grid.data).toBeInstanceOf(Float64Array);
    expect(b.props.data).toBeInstanceOf(Float64Array);
    expect(isDeepStrictEqual(a.built.candidates.points, b.built.candidates.points)).toBe(true);
    for (const [key, candidates] of a.built.candidates.grid) {
      const items = [];
      b.built.candidates.visitCell(key, (route, x, z) => items.push([route, x, z]));
      if (!isDeepStrictEqual(items, candidates.map(p => [p.route, p.x, p.z]))) throw new Error("place mismatch " + key);
    }
    for (const [key, bucket] of a.props) {
      if (!isDeepStrictEqual(bucket, b.props.get(key))) throw new Error("prop mismatch " + key);
    }
    expect(b.peds).toStrictEqual(a.peds);
    for (const [x, z] of [a.focus.slice(), [-139, -933], [168, -370], [-105, 857]]) {
      for (let tick = 0; tick < 90; tick++) {
        const focus = [x + tick / 5, z];
        const nia = [focus[0], sampleGround(...focus)?.height ?? 0, z];
        for (const state of [a, b]) stepPeds(state, 1 / 60, { focus, nia });
        expect(isDeepStrictEqual(a.peds, b.peds), "walkers at " + x + " tick " + tick).toBe(true);
      }
      expect(b.places.list).toStrictEqual(a.places.list);
    }
    expect(packed().peds).toStrictEqual(regular().peds);
  }
}, 20000);
