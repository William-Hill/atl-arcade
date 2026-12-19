import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lineDistance, pathsUnder, supportsOnPaths, SUPPORT_MARGIN } from "./bridge-clearance.js";
import { clearance, GROUPS } from "../../../scripts/assets/bridge-clearance.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const level = read("levels/beltline-eastside/level.json");
const build = read("assets/landmarks/landmarks-build.json");
const stored = read("assets/landmarks/bridge-clearance.json");
const replay = read("reports/eastside-baseline/replay.json");

describe("the distance to a line", () => {
  it("is to the nearest segment or end", () => {
    const line = [[0, 0], [10, 0], [10, 10]];
    expect(lineDistance(line, 5, 3)).toBeCloseTo(3);
    expect(lineDistance(line, 13, 5)).toBeCloseTo(3);
    expect(lineDistance(line, -3, -4)).toBeCloseTo(5);
  });
});

describe("the paths under a bridge group", () => {
  const strip = (id, width, points, more = {}) => ({ id, kind: "path", width, points, ...more });
  const small = {
    strips: [
      strip("deck", 14, [[0, 0], [100, 0]], { kind: "street", highway: "trunk" }),
      strip("under", 4, [[50, -200], [50, -60], [50, -20], [50, 20], [50, 60], [50, 200]], { kind: "trail", name: "Trail" }),
      strip("far", 3, [[0, 300], [100, 300]]),
    ],
  };

  it("has the paths near the decks, and not the decks", () => {
    const paths = pathsUnder(small, ["deck"]);
    expect(paths.map((p) => p.id)).toEqual(["under"]);
    expect(paths[0]).toMatchObject({ kind: "trail", name: "Trail", halfWidth: 2 });
  });

  it("keeps the points near the decks and one point more at each end", () => {
    expect(pathsUnder(small, ["deck"])[0].points).toEqual([[50, -60], [50, -20], [50, 20], [50, 60]]);
  });

  it("finds a support on a path and a support too near its edge", () => {
    const paths = pathsUnder(small, ["deck"]);
    const on = { x: 50.2, z: 3, radius: 0.5 };
    const near = { x: 53, z: 3, radius: 0.5 }; // 0.5 m of clear distance
    const off = { x: 53.2, z: 3, radius: 0.5 }; // 0.7 m of clear distance
    const found = supportsOnPaths([on, near, off], paths);
    expect(found.map((f) => f.support)).toEqual([on, near]);
    expect(found[1]).toMatchObject({ path: "under", distance: 3, clear: 0.5 });
  });
});

describe("the supports of the Freedom Parkway model (#724)", () => {
  const key = "bridge-freedom-parkway";
  const paths = pathsUnder(level, GROUPS[key]);
  const supports = build[key].supports;
  const trail = paths.find((p) => p.id === "w83291377");

  it("has the Eastside Trail in the paths under the decks", () => {
    expect(trail).toMatchObject({ kind: "trail", name: "Atlanta Beltline Eastside Trail", halfWidth: 2.15 });
  });

  it("has a stored clearance file that agrees with the level", () => {
    expect(stored).toEqual(JSON.parse(JSON.stringify(clearance(level))));
  });

  it("was built with the columns of each level of detail", () => {
    expect(supports.lod0.length).toBeGreaterThanOrEqual(20);
    expect(supports.lod1.length).toBeGreaterThanOrEqual(18);
  });

  it.each(["lod0", "lod1"])("has no column of %s on a path or nearer than the margin to its edge", (lod) => {
    expect(supportsOnPaths(supports[lod], paths)).toEqual([]);
  });

  it("has no column in the ride corridor of the trail line of the continuity rides", () => {
    // The line of reports/eastside-baseline/replay.json, which the ray sweep
    // and the full-route rides follow. The old model had a column 0.14 m from it.
    const line = [{ id: "ride-line", halfWidth: 2.15, points: replay.trail }];
    for (const lod of ["lod0", "lod1"]) expect(supportsOnPaths(supports[lod], line)).toEqual([]);
  });

  it("finds the 3 bents of the old model that were on the trail", () => {
    // The columns of the model of 2026-11-05 (LOD0), from the same builder rule.
    const old = [
      { x: 336.58, z: 8.06, radius: 0.5 },
      { x: 335.73, z: 42.8, radius: 0.5 },
      { x: 335.23, z: 56.55, radius: 0.5 },
      { x: 334.81, z: 55.65, radius: 0.5 },
    ];
    const found = supportsOnPaths(old, [trail]);
    expect(found).toHaveLength(4);
    expect(found.every((f) => f.clear < 0)).toBe(true);
    expect(SUPPORT_MARGIN).toBe(0.6);
  });
});
