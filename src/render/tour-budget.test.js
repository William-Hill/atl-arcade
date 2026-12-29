import { expect, it, vi } from "vitest";
import * as T from "three";
import { createTourBudget } from "./tour-budget.js";
import { createTrailArtPreparation } from "./prepare-trail-art.js";
import { qualityFor } from "./quality.js";
import { eastsideTrials, tourEligible, setPhoneStreaming, useResidency } from "./phone-streaming.js";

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

it("batches facade tiles only on tour and follows replacement, build-in and camera reversals", async () => {
  const { createPhoneDraw } = await import("./phone-draw.js");
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  for (const tour of [null, createTourBudget()]) {
    const root = new T.Group(), ground = mesh(), a = mesh(), b = mesh();
    a.material = b.material;
    a.castShadow = b.castShadow = true;
    ground.name = "surface-a";
    a.name = "building-a";
    b.name = "building-b";
    for (const o of [ground, a, b]) o.matrixAutoUpdate = false;
    root.add(ground, a, b);
    setPhoneStreaming(null, tour);
    try {
      const draw = createPhoneDraw(root, { triangles: true });
      if (!tour) {
        expect(root.children).toContain(a);
        expect(root.children).toContain(b);
        continue;
      }
      const batch = root.getObjectByName("building-drawpack");
      expect(batch.material).toBe(a.material);
      expect(draw.info.buildings.tiles).toBe(2);
      const indices = () => {
        draw.update(camera);
        expect(draw.info.buildings.triangles).toBe(batch.geometry.drawRange.count / 3);
        return [...batch.geometry.index.array.slice(0, batch.geometry.drawRange.count)];
      };
      expect(indices()).toEqual([0,1,2,6,7,8]);
      b.visible = false;
      a.userData.moving = true;
      expect(indices()).toEqual([0,1,2,3,4,5]);
      delete a.userData.moving;
      camera.rotation.y = Math.PI;
      camera.updateMatrixWorld();
      expect(indices()).toEqual([3,4,5]);
      a.layers.disable(0);
      expect(indices()).toEqual([]);
      b.visible = true;
      expect(indices()).toEqual([9,10,11]);
    } finally {
      setPhoneStreaming(null);
    }
  }
});

it("rebuilds a distant panel's height grid when returning to it", async () => {
  const { createGroundCull } = await import("./ground-cull.js");
  const cull = createGroundCull(), panel = mesh();
  panel.name = "Trail_Concrete";
  panel.geometry.attributes.position.array.set([-1,0,0, 1,0,0, 0,0,2]);
  panel.position.y = 0.03;
  cull.add(panel);
  const hit = { height: 0 };
  const index = panel.geometry.index;
  let reads = 0;
  const getX = index.getX.bind(index);
  index.getX = i => { reads++; return getX(i); };
  setPhoneStreaming(null, createTourBudget());
  try {
    for (let trip = 1; trip <= 2; trip++) {
      expect(cull.skateGround(hit, 0, 1).height).toBeCloseTo(0.03);
      expect(cull.skateGround(hit, 0, 5)).toBe(hit);
      expect(cull.skateGround(hit, 0, 1).height).toBeCloseTo(0.03);
      expect(reads).toBe(trip * index.count);
      expect(cull.skateGround(hit, 0, 100)).toBe(hit);
    }
  } finally {
    setPhoneStreaming(null);
  }
});

it("rejects only subpixel faces that miss every candidate center, in either winding", () => {
  const root = new T.Group(), o = mesh();
  root.add(o);
  createTourBudget().pack(root);
  const camera = new T.PerspectiveCamera(90, 1, 0.1, 100);
  const target = { samples: 0, width: 100, height: 100, viewport: new T.Vector4(0, 0, 100, 100) };
  const renderer = { getRenderTarget: () => target };
  const g = o.geometry;
  // The bounds include (50.5,50.5). Move the diagonal across it.
  for (const [size, count] of [[0.7, 0], [0.95, 3], [1.2, 3]]) {
    const d = size * 10 / 50;
    g.attributes.position.array.set([0,0,-10, d,0,-10, 0,d,-10]);
    for (const order of [[0,1,2], [2,1,0]]) {
      g.index.array.set(order);
      o.onBeforeRender(renderer, root, camera);
      expect(g.drawRange.count).toBe(count);
      o.onAfterRender();
      expect([...g.index.array.slice(0, 3)]).toEqual(order);
    }
  }
});

it("reuses a static projection and invalidates it on target, transform and attribute changes", () => {
  const root = new T.Group(), o = mesh(), g = o.geometry;
  root.add(o);
  createTourBudget({ batch: true }).pack(root);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  const target = new T.WebGLRenderTarget(100, 100);
  const src = g.index.array;
  g.attributes.position.array.set([-0.01,0,-8, 0.01,0,-8, 0,1,-8]);
  const reads = vi.spyOn(g.attributes.position, "getX");
  function draw(cached = false) {
    reads.mockClear();
    o.onBeforeRender({ getRenderTarget: () => target }, root, camera);
    expect(reads).toHaveBeenCalledTimes(cached ? 0 : g.attributes.position.count);
    const result = [...g.index.array.slice(0, g.drawRange.count)];
    o.onAfterRender();
    expect(g.index.array).toBe(src);
    expect(g.drawRange.count).toBe(Infinity);
    return result;
  }
  expect(draw()).toEqual([]);
  target.samples = 4;
  expect(draw()).toEqual([0,1,2]);
  expect(draw(true)).toEqual([0,1,2]);
  expect(g.index.version).toBe(0);
  o.matrixWorld.makeRotationY(Math.PI);
  expect(draw()).toEqual([3,4,5]);
  expect(draw(true)).toEqual([3,4,5]);
  g.attributes.position.setXYZ(3, 0, 0, -4);
  g.attributes.position.setXYZ(4, 1, 0, -4);
  g.attributes.position.setXYZ(5, 0, 1, -4);
  g.attributes.position.needsUpdate = true;
  expect(draw()).toEqual([]);
  o.matrixWorld.identity();
  target.samples = 0;
  expect(draw()).toEqual([3,4,5]);
  src.set([0,1,2], 3);
  g.index.needsUpdate = true;
  expect(draw()).toEqual([]);
  reads.mockRestore();
  target.dispose();
});

it("matches every stock index through tile swaps, skipped uploads and camera changes", async () => {
  const { createPhoneDraw } = await import("./phone-draw.js");
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  function setup(batch) {
    const root = new T.Group(), tiles = [mesh(), mesh(), mesh()];
    for (const [i, o] of tiles.entries()) {
      o.name = "surface-" + i;
      o.material = tiles[0].material;
      o.matrixAutoUpdate = false;
      o.geometry = new T.PlaneGeometry(12, 12, 12, 12).translate(i, 0, -6 - 8*i);
      root.add(o);
    }
    setPhoneStreaming(null, createTourBudget({ batch }));
    const draw = createPhoneDraw(root, { triangles: true });
    return { draw, tiles, g: root.children[0].geometry };
  }
  try {
    const stock = setup(false), fast = setup(true);
    const gpu = new Uint32Array(fast.g.index.count);
    for (const [i, yaw] of [0,0,0.2,0.4,0,Math.PI,0,0.12,0].entries()) {
      camera.rotation.y = yaw;
      camera.updateMatrixWorld();
      for (const { draw, tiles } of [stock, fast]) {
        tiles[1].visible = i !== 3;
        tiles[0].userData.moving = i === 6;
        draw.update(camera, null, null, i !== 7);
      }
      const { index, drawRange } = fast.g;
      expect(drawRange.count).toBe(stock.g.drawRange.count);
      if (i === 1) expect(index.updateRanges).toHaveLength(0);
      if (i === 2) continue;
      for (const { start, count } of index.updateRanges) {
        gpu.set(index.array.subarray(start, start + count), start);
      }
      index.clearUpdateRanges();
      expect(gpu.slice(0, drawRange.count)).toEqual(stock.g.index.array.slice(0, drawRange.count));
    }
  } finally {
    setPhoneStreaming(null);
  }
});

it("drops cached clips after updating an interleaved position buffer", () => {
  const root = new T.Group(), o = mesh(), g = o.geometry;
  const data = new T.InterleavedBuffer(g.attributes.position.array, 3);
  const pos = new T.InterleavedBufferAttribute(data, 3, 0);
  g.setAttribute("position", pos);
  root.add(o);
  createTourBudget({ batch: true }).pack(root);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  function draw() {
    o.onBeforeRender({ getRenderTarget: () => null }, root, camera);
    const result = [...g.index.array.slice(0, g.drawRange.count)];
    o.onAfterRender();
    return result;
  }
  expect(draw()).toEqual([0, 1, 2]);
  for (let i = 3; i < 6; i++) pos.setZ(i, -4);
  pos.needsUpdate = true;
  expect(draw()).toEqual([0, 1, 2, 3, 4, 5]);
});

it.each([
  ["tourheap", "tourHeap", "phone"],
  ["tourbatch", "batch", "phone"],
  ["tourframe", "tourFrame", "high"],
  ["tourresolve", "resolveScene", "high"],
  ["tourpaths", "reusePath", "both"],
])("gates %s independently on the supported Eastside tiers", (flag, key, tier) => {
  for (const quality of ["low", "phone", "high"]) {
    for (const budget of [false, true]) {
      for (const value of [null, "0", "1", "true"]) {
        const params = new URLSearchParams();
        if (budget) params.set("tourbudget", "1");
        if (value !== null) params.set(flag, value);
        const { eligible, ...options } = eastsideTrials(params, true, quality, false, false);
        expect(eligible).toBe(quality === "phone" && budget);
        const allowed = tier === "both" || (tier === "phone" ? eligible : quality === "high");
        expect(Object.keys(options).filter(k => options[k])).toEqual(allowed && value === "1" ? [key] : []);
        expect(eastsideTrials(params, false, quality, false, false)[key]).toBe(false);
        if (tier === "phone") {
          expect(eastsideTrials(params, true, quality, true, false)[key]).toBe(false);
          expect(eastsideTrials(params, true, quality, false, true)[key]).toBe(false);
        }
        params.set("view", "iso");
        if (tier === "phone" || key === "resolveScene") expect(eastsideTrials(params, true, quality, false, false)[key]).toBe(false);
      }
    }
  }
});
