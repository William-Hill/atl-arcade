import { expect, it } from "vitest";
import * as T from "three";
import { createTourBudget } from "./tour-budget.js";

it("matches the ordered tour indices across moving views, shared vertices and MSAA", () => {
  const camera = new T.PerspectiveCamera(64, 1.7, 0.1, 110);
  const target = new T.WebGLRenderTarget(640, 376);
  const renderer = { getRenderTarget: () => target };
  function fixture(batch) {
    const root = new T.Group();
    const g = new T.PlaneGeometry(130, 20, 128, 5).translate(0, 0, -12);
    // The final partial block reaches back into the first and last pages.
    g.setIndex([...g.index.array, 0, 128, 772]);
    const o = new T.Mesh(g, new T.MeshStandardMaterial());
    root.add(o);
    createTourBudget({ batch }).pack(root);
    return (edit = false) => {
      if (edit) {
        g.index.array.set([128, 0, 1], 0);
        g.index.needsUpdate = true;
        g.attributes.position.setXYZ(128, 0, 1, -6);
        g.attributes.position.needsUpdate = true;
      }
      o.onBeforeRender(renderer, root, camera);
      const result = g.index.array.slice(0, g.drawRange.count);
      o.onAfterRender();
      return result;
    };
  }
  const stock = fixture(false), fast = fixture(true);
  for (let i = 0; i < 32; i++) {
    camera.position.x = 45 * Math.sin(i);
    camera.rotation.y = i * 0.23;
    camera.updateMatrixWorld();
    target.samples = i % 2 ? 4 : 0;
    expect(fast()).toEqual(stock());
  }
  camera.position.x = 0;
  camera.rotation.y = 0;
  camera.updateMatrixWorld();
  expect(fast()).toEqual(stock());
  expect(fast(true)).toEqual(stock(true));
  target.dispose();
});

it("projects scattered pages and rebuilds the page list after an index-only edit", () => {
  const root = new T.Group(), g = new T.BufferGeometry();
  const p = new T.BufferAttribute(new Float32Array(10 * 64 * 3), 3);
  g.setAttribute("position", p);
  for (let i = 0; i < 10; i++) {
    const z = i === 9 ? 6 : -6;
    p.setXYZ(64*i, -1, 0, z);
    p.setXYZ(64*i+1, 1, 0, z);
    p.setXYZ(64*i+2, 0, 1, z);
  }
  // One block spans nine distinct pages, then a cached partial block.
  const indices = Array.from({ length: 192 }, (_, i) => (Math.floor(i/3) % 9)*64 + i%3);
  g.setIndex([...indices, 0, 1, 2, 0, 1, 2]);
  const o = new T.Mesh(g, new T.MeshStandardMaterial());
  root.add(o);
  createTourBudget({ batch: true }).pack(root);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
  function draw() {
    o.onBeforeRender(null, root, camera);
    const result = [...g.index.array.slice(0, g.drawRange.count)];
    o.onAfterRender();
    return result;
  }
  expect(draw()).toEqual([...indices, 0, 1, 2, 0, 1, 2]);
  g.index.array.set([576, 577, 578], 192);
  g.index.needsUpdate = true;
  expect(draw()).toEqual([...indices, 0, 1, 2]);
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  expect(draw()).toEqual([576, 577, 578]);
});
