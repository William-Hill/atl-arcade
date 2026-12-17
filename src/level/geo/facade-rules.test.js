import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { facadeRuleFor, parseFacadeRules, ruleMatches, withFacadeRules } from "./facade-rules.js";
import { STYLES, chooseStyle, roofForm, roofPitch, withStyleDistricts } from "./styles.js";
import { withHistoricDistricts } from "./historic-districts.js";
import { buildingKit, hasGableRoof, KIT } from "./facade-kit.js";
import { buildGeoMeshes } from "./geo-mesh.js";
import { allRoofProps, roofProps } from "./props.js";

const DIR = resolve(import.meta.dirname, "../../../levels/beltline-eastside");
const read = (f) => JSON.parse(readFileSync(resolve(DIR, f), "utf8"));
const LOADED = withStyleDistricts(withHistoricDistricts(read("level.json"), read("historic-districts.json")));
const SQUARE = (s) => [[0, 0], [s, 0], [s, s], [0, s]];
const bld = (o) => ({ id: "w1", height: 10, outer: SQUARE(12), ...o });
const style = (id) => STYLES.find((s) => s.id === id);

describe("facade rules: the match", () => {
  const rule = (match) => parseFacadeRules({ rules: [{ match, style: "garage" }] }).rules[0].match;

  it("matches the type, with no type as yes and * as any", () => {
    expect(ruleMatches(rule({ type: "house" }), bld({ type: "house" }))).toBe(true);
    expect(ruleMatches(rule({ type: ["office", "retail"] }), bld({ type: "retail" }))).toBe(true);
    expect(ruleMatches(rule({ type: "house" }), bld({ type: "detached" }))).toBe(false);
    expect(ruleMatches(rule({ type: "yes" }), bld({}))).toBe(true);
    expect(ruleMatches(rule({ type: "*" }), bld({ type: "anything" }))).toBe(true);
    expect(ruleMatches(rule({}), bld({ type: "anything" }))).toBe(true);
  });

  it("takes min <= height < max, with null as open", () => {
    const r = rule({ height: [10, 20] });
    expect(ruleMatches(r, bld({ height: 9.99 }))).toBe(false);
    expect(ruleMatches(r, bld({ height: 10 }))).toBe(true);
    expect(ruleMatches(r, bld({ height: 19.99 }))).toBe(true);
    expect(ruleMatches(r, bld({ height: 20 }))).toBe(false);
    expect(ruleMatches(rule({ height: [null, 6] }), bld({ height: 0.5 }))).toBe(true);
    expect(ruleMatches(rule({ height: [40, null] }), bld({ height: 400 }))).toBe(true);
    expect(ruleMatches(rule({ height: [40, null] }), bld({ height: undefined }))).toBe(false);
  });

  it("matches the use by key, by key=value, and none", () => {
    const shop = bld({ use: { key: "shop", value: "bakery", name: "B" } });
    const cafe = bld({ use: { key: "amenity", value: "cafe" } });
    expect(ruleMatches(rule({ use: "shop" }), shop)).toBe(true);
    expect(ruleMatches(rule({ use: "shop=bakery" }), shop)).toBe(true);
    expect(ruleMatches(rule({ use: "shop=gift" }), shop)).toBe(false);
    expect(ruleMatches(rule({ use: ["shop", "amenity=cafe"] }), cafe)).toBe(true);
    expect(ruleMatches(rule({ use: "none" }), bld({}))).toBe(true);
    expect(ruleMatches(rule({ use: "none" }), cafe)).toBe(false);
  });

  it("needs every key of the match to fit", () => {
    const r = rule({ type: "apartments", height: [40, null], use: "none" });
    expect(ruleMatches(r, bld({ type: "apartments", height: 58 }))).toBe(true);
    expect(ruleMatches(r, bld({ type: "apartments", height: 30 }))).toBe(false);
    expect(ruleMatches(r, bld({ type: "office", height: 58 }))).toBe(false);
    expect(ruleMatches(r, bld({ type: "apartments", height: 58, use: { key: "shop", value: "x" } }))).toBe(false);
  });
});

describe("facade rules: the order", () => {
  const file = {
    rules: [
      { id: "first", match: { type: "apartments" }, style: "glass-office" },
      { id: "second", match: { height: [0, null] }, style: "brick-loft", roof: "gable", pitch: 40 },
    ],
    overrides: { w9: { style: "church", note: "a test" } },
  };
  const parsed = parseFacadeRules(file);

  it("takes the first rule that matches", () => {
    expect(facadeRuleFor(bld({ type: "apartments" }), parsed)).toEqual({ style: "glass-office", source: "rule", ref: "first" });
    expect(facadeRuleFor(bld({ type: "house" }), parsed)).toEqual({ style: "brick-loft", roof: "gable", pitch: 40, source: "rule", ref: "second" });
  });

  it("puts the override by id before every rule", () => {
    expect(facadeRuleFor(bld({ id: "w9", type: "apartments" }), parsed)).toEqual({ style: "church", source: "override", ref: "w9" });
  });

  it("gives null (the default) with no match and no override", () => {
    expect(facadeRuleFor(bld({ height: -1 }), parsed)).toBeNull();
    expect(facadeRuleFor(bld({}), parseFacadeRules({ rules: [], overrides: {} }))).toBeNull();
    expect(facadeRuleFor(bld({}), null)).toBeNull();
  });

  it("names a rule with no id by its place", () => {
    expect(parseFacadeRules({ rules: [{ style: "garage" }] }).rules[0].id).toBe("rule-0");
  });
});

describe("facade rules: the file check", () => {
  const bad = (file) => () => parseFacadeRules(file);
  it("rejects an unknown style, roof, pitch, key, height, or use", () => {
    expect(bad({ rules: [{ style: "castle" }] })).toThrow(/no known style/);
    expect(bad({ rules: [{ style: "garage", roof: "dome" }] })).toThrow(/roof/);
    expect(bad({ rules: [{ style: "garage", pitch: 80 }] })).toThrow(/pitch/);
    expect(bad({ rules: [{ style: "garage", shopfront: true }] })).toThrow(/unknown key "shopfront"/);
    expect(bad({ rules: [{ style: "garage", match: { colour: "red" } }] })).toThrow(/unknown key "colour"/);
    expect(bad({ rules: [{ style: "garage", match: { height: [20, 10] } }] })).toThrow(/height/);
    expect(bad({ rules: [{ style: "garage", match: { height: 10 } }] })).toThrow(/height/);
    expect(bad({ rules: [{ style: "garage", match: { use: "craft" } }] })).toThrow(/use/);
    expect(bad({ rules: [{ style: "garage", match: { type: [] } }] })).toThrow(/type/);
    expect(bad({ rules: {} })).toThrow(/list/);
    expect(bad({ overrides: [] })).toThrow(/overrides/);
    expect(bad({ overrides: { w1: { style: "garage", match: {} } } })).toThrow(/unknown key "match"/);
    expect(bad({ rule: [] })).toThrow(/unknown key "rule"/);
  });

  it("reads a missing file as the empty rule file", () => {
    const p = parseFacadeRules(null);
    expect(p.rules).toEqual([]);
    expect(p.overrides.size).toBe(0);
  });

  it("checks the level rule file and the sample", () => {
    expect(() => parseFacadeRules(read("facade-rules.json"))).not.toThrow();
    expect(() => parseFacadeRules(read("facade-rules.sample.json"))).not.toThrow();
  });
});

describe("facade rules: the level", () => {
  it("leaves the level as it is with the empty rule file (the default)", () => {
    const empty = read("facade-rules.json");
    expect(empty.rules).toEqual([]);
    expect(empty.overrides).toEqual({});
    expect(withFacadeRules(LOADED, empty)).toBe(LOADED);
    expect(withFacadeRules(LOADED, null)).toBe(LOADED);
  });

  it("rejects unknown override IDs even with no buildings or a catch-all rule", () => {
    const file = { rules: [{ style: "garage" }], overrides: { w113904388: { style: "church" } } };
    for (const level of [LOADED, { buildings: [] }]) {
      expect(() => withFacadeRules(level, file)).toThrow(/override "w113904388".*building/);
    }
  });

  it("matches exact pieces before the OSM ID, then general rules", () => {
    const buildings = ["r123-0", "r123-1", "w2"].map(id => bld({ id }));
    const overrides = { r123: { style: "church" }, "r123-0": { style: "garage" } };
    const ruled = withFacadeRules({ buildings }, { overrides, rules: [{ id: "fallback", style: "storefront" }] });
    expect(ruled.buildings.map(b => b.facadeRule.ref)).toEqual(["r123-0", "r123", "fallback"]);
    expect(() => withFacadeRules({ buildings }, { overrides: { "r123-2": overrides.r123 } })).toThrow(/r123-2/);
  });

  it("changes only the buildings that the sample picks, and keeps the input level", () => {
    const sample = read("facade-rules.sample.json");
    const ruled = withFacadeRules(LOADED, sample);
    const parsed = parseFacadeRules(sample);
    let picked = 0;
    for (let i = 0; i < LOADED.buildings.length; i += 1) {
      const before = LOADED.buildings[i];
      const after = ruled.buildings[i];
      const hit = facadeRuleFor(before, parsed);
      expect(before.facadeRule).toBeUndefined();
      if (!hit) {
        expect(after).toBe(before);
        continue;
      }
      picked += 1;
      expect(chooseStyle(after)).toBe(hit.style);
      expect(chooseStyle(after, ruled)).toBe(hit.style);
    }
    expect(picked).toBeGreaterThan(100);
    const by = (id) => ruled.buildings.find((b) => b.id === id);
    // Overline Residences: the override wins over the tall-apartments rule.
    expect(by("w1139043886").facadeRule).toMatchObject({ style: "stucco-apartment", source: "override" });
    expect(by("w269992060").facadeRule).toMatchObject({ style: "glass-office", source: "rule", ref: "tall-apartments-glass" });
    expect(by("w496236697").facadeRule).toMatchObject({ style: "brick-loft", ref: "restaurants-brick" });
  });

  it("gives the rule style before the name, type, parcel, and district rules", () => {
    const pcm = LOADED.buildings.find((b) => b.name === "Ponce City Market");
    expect(chooseStyle(pcm)).toBe("brick-warehouse");
    const ruled = withFacadeRules(LOADED, { overrides: { [pcm.id]: { style: "glass-office" } } });
    expect(chooseStyle(ruled.buildings.find((b) => b.id === pcm.id))).toBe("glass-office");
  });
});

describe("facade rules: the roof form and the pitch", () => {
  it("puts the rule roof before the OSM roof shape and the style", () => {
    expect(roofForm({ facadeRule: { style: "garage", roof: "gable" } }, style("garage"))).toBe("gable");
    expect(roofForm({ roofShape: "gabled", facadeRule: { style: "craftsman-house", roof: "flat" } }, style("craftsman-house"))).toBe("flat");
    expect(roofForm({ facadeRule: { style: "craftsman-house" } }, style("craftsman-house"))).toBe("gable");
  });

  it("gives the rule pitch in radians, else the fallback", () => {
    expect(roofPitch({ facadeRule: { style: "garage", pitch: 45 } }, 1)).toBeCloseTo(Math.PI / 4);
    expect(roofPitch({}, KIT.roof.pitch)).toBe(KIT.roof.pitch);
  });

  it("builds a steeper gable with a steeper rule pitch", () => {
    const top = (pitch) => {
      const b = bld({ id: "w5", height: 6, outer: SQUARE(8), ...(pitch ? { facadeRule: { style: "craftsman-house", pitch } } : { type: "detached" }) });
      const m = { positions: [], indices: [], colors: [], facade: [] };
      const counts = buildingKit(m, b);
      expect(counts.roof).toBe(1);
      let y = -Infinity;
      for (let i = 1; i < m.positions.length; i += 3) y = Math.max(y, m.positions[i]);
      return y;
    };
    // The ridge rise is half the span times tan(pitch): 4 m * tan(45) = 4 m.
    expect(top(45)).toBeCloseTo(6 + 4, 1);
    expect(top(null)).toBeCloseTo(6 + 4 * Math.tan(KIT.roof.pitch), 1);
  });

  // The roof props follow the roof form: a gable has no flat part for the
  // roof units and the water tower of the roof plan.
  describe("the roof props under a rule gable", () => {
    const loft = style("brick-loft");
    // 15 m by 40 m, 10 m high: in the gable span, and large enough for roof units.
    const outer = [[0, 0], [40, 0], [40, 15], [0, 15]];
    const flat = bld({ id: "w9", outer });
    const gable = { ...flat, facadeRule: { style: "brick-loft", roof: "gable", pitch: 30 } };
    const kit = (b) => buildingKit({ positions: [], indices: [], colors: [], facade: [] }, b);

    it("gives roof props to the flat roof and none to the gable", () => {
      expect(roofProps(flat, loft).length).toBeGreaterThan(0);
      expect(hasGableRoof(flat, loft)).toBe(false);
      expect(hasGableRoof(gable, loft)).toBe(true);
      expect(kit(gable).roof).toBe(1);
      expect(roofProps(gable, loft)).toEqual([]);
    });

    it("gives none to a gable from the OSM roof shape", () => {
      // The industrial shed has a low parapet (0.4 m) and roof rates, so a
      // gable shape of OSM gives it a gable (styles.js roofForm()).
      const shed = style("industrial-shed");
      const b = bld({ id: "w9", outer, roofShape: "gabled" });
      expect(roofProps({ ...b, roofShape: undefined }, shed).length).toBeGreaterThan(0);
      expect(roofProps(b, shed)).toEqual([]);
    });

    it("keeps the roof props when the kit cannot build the gable", () => {
      // Too high for a gable, and too wide for one: buildingKit() builds a flat roof.
      for (const b of [{ ...gable, height: KIT.roof.maxHeight + 1 }, { ...gable, outer: [[0, 0], [40, 0], [40, 30], [0, 30]] }]) {
        expect(hasGableRoof(b, loft)).toBe(false);
        expect(kit(b).roof).toBe(0);
        expect(roofProps(b, loft).length).toBeGreaterThan(0);
      }
    });

    it("applies in the level list of roof props", () => {
      const level = (b) => ({ format: "geo-level/1", bounds: { minX: -50, maxX: 90, minZ: -50, maxZ: 65 }, buildings: [b] });
      expect(allRoofProps(level(flat)).length).toBeGreaterThan(0);
      expect(allRoofProps(level(gable))).toEqual([]);
    });
  });

  // A Victorian house has its own roof (victorianKit()); the rule roof and
  // pitch apply there too.
  const victorian = (rule) => {
    const b = bld({ id: "w7", height: 7, outer: [[0, 0], [12, 0], [12, 9], [0, 9]], facadeRule: { style: "victorian-house", ...rule } });
    const m = { positions: [], indices: [], colors: [], facade: [] };
    return { counts: buildingKit(m, b), positions: m.positions };
  };

  it("gives a Victorian house no hip roof or turret with a flat rule roof", () => {
    expect(victorian({}).counts.roof).toBe(1);
    const flat = victorian({ roof: "flat" });
    expect(flat.counts.roof).toBe(0);
    expect(flat.counts.turret).toBe(0);
  });

  it("keeps a mapped flat roof when a Victorian style rule omits the roof", () => {
    const b = bld({ roofShape: "flat", facadeRule: { style: "victorian-house", pitch: 40 } });
    const kit = () => buildingKit({ positions: [], indices: [], colors: [], facade: [] }, b);
    expect(hasGableRoof(b, style("victorian-house"))).toBe(false);
    expect(kit()).toMatchObject({ roof: 0, turret: 0 });
    b.facadeRule.roof = "gable";
    expect(kit().roof).toBe(1);
  });

  it("builds the Victorian roof with the rule pitch", () => {
    const base = victorian({});
    const low = victorian({ pitch: 20 });
    expect(low.counts.roof).toBe(1);
    expect(low.positions).not.toEqual(base.positions);
    const top = (ps) => Math.max(...ps.filter((_, i) => i % 3 === 1));
    expect(top(low.positions)).toBeLessThan(top(base.positions));
  });

  const front = { edge: 0, door: 1, clear: 5, ground: 0 };
  const shop = (width, height = 8, roof = "gable") => bld({
    height, outer: [[0, 0], [40, 0], [40, width], [0, width]], facadeRule: { style: "storefront", roof },
  });
  function frontKit(b) {
    const m = { positions: [], indices: [], colors: [], facade: [] };
    return { counts: buildingKit(m, b, undefined, m, null, front), positions: m.positions };
  }

  it("extends the flat Victorian porch across the unused turret corner", () => {
    const b = bld({ id: "h1", height: 7, outer: [[0, 9], [10, 9], [10, 0], [0, 0]], facadeRule: { style: "victorian-house" } });
    expect(frontKit(b).counts.turret).toBe(1);
    const mapped = frontKit({ ...b, roofShape: "flat" });
    const ruled = frontKit({ ...b, facadeRule: { ...b.facadeRule, roof: "flat" } });
    for (const { counts, positions } of [mapped, ruled]) {
      expect(counts).toMatchObject({ porch: 1, turret: 0 });
      // The porch projects more than a metre past the front wall at z = 9.
      const x = positions.filter((_, i) => i % 3 === 0 && positions[i + 2] > 10);
      expect(Math.max(...x)).toBeCloseTo(10);
    }
  });

  it("retains the belt, signs and entrance under a gable, without flat-roof trim or equipment", () => {
    const flat = frontKit(shop(15, 8, "flat")).counts;
    const gable = frontKit(shop(15)).counts;
    expect(gable).toMatchObject({ roof: 1, coping: 0, cornice: 0, vent: 0, solar: 0 });
    for (const part of ["belt", "sign", "door", "step", "sconce"]) {
      expect(gable[part], part).toBeGreaterThan(0);
      expect(gable[part], part).toBe(flat[part]);
    }
  });

  it("omits the body parapet only for a rule gable that fits", () => {
    for (const b of [shop(15), shop(30), shop(15, 13), shop(15, 8, "flat")]) {
      const bounds = { minX: -10, minZ: -10, maxX: 50, maxZ: 50 };
      const body = buildGeoMeshes({ bounds, buildings: [b], strips: [], areas: [] }).find(m => m.material === "building");
      const top = Math.max(...body.mesh.positions.filter((_, i) => i % 3 === 1));
      expect(top).toBeCloseTo(b.height + (frontKit(b).counts.roof ? 0 : 0.9));
    }
  });

  it("uses default clearance when a requested gable cannot span the house", () => {
    const house = pitch => frontKit({ ...shop(30, 3.6), facadeRule: { style: "craftsman-house", roof: "gable", pitch } });
    const fallback = house(undefined);
    expect(fallback.counts).toMatchObject({ roof: 0, porch: 1 });
    const steep = house(50);
    expect(steep.counts).toEqual(fallback.counts);
    expect(steep.positions).toEqual(fallback.positions);
  });

  it("keeps the porch and the window heads of a flat rule roof when only the pitch changes", () => {
    const kit = (pitch) => {
      const b = bld({ id: "w9", height: 3.6, outer: [[0, 0], [12, 0], [12, 9], [0, 9]], facadeRule: { style: "craftsman-house", roof: "flat", pitch } });
      const m = { positions: [], indices: [], colors: [], facade: [] };
      return { counts: buildingKit(m, b, { base: 0, top: 3.6 }, m, null, { edge: 0, door: 1, clear: 5, ground: 0 }), positions: m.positions };
    };
    const low = kit(15);
    expect(low.counts.porch).toBe(1);
    expect(low.counts.roof).toBe(0);
    const steep = kit(50);
    expect(steep.counts).toEqual(low.counts);
    expect(steep.positions).toEqual(low.positions);
  });
});
