import { compactPavement, tourBudget } from "./phone-streaming.js";
import * as THREE from "three";
import { heightNear, isPavement, triangleGrid, worldTriangles } from "./overlay-depth.js";

// A view test for static ground meshes (#490).
//
// The renderer culls each mesh with the bounding sphere of its geometry. A
// surface tile or a pavement mesh of a streamed package is one long strip,
// so its sphere is much larger than the strip, and the renderer draws it
// when the camera looks away. This test uses the box of the mesh.
//
// Only a mesh that casts no shadow is registered: a hidden mesh is hidden
// from the shadow pass too, and a caster out of the view can still put a
// shadow in the view.
//
// The test sets the render layer of the mesh, not `visible`, because the
// level view and the package loaders own `visible`.

const SHOWN = 1; // Layer 0, the layer of the camera.

export function createGroundCull() {
  const entries = [];
  const pavement = [];
  // The instances of a batch (tile-batch.js): { box, setSeen(seen) }.
  const items = [];
  const info = { meshes: 0, hidden: 0 };

  // Registers each mesh of `root` that casts no shadow. Call it after the
  // world matrices of `root` are final (a static model).
  function add(root) {
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      if (!object.isMesh || object.castShadow || object.isSkinnedMesh || object.isInstancedMesh || object.isBatchedMesh) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      const box = new THREE.Box3().copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
      entries.push({ object, box });
      if (isPavement(object.userData.name ?? object.name)) pavement.push({ object, box });
    });
    info.meshes = entries.length + items.length;
  }

  // Registers the tiles of a batch (createTileBatch). A batch is one object
  // for the renderer, so each tile gets the box test here.
  function addBatch(batch) {
    batch.ids.forEach((id, i) => items.push({ box: batch.box(i), setSeen: (seen) => batch.setSeen(i, seen) }));
    info.meshes = entries.length + items.length;
  }

  // Streamed concrete sits a few centimetres above the collision surface.
  // Query only the panels under the player, indexing each on first use.
  // Package visibility matters, camera culling doesn't.
  function skateGround(hit, x, z) {
    if (!hit) return hit;
    let height = hit.height;
    for (const panel of pavement) {
      const { min, max } = panel.box;
      if (x < min.x || x > max.x || z < min.z || z > max.z) {
        // Keep a margin for the other wheel probes. On return the same
        // immutable pavement recreates its grid before the height query.
        if (tourBudget && panel.grid &&
            (x < min.x - 8 || x > max.x + 8 || z < min.z - 8 || z > max.z + 8)) panel.grid = null;
        continue;
      }
      let parent = panel.object;
      while (parent?.visible) parent = parent.parent;
      if (parent) continue;
      panel.grid ??= triangleGrid([worldTriangles(panel.object)], compactPavement);
      const top = heightNear(panel.grid, x, hit.height, z);
      // Leave decks, ledges and other levels to the ground sampler.
      if (top !== null && top > height && top - hit.height < 0.06) height = top;
    }
    return height === hit.height ? hit : { ...hit, height, pavement: true };
  }

  // Call once per frame after the camera moves, with the view cull of the frame.
  // A mesh with userData.moving (the build-in, which moves it away from its
  // box) stays shown until the flag goes away.
  function update(viewCull) {
    let hidden = 0;
    for (const { object, box } of entries) {
      const seen = object.userData.moving === true || viewCull.seesBox(box);
      object.layers.mask = seen ? SHOWN : 0;
      if (!seen) hidden += 1;
    }
    for (const item of items) {
      const seen = viewCull.seesBox(item.box);
      item.setSeen(seen);
      if (!seen) hidden += 1;
    }
    info.hidden = hidden;
  }

  // Shows each mesh again (for a camera that the cull did not test).
  function reset() {
    for (const { object } of entries) object.layers.mask = SHOWN;
    for (const item of items) item.setSeen(true);
    info.hidden = 0;
  }

  return { add, addBatch, update, reset, info, skateGround };
}

// The ground cull of the play scene. The level view and the package loaders
// register their meshes here; the frame loop updates it.
export const groundCull = createGroundCull();
