import * as THREE from "three";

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
  const info = { meshes: 0, hidden: 0 };

  // Registers each mesh of `root` that casts no shadow. Call it after the
  // world matrices of `root` are final (a static model).
  function add(root) {
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      if (!object.isMesh || object.castShadow || object.isSkinnedMesh || object.isInstancedMesh || object.isBatchedMesh) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      entries.push({ object, box: new THREE.Box3().copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld) });
    });
    info.meshes = entries.length;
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
    info.hidden = hidden;
  }

  // Shows each mesh again (for a camera that the cull did not test).
  function reset() {
    for (const { object } of entries) object.layers.mask = SHOWN;
    info.hidden = 0;
  }

  return { add, update, reset, info };
}

// The ground cull of the play scene. The level view and the package loaders
// register their meshes here; the frame loop updates it.
export const groundCull = createGroundCull();
