import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { existsSync, readFileSync } from "node:fs";
import { parseGlb } from "../../scripts/assets/glb-anim-dedup.js";
import { bytesKey, LANDMARK_MODEL_KEYS, lodGroups, mergedPositions, sharedImageIndex, sharedMapUrl, windowLightPatch } from "./landmark-models.js";

describe("landmark models", () => {
  it("keys equal image bytes alike and different bytes apart", () => {
    const a = new Uint8Array([1, 2, 3, 4]).buffer;
    expect(bytesKey(a)).toBe(bytesKey(new Uint8Array([1, 2, 3, 4]).buffer));
    expect(bytesKey(a)).not.toBe(bytesKey(new Uint8Array([1, 2, 3, 5]).buffer));
    expect(bytesKey(a)).not.toBe(
      bytesKey(new Uint8Array([1, 2, 3, 4, 0]).buffer),
    );
  });

  it("shares a plain or a WebP texture, not one with another extension", () => {
    expect(sharedImageIndex({ source: 3 })).toBe(3);
    expect(sharedImageIndex({ extensions: { EXT_texture_webp: { source: 5 } } })).toBe(5);
    expect(sharedImageIndex({ source: 1, extensions: { EXT_texture_webp: { source: 5 } } })).toBe(5);
    expect(sharedImageIndex({ source: 1, extensions: { KHR_texture_basisu: { source: 2 } } })).toBe(null);
    expect(sharedImageIndex({ extensions: { EXT_texture_webp: { source: 5 }, KHR_texture_transform: {} } })).toBe(null);
    expect(sharedImageIndex({})).toBe(null);
  });

  it("loads the four buildings and the four bridges", () => {
    expect(LANDMARK_MODEL_KEYS).toHaveLength(8);
  });

  it("groups the LOD nodes of a building and of each section, by level", () => {
    const names = ["pcm_s1_lod1", "pcm_s0_lod2", "pcm_s0_lod0", "pcm_s1_lod0", "pcm_s0_lod1", "other"];
    const g = lodGroups(names.map((name) => ({ name })));
    expect([...g.keys()].sort()).toEqual(["pcm_s0", "pcm_s1"]);
    expect(g.get("pcm_s0").map((l) => l.level)).toEqual([0, 1, 2]);
    expect(g.get("pcm_s1").map((l) => l.node.name)).toEqual(["pcm_s1_lod0", "pcm_s1_lod1"]);
  });

  it("merges the shadow proxy from moved meshes into one indexed geometry", () => {
    const a = new THREE.PlaneGeometry(1, 1);
    const b = new THREE.PlaneGeometry(1, 1).toNonIndexed();
    const g = mergedPositions([
      { geometry: a, matrix: null },
      { geometry: b, matrix: new THREE.Matrix4().makeTranslation(10, 0, 0) },
    ]);
    expect(g.attributes.position.count).toBe(4 + 6);
    expect(g.index.count).toBe(6 + 6);
    g.computeBoundingBox();
    expect(g.boundingBox.max.x).toBeCloseTo(10.5);
    expect(Math.max(...g.index.array)).toBe(9);
  });

  it("lights the windows from the shared uLit value", () => {
    const m = new THREE.MeshStandardMaterial();
    const lit = { value: 0.8 };
    windowLightPatch(m, lit);
    const shader = { uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <emissivemap_fragment>" };
    m.onBeforeCompile(shader);
    expect(shader.uniforms.uLit).toBe(lit);
    expect(shader.vertexShader).toContain("vLitKey = uv1.x");
    expect(shader.fragmentShader).toContain("step(vLitKey, uLit * 0.6)");
  });

  it("keys each tiled window cell of a far material apart", () => {
    const m = new THREE.MeshStandardMaterial({ name: "lm_far_pcm" });
    windowLightPatch(m, { value: 0 });
    const shader = { uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <emissivemap_fragment>" };
    m.onBeforeCompile(shader);
    expect(shader.fragmentShader).toContain("floor(vEmissiveMapUv)");
    expect(m.customProgramCacheKey()).toBe("landmark-window-light-cell");
  });

  it("finds the URL of a shared map from the uri of a GLB image", () => {
    const maps = { "../../assets/landmark-ride/shared/abc.webp": "/assets/abc-1234.webp" };
    expect(sharedMapUrl("shared/abc.webp", maps)).toBe("/assets/abc-1234.webp");
    expect(sharedMapUrl("shared/other.webp", maps)).toBe(null);
  });

  // The ride variants of scripts/assets/pack-landmark-maps.mjs (#477).
  it("has a ride variant of each landmark with the same meshes and maps as its export", () => {
    const root = new URL("../../assets/", import.meta.url);
    const read = (path) => parseGlb(readFileSync(new URL(path, root)));
    const bytesOf = ({ json, bin }, view) => {
      const { byteOffset = 0, byteLength } = json.bufferViews[view];
      return bytesKey(bin.slice(byteOffset, byteOffset + byteLength));
    };
    const shared = new Map();
    for (const key of LANDMARK_MODEL_KEYS) {
      const source = read(`landmarks/${key}/${key}.glb`);
      const ride = read(`landmark-ride/${key}.glb`);
      expect(ride.json.meshes.map((m) => m.name)).toEqual(source.json.meshes.map((m) => m.name));
      expect(ride.json.materials).toEqual(source.json.materials);
      const streams = (glb) => glb.json.meshes.flatMap((m) => m.primitives.map((p) => bytesOf(glb, p.extensions.KHR_draco_mesh_compression.bufferView)));
      expect(streams(ride)).toEqual(streams(source));
      for (const [i, image] of ride.json.images.entries()) {
        const want = bytesOf(source, source.json.images[i].bufferView);
        if (image.uri) {
          expect(existsSync(new URL(`landmark-ride/${image.uri}`, root))).toBe(true);
          expect(bytesKey(readFileSync(new URL(`landmark-ride/${image.uri}`, root)))).toBe(want);
          shared.set(image.uri, (shared.get(image.uri) ?? 0) + 1);
        } else {
          expect(bytesOf(ride, image.bufferView)).toBe(want);
        }
      }
    }
    // A shared map is in two files or more.
    expect(shared.size).toBeGreaterThan(0);
    for (const count of shared.values()) expect(count).toBeGreaterThan(1);
  });
});
