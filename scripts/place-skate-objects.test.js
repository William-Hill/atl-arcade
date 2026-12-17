// #14 (M1-04): the skate object file is the output of the placement rules,
// and the objects meet the acceptance criteria of the issue.

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { BEDS_OUT, BLOCKS, OUT, SAMPLE_OUT, baseLevel, build, faults, mappedFeatures, meshOutline, plantingBeds } from "./place-skate-objects.mjs";
import { REACH_PROPS, createLevelEnv } from "../src/level/ground.js";
import { BODY_REACH_PAD } from "../src/sim/skate/constants.js";
import * as props from "../src/level/geo/props.js";
import { pointInRings } from "../src/level/geo/geo-ground.js";
import { loadLevel } from "../src/level/levels.js";
import { claimedProps } from "../src/level/skate-objects.js";
import { PLACEMENT, RULES, blockLine, circleTouchesRect, footprintRect, lanesOf, ringTouchesRect } from "../src/level/skate-placement.js";

const FILE = readFileSync(OUT, "utf8");
const DATA = JSON.parse(FILE);
const PONCE = DATA.blocks.find((b) => b.id === "ponce");
const BEDS_FILE = readFileSync(BEDS_OUT, "utf8");
const BEDS = JSON.parse(BEDS_FILE);
const MANIFEST = JSON.parse(readFileSync(new URL("../assets/skate-features/features.json", import.meta.url), "utf8"));

describe("scripts/place-skate-objects.mjs", () => {
  it("gives the committed files: no position and no bed ring has a manual edit", () => {
    const beds = plantingBeds();
    expect(`${JSON.stringify(beds)}\n`).toBe(BEDS_FILE);
    expect(`${JSON.stringify(build(beds), null, 2)}\n`).toBe(FILE);
  }, 60000);

  it("places on the level that the game loads", async () => {
    const loaded = await loadLevel("beltline-eastside");
    const base = baseLevel();
    for (const key of ["terrain", "strips", "areas", "crossings", "buildings", "skatepark"]) expect(JSON.stringify(base[key]), key).toBe(JSON.stringify(loaded[key]));
  }, 60000);

  it("solves the sample against its own props and leaves a live load unchanged", async () => {
    const live = await loadLevel("beltline-eastside");
    const before = JSON.stringify([live.buildings, live.skateObjects]);
    const planned = baseLevel({ sample: true });
    // Check what actually reaches the prop solver even if the eight final
    // object positions are identical between variants.
    const solve = vi.spyOn(props, "levelProps");
    let generated;
    try {
      generated = build(BEDS, { sample: true });
      expect(solve.mock.calls[0][0].buildings).toEqual(planned.buildings);
    } finally {
      solve.mockRestore();
    }
    expect(faults(generated, BEDS)).toEqual([]);
    expect(`${JSON.stringify(generated, null, 2)}\n`).toBe(readFileSync(SAMPLE_OUT, "utf8"));
    try {
      vi.stubGlobal("location", { search: "?facaderules=sample" });
      // The solves can give identical coordinates. Check which JSON module
      // the game requests, supplying the fresh sample without mutating it.
      const loadSample = vi.fn(() => ({ default: generated }));
      vi.doMock("../levels/beltline-eastside/skate-objects.sample.json", loadSample);
      const sample = await loadLevel("beltline-eastside");
      expect(loadSample).toHaveBeenCalledOnce();
      expect(sample.buildings).toEqual(planned.buildings);
      expect(sample.buildings.find(b => b.id === "w1139043886").facadeRule.ref).toBe("w1139043886");
      expect(sample.skateObjects.placements.map(p => [p.id, p.position, p.yaw])).toEqual(
        generated.blocks.flatMap(b => b.objects.map(o => [o.id, o.position, o.yaw])),
      );
    } finally {
      vi.doUnmock("../levels/beltline-eastside/skate-objects.sample.json");
      vi.unstubAllGlobals();
    }
    expect(JSON.stringify([live.buildings, live.skateObjects])).toBe(before);
    const again = await loadLevel("beltline-eastside");
    expect(JSON.stringify([again.buildings, again.skateObjects])).toBe(before);
  }, 60000);

  it("has 6 or more grindable objects and 1 or more ramps on the first Ponce block", () => {
    expect(BLOCKS[0]).toMatchObject({ id: "ponce", meters: 175 });
    expect(PONCE.objects.filter((o) => o.kind === "rail" || o.kind === "ledge").length).toBeGreaterThanOrEqual(6);
    expect(PONCE.objects.filter((o) => o.kind === "ramp").length).toBeGreaterThanOrEqual(1);
    for (const o of PONCE.objects) {
      expect(o.station, o.id).toBeGreaterThan(0);
      expect(o.station, o.id).toBeLessThan(175);
      expect(o.offset, o.id).toBeLessThanOrEqual(DATA.constants.reach);
    }
  });

  it("ties each object to a real mapped feature that its rule accepts", () => {
    const level = baseLevel();
    const block = { ...BLOCKS[0], ...blockLine(level, BLOCKS[0]) };
    const features = new Map(mappedFeatures(level).map((f) => [f.id, f]));
    const raw = [...JSON.parse(readFileSync(new URL("../levels/beltline-eastside/raw/overpass.json", import.meta.url), "utf8")).elements, ...JSON.parse(readFileSync(new URL("../levels/beltline-eastside/raw/street-furniture.json", import.meta.url), "utf8")).elements];
    const ids = new Set(raw.map((e) => `${e.type[0]}${e.id}`));
    for (const o of PONCE.objects) {
      expect(o.feature, o.id).toMatch(/^[nw]\d+$/);
      expect(ids.has(o.feature), `${o.feature} is in the raw OpenStreetMap files`).toBe(true);
      const rule = RULES.find((r) => r.id === o.rule);
      expect(rule.match(features.get(o.feature), block, PLACEMENT), `${o.rule} accepts ${o.feature}`).toBe(true);
      expect(rule.kind).toBe(o.kind);
      expect(o.id.startsWith(`${o.rule}:${o.feature}`)).toBe(true);
    }
    expect(new Set(PONCE.objects.map((o) => o.id)).size).toBe(PONCE.objects.length);
  });

  it("lists each accepted feature with no clear position, with the reasons", () => {
    for (const s of PONCE.skipped) {
      expect(RULES.some((r) => r.id === s.rule)).toBe(true);
      expect(Object.keys(s.reasons).length).toBeGreaterThan(0);
    }
  });
});

// #518: the planting beds of the trail art, the minimum counts, and the props.
describe("the planting beds and the checks of --check", () => {
  it("has the beds of the trail art as rings, by the trail of the first block", () => {
    expect(BEDS.beds.length).toBeGreaterThanOrEqual(15);
    for (const b of BEDS.beds) {
      expect(b.id).toMatch(/^ponce-trail:(trail|signal|south|court):\d+$/);
      expect(b.kind).toBe("planting bed");
      expect(b.ring.length).toBeGreaterThanOrEqual(3);
    }
    // The bed where walk-curb:w1118174884 stood before (#518), and the island of the access loop.
    expect(BEDS.beds.some((b) => pointInRings(-94.62, -834.76, [b.ring]))).toBe(true);
    expect(BEDS.beds.some((b) => pointInRings(-85, -816, [b.ring]))).toBe(true);
  });

  it("makes the outline of a mesh with a T joint", () => {
    // A unit square of 3 triangles: the point [0.5, 0] is on the edge of the first triangle.
    const mesh = { positions: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0.5, 0, 0], indices: [0, 2, 3, 0, 4, 2, 4, 1, 2] };
    const ring = meshOutline(mesh);
    expect(ring).toHaveLength(4);
    for (const corner of [[0, 0], [1, 0], [1, 1], [0, 1]]) expect(ring).toContainEqual(corner);
  });

  it("has no object and no lane in a planting bed", () => {
    expect(faults(DATA, BEDS)).toEqual([]);
    for (const o of PONCE.objects) {
      const model = MANIFEST.features[o.model];
      for (const b of BEDS.beds) {
        expect(ringTouchesRect(b.ring, footprintRect(model, o), PLACEMENT.bedMargin), `${o.id} and ${b.id}`).toBe(false);
        for (const lane of lanesOf(model, o)) expect(ringTouchesRect(b.ring, lane), `a lane of ${o.id} and ${b.id}`).toBe(false);
      }
    }
  });

  it("reports a block under its minimum counts and an object in a bed", () => {
    expect(BLOCKS[0].least).toEqual({ grindable: 6, ramp: 1 });
    expect(PONCE.least).toEqual(BLOCKS[0].least);
    const grindable = PONCE.objects.filter((o) => o.kind !== "ramp");
    const few = { blocks: [{ ...PONCE, objects: grindable.slice(0, 5) }] };
    expect(faults(few, BEDS)).toEqual(["block ponce has 5 grindable objects; the minimum is 6", "block ponce has 0 ramps; the minimum is 1"]);
    // The position of walk-curb:w1118174884 on `main` before #518.
    const curb = { ...grindable[0], id: "walk-curb:w1118174884", model: "ledge_concrete_3m", position: [-94.62, 13.02, -834.76], yaw: 1.7688 };
    const inBed = faults({ blocks: [{ ...PONCE, objects: [...PONCE.objects, curb] }] }, BEDS);
    expect(inBed).toHaveLength(1);
    expect(inBed[0]).toMatch(/^walk-curb:w1118174884 stands in the planting bed ponce-trail:trail:\d+$/);
  });

  it("has no prop collider in a lane, and a gap for the skater between each object and each prop", () => {
    const level = baseLevel();
    const claimed = new Set(PONCE.objects.filter((o) => o.feature.startsWith("n")).map((o) => o.feature));
    const env = createLevelEnv(level, { placed: claimedProps(props.levelProps(level), claimed), reach: false });
    const circles = props.propObstacles(env.props.filter((p) => !p.roof));
    expect(circles.length).toBeGreaterThan(100);
    for (const o of PONCE.objects) {
      const model = MANIFEST.features[o.model];
      const body = footprintRect(model, o);
      expect(circles.some((c) => circleTouchesRect(body, c, PLACEMENT.propGap)), `${o.id} is near a prop`).toBe(false);
      // A tree or a lamp is wider by the reach pad of the skater in the game.
      for (const lane of lanesOf(model, o)) expect(circles.some((c) => circleTouchesRect(lane, c, REACH_PROPS.has(c.id) ? BODY_REACH_PAD : 0)), `a lane of ${o.id} has a prop`).toBe(false);
    }
  }, 60000);

  it("uses 5 or more mapped features, and the park way has less than half of the grindable objects", () => {
    const grindable = PONCE.objects.filter((o) => o.kind !== "ramp");
    expect(new Set(grindable.map((o) => o.feature)).size).toBeGreaterThanOrEqual(5);
    expect(grindable.filter((o) => o.feature === "w187954728").length).toBeLessThan(grindable.length / 2);
  });

  it("keeps the triangle cost of the objects on the phone tier under 5,000", () => {
    // The phone and low tiers draw the last LOD of each model (`low` in src/render/skatepark-view.js).
    const cost = (objects, low) => objects.reduce((sum, o) => sum + Object.values(MANIFEST.features[o.model].lods).at(low ? -1 : 0).triangles, 0);
    const planters = PONCE.objects.filter((o) => o.model === "ledge_planter");
    expect(planters).toHaveLength(3);
    expect(cost(planters, false)).toBe(11868);
    expect(cost(planters, true)).toBe(4605);
    expect(cost(PONCE.objects, false)).toBe(12140);
    expect(cost(PONCE.objects, true)).toBe(4877);
    expect(cost(PONCE.objects, true)).toBeLessThan(5000);
  });
});
