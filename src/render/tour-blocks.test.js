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
