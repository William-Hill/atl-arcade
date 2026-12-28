import { describe, it, expect } from "vitest";
import { createGeoGroundSampler, createSurfaceIndex, GEO_CELL } from "./geo-ground.js";

const ramp = (id, height) => ({
  id,
  mesh: {
    positions: Float32Array.of(-16, height, -1, -16, height + 0.1, 4, 19, height + 0.2, 0),
    indices: Uint16Array.of(0, 1, 2, 2, 1, 0, 0, 0, 1),
  },
});
const level = {
  bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
  skateSurfaces: [ramp("bottom", 1), ramp("top", 3), ramp("tie", 3)],
  strips: [],
  buildings: [],
  areas: [],
};
describe("shared skate surface grid", () => {
  it("keeps winding, degenerate rejection, first hit on ties and exact slopes", () => {
    const surfaceIndex = createSurfaceIndex(level),
      ordinary = createGeoGroundSampler(level);
    const shared = createGeoGroundSampler(level, GEO_CELL, { surfaceIndex });
    expect(surfaceIndex.count).toBe(3);
    expect(shared.cellCount).toBe(ordinary.cellCount);
    expect(shared.shapeCount).toBe(ordinary.shapeCount);
    expect(shared(-16, 0).id).toBe("top");
    for (const x of [-55, -16.000001, -16, -15.999999, 0, 16, 19, 20]) {
      for (const z of [-1, 0, 0.25, 4]) expect(shared(x, z)).toStrictEqual(ordinary(x, z));
    }
  });
  it("allows independent obstacles with a shared grid", () => {
    const surfaceIndex = createSurfaceIndex(level);
    const obstacles = [{ id: "post", c: [0, 0], top: 7, r: 1 }];
    const player = createGeoGroundSampler(level, GEO_CELL, { surfaceIndex, obstacles });
    const street = createGeoGroundSampler(level, GEO_CELL, { surfaceIndex });
    expect(player(0, 0).id).toBe("post");
    expect(street(0, 0).id).toBe("top");
  });
  it("falls back for a different surface set or grid size", () => {
    const surfaceIndex = createSurfaceIndex(level);
    const changed = { ...level, skateSurfaces: [ramp("replacement", 5)] };
    expect(createGeoGroundSampler(changed, GEO_CELL, { surfaceIndex })(0, 0).id).toBe("replacement");
    expect(createGeoGroundSampler(level, 1, { surfaceIndex })(-13, 0)).toStrictEqual(
      createGeoGroundSampler(level, 1)(-13, 0),
    );
  });
});
