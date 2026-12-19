import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { attributeKey, createTileBatch, tileBatchGroups, tileDraws } from "./tile-batch.js";
import { createGroundCull } from "./ground-cull.js";
import { createViewCull } from "./view-cull.js";

// A flat tile of `quads` squares (4 m) in a row from (x, z) toward +x.
function tile(x, z, quads = 1, { uv = true } = {}) {
  const positions = [];
  const indices = [];
  for (let q = 0; q < quads; q += 1) {
    const x0 = x + q * 4;
    const base = q * 4;
    positions.push(x0, 0, z, x0 + 4, 0, z, x0, 0, z + 4, x0 + 4, 0, z + 4);
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  if (uv) geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(quads * 8), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const material = new THREE.MeshBasicMaterial();

describe("tile batch", () => {
  it("gives the attribute set of a geometry as a key", () => {
    expect(attributeKey(tile(0, 0))).toBe("normal:3,position:3,uv:2");
    expect(attributeKey(tile(0, 0, 1, { uv: false }))).toBe("normal:3,position:3");
  });

  it("puts the tiles with the same attributes in one group and adds their sizes", () => {
    const groups = tileBatchGroups([
      { attributes: "a", vertices: 4, indices: 6 },
      { attributes: "b", vertices: 8, indices: 12 },
      { attributes: "a", vertices: 12, indices: 18 },
    ]);
    expect(groups).toEqual([
      { key: "a", tiles: [0, 2], vertices: 16, indices: 24 },
      { key: "b", tiles: [1], vertices: 8, indices: 12 },
    ]);
  });

  it("draws a tile only when it is shown and seen", () => {
    expect(tileDraws(true, true)).toBe(true);
    expect(tileDraws(true, false)).toBe(false);
    expect(tileDraws(false, true)).toBe(false);
  });

  it("makes one batch with one instance and one geometry for each tile", () => {
    const tiles = [0, 1, 2, 3, 4].map((i) => ({ id: `${i},0`, geometry: tile(i * 50, 0, i + 1) }));
    const batch = createTileBatch(tiles, material, { name: "surface-far" });
    expect(batch.meshes).toHaveLength(1);
    const [mesh] = batch.meshes;
    expect(mesh.isBatchedMesh).toBe(true);
    expect(mesh.name).toBe("surface-far");
    expect(mesh.material).toBe(material);
    expect(mesh.instanceCount).toBe(5);
    expect(mesh.maxInstanceCount).toBe(5);
    // The batch holds the vertices and the indices of all the tiles, no more.
    expect(mesh.geometry.attributes.position.count).toBe(4 * (1 + 2 + 3 + 4 + 5));
    expect(mesh.geometry.index.count).toBe(6 * (1 + 2 + 3 + 4 + 5));
    expect(batch.info).toEqual({ tiles: 5, batches: 1, drawn: 5 });
    expect(batch.ids).toEqual(["0,0", "1,0", "2,0", "3,0", "4,0"]);
  });

  it("keeps each tile as a spatial group with its own box and geometry range", () => {
    const tiles = [0, 1, 2].map((i) => ({ id: i, geometry: tile(i * 50, 10, 2) }));
    const batch = createTileBatch(tiles, material);
    const [mesh] = batch.meshes;
    const box = new THREE.Box3();
    tiles.forEach((t, i) => {
      expect(batch.box(i).min.toArray()).toEqual([i * 50, 0, 10]);
      expect(batch.box(i).max.toArray()).toEqual([i * 50 + 8, 0, 14]);
      // The box that three.js culls instance `i` with is the box of tile `i`.
      mesh.getBoundingBoxAt(i, box);
      expect(box.equals(batch.box(i))).toBe(true);
      expect(mesh.getGeometryRangeAt(i).indexCount).toBe(12);
    });
    expect(mesh.perObjectFrustumCulled).toBe(true);
    // The box of the batch covers all the tiles.
    expect(mesh.boundingBox.min.x).toBe(0);
    expect(mesh.boundingBox.max.x).toBe(108);
  });

  it("makes one batch for each attribute set", () => {
    const tiles = [
      { id: "a", geometry: tile(0, 0) },
      { id: "b", geometry: tile(50, 0, 1, { uv: false }) },
      { id: "c", geometry: tile(100, 0) },
    ];
    const batch = createTileBatch(tiles, material);
    expect(batch.meshes.map((m) => m.instanceCount)).toEqual([2, 1]);
    expect(batch.info.batches).toBe(2);
    batch.setShown(1, false);
    expect(batch.meshes[1].getVisibleAt(0)).toBe(false);
    expect(batch.meshes[0].getVisibleAt(0)).toBe(true);
    expect(batch.meshes[0].getVisibleAt(1)).toBe(true);
  });

  it("starts hidden with shown: false, and shows a tile that is shown and seen", () => {
    const tiles = [0, 1].map((i) => ({ id: i, geometry: tile(i * 50, 0) }));
    const batch = createTileBatch(tiles, material, { shown: false });
    const [mesh] = batch.meshes;
    expect(batch.info.drawn).toBe(0);
    expect(mesh.getVisibleAt(0)).toBe(false);
    batch.setShown(0, true);
    expect(mesh.getVisibleAt(0)).toBe(true);
    expect(mesh.getVisibleAt(1)).toBe(false);
    batch.setSeen(0, false);
    expect(mesh.getVisibleAt(0)).toBe(false);
    expect(batch.draws(0)).toBe(false);
    // A tile that is not shown stays hidden when the view test sees it.
    batch.setSeen(1, true);
    expect(mesh.getVisibleAt(1)).toBe(false);
    batch.setSeen(0, true);
    expect(mesh.getVisibleAt(0)).toBe(true);
    expect(batch.info.drawn).toBe(1);
  });

  it("gets the box view test of the ground cull for each tile", () => {
    // Tile 0 is ahead of the camera, tile 1 is behind it.
    const tiles = [{ id: "ahead", geometry: tile(-2, -30) }, { id: "behind", geometry: tile(-2, 30) }];
    const batch = createTileBatch(tiles, material);
    const cull = createGroundCull();
    cull.addBatch(batch);
    expect(cull.info.meshes).toBe(2);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 650);
    camera.position.set(0, 2, 0);
    camera.lookAt(0, 2, -10);
    camera.updateMatrixWorld(true);
    const view = createViewCull();
    view.update(camera);
    cull.update(view);
    expect(batch.draws(0)).toBe(true);
    expect(batch.draws(1)).toBe(false);
    expect(cull.info.hidden).toBe(1);
    cull.reset();
    expect(batch.draws(1)).toBe(true);
    expect(cull.info.hidden).toBe(0);
  });
});

// The far ground batch and the ground tiles are two shader variants of one
// material: three.js calls onBeforeCompile one time for each (#494 review).
describe("toon ground material with two shader variants", () => {
  it("gives each variant the wetness uniform that the weather writes", async () => {
    const { createSurfaceMaterial } = await import("./geo-view.js");
    const material = createSurfaceMaterial(null, { maps: new Array(16).fill(null) });
    const variant = () => {
      const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
      material.onBeforeCompile(shader);
      return shader;
    };
    const [tiles, batch] = [variant(), variant()];
    material.userData.uWet.value = 0.8;
    expect(tiles.uniforms.uWet.value).toBe(0.8);
    expect(batch.uniforms.uWet.value).toBe(0.8);
    expect(batch.uniforms.uWet).toBe(material.userData.uWet);
  });
});
