import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WET_MAP_CODE, WHEEL_TRACKS, bakeWetMap, decodeDepth, encodeDepth, sampleWetMap, wetStreets } from "./wet-map.js";

const ROOT = new URL("../../", import.meta.url);

describe("the street depth map of the wet ground (#450)", () => {
  const street = { kind: "street", width: 10, points: [[0, 0], [40, 0]] };

  it("codes -1 m to 11.75 m in 5 cm steps and clamps the rest", () => {
    expect(encodeDepth(-WET_MAP_CODE.offset)).toBe(0);
    expect(encodeDepth(-5)).toBe(0);
    expect(encodeDepth(0)).toBe(20);
    expect(encodeDepth(50)).toBe(255);
    for (const d of [-0.5, 0, 0.85, 3.3]) expect(decodeDepth(encodeDepth(d))).toBeCloseTo(d, 6);
  });

  it("uses the streets only", () => {
    expect(wetStreets([street, { kind: "sidewalk", width: 2, points: [[0, 0], [1, 0]] }, { kind: "street", width: 6, points: [[0, 0]] }])).toEqual([street]);
    expect(bakeWetMap([{ kind: "trail", width: 4, points: [[0, 0], [9, 0]] }])).toBeNull();
  });

  it("gives the depth to the nearest street edge, linear across the street, and a correct value between the texels", () => {
    const map = bakeWetMap([street]);
    // Across the street and 0.5 m past each edge, at x = 20.3 (between
    // texel centers), every 0.37 m. (Past -1 m the code clamps, and the
    // ridge at the center line is round over one texel.)
    for (let z = -5.5; z <= 5.5; z += 0.37) {
      if (Math.abs(z) < 1) continue;
      const want = 5 - Math.abs(z);
      expect(Math.abs(sampleWetMap(map, 20.3, z) - want), `z ${z}`).toBeLessThan(0.06);
    }
    // The gutter is at the edge, the center has the full half width.
    expect(sampleWetMap(map, 20, 4.8)).toBeCloseTo(0.2, 1);
    expect(sampleWetMap(map, 20, 0)).toBeGreaterThan(4.4);
    // Far from the street: "not a street".
    expect(sampleWetMap(map, 20, 30)).toBe(-WET_MAP_CODE.offset);
  });

  it("stops the gutter at a crossing: the cross street keeps its depth", () => {
    const cross = { kind: "street", width: 10, points: [[20, -30], [20, 30]] };
    const map = bakeWetMap([street, cross]);
    // On the line of the first street's edge, inside the cross street.
    expect(sampleWetMap(map, 20, 4.8)).toBeGreaterThan(4);
    // Away from the crossing the edge is a gutter again.
    expect(sampleWetMap(map, 34, 4.8)).toBeLessThan(0.3);
  });

  it("puts the wheel tracks half a lane apart, the first one inside the gutter band", () => {
    expect(WHEEL_TRACKS.track * 2).toBeCloseTo(WHEEL_TRACKS.lane / 2, 6);
    expect(WHEEL_TRACKS.track).toBeGreaterThan(0.5);
  });

  it("keeps the map of the BeltLine Eastside level small and fast to bake", () => {
    const level = JSON.parse(readFileSync(new URL("levels/beltline-eastside/level.json", ROOT), "utf8"));
    const t0 = performance.now();
    const map = bakeWetMap(level.strips);
    const ms = performance.now() - t0;
    expect(map.grid.texel).toBe(1);
    expect(map.data.length).toBeLessThan(2.2e6); // R8, under 2.2 MB on the GPU
    expect(ms).toBeLessThan(1500);
    // A street pixel of Ralph McGill Boulevard (e2e/ground-pbr.spec.js).
    expect(sampleWetMap(map, 368, -362)).toBeGreaterThan(0.5);
  });
});
