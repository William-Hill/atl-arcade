import { describe, expect, it } from "vitest";
import { auditTextures, gpuBytes, isLettering, tiles, verdict } from "./texture-audit.js";

const tex = (id, extra = {}) => ({ id, name: id, bytes: 1000, width: 512, height: 512, shared: false, ...extra });
const mat = (name, maps = {}, extra = {}) => ({ name, maps, alphaMode: "OPAQUE", doubleSided: false, ...extra });
const draw = (mesh, material, uv = [0, 0, 1, 1]) => ({ mesh, material, triangles: 10, uv });

// Two packages. "wall" is a shared map (#620) that repeats. "sign" does not
// repeat and is in one package. "deck" has two bakes with one name.
const packages = [
  {
    file: "a.glb",
    bytes: 5000,
    textures: [tex("wall", { shared: true }), tex("sign"), tex("deck-1", { name: "deck" })],
    materials: [mat("brick", { base: 0 }), mat("board", { base: 1 }), mat("ivory"), mat("steel"), mat("glass", {}, { alphaMode: "BLEND" }), mat("deck", { base: 2 }), mat("spare")],
    draws: [
      draw("Wall", 0, [0, 0, 4, 2]),
      draw("Board 1", 1),
      draw("Board 2", 1),
      draw("FREEDOM PKWY", 2, null),
      draw("FREEDOM PKWY.001", 2, null),
      draw("Rail", 3, null),
      draw("Window", 4, null),
      draw("Deck", 5, [-0.5, 0, 1, 1]),
    ],
  },
  {
    file: "b.glb",
    bytes: 3000,
    textures: [tex("wall", { shared: true }), tex("deck-2", { name: "deck" }), tex("deck-2", { name: "deck" })],
    materials: [mat("brick", { base: 0, normal: 0 }), mat("deck", { base: 1 })],
    draws: [draw("Wall", 0), draw("Deck", 1, [0, 0, 3, 3])],
  },
];

describe("texture audit (#491)", () => {
  const audit = auditTextures(packages);
  const byId = Object.fromEntries(audit.textures.map((t) => [t.id, t]));
  const [a, b] = audit.packages;

  it("gives the GPU bytes of a texture with mips", () => {
    expect(gpuBytes(512, 512)).toBe(1398101);
  });

  it("knows a UV box that repeats", () => {
    expect(tiles([0, 0, 1, 1])).toBe(false);
    expect(tiles([0, 0, 1.005, 1])).toBe(false);
    expect(tiles([0, 0, 2, 1])).toBe(true);
    expect(tiles([-1, 0, 1, 1])).toBe(true);
    expect(tiles(null)).toBe(false);
  });

  it("knows the name of a sign letter mesh", () => {
    expect(isLettering("MEMORIAL SKATEPARK")).toBe(true);
    expect(isLettering("FREEDOM PKWY.001")).toBe(true);
    expect(isLettering("725 PONCE")).toBe(true);
    expect(isLettering("Park_Deck 1")).toBe(false);
    expect(isLettering("123")).toBe(false);
    expect(isLettering("")).toBe(false);
  });

  it("counts each use of an image, by package, material and draw", () => {
    expect(byId.wall).toMatchObject({ shared: true, copies: 2, packages: ["a.glb", "b.glb"], materials: 2, draws: 2, roles: ["base", "normal"], tiles: true });
    expect(byId.sign).toMatchObject({ shared: false, copies: 1, materials: 1, draws: 2, tiles: false });
    expect(byId["deck-2"]).toMatchObject({ copies: 2, packages: ["b.glb"], draws: 1, tiles: true });
  });

  it("counts the materials and the draws of a package", () => {
    expect(a).toMatchObject({ draws: 8, materials: 6, sameMaterialSaves: 2, flatMaterials: 3, flatDraws: 4, texturedMaterials: 3, texturedDraws: 4 });
    // ivory and steel are one family, the glass is a second one.
    expect(a.flatMergeSaves).toBe(2);
    expect(a).toMatchObject({ letteringDraws: 2, letteringMaterials: 1, letteringWithMap: 0 });
    expect(b).toMatchObject({ draws: 2, materials: 2, duplicateImages: 1, textures: 3, sharedTextures: 1, embeddedBytes: 2000 });
  });

  it("makes a material packable only if none of its images repeat in a package", () => {
    // The brick of b.glb has a UV in 0..1, but the wall map repeats in a.glb.
    expect(b.packableMaterials).toBe(0);
    expect(a).toMatchObject({ packableMaterials: 1, packableDraws: 2, packableSaves: 1, tilingMaterials: 2 });
  });

  it("subtracts the shared maps of #620", () => {
    expect(audit.totals).toMatchObject({
      textureCopies: 6, textures: 4, textureBytes: 4000,
      sharedTextures: 1, sharedBytes: 1000, sharedCopies: 2,
      restTextures: 3, restBytes: 3000, restRepeated: 0, restTiling: 2, restPackable: 1, restUnused: 0,
    });
    expect(audit.totals.gpuBytes).toBe(6 * gpuBytes(512, 512));
    expect(audit.totals.sharedGpuCopyBytes).toBe(gpuBytes(512, 512));
  });

  it("lists a surface with more than one bake", () => {
    expect(audit.rebakes).toEqual([{ name: "deck", role: "base", size: "512x512", variants: 2, notShared: 2, bytes: 2000, packages: 2 }]);
  });

  it("does not take two images with one role name for two bakes of one surface", () => {
    const pkg = {
      file: "c.glb", bytes: 1,
      textures: [tex("n1", { name: "normal" }), tex("n2", { name: "normal" })],
      materials: [mat("brick", { normal: 0 }), mat("stone", { normal: 1 })],
      draws: [draw("Brick", 0), draw("Stone", 1)],
    };
    expect(auditTextures([pkg]).rebakes).toEqual([]);
  });

  it("packs only with a device result, a repeated texture and a saved draw", () => {
    expect(verdict(audit.totals)).toEqual({ pack: false, reasons: ["no-device-result", "no-repeated-texture-after-620"] });
    expect(verdict({ restRepeated: 2, packableSaves: 0 }, { measured: true })).toEqual({ pack: false, reasons: ["no-draw-saved-by-an-atlas"] });
    expect(verdict({ restRepeated: 2, packableSaves: 5 }, { measured: true })).toEqual({ pack: true, reasons: [] });
  });
});
