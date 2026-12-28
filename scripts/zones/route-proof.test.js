import { describe, expect, it } from "vitest";
import { checkColdRide, landmarksReady, compareTracks, crossesBack, missingArt, proofTrack, selectBranches } from "./route-proof.mjs";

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
  it("rejects a cold finish with unrequested art or a recovered fall", () => {
    const files = missingArt([], false).map(name => ({ path: "/assets/" + name + "-12345678.glb" }));
    const counters = { bonks: 0, falls: 0, respawns: 0 };
    const state = { loaded: true, failed: 0, glb: { models: 8 } };
    const ponce = { legacy: "ready", north: "ready", ponce: "ready" };
    checkColdRide(files, counters, state, ponce);
    for (const bad of [null, { ...ponce, legacy: "loading" }, { ...ponce, north: "failed" }, { ...ponce, ponce: "idle" }]) {
      expect(() => checkColdRide(files, counters, state, bad)).toThrow(/Incomplete Ponce/);
    }
    expect(() => checkColdRide(files.slice(1), counters, state, ponce)).toThrow(/Missing route art/);
    expect(() => checkColdRide(files, { ...counters, falls: 1 }, state, ponce)).toThrow(/falls/);
  });
  it("requires all landmarks even when location loads are deliberately blocked", () => {
    const state = { loaded: true, failed: 0, glb: { models: 8 } };
    expect(landmarksReady(state)).toBe(true);
    for (const bad of [null, { ...state, failed: 1 }, { ...state, loaded: false }, { ...state, glb: { models: 7 } }]) {
      expect(landmarksReady(bad)).toBe(false);
    }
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
  it("rejects missing axes and invalid positions even when both tracks agree", () => {
    for (const position of [[], [1, 2], [1, NaN, 3], [1, null, 3]]) {
      const samples = track(1, 2);
      samples[1].position = position;
      expect(() => compareTracks(samples, samples)).toThrow();
    }
  });
  it("keeps the initial counters and terminal ground without inventing a camera frame", () => {
    const samples = track(1, 2, 3);
    samples[0].bonks = 0;
    Object.assign(samples[1], { bonks: 1, groundId: "before" });
    samples[2].camera = [1, 2, 3];
    const end = { position: [1, 2, 4], bonks: 1, groundId: "after" };
    const result = proofTrack(samples, 9, end);
    expect(result.map(s => s.tick)).toEqual([0, 5, 9]);
    expect(result.at(-1).bonks - result[0].bonks).toBe(1);
    expect(result.at(-1)).toMatchObject({ groundId: "after", camera: null });
    expect(proofTrack(samples, 10, end).at(-1).camera).toEqual(samples[2].camera);
    expect(() => proofTrack(samples.slice(1), 9, end)).toThrow();
    expect(() => proofTrack(samples, 16, end)).toThrow();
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
