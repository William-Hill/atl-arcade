import { expect, test } from "vitest";
import { createGeoGroundSampler, createSurfaceIndex, GEO_CELL } from "./geo-ground.js";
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
