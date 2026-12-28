import { describe, it, expect } from "vitest";
import * as T from "three";
import { createPhoneDraw } from "./phone-draw.js";

function mesh(name = "surface-a", z = -4) {
  const g = new T.BufferGeometry();
  // First spans both sides of the frustum. Second is behind the eye.
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute([-12, 0, z, 12, 0, z, 0, 12, z, -1, 0, 4, 1, 0, 4, 0, 1, 4], 3),
  );
  g.setIndex([0, 1, 2, 3, 4, 5]);
  g.computeVertexNormals();
  const o = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ side: T.DoubleSide, color: 0xff9933, roughness: 0.4, metalness: 0.2 }),
  );
  o.matrixAutoUpdate = false;
  o.receiveShadow = true;
  o.name = name;
  return o;
}
function setup(triangles = false) {
  const root = new T.Group(),
    camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  const a = mesh(),
    b = mesh("surface-b");
  b.material = a.material;
  root.add(a, b);
  const draw = createPhoneDraw(root, { triangles });
  const batch = root.children[0];
  const indices = () => {
    draw.update(camera);
    return [...batch.geometry.index.array.slice(0, batch.geometry.drawRange.count)];
  };
  return { root, camera, a, b, batch, draw, indices };
}
describe("Eastside phone draw packing", () => {
  it("retains edge crossings and maps tile offsets without changing source geometry", () => {
    const { indices, a, batch } = setup();
    expect(indices()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(batch.material).toBe(a.material);
    expect(Array.from(a.geometry.index.array)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("keeps the opaque tile order as the camera turns, breaking depth ties by object ID", () => {
    const { indices, camera, a, b } = setup();
    a.frustumCulled = b.frustumCulled = false;
    a.geometry.translate(0, 0, -8);
    b.geometry.translate(0, 0, -2);
    expect(indices()).toEqual([6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5]);
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    expect(indices()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    camera.rotation.y = 0;
    camera.updateMatrixWorld();
    expect(indices()[0]).toBe(6);
    b.geometry.translate(0, 0, -6);
    b.geometry.computeBoundingSphere();
    expect(indices()[0]).toBe(0);
  });
  it("respects live tile visibility and restores triangles after a 180 degree turn", () => {
    const { indices, a, b, batch, camera } = setup();
    a.layers.disable(0);
    b.visible = false;
    expect(indices()).toEqual([]);
    expect(batch.visible).toBe(false);
    a.layers.enable(0);
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    expect(indices()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(batch.visible).toBe(true);
  });
  it("leaves mixed materials and shadow-casting terrain on the old path", () => {
    const root = new T.Group(),
      a = mesh(),
      b = mesh("surface-b");
    root.add(a, b);
    expect(createPhoneDraw(root)).toBeNull();
    b.material = a.material;
    a.castShadow = true;
    expect(createPhoneDraw(root)).toBeNull();
    expect(root.children).toEqual([a, b]);
  });
  it("respects the renderer's original tile sphere and rejects partial draws", () => {
    const root = new T.Group(), tile = mesh();
    root.add(tile);
    tile.geometry.setDrawRange(3, 3);
    expect(createPhoneDraw(root)).toBeNull();
    tile.geometry.setDrawRange(0, Infinity);
    tile.geometry.translate(0, 0, -30);
    const draw = createPhoneDraw(root);
    const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
    draw.update(camera);
    expect(draw.info.triangles).toBe(2);
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    draw.update(camera);
    expect(draw.info.triangles).toBe(0);
  });
});

describe("phone triangle visibility", () => {
  it("rejects a common outside plane, preserves screen crossings and restores on turning", () => {
    const { indices, camera, a, b, batch, draw } = setup(true);
    expect(indices()).toEqual([0, 1, 2, 6, 7, 8]);
    b.visible = false;
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    expect(indices()).toEqual([3, 4, 5]);
    draw.update(camera, null, null, false);
    expect(batch.geometry.drawRange.count).toBe(6);
    expect([...a.geometry.index.array]).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

function crowdFixture() {
  const { draw, camera } = setup(true);
  camera.fov = 90;
  camera.updateProjectionMatrix();
  const group = new T.Group();
  const pose = new T.BufferGeometry();
  // The narrow triangle spans rows, but sits between sample columns
  // at the origin. Move it to x=0.5 to make it cover sample (5.5,5.5).
  pose.setAttribute("position", new T.Float32BufferAttribute([-0.1, -1, -5, 0.1, -1, -5, 0, 1, -5], 3));
  pose.setIndex(Array.from({ length: 9000 }, (_, i) => i % 3));
  const batch = new T.BatchedMesh(3, 6, 18000, new T.MeshStandardMaterial({side: T.DoubleSide}));
  group.add(batch);
  const first = batch.addGeometry(pose);
  const id = batch.addGeometry(pose);
  const slot = batch.addInstance(id);
  const run = (samples = 0) => draw.update(camera, { width: 10, height: 10, samples }, group);
  return { group, draw, camera, first, slot, batch, id, run, count: () => batch.getGeometryRangeAt(id).count };
}

describe("phone crowd visibility", () => {
  it("restores a shared pose when a subviewport moves the sample centers", () => {
    const { draw, camera, group, batch, id, count } = crowdFixture();
    batch.addInstance(id);
    const original = batch.geometry.index.array.slice();
    const target = new T.WebGLRenderTarget(10, 10);
    draw.update(camera, target, group);
    expect(count()).toBe(0);
    // The triangle now crosses column 4.5, the middle of a 9 px viewport.
    target.viewport.set(0, 0, 9, 10);
    draw.update(camera, target, group);
    expect(count()).toBe(9000);
    expect(batch.geometry.index.array).toEqual(original);
    target.viewport.set(0, 0, 10, 10);
    draw.update(camera, target, group);
    expect(count()).toBe(0);
    target.dispose();
  });

  it("restores the exact original pose when another instance can cover a sample", () => {
    const { batch, id, draw, run, count } = crowdFixture();
    const original = batch.geometry.index.array.slice();
    run();
    expect(count()).toBe(0);
    expect(draw.info.crowd.saved).toBe(3000);
    const next = batch.addInstance(id);
    batch.setMatrixAt(next, new T.Matrix4().makeTranslation(0.5, 0, 0));
    run();
    expect(count()).toBe(9000);
    expect(batch.geometry.index.array).toEqual(original);
    batch.setVisibleAt(next, false);
    run();
    expect(count()).toBe(0);
    run(4);
    expect(batch.geometry.index.array).toEqual(original);
  });
  it("preserves the original bounds and handles hidden people, pose changes and disabled passes", () => {
    const { first, batch, id, draw, run, count, slot, camera } = crowdFixture();
    const sphere = batch.getBoundingSphereAt(id, new T.Sphere());
    run();
    expect(batch.getBoundingSphereAt(id, new T.Sphere())).toEqual(sphere);
    batch.setGeometryIdAt(slot, first);
    run();
    expect(count()).toBe(9000);
    expect(batch.getGeometryRangeAt(first).count).toBe(0);
    batch.setVisibleAt(slot, false);
    run();
    expect(batch.getGeometryRangeAt(first).count).toBe(9000);
    batch.setVisibleAt(slot, true);
    run();
    draw.update(camera);
    expect(batch.getGeometryRangeAt(first).count).toBe(9000);
  });
});
