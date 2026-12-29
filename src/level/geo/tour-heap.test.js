import { expect, test } from "vitest";
import { createGeoGroundSampler, createSurfaceIndex, GEO_CELL } from "./geo-ground.js";
import { encodeHeights, terrainOf } from "./terrain.js";
import { releaseTileData } from "./tour-heap.js";

test("packed cells preserve exact heights, first ties, empty cells and obstacles", () => {
  const level = {
    bounds: { minX: -100, minZ: -100, maxX: 100, maxZ: 100 },
    buildings: [], areas: [], strips: [], skateSurfaces: [],
  };
  const obstacles = [
    { id: "first", c: [-1, 0], r: 18, top: 3 },
    { id: "tie", c: [0, 0], r: 18, top: 3 },
    { id: "post", c: [16, 0], r: 1.000000001, top: 4, glance: true },
  ];
  const make = compact => createGeoGroundSampler(level, GEO_CELL, {
    obstacles, surfaceIndex: createSurfaceIndex(level, GEO_CELL, { compact }),
  });
  const regular = make(false), packed = make(true);
  expect(packed.cellCount).toBe(regular.cellCount);
  expect(packed(0, 0).id).toBe("first");
  for (const x of [-100, -19, -16, 0, 16, 17.0000000005, 17.000000002, 99])
    for (const z of [-17, -1, 0, 1, 17]) expect(packed(x, z)).toStrictEqual(regular(x, z));
});

test("tile storage aliases only bit-identical slices and keeps the source indices", () => {
  const tile = (name, x) => ({
    name, geometry: { index: [0], attributes: { position: { count: 1, itemSize: 3, array: Float32Array.of(x, 0, 0) } } },
  });
  const a = tile("surface-a", 1), b = tile("surface-b", 2), c = tile("surface-c", 3);
  const merged = Float32Array.of(1, 0, 0, 2, 0, 0, 3, -0, 0);
  const batch = tile("surface-drawpack", 1);
  batch.geometry.attributes.position.array = merged;
  const tiles = [{ material: "surface", tile: "a", mesh: {} }];
  expect(releaseTileData(tiles, { root: { children: [batch] }, byId: new Map([a,b,c].map(o => [o.name, o])) })).toBe(24);
  expect(tiles).toEqual([{ material: "surface", tile: "a", mesh: null }]);
  expect(b.geometry.attributes.position.array.buffer).toBe(merged.buffer);
  expect(b.geometry.attributes.position.array[0]).toBe(2);
  expect(b.geometry.index).toEqual([0]);
  expect(c.geometry.attributes.position.array.buffer).not.toBe(merged.buffer);
});

test("compact strips, wall skins and props preserve doubles, ties and sloped normals", () => {
  const level = {
    bounds: { minX: -32, minZ: -32, maxX: 32, maxZ: 32 },
    terrain: { x0: -32, z0: -32, cell: 64, cols: 2, rows: 2, data: encodeHeights([1, 2, 3, 4]) },
    surfaces: { trail: 0.123456789 },
    strips: [{ id: "trail", kind: "trail", width: 2.000000002, points: [[-24, 0], [24, 0]] }],
    buildings: [], areas: [], skateSurfaces: [],
  };
  const obstacles = [
    { id: "tie", c: [0, 0], r: 1, top: level.surfaces.trail },
    { id: "wall", a: [-16.000000001, 4], b: [-16.000000001, 16], r: 0.5, abs: true, top: 9.000000001 },
    { id: "post", c: [16, 8], r: 0.75, top: 4.000000001, glance: true },
    { id: "point", a: [0, 8], b: [0, 8], r: 1, top: 1, glance: true },
    { id: "deck", a: [-8, 16], b: [8, 16], r: 1, top: 1, deck: x => 9 + x / 10 },
  ];
  const make = compact => createGeoGroundSampler(level, GEO_CELL, {
    obstacles, surfaceIndex: createSurfaceIndex(level, GEO_CELL, { compact }),
  });
  const regular = make(false), packed = make(true);
  expect(packed.shapeCount).toBe(regular.shapeCount);
  expect(packed.cellCount).toBe(regular.cellCount);
  expect(packed(0, 0).id).toBe("trail");
  expect(packed(-16, 8).height).toBe(obstacles[1].top);
  expect(packed(16, 8).glance).toBe(true);
  for (const x of [-24, -16.5000000005, -16, -15.5, 0, 1, 16, 24, 25.0000000005])
    for (const z of [0, 1.0000000005, 1.000000002, 4, 8, 16])
      for (const y of [0, Infinity]) expect(packed(x, z, y)).toStrictEqual(regular(x, z, y));
});

test("only compact shallow copies reuse the terrain cache before building shapes", () => {
  const level = {
    bounds: { minX: 0, minZ: 0, maxX: 10, maxZ: 10 },
    terrain: { x0: 0, z0: 0, cell: 10, cols: 2, rows: 2, data: encodeHeights([1, 2, 3, 4]) },
    strips: [], buildings: [], areas: [], skateSurfaces: [],
  };
  const surfaceIndex = createSurfaceIndex(level, GEO_CELL, { compact: true });
  const copy = { ...level }, other = { ...level, terrain: { ...level.terrain } }, ordinary = { ...level };
  createGeoGroundSampler(copy, GEO_CELL, { surfaceIndex });
  createGeoGroundSampler(other, GEO_CELL, { surfaceIndex });
  createGeoGroundSampler(ordinary);
  expect(terrainOf(copy)).toBe(terrainOf(level));
  expect(terrainOf(other)).not.toBe(terrainOf(level));
  expect(terrainOf(ordinary)).not.toBe(terrainOf(level));
});
