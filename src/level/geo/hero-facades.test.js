import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildingKit } from "./facade-kit.js";
import { parseFacadeRules, withFacadeRules } from "./facade-rules.js";
import { claimedIds, claimLandmarkModels } from "./landmarks.js";
import { RATHBUN_BUILDING } from "./dobbs-route.js";
import { ZONE7_BUILDINGS } from "./zone7.js";
import { chooseStyle } from "./styles.js";
import { ZONE5_REPLACEMENTS } from "../../render/eastside-zone-5.js";
import { ZONE6_REPLACEMENTS } from "../../render/eastside-zone-6.js";
import { ZONE7_REPLACEMENTS } from "../../render/zone7-view.js";

const read = (file) => JSON.parse(readFileSync(new URL("../../../levels/beltline-eastside/" + file, import.meta.url), "utf8"));
const level = read("level.json");
const hero = read("facade-rules.hero.json");
const id = "w208127207";
const hotel = level.buildings.find((b) => b.id === id);
const entry = hero.overrides[id];
const labelled = { ...hotel, facadeLabel: { style: "church" } };
const building = (b, file) => withFacadeRules({ buildings: [b] }, file).buildings[0];
const rules = [{ style: "garage" }];

it("orders individual style, separate label, first rule and fallback while inheriting unedited fields", () => {
  expect(chooseStyle(building(labelled, { rules, overrides: { [id]: { ...entry, style: "brick-loft" } } }))).toBe("brick-loft");
  expect(chooseStyle(building(labelled, { rules, ...hero }))).toBe("church");
  expect(chooseStyle(building(hotel, { rules, ...hero }))).toBe("garage");
  expect(chooseStyle(building(hotel, hero))).toBe(chooseStyle(hotel));
  expect(chooseStyle(building({ ...hotel, facadeLabel: { style: "invalid" } }, { rules }))).toBe("garage");
  expect(withFacadeRules(level, { overrides: {} })).toBe(level);
});

it("keeps rule roof and pitch when the entry only supplies trim", () => {
  const trimmed = building(hotel, { ...hero, rules: [{ style: "garage", roof: "gable", pitch: 28 }] });
  expect(trimmed.facadeRule).toMatchObject({ style: "garage", source: "rule", roof: "gable", pitch: 28, cornice: "light" });
  expect(trimmed.facadeRule).not.toHaveProperty("photos");
});

it("keeps the opt-in file limited to credited trim and leaves the default file empty", () => {
  expect(withFacadeRules(level, read("facade-rules.json"))).toBe(level);
  for (const value of Object.values(hero.overrides)) {
    expect(Object.keys(value).sort()).toEqual(["cornice", "note", "photos"]);
    expect(value.photos.length).toBeGreaterThan(0);
  }
});

it("requires a sourced per-building cornice and excludes generic or unsupported fields", () => {
  const parse = (patch) => parseFacadeRules({ overrides: { [id]: { ...entry, ...patch } } });
  for (const photos of [undefined, [], [{}], [{ ...entry.photos[0], author: "" }], [{ ...entry.photos[0], license: "" }],
    [{ ...entry.photos[0], url: "https://example.org/photo" }]]) {
    expect(() => parse({ photos })).toThrow(/photo sources/);
  }
  expect(() => parse({ cornice: "custom" })).toThrow(/cornice/);
  expect(() => parse({ style: "" })).toThrow(/no known style/);
  expect(() => parse({ material: "brick" })).toThrow(/unknown key/);
  expect(() => parseFacadeRules({ rules: [{ ...entry, style: "church" }] })).toThrow(/unknown key/);
});

it("matches the credited hotel to the City address point and OSM footprint", () => {
  const records = JSON.parse(readFileSync(new URL("../../../data/buildings/beltline-eastside.json", import.meta.url), "utf8"));
  const record = records.buildings[hotel.id];
  expect(record.osmId).toBe(hotel.id);
  expect(record.address).toMatchObject({
    source: "city", value: "789 PONCE DE LEON AVE NE", ref: expect.stringMatching(/OBJECTID 351376$/),
  });
  expect(entry.note).toContain("351376");
});

it("checks every referenced footprint against the level and excludes claimed and replacement GLBs", () => {
  // Some PBR frontages cover the original wall without replacing its mesh.
  // See scripts/ponce-trial-geometry.mjs and scripts/zones/eastside-zone-1/geometry.mjs.
  const ponceFronts = ["w182531217", "w269992060", "w335271424", "w741961703", "w741961704", "w887718749", "w887718750", "w1139043884"];
  const excluded = new Set([
    ...claimedIds(level, claimLandmarkModels([])), ...ZONE5_REPLACEMENTS, ...ZONE6_REPLACEMENTS, ...ZONE7_REPLACEMENTS,
    ...ponceFronts, RATHBUN_BUILDING, ...Object.values(ZONE7_BUILDINGS),
  ]);
  const updated = withFacadeRules(level, hero);
  const changed = updated.buildings.filter((b, index) => b !== level.buildings[index]);
  expect(changed.map((b) => b.id).sort()).toEqual(Object.keys(hero.overrides).sort());
  for (const b of changed) expect(excluded.has(b.id)).toBe(false);
});

it("tints only the existing trim with unchanged geometry, footprint and triangle count", () => {
  function kit(b) {
    const mesh = { positions: [], indices: [], colors: [], facade: [] };
    const depth = { positions: [], indices: [], colors: [], facade: [] };
    expect(buildingKit(mesh, b, undefined, depth).cornice).toBe(1);
    return { ...mesh, depth };
  }
  const tinted = building(hotel, hero);
  expect(tinted.outer).toBe(hotel.outer);
  const before = kit(hotel);
  const after = kit(tinted);
  expect(after.colors).not.toEqual(before.colors);
  expect({ ...after, colors: before.colors }).toEqual(before);
});
