import * as THREE from "three";
import { concreteClassPatch, windowLightPatch } from "./landmark-models.js";
import { createFarTrees } from "./far-trees.js";
import { atlasMaterial } from "./ped-variants.js";

// The opening GLBs arrive after frame one. Submit their program variants
// while the CPU builds Eastside. Only the presence of a map, vertex format,
// material patches and draw mode affect these programs, not the GLB bytes.
export function prepareOpeningPrograms(renderer, scene, lights) {
  const camera = new THREE.PerspectiveCamera();
  const target = new THREE.WebGLRenderTarget(1, 1);
  const previous = renderer.getRenderTarget();
  const geometry = new THREE.PlaneGeometry();
  const texture = new THREE.Texture();
  const maps = { map: texture, normalMap: texture, roughnessMap: texture, metalnessMap: texture };
  const standard = (options) => new THREE.MeshStandardMaterial(options);
  const mesh = new THREE.Mesh(geometry, null);
  const instance = new THREE.InstancedMesh(geometry, null, 1);
  const batch = new THREE.BatchedMesh(1, 4, 6, null);
  const rig = new THREE.SkinnedMesh(geometry, null);
  function submit(object, material) {
    object.material = material;
    renderer.compile(object, camera, scene);
  }
  function shadow(object, map, side = THREE.DoubleSide) {
    object.material = new THREE.MeshDepthMaterial({ map, side });
    renderer.compile(object, camera, lights);
  }
  try {
    renderer.setRenderTarget(target);
    // Landmark sections use both RGB and RGBA vertex colors.
    for (const channels of [3, 4]) {
      geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(4 * channels), channels));
      submit(mesh, standard({ vertexColors: true }));
      submit(mesh, standard({ ...maps, vertexColors: true }));
      const windows = standard({ ...maps, vertexColors: true, emissiveMap: texture });
      windowLightPatch(windows, { value: 0 }, false);
      submit(mesh, windows);
    }
    submit(mesh, concreteClassPatch(standard({ ...maps, vertexColors: true })));
    // Trail art and the alpha-tested bridge fence have RGBA colors and
    // double-sided faces. The distant PCM windows use the cell-lit patch.
    const twoSided = { side: THREE.DoubleSide, vertexColors: true };
    submit(mesh, standard(twoSided));
    submit(mesh, standard({ ...twoSided, map: texture, normalMap: texture }));
    submit(mesh, standard({ ...maps, ...twoSided }));
    submit(mesh, standard({ ...twoSided, map: texture, alphaTest: 0.5 }));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(12), 3));
    const farWindows = standard({ map: texture, emissiveMap: texture, vertexColors: true });
    windowLightPatch(farWindows, { value: 0 }, true);
    submit(mesh, farWindows);
    geometry.deleteAttribute("color");
    submit(mesh, standard({ side: THREE.DoubleSide }));
    submit(mesh, standard(maps));
    submit(mesh, new THREE.MeshBasicMaterial());
    submit(mesh, standard({ side: THREE.DoubleSide, map: texture, normalMap: texture }));
    shadow(mesh, texture, THREE.BackSide);
    shadow(mesh, null);

    // Street furniture, vehicles, walker rigs, stroller and atlas crowd.
    const glb = standard({ ...maps, side: THREE.DoubleSide });
    submit(instance, glb);
    submit(rig, glb);
    submit(mesh, glb);
    batch.addInstance(batch.addGeometry(geometry));
    submit(batch, glb);
    // The one-pixel crowd index upload has no scene lights or maps.
    batch.material = new THREE.MeshDepthMaterial();
    renderer.compile(batch, camera, new THREE.Scene());
    const trees = createFarTrees([], {}, { near: 1, map: texture });
    renderer.compile(trees.mesh, camera, scene);
    trees.mesh.geometry.dispose();
    trees.mesh.dispose();
    shadow(instance, texture);
    shadow(mesh, texture);
    shadow(batch, texture, THREE.BackSide);
    shadow(batch, texture);
    batch.setColorAt(0, new THREE.Color());
    submit(batch, atlasMaterial(glb, texture));
    shadow(batch, texture);
    // The leash starts with an empty geometry until both ends are in view.
    mesh.geometry = new THREE.BufferGeometry();
    submit(mesh, standard());
    shadow(mesh, null, THREE.BackSide);
    renderer.getContext().flush();
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
    geometry.dispose();
    batch.dispose();
    instance.dispose();
  }
}

// Start the level programs as soon as geometry exists. Match the offscreen
// output of the post chain while the real render targets are still pending.
export function prepareLevel(renderer, scene, root) {
  const target = new THREE.WebGLRenderTarget(1, 1);
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.compile(root, new THREE.PerspectiveCamera(), scene);
    renderer.getContext().flush();
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
  }
}

// Once the camera, lights and post chain exist, submit remaining variants.
// On ANGLE even a linked program can stall on the first uniform query.
// Only visit programs the driver has already finished.
export function prepareScene(renderer, scene, camera, target, firstFrame) {
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target ?? null);
    renderer.compile(scene, camera);
  } finally {
    renderer.setRenderTarget(previous);
  }
  function cacheUniforms() {
    for (const program of renderer.info.programs) {
      if (program.isReady()) program.getUniforms();
    }
  }
  cacheUniforms();
  // Some scene materials finish linking during the first draw but are
  // outside its frustum. Cache them before streamed uploads fill the GPU
  // queue and a uniform query has to wait behind those uploads.
  firstFrame.then(cacheUniforms);
}

// Keep the network requests concurrent. Once files arrive, admit one GLTF
// dependency graph per frame so their decode callbacks don't all run
// between the same two draws. The street kit has its own assembly steps.
export function openingPacer(perFrame = 1) {
  let submitted = 0;
  let turn = Promise.resolve();
  return () => ({
    name: "ATL_opening_pacer",
    beforeRoot() {
      if (submitted++ % perFrame === 0) turn = turn.then(() => new Promise(requestAnimationFrame));
      return turn;
    },
  });
}
