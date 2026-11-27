import * as THREE from "three";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODEL_YAW, SKATER_MODELS, SKATER_MODELS_SMALL, skaterModelUrl } from "./skater-model.js";

// The height range (m) of each skater with the skates, its file and triangle
// budgets, and its joints. The realistic Nia (2026-11-27) has 4K PBR maps and
// 8 wheel bones on top of the 65 Mixamo joints (docs/decisions.md).
const SKATERS = {
  nia: { height: [1.65, 1.75], mb: 6, triangles: 40000, joints: 73 },
  marcus: { height: [1.72, 1.84], mb: 3, triangles: 20000, joints: 65 },
};

// The triangles of all primitives of the first mesh.
const triangles = (g) => g.meshes[0].primitives.reduce((n, p) => n + g.accessors[p.indices].count / 3, 0);

function readGlbJson(url) {
  const buf = readFileSync(url);
  expect(buf.toString("ascii", 0, 4)).toBe("glTF");
  const length = buf.readUInt32LE(12);
  return JSON.parse(buf.toString("utf8", 20, 20 + length));
}

describe.each(Object.entries(SKATERS))("the %s skater GLB", (name, { height: [minH, maxH], mb, triangles: maxTris, joints }) => {
  const GLB = new URL(`../../assets/skaters/${name}/skater.glb`, import.meta.url);
  const gltf = readGlbJson(GLB);

  it("is under its file budget and uses Draco", () => {
    expect(statSync(GLB).size).toBeLessThan(mb * 1024 * 1024);
    expect(gltf.extensionsRequired).toEqual(["KHR_draco_mesh_compression"]);
  });

  it("has one skinned mesh under its triangle budget", () => {
    expect(gltf.meshes).toHaveLength(1);
    expect(triangles(gltf)).toBeLessThan(maxTris);
    for (const prim of gltf.meshes[0].primitives) {
      expect(prim.attributes).toHaveProperty("JOINTS_0");
      expect(prim.attributes).toHaveProperty("WEIGHTS_0");
    }
    expect(gltf.skins[0].joints).toHaveLength(joints);
  });

  it("keeps the Mixamo joint names", () => {
    const names = gltf.skins[0].joints.map((i) => gltf.nodes[i].name);
    expect(names).toContain("mixamorig:Hips");
    expect(names).toContain("mixamorig:LeftFoot");
  });

  it("has the dossier height with the wheels at y = 0", () => {
    const pos = gltf.meshes[0].primitives.map((p) => gltf.accessors[p.attributes.POSITION]);
    expect(Math.min(...pos.map((a) => a.min[1]))).toBeCloseTo(0, 2);
    const top = Math.max(...pos.map((a) => a.max[1]));
    expect(top).toBeGreaterThan(minH);
    expect(top).toBeLessThan(maxH);
  });
});

// The 1024 px phone variant (#74): the same mesh, rig, and clips, a smaller file.
describe.each(Object.keys(SKATERS))("the %s phone GLB", (name) => {
  const FULL = new URL(`../../assets/skaters/${name}/skater.glb`, import.meta.url);
  const SMALL = new URL(`../../assets/skaters/${name}/skater-1024.glb`, import.meta.url);
  const full = readGlbJson(FULL);
  const small = readGlbJson(SMALL);

  it("is smaller than the full GLB and uses Draco", () => {
    expect(statSync(SMALL).size).toBeLessThan(statSync(FULL).size);
    expect(small.extensionsRequired).toEqual(["KHR_draco_mesh_compression"]);
  });

  it("has the same triangles, joints, and clips as the full GLB", () => {
    expect(triangles(small)).toBe(triangles(full));
    expect(small.skins[0].joints.map((i) => small.nodes[i].name)).toEqual(full.skins[0].joints.map((i) => full.nodes[i].name));
    expect(small.animations.map((a) => a.name).sort()).toEqual(full.animations.map((a) => a.name).sort());
  });
});

describe("skaterModelUrl", () => {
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

// The skates of a skater with spinning wheels (scripts/blender/skates.py).
describe("the nia skate wheels", () => {
  const gltf = readGlbJson(new URL("../../assets/skaters/nia/skater.glb", import.meta.url));
  const names = gltf.skins[0].joints.map((i) => gltf.nodes[i].name);

  it("has 8 wheel joints under the ankle joints", () => {
    const wheels = names.filter((n) => n.startsWith("skate_wheel_"));
    expect(wheels).toHaveLength(8);
    const parentOf = (name) => gltf.nodes.find((n) => (n.children ?? []).some((c) => gltf.nodes[c].name === name))?.name;
    for (const w of wheels) expect(parentOf(w)).toBe(w.includes("_L_") ? "mixamorig:LeftFoot" : "mixamorig:RightFoot");
  });

  it("draws the wheels with their own vertex-colored material", () => {
    const wheel = gltf.meshes[0].primitives.find((p) => gltf.materials[p.material].name === "skate_wheel");
    expect(wheel).toBeDefined();
    expect(wheel.attributes).toHaveProperty("COLOR_0");
  });
});
