import { expect, it } from "vitest";
import { createLevelEnv } from "../level/ground.js";
import { loadLevel } from "../level/levels.js";
import { canopyVolumes, createCanopyIndex, createCompactCanopyIndex } from "./camera.js";

it("matches the Eastside camera at every tree, including bark, swing clearance and crown holds", async () => {
  const { props } = createLevelEnv(await loadLevel("beltline"));
  const volumes = canopyVolumes(props);
  const reference = createCanopyIndex(volumes);
  const compact = createCompactCanopyIndex(props);
  expect(compact.count).toBe(reference.count);
  expect(compact.count).toBeGreaterThan(0);
  for (const { crown, trunk } of volumes) {
    const [x, y, z] = crown.center;
    const r = crown.radii[0];
    const a = [x - r - 3, y, z];
    const b = [x + trunk.r, trunk.y0 + 1, z];
    expect(compact.distance(a, crown.center)).toBe(reference.distance(a, crown.center));
    expect(compact.distance(b, crown.center, 1.2, 1.5)).toBe(reference.distance(b, crown.center, 1.2, 1.5));
    expect(compact.distance(b, a, 1.2, 1.5, true)).toBe(reference.distance(b, a, 1.2, 1.5, true));
    expect(compact.inside(b)).toBe(reference.inside(b));
  }
  const box = [-600, -1100, 600, 1100];
  expect(compact.near(...box)).toEqual(reference.near(...box));
}, 30000);

it("keeps near snapshots independent and handles empty cells and negative coordinates", () => {
  const props = [{ kind: "tree_round", x: -8, y: 0, z: -8 }, { kind: "bench", x: 0, z: 0 }];
  const index = createCompactCanopyIndex(props, 8);
  const box = [-32, -32, 32, 32];
  const snapshot = index.near(...box);
  expect(snapshot).toEqual(canopyVolumes(props));
  snapshot[0].crown.center[0] = 100;
  expect(index.near(...box)).toEqual(canopyVolumes(props));
  expect(index.near(100, 100, 101, 101)).toEqual([]);
  const empty = createCompactCanopyIndex([]);
  expect(empty.count).toBe(0);
  expect(empty.distance([1, 2, 3], [4, 5, 6])).toBe(Infinity);
  expect(empty.inside([0, 0, 0])).toBe(false);
});
