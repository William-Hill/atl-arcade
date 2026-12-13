import { describe, expect, it } from "vitest";
import level from "../../../levels/beltline-eastside/level.json";
import { COTTON_DOCKS_BUILDINGS } from "./dobbs-route.js";
import { ZONE_5_BAND } from "./eastside-zone-5.js";
import { withEastsideZone6, ZONE_6_BAND, ZONE_6_OWNERSHIP, ZONE6_LADYBIRD_BUILDINGS, ZONE6_MARIPOSA_BUILDINGS, ZONE6_VILLAGE_BUILDINGS } from "./eastside-zone-6.js";
import { createLevelEnv } from "../ground.js";
import { distanceToSegment } from "./geo-ground.js";
import { parkedCars } from "../../sim/traffic/parking.js";
import { CAR_SIZE } from "../../sim/traffic/traffic.js";
import { MCGRUDER_BUILDINGS } from "./mcgruder-route.js";
import { LEVELS } from "../levels.js";
import { levelProps } from "./props.js";
import { rampAt, sidewalkLayout } from "./curbs.js";

describe("Eastside Zone 6 ownership", () => {
  it("shares the band and the x line of Zone 5", () => {
    expect(ZONE_6_BAND).toEqual({ north: ZONE_5_BAND.north, south: ZONE_5_BAND.south, west: ZONE_5_BAND.east });
  });

  it("replaces buildings that are in the level", () => {
    const ids = new Set(level.buildings.map(({ id }) => id));
    for (const id of [...ZONE6_VILLAGE_BUILDINGS, ...ZONE6_LADYBIRD_BUILDINGS, ...ZONE6_MARIPOSA_BUILDINGS]) expect(ids.has(id), id).toBe(true);
  });

  it("keeps the townhomes inside the band", () => {
    for (const id of ZONE6_VILLAGE_BUILDINGS) {
      const { outer } = level.buildings.find(building => building.id === id);
      for (const [x, z] of outer) {
        expect(x).toBeGreaterThan(ZONE_6_BAND.west);
        expect(z).toBeGreaterThan(ZONE_6_BAND.north);
        expect(z).toBeLessThan(ZONE_6_BAND.south);
      }
    }
  });

  it("gives each replaced building one owner", () => {
    const others = new Set([...COTTON_DOCKS_BUILDINGS, ...MCGRUDER_BUILDINGS]);
    const mine = [...ZONE6_VILLAGE_BUILDINGS, ...ZONE6_LADYBIRD_BUILDINGS, ...ZONE6_MARIPOSA_BUILDINGS];
    expect(new Set(mine).size).toBe(mine.length);
    for (const id of mine) expect(others.has(id), id).toBe(false);
  });

  it("marks the mapped crossings of the zone, one time", () => {
    const patched = withEastsideZone6(level);
    const marked = patched.crossings.filter(({ keepClear }) => keepClear).map(({ id }) => id);
    expect(marked).toContain("w1384831587");
    expect(marked.length).toBe(12);
    expect(withEastsideZone6(patched)).toBe(patched);
  });

  it("marks each crossing of the zone when another crossing is already marked (#514)", () => {
    const zone = withEastsideZone6(level).crossings.filter(({ keepClear }) => keepClear).map(({ id }) => id);
    const outside = level.crossings.find(({ id }) => !zone.includes(id));
    const premarked = { ...level, crossings: level.crossings.map(c => c === outside ? { ...c, keepClear: true } : c) };
    const marked = withEastsideZone6(premarked).crossings.filter(({ keepClear }) => keepClear).map(({ id }) => id);
    expect(marked.sort()).toEqual([...zone, outside.id].sort());
  });

  it("keeps the Lake Avenue and West Ashland sign off the curb ramps (#514)", async () => {
    const eastside = await LEVELS["beltline-eastside"]();
    const sign = levelProps(eastside).find(p => p.kind === "street_sign" && p.names.includes("Lake Ave NE") && p.names.includes("West Ashland Ave NE"));
    expect([sign.x, sign.z]).toEqual([112.15, 723.59]);
    const ramps = [...sidewalkLayout(eastside).values()].flatMap(({ ramps }) => ramps);
    // No ramp within 1 m of the pole.
    const ring = [[0, 0], ...Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)])];
    expect(ramps.filter(r => ring.some(([dx, dz]) => rampAt(r, sign.x + dx, sign.z + dz))).map(r => r.id)).toEqual([]);
  }, 60000);

  it("keeps parked cars off the marked crossings", () => {
    const onCrossing = (data) => {
      const cars = parkedCars(data, createLevelEnv(data).sampleGround);
      return data.crossings.filter(({ points }) => points.some(([x, z]) => x > ZONE_6_BAND.west && z > ZONE_6_BAND.north && z < ZONE_6_BAND.south))
        .flatMap(({ id, points }) => cars.filter((c) => points.slice(1).some((b, i) =>
          distanceToSegment(c.x, c.z, ...points[i], ...b) < CAR_SIZE[c.kind].width / 2 + 1)).map(() => id));
    };
    expect(onCrossing(level)).toContain("w1384831587");
    expect(onCrossing(withEastsideZone6(level))).toEqual([]);
    // Each other car keeps its place, kind and color.
    const strip = ({ id, ...car }) => JSON.stringify(car);
    const before = parkedCars(level, createLevelEnv(level).sampleGround).map(strip);
    const patched = withEastsideZone6(level);
    const after = new Set(parkedCars(patched, createLevelEnv(patched).sampleGround).map(strip));
    expect(before.filter((car) => !after.has(car)).length).toBe(before.length - after.size);
    expect(before.length - after.size).toBeGreaterThan(0);
    expect(before.length - after.size).toBeLessThan(6);
  });

  it("names a mapped way for each feature of a neighbor", () => {
    const ways = new Set(level.strips.map(({ id }) => id));
    for (const { ids } of ZONE_6_OWNERSHIP.neighbors) for (const id of ids) expect(ways.has(id), id).toBe(true);
  });
});
