import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pointInRings, distanceToSegment } from "./geo-ground.js";
import { circleTouchesRect, footprintRect, lanesOf } from "../skate-placement.js";
import { loadLevel } from "../levels.js";
import { createLevelEnv } from "../ground.js";
import { nearestWay } from "./props.js";
import { trailGardens, trailPoles } from "./trail-gardens.js";

const level = JSON.parse(readFileSync(new URL("../../../levels/beltline-eastside/level.json", import.meta.url)));
const { sampleGround, props } = createLevelEnv(level);

describe("Eastside landscaping", () => {
  it("seeds both ends of the route on grass and fits each bed to its surface", () => {
    const beds = trailGardens(level, sampleGround);
    const grass = new Set(["ground", ...level.areas.filter(a => a.kind === "park").map(a => a.id)]);
    expect(beds).toEqual(trailGardens(level, sampleGround));
    expect(beds.some(p => p.z < -850)).toBe(true);
    expect(beds.some(p => p.z > 850)).toBe(true);
    expect(beds.every(({ x, y, z }) => {
      const hit = sampleGround(x, z);
      return grass.has(hit.id) && hit.height === y;
    })).toBe(true);
  });

  it("keeps clumps out of mapped beds, skate objects and their approach lanes", async () => {
    const live = await loadLevel("beltline");
    const clumps = trailGardens(live, createLevelEnv(live).sampleGround);
    const { beds } = JSON.parse(readFileSync(new URL("../../../levels/beltline-eastside/planting-beds.json", import.meta.url)));
    const routes = live.skateObjects.placements.flatMap(p => [footprintRect(p.feature, p), ...lanesOf(p.feature, p)]);
    expect(routes.length).toBeGreaterThan(0);
    expect(clumps.length).toBeGreaterThan(1000);
    for (const { ring } of beds) {
      expect(clumps.some(({ x, z, scale }) => pointInRings(x, z, [ring]) ||
        ring.some((p, i) => distanceToSegment(x, z, ...p, ...ring.at(i - 1)) <= 0.78 * scale))).toBe(false);
    }
    for (const lane of routes) {
      expect(clumps.some(({ x, z, scale }) => circleTouchesRect(lane, { c: [x, z], r: 0.78 * scale }))).toBe(false);
    }
  });

  it("leaves a gap where a cross path cuts through grass and skips bridge decks", () => {
    const segment = { id: "a", kind: "trail", points: [[0, 0], [100, 0]], width: 4 };
    const testLevel = { strips: [segment], areas: [] };
    const sample = x => ({ id: x >= 30 && x <= 40 ? "path" : "ground", height: 1 });
    const beds = trailGardens(testLevel, sample);
    expect(beds.length).toBeGreaterThan(10);
    expect(beds.every(({ x, z, scale }) => (x + scale * 0.78 < 30 || x - scale * 0.78 > 40) && Math.abs(z) - scale * 0.78 > 2)).toBe(true);
    expect(trailGardens({ ...testLevel, strips: [{ ...segment, bridge: true }] }, sample)).toEqual([]);
  });

  it("hangs banners only on existing lamps and points them off the trail", () => {
    const poles = trailPoles(level, props);
    expect(poles.length).toBeGreaterThan(40);
    const paths = level.strips.filter(s => s.kind === "trail");
    const kinds = new Set(["trail"]);
    for (const { x, y, z, yaw } of poles) {
      expect(props.some(p => p.kind === "lamp" && p.x === x && p.y === y && p.z === z)).toBe(true);
      const way = nearestWay(paths, x, z, kinds);
      expect((x - way.x) * Math.cos(yaw) - (z - way.z) * Math.sin(yaw)).toBeCloseTo(way.d);
    }
  });
});
