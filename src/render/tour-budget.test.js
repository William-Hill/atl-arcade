import { expect, it } from "vitest";
import * as T from "three";
import { createTourBudget } from "./tour-budget.js";
import { createTrailArtPreparation } from "./prepare-trail-art.js";
import { qualityFor } from "./quality.js";
import { tourEligible, setPhoneStreaming, useResidency } from "./phone-streaming.js";

function mesh(color = 0xff3344) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([-10,0,-3, 10,0,-3, 0,8,-3, -1,0,4, 1,0,4, 0,1,4], 3));
  g.setIndex([0,1,2,3,4,5]);
  g.computeVertexNormals();
  const o = new T.Mesh(g, new T.MeshStandardMaterial({ color, emissive: color, roughness: 0.7, metalness: 0.3, side: T.DoubleSide }));
  o.receiveShadow = true;
  return o;
}

it("retains spanning faces, restores the full index and follows a camera reversal", () => {
  const root = new T.Group(), a = mesh(), b = mesh(0x0011ff);
  root.add(a, b);
  createTourBudget().pack(root);
  expect(root.children.length).toBe(1);
  const o = root.children[0], g = o.geometry, src = g.index.array;
  expect(g.attributes.pigment.getX(0)).toBe(1);
  expect(g.attributes.coating.getZ(6)).toBe(1);
  expect(g.attributes.pigment.getW(6)).toBeCloseTo(0.7);
  expect(g.attributes.coating.getW(6)).toBeCloseTo(0.3);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  for (const first of [0, 3]) {
    o.onBeforeRender(null, root, camera);
    expect(g.drawRange.count).toBe(6);
    expect(g.index.array[0]).toBe(first);
    expect(g.index.array[3]).toBe(first + 6);
    o.onAfterRender();
    expect(g.index.array).toBe(src);
    expect(g.drawRange.count).toBe(Infinity);
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
  }
});

it("keeps hidden, transformed, mapped, pavement and shared geometry independent", () => {
  const root = new T.Group();
  const objects = Array.from({ length: 6 }, () => mesh());
  objects[0].visible = false;
  objects[1].position.x = 3;
  objects[2].material.map = new T.Texture();
  objects[3].name = "Trail_Concrete";
  objects[4].geometry = objects[5].geometry;
  root.add(...objects, mesh(), mesh());
  createTourBudget().pack(root);
  expect(root.children.slice(0, 6)).toEqual(objects);
  expect(root.children.length).toBe(7);
});

it("only opts in to streaming on Eastside phone PBR and respects an explicit opt-out", () => {
  const params = new URLSearchParams("tourbudget=1");
  expect(useResidency(params, true, "phone", true)).toBe(true);
  expect(useResidency(params, true, "high")).toBe(false);
  expect(useResidency(params, false, "phone")).toBe(false);
  params.set("residency", "0");
  expect(useResidency(params, true, "phone", true)).toBe(false);
});

it("skips a face between sample columns only in a full single-sample target", () => {
  const o = mesh(), root = new T.Group();
  o.geometry.attributes.position.array.set([-0.01,0,-8, 0.01,0,-8, 0,1,-8]);
  root.add(o);
  createTourBudget().pack(root);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  for (const [samples, width, count] of [[0, 100, 0], [4, 100, 3], [0, 80, 3]]) {
    const target = { samples, width: 100, height: 100, viewport: new T.Vector4(0, 0, width, 100) };
    o.onBeforeRender({ getRenderTarget: () => target }, root, camera);
    expect(o.geometry.drawRange.count).toBe(count);
    o.onAfterRender();
  }
});

it("preserves UVs and groups by texture identity, leaving blended draws in place", () => {
  const root = new T.Group(), a = mesh(), b = mesh(), c = mesh(), d = mesh();
  for (const o of [a,b,c,d]) {
    o.material.map = new T.Texture();
    o.geometry.setAttribute("uv", new T.BufferAttribute(new Float32Array(12).fill(0.75), 2));
  }
  b.material.map = d.material.map = a.material.map;
  d.material.transparent = true;
  root.add(a,b,c,d);
  createTourBudget().pack(root);
  expect(root.children.slice(0, 2)).toEqual([c,d]);
  const batch = root.children[2];
  expect(batch.material.map).toBe(a.material.map);
  expect(batch.geometry.attributes.uv.getX(8)).toBe(0.75);
});

it("warms the same material that is attached for a streamed package", async () => {
  const root = new T.Group();
  root.userData.activationId = "test-package";
  root.add(mesh(), mesh());
  const tour = createTourBudget();
  const oldFrame = globalThis.requestAnimationFrame;
  const compiled = [];
  setPhoneStreaming(null, tour);
  try {
    globalThis.requestAnimationFrame = cb => cb();
    const prepare = createTrailArtPreparation({
      getRenderTarget: () => null,
      compileAsync: model => compiled.push(...model.children.map(o => o.material)),
    }, new T.Scene(), new T.PerspectiveCamera(), () => false);
    await prepare(root);
    tour.pack(root);
    expect(root.children).toHaveLength(1);
    expect(compiled).toHaveLength(1);
    expect(compiled[0]).toBe(root.children[0].material);
  } finally {
    setPhoneStreaming(null);
    if (oldFrame) globalThis.requestAnimationFrame = oldFrame;
    else delete globalThis.requestAnimationFrame;
  }
});

it("keeps implicit settings together on the confirmed phone tier", () => {
  const params = new URLSearchParams("tourbudget=1");
  const device = { touch: true, width: 390, height: 844 };
  for (const [gpu, shadows, far, expected] of [
    ["SwiftShader", false, false, false], ["Apple GPU", false, false, true],
    ["Apple GPU", true, false, false], ["Apple GPU", false, true, false],
  ]) {
    const tier = qualityFor(null, gpu, device);
    const eligible = tourEligible(params, true, tier, shadows, far);
    expect(eligible).toBe(expected);
    expect(useResidency(params, true, tier, eligible)).toBe(expected);
  }
  params.set("residency", "1");
  expect(useResidency(params, true, "phone", false)).toBe(true);
  expect(tourEligible(new URLSearchParams(), true, "phone", false, false)).toBe(false);
});
