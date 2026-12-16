import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SURFACE_COLORS, stripColor } from "../level/geo/geo-mesh.js";
import { DETAIL_NORMAL, GROUND_ALBEDO } from "./look.js";
import { ALBEDO, MATERIAL_CLASSES } from "./pbr-palette.js";
import { GROUND_LAYERS, GROUND_ROUGHNESS_FLOOR, LAWN, PBR_GROUND_OF, WET, createPbrSurfaceMaterial, groundAlbedo, groundBudget, groundFiles, groundPuddles, lawnTone, pbrGroundTier } from "./pbr-ground.js";
import sets from "../../assets/ground/pbr/sets.json";

const ROOT = new URL("../../", import.meta.url);

// Width and height of a lossy WebP (the VP8 frame header).
function webpSize(path) {
  const b = readFileSync(new URL(path, ROOT));
  expect(b.toString("ascii", 0, 4)).toBe("RIFF");
  expect(b.toString("ascii", 12, 16)).toBe("VP8 ");
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

describe("the pbr ground sets (#158)", () => {
  it("has the five layers in the toon order, then brick", () => {
    expect(GROUND_LAYERS).toEqual(["asphalt", "concrete", "trail", "grass", "brick"]);
    expect(GROUND_ALBEDO).toHaveLength(GROUND_LAYERS.length);
    expect(DETAIL_NORMAL.ground).toHaveLength(GROUND_LAYERS.length);
    expect(sets.sets.map((s) => s.id)).toEqual(GROUND_LAYERS);
  });

  it("keeps the compact ground maps within the transfer and GPU budgets", () => {
    const high = groundBudget("high");
    const small = groundBudget("small");
    expect(high.bytes).toBeLessThan(0.65e6);
    expect(small.bytes).toBeLessThan(0.5e6);
    expect(high.gpuBytes).toBeLessThan(22e6);
    expect(small.gpuBytes).toBeLessThan(14e6);
  });

  it("gives the high tier compact albedo and normal layers, and the small tier shared albedo with no normal map", () => {
    const n = GROUND_LAYERS.length;
    const high = groundFiles("high");
    const small = groundFiles("small");
    expect(webpSize(`assets/ground/pbr/${high.albedo}`)).toEqual([512, 512 * n]);
    expect(webpSize(`assets/ground/pbr/${high.normal}`)).toEqual([512, 512 * n]);
    expect(webpSize(`assets/ground/pbr/${high.orm}`)).toEqual([512, 512 * n]);
    expect(webpSize(`assets/ground/pbr/${small.albedo}`)).toEqual([512, 512 * n]);
    expect(webpSize(`assets/ground/pbr/${small.orm}`)).toEqual([512, 512 * n]);
    expect(small.normal).toBeUndefined();
  });

  it("puts the high tier on the high quality and the small one on phone and low", () => {
    expect(pbrGroundTier("high")).toBe("high");
    expect(pbrGroundTier("phone")).toBe("small");
    expect(pbrGroundTier("low")).toBe("small");
    expect(pbrGroundTier("high", false)).toBeNull();
  });

  it("has a provenance file for each set, with the tool, the source, the credits, the license, and the date", () => {
    for (const id of GROUND_LAYERS) {
      const p = JSON.parse(readFileSync(new URL(`assets/ground/${id}/provenance.json`, ROOT), "utf8"));
      expect(p.tool, id).toMatch(/ground-textures-pbr\.py/);
      expect(p.source, id).toMatch(/^https:\/\/polyhaven\.com\/a\//);
      expect(Object.keys(p.credits ?? {}).length, id).toBeGreaterThan(0);
      expect(p.license, id).toBe("CC0 1.0");
      expect(p.date, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("picked each set from 2 to 4 candidates (grass keeps its one scan), with no baked light and no seam", () => {
    for (const s of sets.sets) {
      if (s.id !== "grass") {
        expect(s.candidates.length, s.id).toBeGreaterThanOrEqual(2);
        expect(s.candidates.length, s.id).toBeLessThanOrEqual(4);
      }
      const picked = s.candidates.filter((c) => c.picked);
      expect(picked, s.id).toHaveLength(1);
      expect(picked[0].rejected, s.id).toEqual([]);
      expect(s.scoresAfter.light, s.id).toBeLessThan(0.06);
      expect(s.scoresAfter.seam, s.id).toBeLessThan(1.6);
    }
  });

  it("keeps every ground albedo inside the pbr palette limits", () => {
    for (const kind of Object.keys(PBR_GROUND_OF)) {
      const c = groundAlbedo(kind);
      expect(Math.max(...c), kind).toBeLessThanOrEqual(ALBEDO.ceiling);
      expect(Math.max(...c), kind).toBeGreaterThanOrEqual(ALBEDO.floor);
    }
  });

  it("makes the brick pavers red-brown and darker than the sidewalk", () => {
    const [r, g, b] = groundAlbedo("brick");
    expect(r).toBeGreaterThan(2 * g);
    expect(g).toBeGreaterThan(b);
    const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    expect(luma(groundAlbedo("brick"))).toBeLessThan(luma(groundAlbedo("sidewalk")));
  });

  it("keeps the roughness of each layer in its material class", () => {
    const cls = { asphalt: "asphalt", concrete: "concrete", trail: "concrete", grass: "grass", brick: "brick" };
    sets.sets.forEach((s, i) => {
      const [lo, hi] = MATERIAL_CLASSES[cls[s.id]].roughness;
      expect(GROUND_ROUGHNESS_FLOOR[i], s.id).toBe(lo);
      // The scan mean after the floor, with a margin for the grain.
      expect(Math.max(s.roughMean, lo), s.id).toBeLessThanOrEqual(hi + 0.05);
    });
  });
});

describe("the brick path color", () => {
  const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

  it("is a path in the toon look and its own kind in the pbr shader", () => {
    const d = dist(SURFACE_COLORS.brick, SURFACE_COLORS.path);
    expect(d).toBeGreaterThan(0.01);
    expect(d).toBeLessThan(0.02);
  });

  it("goes to a strip with a brick surface only", () => {
    expect(stripColor({ kind: "path", surface: "brick" })).toBe(SURFACE_COLORS.brick);
    expect(stripColor({ kind: "path" })).toBe(SURFACE_COLORS.path);
    expect(stripColor({ kind: "street", surface: "asphalt" })).toBe(SURFACE_COLORS.street);
  });
});

describe("the pbr lawn (#197)", () => {
  const LIN = (h) => [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(1 + i, 3 + i), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // HSV saturation of a linear color, in sRGB.
  const sat = (c) => {
    const s = c.map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
    return 1 - Math.min(...s) / Math.max(...s);
  };

  it("keeps the mean lawn albedo a mid green in the doc range (#4f7a3a to #6f9a4a)", () => {
    for (const kind of ["ground", "park"]) {
      const c = groundAlbedo(kind);
      expect(luma(c), kind).toBeGreaterThan(luma(LIN("#4f7a3a")) * 0.95);
      expect(luma(c), kind).toBeLessThan(luma(LIN("#6f9a4a")));
      expect(c[1], kind).toBeGreaterThan(c[0]);
      expect(sat(c), kind).toBeLessThanOrEqual(sat(LIN("#4f7a3a")) + 0.02);
    }
  });

  it("makes the lawn less saturated and darker than the bare scan, and leaves other layers alone", () => {
    const c = [0.1, 0.28, 0.05];
    const t = lawnTone(c);
    expect(sat(t)).toBeLessThan(sat(c));
    expect(luma(t)).toBeCloseTo(luma(c) * LAWN.value, 6);
    expect(groundAlbedo("street")).toEqual(SURFACE_COLORS.street.map((v, i) => v * 0.72 * GROUND_ALBEDO[0][i]));
  });

  it("swings the value about 10 % and keeps every lawn and bed inside the albedo limits", () => {
    expect(LAWN.valueSwing).toBeCloseTo(0.1, 2);
    expect(LAWN.hueSwing).toBeLessThan(0.1);
    expect(Math.min(...LAWN.scales)).toBeGreaterThanOrEqual(10);
    for (const kind of ["ground", "park"]) {
      const c = groundAlbedo(kind);
      const hi = (1 + LAWN.valueSwing) * (1 + LAWN.hueSwing);
      expect(Math.max(...c) * hi, kind).toBeLessThanOrEqual(ALBEDO.ceiling);
      expect(Math.max(...c) * (1 - LAWN.valueSwing) * (1 - LAWN.hueSwing), kind).toBeGreaterThanOrEqual(ALBEDO.floor);
    }
    for (const bed of [LAWN.mulch, LAWN.soil]) {
      expect(Math.max(...bed)).toBeGreaterThanOrEqual(ALBEDO.floor);
      expect(bed[0]).toBeGreaterThan(bed[1]);
      expect(bed[1]).toBeGreaterThan(bed[2]);
    }
  });
});

describe("the ground cuts of pbr lite (#246)", () => {
  const defer = () => {}; // no download
  it("has no cut define without cuts (the high tier's shader)", () => {
    expect(createPbrSurfaceMaterial({ defer }).defines).toEqual({ GROUND_NORMAL: 1, GROUND_PUDDLES: 1 });
  });
  it("turns a known cut into its define", () => {
    expect(createPbrSurfaceMaterial({ tier: "small", defer, cuts: ["oneAlbedo"] }).defines).toEqual({ GROUND_ONE_ALBEDO: 1 });
  });
  it("ignores a name that is not a cut (the names can come from ?groundcuts)", () => {
    const mat = createPbrSurfaceMaterial({ tier: "small", defer, cuts: ["constructor", "toString", "__proto__", "nope"] });
    expect(mat.defines).toEqual({});
    expect(mat.customProgramCacheKey()).toBe(createPbrSurfaceMaterial({ tier: "small", defer }).customProgramCacheKey());
  });
});

// A fake three.js shader with the chunks that onBeforeCompile replaces.
function compiled(mat) {
  const chunks = ["common", "color_fragment", "roughnessmap_fragment", "metalnessmap_fragment", "normal_fragment_maps", "emissivemap_fragment", "aomap_fragment"];
  const shader = {
    uniforms: {},
    vertexShader: "#include <common>\n#include <begin_vertex>",
    fragmentShader: chunks.map((c) => `#include <${c}>`).join("\n"),
  };
  mat.onBeforeCompile(shader);
  return shader;
}

describe("the wet ground (#450)", () => {
  const defer = () => {}; // no download

  it("draws puddles on the high tier only; the small tier and the noPuddles cut keep one wetness", () => {
    expect(groundPuddles("high")).toBe(true);
    expect(groundPuddles("small")).toBe(false);
    expect(groundPuddles("high", ["noPuddles"])).toBe(false);
    expect(createPbrSurfaceMaterial({ tier: "small", defer }).defines.GROUND_PUDDLES).toBeUndefined();
    const cut = createPbrSurfaceMaterial({ defer, cuts: ["noPuddles"] });
    expect(cut.defines).toEqual({ GROUND_NORMAL: 1, GROUND_NO_PUDDLES: 1 });
    expect(cut.userData.setWetMap([{ kind: "street", width: 8, points: [[0, 0], [20, 0]] }])).toBeNull();
    expect(cut.customProgramCacheKey()).not.toBe(createPbrSurfaceMaterial({ defer }).customProgramCacheKey());
  });

  it("keeps the uniform wetness of before #450 outside the puddle define", () => {
    const f = compiled(createPbrSurfaceMaterial({ tier: "small", defer })).fragmentShader;
    expect(f).toContain("diffuseColor.rgb *= mix(1.0, 0.72, uWet);");
    expect(f).toContain("#else\nroughnessFactor *= mix(1.0, 0.30, uWet);\n#endif");
    expect(WET.dark).toBe(0.72);
    expect(WET.smooth).toBe(0.3);
  });

  it("does all the puddle work behind uWet > 0, so the dry ground is the same", () => {
    const shader = compiled(createPbrSurfaceMaterial({ defer }));
    const f = shader.fragmentShader;
    // The map sample and every water term are in a uWet > 0 branch, and
    // groundWater and groundRaised start at 0.
    expect(f.match(/if \(uWet > 0\.0/g)).toHaveLength(2);
    expect(f).toContain("float groundWater = 0.0;");
    expect(f).toContain("float groundRaised = 0.0;");
    expect(f).toContain("uniform sampler2D uWetMap;");
    // The puddles use the world position only (no screen or view position).
    const block = f.slice(f.indexOf("if (uWet > 0.0 && groundSet"), f.indexOf("groundRaised = smoothstep"));
    expect(block).not.toMatch(/gl_FragCoord|vViewPosition/);
    expect(block).toMatch(/groundNoise\(vGroundXZ/);
    expect(shader.uniforms.uWetMap.value.image.data).toEqual(new Uint8Array([0]));
  });

  it("keeps the water values in range: rougher raised aggregate, a near mirror in the water, no water on grass", () => {
    expect(WET.raisedRough).toBeGreaterThan(WET.smooth);
    expect(WET.water).toBeLessThan(WET.smooth * GROUND_ROUGHNESS_FLOOR[0]);
    expect(WET.waterDark).toBeGreaterThan(0.5);
    expect(WET.lowShift.grass).toBeGreaterThanOrEqual(1);
    expect(Object.keys(WET.lowShift)).toEqual(GROUND_LAYERS);
    expect(WET.lowShift.asphalt).toBeLessThan(WET.lowShift.concrete);
    expect(WET.low[1]).toBeLessThan(WET.low[0]);
  });

  it("bakes the street depth map once and swaps it in", () => {
    const mat = createPbrSurfaceMaterial({ defer });
    const shader = compiled(mat);
    const info = mat.userData.setWetMap([{ kind: "street", width: 8, points: [[0, 0], [20, 0]] }, { kind: "sidewalk", width: 2, points: [[0, 6], [20, 6]] }]);
    expect(info.texel).toBe(1);
    expect(info.gpuBytes).toBe(info.width * info.height);
    expect(shader.uniforms.uWetMap.value.image.width).toBe(info.width);
    expect(mat.userData.setWetMap([])).toBeNull();
  });
});

it.each(["high", "small"])("adds shrub contact to the same %s light map without changing lamp light or deepening overlaps", tier => {
  const mat = createPbrSurfaceMaterial({ tier, defer: () => {} });
  const { uGroundLight } = compiled(mat).uniforms;
  const info = mat.userData.setGroundLight([{ kind: "lamp", x: 0, z: 0 }, { kind: "tree_round", x: 7, z: 0 }]);
  const texture = uGroundLight.value;
  const { data } = texture.image;
  const before = data.slice();
  const shrub = { kind: "shrubBroad", x: 0, z: 0, scale: 1 };
  mat.userData.shadeGardens([{ ...shrub, kind: "lamp" }]);
  expect(data).toEqual(before);
  mat.userData.shadeGardens([{ ...shrub, kind: "sedge" }, { ...shrub, kind: "bloom2b" }]);
  expect(info.meadow).toBe(2);
  expect(info.shrubs).toBe(0);
  const meadow = data.map((v, i) => v - before[i]);
  expect(Math.max(...meadow)).toBeGreaterThan(0);
  expect(Math.max(...meadow)).toBeLessThanOrEqual(84);
  expect(meadow.every((v, i) => !v || i % 2 === 1)).toBe(true);
  mat.userData.shadeGardens([shrub]);
  expect(uGroundLight.value).toBe(texture);
  expect(info.shrubs).toBe(1);
  const delta = data.map((v, i) => v - before[i]);
  expect(Math.max(...delta)).toBeGreaterThan(Math.max(...meadow));
  expect(delta.every((v, i) => !v || i % 2 === 1)).toBe(true);
  const once = data.slice();
  mat.userData.shadeGardens([shrub, shrub]);
  expect(data).toEqual(once);
});
