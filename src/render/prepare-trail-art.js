import { WebGLRenderTarget } from "three";

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

// Prepare the streamed meshes before replacing the base scenery. In the
// visible pass, the first draw would otherwise upload all their textures and
// ask the driver for freshly linked shaders in one frame.
export function createTrailArtPreparation(renderer, scene, camera, usesPost) {
  const target = new WebGLRenderTarget(1, 1);
  const uploaded = new WeakSet();
  let pending = Promise.resolve();

  async function prepare(model) {
    const textures = new Set();
    model.traverseVisible((object) => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value?.isTexture && !uploaded.has(value)) textures.add(value);
        }
      }
    });
    for (const texture of textures) {
      await nextFrame();
      renderer.initTexture(texture);
      uploaded.add(texture);
    }
    await nextFrame();
    const previous = renderer.getRenderTarget();
    let compiled;
    try {
      // Three selects different color and tone-mapping programs offscreen.
      if (usesPost()) renderer.setRenderTarget(target);
      compiled = renderer.compileAsync(model, camera, scene);
    } finally {
      if (renderer.getRenderTarget() !== previous) renderer.setRenderTarget(previous);
    }
    await compiled;
  }

  return (model) => {
    pending = pending.then(() => prepare(model)).catch((error) => {
      console.warn("Trail art prewarming failed", error);
    });
    return pending;
  };
}
