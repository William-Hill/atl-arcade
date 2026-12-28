import * as THREE from "three";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODEL_YAW, SKATER_MODELS, SKATER_MODELS_LOD1, SKATER_MODELS_SMALL, lod1Material, sameJoints, skaterModelUrl } from "./skater-model.js";

// The height range (m) of each skater, with the skates.
const SKATERS = { nia: [1.65, 1.75], marcus: [1.72, 1.84] };

// Count all material primitives, including the wheels and portrait.
const tris = (g) => g.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + g.accessors[p.indices].count / 3, 0);

function readGlbJson(url) {
  const buf = readFileSync(url);
  expect(buf.toString("ascii", 0, 4)).toBe("glTF");
  const length = buf.readUInt32LE(12);
  return JSON.parse(buf.toString("utf8", 20, 20 + length));
}

describe.each(Object.entries(SKATERS))("the %s skater GLB", (name, [minH, maxH]) => {
  const GLB = new URL(`../../assets/skaters/${name}/skater.glb`, import.meta.url);
  const gltf = readGlbJson(GLB);

  // #187: Draco meshes and WebP textures (scripts/assets/compress-skaters.mjs).
  it("is under 10 MB and uses Draco and WebP", () => {
    expect(statSync(GLB).size).toBeLessThan(10 * 1024 * 1024);
    expect([...gltf.extensionsRequired].sort()).toEqual(["EXT_texture_webp", "KHR_draco_mesh_compression"]);
    expect(gltf.images.every((i) => i.mimeType === "image/webp")).toBe(true);
  });

  it("has one skinned mesh within the player triangle budget", () => {
    expect(gltf.meshes).toHaveLength(1);
    expect(tris(gltf)).toBeLessThan(name === "marcus" ? 200000 : 25000);
    for (const prim of gltf.meshes[0].primitives) {
      expect(prim.attributes).toHaveProperty("JOINTS_0");
      expect(prim.attributes).toHaveProperty("WEIGHTS_0");
    }
    expect(gltf.skins).toHaveLength(1);
    expect(gltf.skins[0].joints).toHaveLength(65);
  });

  it("keeps the Mixamo joint names", () => {
    const names = gltf.skins[0].joints.map((i) => gltf.nodes[i].name);
    expect(names).toContain("mixamorig:Hips");
    expect(names).toContain("mixamorig:LeftFoot");
  });

  it("has the dossier height with the wheels at y = 0", () => {
    const bounds = gltf.meshes[0].primitives.flatMap((primitive) => {
      const position = gltf.accessors[primitive.attributes.POSITION];
      return [position.min[1], position.max[1]];
    });
    expect(Math.min(...bounds)).toBeCloseTo(0, 2);
    expect(Math.max(...bounds)).toBeGreaterThan(minH);
    expect(Math.max(...bounds)).toBeLessThan(maxH);
  });
});

it("closes every joint track at the wrap of desktop Nia's Smooth Quad", () => {
  const hero = new URL("../../assets/skaters/nia/hero/skater.glb", import.meta.url);
  const model = readGlbJson(hero);
  const bytes = readFileSync(hero);
  const binary = 28 + bytes.readUInt32LE(12);
  const clip = model.animations.find((a) => a.name === "dance_smoothquad");
  for (const { output } of clip.samplers) {
    const track = model.accessors[output];
    const view = model.bufferViews[track.bufferView];
    const start = binary + (view.byteOffset ?? 0) + (track.byteOffset ?? 0);
    const size = track.type === "VEC4" ? 4 : 3;
    const end = start + (track.count - 1) * (view.byteStride ?? 4 * size);
    for (let i = 0; i < size; i++) {
      expect(bytes.readFloatLE(start + i * 4)).toBeCloseTo(bytes.readFloatLE(end + i * 4), 5);
    }
  }
});

it("ships the reviewed desktop Nia with the matching rig, facial shapes and cloth", () => {
  const hero = new URL("../../assets/skaters/nia/hero/skater.glb", import.meta.url);
  const origin = JSON.parse(readFileSync(new URL("provenance.json", hero), "utf8"));
  expect(skaterModelUrl("nia")).toMatch(/nia\/hero\/skater-transfer\.glb$/);
  expect(statSync(hero).size).toBeLessThan(10_000_000);
  expect(createHash("sha256").update(readFileSync(hero)).digest("hex")).toBe(origin.candidate_sha256);
  const model = readGlbJson(hero);
  expect([...model.extensionsRequired].sort()).toEqual(["EXT_texture_webp", "KHR_draco_mesh_compression"]);
  expect(tris(model)).toBeLessThan(200000);
  const compact = readGlbJson(new URL("../skater.glb", hero));
  const joints = (g) => g.skins[0].joints.map((i) => g.nodes[i].name);
  expect(joints(model)).toEqual(joints(compact));
  expect(model.meshes[0].extras.targetNames).toEqual(origin.controls);
  expect(origin.controls).toHaveLength(28);
  const mesh = model.meshes[0];
  for (const side of ["L", "R"]) {
    for (const shape of ["CuffPitch", "CuffSide", "AnkleFold", "KneeFold"]) {
      const index = origin.controls.indexOf(shape + "." + side);
      expect(index).toBeGreaterThanOrEqual(0);
      const affected = mesh.primitives.filter((p) => {
        const delta = model.accessors[p.targets[index].POSITION];
        return delta.min.some((v) => v < 0) || delta.max.some((v) => v > 0);
      }).map((p) => model.materials[p.material].name);
      expect(affected).toContain("Warm cream rib cotton and forest joggers");
      if (shape.startsWith("Cuff")) expect(affected).toContainEqual(expect.stringContaining("cream leather"));
      expect(affected.join(" ")).not.toMatch(/sole|welt|axle|urethane|toe stop|webbing/);
    }
  }
  expect(origin.controls).toEqual(expect.arrayContaining(["HemDrop", "HemTrail", "Sleeve.L", "Sleeve.R"]));
  expect(origin.controls).toEqual(expect.arrayContaining(["RLHalf", "RLGrin", "RLCheer", "RLFocus"]));
  expect(model.animations.map((a) => a.name).sort()).toEqual(compact.animations.map((a) => a.name).sort());
  const fibers = readFileSync(new URL("roots.bin", hero));
  expect(createHash("sha256").update(fibers).digest("hex")).toBe(origin.fibers_sha256);
  expect(model.materials.find((m) => m.name === "Nia skin baked from Tripo").doubleSided ?? false).toBe(false);
});

describe.each(Object.keys(SKATERS))("packed desktop %s", (name) => {
  it("matches the current export, rig, controls, geometry and clips", () => {
    const folder = name === "nia" ? "nia/hero" : "marcus";
    const input = new URL(`../../assets/skaters/${folder}/skater.glb`, import.meta.url);
    const provenance = JSON.parse(readFileSync(new URL("provenance.json", input), "utf8"));
    const variant = (provenance.desktopPlayer ?? provenance).transfer_packaging;
    const url = new URL(SKATER_MODELS[name]);
    const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
    const original = readGlbJson(input);
    const packed = readGlbJson(url);
    expect(url.href).toBe(new URL(variant.file, input).href);
    // A new authoring export must be repacked with scripts/assets/pack-skater-transfer.mjs.
    expect(hash(input)).toBe(variant.input_sha256);
    expect(hash(url)).toBe(variant.sha256);
    expect(statSync(url).size).toBeLessThan(statSync(input).size);
    expect(packed.extensionsRequired).toEqual(expect.arrayContaining(["EXT_texture_webp", "EXT_meshopt_compression"]));
    const joints = (model) => model.skins[0].joints.map((index) => model.nodes[index].name);
    expect(joints(packed)).toEqual(joints(original));
    expect(packed.meshes[0].extras.targetNames).toEqual(original.meshes[0].extras.targetNames);
    expect(tris(packed)).toBe(tris(original));
    expect(packed.animations.map((clip) => clip.name).sort()).toEqual(original.animations.map((clip) => clip.name).sort());
  });
});

// The 1024 px phone variant (#74): compact geometry, same rig and clip names.
describe.each(Object.keys(SKATERS))("the %s phone GLB", (name) => {
  const FULL = new URL(`../../assets/skaters/${name}/skater.glb`, import.meta.url);
  const SMALL = new URL(`../../assets/skaters/${name}/skater-1024.glb`, import.meta.url);
  const full = readGlbJson(FULL);
  const small = readGlbJson(SMALL);

  it("is smaller than the full GLB and uses Draco and WebP", () => {
    expect(statSync(SMALL).size).toBeLessThan(statSync(FULL).size);
    expect([...small.extensionsRequired].sort()).toEqual(["EXT_texture_webp", "KHR_draco_mesh_compression"]);
  });

  // #187: the two phone skaters were 10.6 MB of the 15.1 MB phone download.
  it("is under 3 MB", () => {
    expect(statSync(SMALL).size).toBeLessThan(3 * 1024 * 1024);
  });

  it("keeps compact geometry and the player joints and clips", () => {
    const npc = readGlbJson(new URL(`../../assets/skaters/${name}/skater-npc.glb`, import.meta.url));
    expect(tris(small)).toBeLessThan(45000);
    expect(tris(small)).toBe(tris(npc));
    if (name === "nia") expect(tris(small)).toBe(tris(full));
    else expect(tris(small)).toBeLessThan(tris(full));
    expect(small.skins[0].joints.map((i) => small.nodes[i].name)).toEqual(full.skins[0].joints.map((i) => full.nodes[i].name));
    expect(small.animations.map((a) => a.name).sort()).toEqual(full.animations.map((a) => a.name).sort());
  });
});

// The LOD1 model for far NPC skaters (#280, scripts/skater-lod.mjs).
describe.each(Object.keys(SKATERS))("the %s LOD1 GLB", (name) => {
  const FULL = new URL(`../../assets/skaters/${name}/skater-npc.glb`, import.meta.url);
  const LOD1 = new URL(`../../assets/skaters/${name}/skater-lod1.glb`, import.meta.url);
  const full = readGlbJson(FULL);
  const lod1 = readGlbJson(LOD1);
  const prim = lod1.meshes[0].primitives[0];

  it("is in the model table, under 10 MB, and uses Draco", () => {
    expect(SKATER_MODELS_LOD1[name]).toMatch(/skater-lod1\.glb$/);
    expect(statSync(LOD1).size).toBeLessThan(10 * 1024 * 1024);
    expect(statSync(LOD1).size).toBeLessThan(statSync(FULL).size);
    expect(lod1.extensionsRequired).toEqual(["KHR_draco_mesh_compression"]);
  });

  it("has one skinned mesh of about 3,000 triangles", () => {
    expect(lod1.meshes).toHaveLength(1);
    expect(tris(lod1)).toBeGreaterThan(2500);
    expect(tris(lod1)).toBeLessThanOrEqual(3200);
    expect(tris(lod1)).toBeLessThan(tris(full) / 5);
    for (const a of ["POSITION", "NORMAL", "COLOR_0", "JOINTS_0", "WEIGHTS_0"]) expect(prim.attributes).toHaveProperty(a);
  });

  it("keeps the 65 mixamorig: joints in the order of the full GLB", () => {
    const names = (g) => g.skins[0].joints.map((i) => g.nodes[i].name);
    expect(names(lod1)).toHaveLength(65);
    expect(names(lod1).every((n) => n.startsWith("mixamorig:"))).toBe(true);
    expect(names(lod1)).toEqual(names(full));
  });

  it("has the same height as the full GLB, and no clips and no textures", () => {
    const box = (g) => {
      const accs = g.meshes.flatMap((m) => m.primitives).map((p) => g.accessors[p.attributes.POSITION]);
      return { min: [0, Math.min(...accs.map((a) => a.min[1]))], max: [0, Math.max(...accs.map((a) => a.max[1]))] };
    };
    expect(box(lod1).min[1]).toBeCloseTo(box(full).min[1], 2);
    expect(box(lod1).max[1]).toBeCloseTo(box(full).max[1], 1);
    expect(lod1.animations ?? []).toHaveLength(0);
    expect(lod1.images ?? []).toHaveLength(0);
  });
});

describe("the LOD1 helpers", () => {
  it("binds LOD1 to the LOD0 skeleton only with the same joints in the same order", () => {
    expect(sameJoints(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameJoints(["b", "a"], ["a", "b"])).toBe(false);
    expect(sameJoints(["a"], ["a", "b"])).toBe(false);
  });

  it("gives a vertex-color mesh a material with no textures, and keeps the material of a UV mesh", () => {
    const source = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), normalMap: new THREE.Texture() });
    const colored = new THREE.BufferGeometry();
    colored.setAttribute("color", new THREE.BufferAttribute(new Float32Array(3), 3));
    const mat = lod1Material(source, colored);
    expect(mat).not.toBe(source);
    expect(mat.map).toBeNull();
    expect(mat.normalMap).toBeNull();
    expect(mat.vertexColors).toBe(true);
    expect(source.map).not.toBeNull();
    expect(lod1Material(source, new THREE.BufferGeometry())).toBe(source);
  });
});

describe("skaterModelUrl", () => {
  it.each(["nia", "marcus"])("keeps %s repairs off phone and NPC models", (name) => {
    expect(skaterModelUrl(name, { preview: true })).toContain("/repair-preview/" + name + ".glb");
    for (const variant of [{ small: true }, { npc: true }]) {
      expect(skaterModelUrl(name, { ...variant, preview: true })).toBe(skaterModelUrl(name, variant));
    }
  });
  it.each(["nia", "marcus"])("matches the %s preview provenance and preserves clip timing", (name) => {
    const url = new URL(skaterModelUrl(name, { preview: true }));
    const original = readGlbJson(new URL(SKATER_MODELS[name]));
    const preview = readGlbJson(url);
    const origin = JSON.parse(readFileSync(new URL("provenance.json", url), "utf8")).players[name + ".glb"];
    expect(statSync(url).size).toBe(origin.bytes);
    expect(origin.bytes).toBeLessThan(10_000_000);
    expect(createHash("sha256").update(readFileSync(url)).digest("hex")).toBe(origin.sha256);
    expect(preview.meshes[0].extras.targetNames).toEqual(original.meshes[0].extras.targetNames);
    expect(preview.skins[0].joints.map((i) => preview.nodes[i].name)).toEqual(original.skins[0].joints.map((i) => original.nodes[i].name));
    expect(tris(preview)).toBe(tris(original));
    const times = (model) => model.animations.map((clip) => {
      const tracks = clip.samplers.map((s) => model.accessors[s.input]);
      return [clip.name, Math.min(...tracks.map((t) => t.min[0])), Math.max(...tracks.map((t) => t.max[0]))];
    });
    expect(times(preview)).toEqual(times(original));
  });
  it("gives the small variant only when asked", () => {
    expect(skaterModelUrl("nia")).toBe(SKATER_MODELS.nia);
    expect(skaterModelUrl("nia", { small: true })).toBe(SKATER_MODELS_SMALL.nia);
    expect(skaterModelUrl("nobody")).toBeNull();
  });
});

describe("the model wrapper", () => {
  it("turns the glTF forward (+z) to the controller forward (+x)", () => {
    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), MODEL_YAW);
    expect(forward.x).toBeCloseTo(1);
    expect(forward.z).toBeCloseTo(0);
  });
});
