// #14 (M1-04): the skate object file is the output of the placement rules,
// and the objects meet the acceptance criteria of the issue.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOCKS, OUT, baseLevel, build, mappedFeatures } from "./place-skate-objects.mjs";
import { loadLevel } from "../src/level/levels.js";
import { PLACEMENT, RULES, blockLine } from "../src/level/skate-placement.js";

const FILE = readFileSync(OUT, "utf8");
const DATA = JSON.parse(FILE);
const PONCE = DATA.blocks.find((b) => b.id === "ponce");

describe("scripts/place-skate-objects.mjs", () => {
  it("gives the committed file: no position has a manual edit", () => {
    expect(`${JSON.stringify(build(), null, 2)}\n`).toBe(FILE);
  }, 60000);

  it("places on the level that the game loads", async () => {
    const loaded = await loadLevel("beltline-eastside");
    const base = baseLevel();
    for (const key of ["terrain", "strips", "areas", "crossings", "buildings", "skatepark"]) expect(JSON.stringify(base[key]), key).toBe(JSON.stringify(loaded[key]));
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
