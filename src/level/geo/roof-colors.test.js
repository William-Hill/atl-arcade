import { describe, expect, it, vi } from "vitest";
import { loadLevel } from "../levels.js";
import { chooseStyle, roofForm, STYLE_INDEX, STYLES } from "./styles.js";
import { buildingKit, hasGableRoof } from "./facade-kit.js";
import { buildGeoMeshes, roofColorOf } from "./geo-mesh.js";
import { withRoofColors } from "./roof-colors.js";
import table from "../../../levels/beltline-eastside/roof-colors.json";

const building = { id: "a", type: "house", height: 6, outer: [[0, 0], [12, 0], [12, 8], [0, 8]] };
const level = { buildings: [building], strips: [], areas: [], crossings: [], bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 } };
const sample = { registration: {offsetMeters: 0.3}, palette: ["8090a0"], roofs: { a: [0, 80] } };
const measured = withRoofColors(level, sample);
const color = measured.buildings[0].measuredRoof;

function includesColor(mesh) {
  return mesh.colors.some((_, i) => i % 3 === 0 && color.every((c, j) => Math.abs(c - mesh.colors[i+j]) < 1e-6));
}

describe("NAIP roof coverage (#436)", () => {
  it("reads linear colors, rejects mismatches and leaves the input alone", () => {
    expect(color[0]).toBeCloseTo(0.21586);
    expect(building.measuredRoof).toBeUndefined();
    expect(withRoofColors(level, { ...sample, registration: { offsetMeters: 4.1 } })).toBe(level);
    for (const roofs of [{}, { a: [0, 10] }, { a: [8, 100] }, { a: ["map", 90] }, { a: [0, "90"] }]) {
      expect(withRoofColors(level, { ...sample, roofs }).buildings[0]).toBe(building);
    }
  });

  it("rejects registration evidence inconsistent with the sampler", () => {
    const valid = { offsetMeters: 0.3, shiftPixels: [0, 1], peakToMedian: 1.1, edgeSamples: 1000 };
    const apply = patch => withRoofColors(level, { ...sample, registration: { ...valid, ...patch } });
    expect(apply({}).buildings[0].measuredRoof).toEqual(color);
    for (const patch of [
      { shiftPixels: [18, 0] }, { shiftPixels: [0, 2] }, { shiftPixels: ["0", 1] },
      { shiftPixels: null }, { peakToMedian: 1 }, { peakToMedian: "1.2" }, { edgeSamples: 999 },
    ]) expect(apply(patch)).toBe(level);
  });

  it("keeps only registered, confident measurements in the shipped palette", () => {
    expect(table.registration.offsetMeters).toBeLessThanOrEqual(4);
    expect(table.registration.peakToMedian).toBeGreaterThanOrEqual(1.1);
    expect(Object.keys(table.roofs).length).toBeGreaterThan(0);
    for (const [index, confidence] of Object.values(table.roofs)) {
      expect(table.palette[index]).toMatch(/^[a-f0-9]{6}$/);
      expect(confidence).toBeGreaterThanOrEqual(25);
      expect(confidence).toBeLessThanOrEqual(100);
    }
  });

  it("loads the credited Eastside samples only on opt-in", async () => {
    try {
      vi.stubGlobal("location", { search: "" });
      const off = await loadLevel("beltline");
      expect(off.buildings.some(b => b.measuredRoof)).toBe(false);
      expect(off.attribution).not.toContain("NAIP");
      vi.stubGlobal("location", { search: "?roofcolors=1" });
      const on = await loadLevel("beltline");
      expect(on.attribution).toContain("NAIP imagery provided by USDA Farm Service Agency");
      const totals = { flat: 0, gable: 0, fitted: 0 };
      const samples = { flat: 0, gable: 0, fitted: 0 };
      for (const b of on.buildings) {
        const style = STYLES[STYLE_INDEX[chooseStyle(b, on)]];
        const form = roofForm(b, style);
        totals[form]++;
        if (b.measuredRoof) samples[form]++;
        if (hasGableRoof(b, style)) {
          totals.fitted++;
          if (b.measuredRoof) samples.fitted++;
        }
      }
      expect(totals).toEqual({ flat: 251, gable: 791, fitted: 739 });
      expect(samples).toEqual({ flat: 205, gable: 433, fitted: 389 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps Hotel Clermont trim and the measured roof independent", async () => {
    const hotel = async search => {
      vi.stubGlobal("location", { search });
      const eastside = await loadLevel("beltline");
      return eastside.buildings.find(b => b.id === "w208127207");
    };
    try {
      const combined = await hotel("?facaderules=hero&roofcolors=1");
      const trim = await hotel("?facaderules=hero");
      const roof = await hotel("?roofcolors=1");
      const defaultHotel = await hotel("");
      expect(combined.facadeRule?.cornice).toBe("light");
      expect(combined.measuredRoof).toHaveLength(3);
      expect(trim.facadeRule).toEqual(combined.facadeRule);
      expect(trim.measuredRoof).toBeUndefined();
      expect(roof.measuredRoof).toEqual(combined.measuredRoof);
      expect(roof.facadeRule).toEqual(defaultHotel.facadeRule);
      expect(defaultHotel.facadeRule?.cornice).toBeUndefined();
      expect(defaultHotel.measuredRoof).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("prefers a measurement over a style, then the previous wall tint", () => {
    const style = { roofColor: [0.3, 0.3, 0.31] };
    expect(roofColorOf(style, [1, 1, 1], color)).toBe(color);
    expect(roofColorOf(style, [1, 1, 1])).toBe(style.roofColor);
    expect(roofColorOf({}, [0, 0, 0])).toEqual([0.45, 0.45, 0.45]);
  });

  it.each([true, false])("colors the body roof with detail=%s without moving vertices", detail => {
    const render = data => buildGeoMeshes(data, { detail }).find(item => item.material === "building").mesh;
    const a = render(level), b = render(measured);
    expect(includesColor(a)).toBe(false);
    expect(includesColor(b)).toBe(true);
    expect(b.positions).toEqual(a.positions);
    expect(b.indices).toEqual(a.indices);
  });

  it.each(["craftsman-house", "victorian-house"])("colors %s shingles without moving vertices", style => {
    function kit(source) {
      const mesh = { positions: [], indices: [], colors: [], facade: [] };
      const counts = buildingKit(mesh, { ...source, facadeRule: { source: "override", style } });
      expect(counts.roof).toBe(1);
      return mesh;
    }
    const a = kit(building), b = kit(measured.buildings[0]);
    expect(includesColor(a)).toBe(false);
    expect(includesColor(b)).toBe(true);
    expect(b.positions).toEqual(a.positions);
    expect(b.indices).toEqual(a.indices);
  });
});
