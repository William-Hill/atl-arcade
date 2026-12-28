import { describe, expect, it } from "vitest";
import { compareTracks, crossesBack, missingArt, selectBranches } from "./route-proof.mjs";

const track = (...values) => values.map((z, i) => ({ tick: i * 5, position: [1, 2, z] }));

describe("deployed Eastside evidence (#477)", () => {
  it("detects a single missing file even if a different file repeats", () => {
    const expected = missingArt([], false);
    expect(expected).toHaveLength(38);
    const paths = expected.map(name => "/assets/" + name + "-C0jfHt-_.glb");
    expect(missingArt(paths, false)).toEqual([]);
    paths[0] = paths[1];
    expect(missingArt(paths, false)).toEqual([expected[0]]);
    expect(missingArt([], true)).toHaveLength(30);
  });
  it("only counts a turn after crossing the boundary and returning", () => {
    expect(crossesBack(track(-285, -275, -290), -275)).toBe(false);
    expect(crossesBack(track(-285, -270, -273), -275)).toBe(false);
    expect(crossesBack(track(-285, -270, -290), -275)).toBe(true);
    expect(crossesBack(track(-270, -280, -270), -275)).toBe(true);
  });
  it("measures fallback divergence on every axis and requires identical tick coverage", () => {
    const loaded = track(1, 2, 3);
    const blocked = track(1, 2, 3);
    blocked[1].position[1] += 0.02;
    expect(compareTracks(loaded, blocked)).toBeCloseTo(0.02);
    expect(() => compareTracks(loaded, blocked.slice(1))).toThrow();
    blocked[1].tick++;
    expect(() => compareTracks(loaded, blocked)).toThrow();
    expect(() => compareTracks([], [])).toThrow();
  });
  it("rejects wrong-rider, incomplete, duplicate and empty plan selections", () => {
    const data = { skater: "nia", plans: Array.from({ length: 79 }, (_, i) => ({
      name: "route-" + i, group: i < 11 ? "turn" : "side", boundary: i < 11 ? 1 : null,
    })) };
    expect(selectBranches(data, "nia", /^route-1$/)).toHaveLength(1);
    expect(() => selectBranches(data, "marcus")).toThrow();
    expect(() => selectBranches(data, "nia", /missing/)).toThrow();
    data.plans[78].name = "route-77";
    expect(() => selectBranches(data, "nia")).toThrow();
    data.plans.pop();
    expect(() => selectBranches(data, "nia")).toThrow();
  });
});
