import { phoneModelBytes } from "./phone-model-bytes.js";
import { bodyFor, modelScale } from "../sim/skate/body.js";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import dracoWrapperUrl from "three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url";
import dracoWasmUrl from "three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url";
import { prepareMarcusDetail } from "./marcus-detail.js";
import { compactMarcusFace, marcusControls } from "./marcus-model.js";
import { marcusDances } from "./marcus-dances.js";
import { prepareFingers } from "./marcus-fingers.js";
import { withSwagSurf } from "./swag-surf.js";
import { attachFace } from "./skater-face.js";
import { alignNiaClips, attachNia } from "./nia.js";

// The shipped skater models. Vite bundles each GLB as an asset.
export const SKATER_MODELS = {
  nia: new URL("../../assets/skaters/nia/hero/skater-transfer.glb", import.meta.url).href,
  marcus: new URL("../../assets/skaters/marcus/skater-transfer.glb", import.meta.url).href,
};

// Desktop-only repaired response and skin candidates (#107, #458, #459).
// A URL reference emits the assets without preloading them on ordinary rides.
const REPAIR_MODELS = {
  nia: new URL("../../assets/skaters/repair-preview/nia.glb", import.meta.url).href,
  marcus: new URL("../../assets/skaters/repair-preview/marcus.glb", import.meta.url).href,
};

// Phone models (#74) keep the compact body and the same skeleton and clip names.
export const SKATER_MODELS_SMALL = {
  nia: new URL("../../assets/skaters/nia/skater-1024.glb", import.meta.url).href,
  marcus: new URL("../../assets/skaters/marcus/skater-1024.glb", import.meta.url).href,
};

// NPCs use the compact rig and textures with the matching far LOD.
const SKATER_MODELS_NPC = {
  nia: new URL("../../assets/skaters/nia/skater-npc.glb", import.meta.url).href,
  marcus: new URL("../../assets/skaters/marcus/skater-npc.glb", import.meta.url).href,
};

// The LOD1 models for far NPC skaters (#280): about 3,000 triangles in place
// of about 18,000, made by scripts/skater-lod.mjs. A LOD1 file holds only
// the simplified skinned mesh and the skin (the same 65 joints, in the same
// order) with vertex colors. It has no textures and no clips: the game binds
// the LOD1 mesh to the skeleton of the LOD0 clone, so the LOD0 clips move it.
export const SKATER_MODELS_LOD1 = {
  nia: new URL("../../assets/skaters/nia/skater-lod1.glb", import.meta.url).href,
  marcus: new URL("../../assets/skaters/marcus/skater-lod1.glb", import.meta.url).href,
};

// Pure: the model URL for a skater. `small` picks the 1024 px variant.
export function skaterModelUrl(name, { small = false, npc = false, preview = false } = {}) {
  if (npc) return SKATER_MODELS_NPC[name] ?? null;
  if (preview && !small) return REPAIR_MODELS[name] ?? null;
  return (small ? SKATER_MODELS_SMALL[name] : null) ?? SKATER_MODELS[name] ?? null;
}

// The GLB faces +z (the glTF convention). The controller faces +x at yaw 0,
// so the wrapper turns the model by +90 degrees about y.
export const MODEL_YAW = Math.PI / 2;

let dracoLoader = null;

// Vite serves the Draco decoder from node_modules. No CDN.
export function getDracoLoader() {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath({ js: dracoWrapperUrl, wasm: dracoWasmUrl });
  }
  return dracoLoader;
}

// Wraps a glTF scene so that it faces +x with the feet at the wrapper origin.
export function wrapModel(model, name = null) {
  const root = new THREE.Group();
  root.name = "skater-model";
  model.rotation.y = MODEL_YAW;
  // The skater stands at the dossier height on skates (src/sim/skate/body.js).
  model.scale.setScalar(modelScale(bodyFor(name)));
  root.add(model);
  return root;
}

// Starts the download of a skater GLB at once (#74), so that it runs in
// parallel with the level load. loadSkaterModel() takes the promise.
// `onProgress(loaded, total)` reports the bytes.
export function fetchSkaterModel(name = "nia", onProgress = null, variant = {}) {
  const url = skaterModelUrl(name, variant);
  if (!url) return Promise.reject(new Error(`Unknown skater model: ${name}`));
  if (variant.compact && variant.small && !variant.npc) {
    return phoneModelBytes(url, () => fetchSkaterModel(name, onProgress, { ...variant, compact: false }), onProgress);
  }
  return fetch(url).then(async (res) => {
    if (!res.ok) throw new Error(`Skater model ${name}: HTTP ${res.status}`);
    const total = Number(res.headers.get("content-length")) || 0;
    if (!onProgress || !res.body) return res.arrayBuffer();
    const reader = res.body.getReader();
    const parts = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      loaded += value.length;
      onProgress(loaded, total);
    }
    const out = new Uint8Array(loaded);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out.buffer;
  });
}

// Share one parse per download (#134). The same character can have both
// NPC and player downloads. `pristine` is a clone made before the player
// model changes its materials, so an NPC clone starts from the GLB as it
// is. The clones share the geometry, the textures, and the clips.
const parsedDownloads = new WeakMap();
const parsedUrls = new Map();

// The packer puts the position decode in the inverse bind matrices. Put it
// back on the geometry once, before sharing it across clones. The shaders
// and close-up attachments use the same metre coordinates as the export.
function restoreBindSpace({ scene, userData }) {
  if (!userData.positionDecode) return;
  const decode = new THREE.Matrix4().fromArray(userData.positionDecode);
  const inverseDecode = decode.clone().invert();
  const deltaDecode = new THREE.Matrix3().setFromMatrix4(decode);
  const point = new THREE.Vector3();
  function restore(attribute, relative) {
    const output = new THREE.Float32BufferAttribute(attribute.count * 3, 3);
    for (let i = 0; i < attribute.count; i++) {
      point.fromBufferAttribute(attribute, i);
      if (relative) point.applyMatrix3(deltaDecode);
      else point.applyMatrix4(decode);
      output.setXYZ(i, point.x, point.y, point.z);
    }
    return output;
  }
  const geometries = new Set();
  const skeletons = new Set();
  scene.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const { geometry, skeleton } = mesh;
    if (!geometries.has(geometry)) {
      geometries.add(geometry);
      geometry.setAttribute("position", restore(geometry.attributes.position, false));
      if (geometry.morphAttributes.position) {
        geometry.morphAttributes.position = geometry.morphAttributes.position.map(
          (attribute) => restore(attribute, geometry.morphTargetsRelative)
        );
      }
      geometry.boundingBox?.applyMatrix4(decode);
      geometry.boundingSphere?.applyMatrix4(decode);
    }
    if (!skeletons.has(skeleton)) {
      skeletons.add(skeleton);
      for (const bind of skeleton.boneInverses) bind.multiply(inverseDecode);
    }
  });
}

// Parses a skater GLB once. Returns a promise of { gltf, pristine }.
// `bytes` is an optional promise from fetchSkaterModel().
export function parseSkaterGltf(name = "nia", bytes = null, variant = {}) {
  const url = skaterModelUrl(name, variant);
  if (!url) return Promise.reject(new Error(`Unknown skater model: ${name}`));
  const parsed = bytes ? parsedDownloads : parsedUrls;
  const key = bytes ?? url;
  if (parsed.has(key)) return parsed.get(key);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(getDracoLoader());
  const promise = (async () => {
    // Download the decoder alongside the packed player. Compact models
    // and NPCs use only Draco.
    const decoder = (url === SKATER_MODELS[name] || url === REPAIR_MODELS[name]) ? import("three/examples/jsm/libs/meshopt_decoder.module.js") : null;
    const [module, data] = await Promise.all([decoder, bytes]);
    if (module) loader.setMeshoptDecoder(module.MeshoptDecoder);
    const gltf = data ? await loader.parseAsync(data, url.slice(0, url.lastIndexOf("/") + 1)) : await loader.loadAsync(url);
    restoreBindSpace(gltf);
    if (name === "nia") alignNiaClips(gltf.animations);
    return { gltf, pristine: cloneSkinned(gltf.scene) };
  })();
  parsed.set(key, promise);
  // A failed parse may try again later.
  promise.catch(() => parsed.delete(key));
  return promise;
}

// One parse for each LOD1 GLB. Returns a promise of { geometry, joints }:
// the LOD1 geometry and the joint names of its skin, in skin order.
const parsedLod1 = new Map();
export function parseSkaterLod1(name = "nia") {
  if (parsedLod1.has(name)) return parsedLod1.get(name);
  const url = SKATER_MODELS_LOD1[name];
  if (!url) return Promise.reject(new Error(`No LOD1 skater model: ${name}`));
  const loader = new GLTFLoader();
  loader.setDRACOLoader(getDracoLoader());
  const promise = loader.loadAsync(url).then((gltf) => {
    let mesh = null;
    gltf.scene.traverse((o) => {
      if (o.isSkinnedMesh && !mesh) mesh = o;
    });
    if (!mesh) throw new Error(`LOD1 skater model ${name} has no skinned mesh`);
    return { geometry: mesh.geometry, joints: mesh.skeleton.bones.map((b) => b.name) };
  });
  parsedLod1.set(name, promise);
  promise.catch(() => parsedLod1.delete(name));
  return promise;
}

// Pure: true when the LOD1 skin has the same joints, in the same order, as
// the LOD0 skin. Only then can the LOD1 mesh use the LOD0 skeleton.
export function sameJoints(a, b) {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}

// The LOD1 material: the LOD0 material with the vertex colors of the LOD1
// mesh in place of the textures (scripts/skater-lod.mjs bakes the base
// color texture into the vertex colors). A LOD1 mesh with UVs keeps the
// LOD0 material.
export function lod1Material(source, geometry) {
  if (!geometry.attributes.color) return source;
  const mat = source.clone();
  mat.name = `${source.name || "skater"}-lod1`;
  for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"]) if (key in mat) mat[key] = null;
  mat.vertexColors = true;
  return mat;
}

// Adds the LOD1 mesh to a cloned skater: a skinned mesh with the LOD1
// geometry, the LOD1 material, and the LOD0 skeleton. Thus the same mixer
// moves both meshes. The LOD1 mesh starts hidden. Returns the LOD1 mesh.
export function addLod1Mesh(skinnedMesh, lod1) {
  const joints = skinnedMesh.skeleton.bones.map((b) => b.name);
  if (!sameJoints(lod1.joints, joints)) throw new Error("The LOD1 skin has other joints than the LOD0 skin");
  const mesh = new THREE.SkinnedMesh(lod1.geometry, lod1Material(skinnedMesh.material, lod1.geometry));
  mesh.name = `${skinnedMesh.name || "skater"}-lod1`;
  mesh.position.copy(skinnedMesh.position);
  mesh.quaternion.copy(skinnedMesh.quaternion);
  mesh.scale.copy(skinnedMesh.scale);
  mesh.castShadow = skinnedMesh.castShadow;
  mesh.frustumCulled = skinnedMesh.frustumCulled;
  mesh.bind(skinnedMesh.skeleton, skinnedMesh.bindMatrix);
  mesh.visible = false;
  // The LOD1 mesh stays out of the merged hull and the merged shadow
  // (src/render/toon.js, skin-merge.js): it shows when LOD0 hides.
  mesh.userData.lod1 = true;
  skinnedMesh.parent.add(mesh);
  return mesh;
}

// The skinned meshes of a skater scene, and every mesh casts a shadow. A
// glTF mesh with many primitives (one per material) loads as one skinned
// mesh per primitive, all on one rig (#167). skinnedMesh is the first one.
function skinnedMeshesOf(scene) {
  const out = [];
  scene.traverse((o) => {
    if (o.isSkinnedMesh) out.push(o);
    if (o.isMesh) o.castShadow = true;
  });
  return out;
}

// A new copy of a skater for an NPC: its own skeleton, and the shared
// geometry, materials, and clips. Returns the same shape as
// loadSkaterModel(), with no face decals. With `lod1: true`, `lod1Mesh` is
// the LOD1 mesh (addLod1Mesh()), or null when the LOD1 model fails to load:
// then the NPC uses the full model at all distances.
export async function cloneSkaterModel(name = "nia", bytes = null, { lod1 = false, ...variant } = {}) {
  const lod1Promise = lod1 ? parseSkaterLod1(name).catch((err) => (console.warn(`Skater ${name}: no LOD1 (${err?.message ?? err})`), null)) : null;
  const { gltf, pristine } = await parseSkaterGltf(name, bytes, variant);
  const scene = cloneSkinned(pristine);
  const skinnedMeshes = skinnedMeshesOf(scene);
  const skinnedMesh = skinnedMeshes[0];
  if (!skinnedMesh) throw new Error(`Skater model ${name} has no skinned mesh`);
  const lod1Data = lod1Promise ? await lod1Promise : null;
  let lod1Mesh = null;
  if (lod1Data) {
    try {
      lod1Mesh = addLod1Mesh(skinnedMesh, lod1Data);
    } catch (err) {
      console.warn(`Skater ${name}: no LOD1 (${err?.message ?? err})`);
    }
  }
  return { root: wrapModel(scene, name), skinnedMesh, skinnedMeshes, lod1Mesh, animations: gltf.animations, face: null };
}

// Loads a skater GLB. Returns the wrapper, the skinned meshes, the clips, and
// the face (null when the skater has no expression controls). `bytes` is an optional
// promise from fetchSkaterModel().
export async function loadSkaterModel(name = "nia", bytes = null, { small = false, chase = false, sourceClips = false, preview = false, trickPreview = false, danceTrial = null } = {}) {
  const { gltf, pristine } = await parseSkaterGltf(name, bytes, { small, preview });
  // A second load of the same skater takes a fresh clone, because the
  // first load changed the scene.
  const scene = gltf.userData.taken ? cloneSkinned(pristine) : gltf.scene;
  gltf.userData.taken = true;
  const skinnedMeshes = skinnedMeshesOf(scene);
  const skinnedMesh = skinnedMeshes[0];
  if (!skinnedMesh) throw new Error(`Skater model ${name} has no skinned mesh`);
  const updateDetail = chase && name === "marcus" && !small ? await prepareMarcusDetail(gltf, skinnedMeshes) : null;
  // The face decals are a bonus: if one fails to load, keep the model with
  // its painted face rather than drop to the capsule.
  const controls = name === "marcus" ? marcusControls(skinnedMeshes) : attachNia(skinnedMeshes, chase);
  let face = null;
  try {
    face = small && name === "marcus"
      ? compactMarcusFace(skinnedMeshes)
      : controls?.face ?? (await attachFace(skinnedMeshes, name));
  } catch (err) {
    console.warn(`Skater ${name}: no face decals (${err?.message ?? err})`);
  }
  const model = { name, root: wrapModel(scene, name), skinnedMesh, skinnedMeshes, animations: gltf.animations, face, controls, updateDetail };
  if (!sourceClips) {
    const skin = name === "nia" && !small && skinnedMeshes.find(mesh => /^Nia .*continuous body/.test(mesh.material.name));
    if (skin) {
      const bone = suffix => skin.skeleton.bones.find(joint => joint.name.endsWith(suffix));
      prepareFingers(skin, bone, chase && Boolean(skin.morphTargetDictionary));
    }
    if (trickPreview && (small || preview)) {
      const { previewTricks } = await import("./trick-preview.js");
      model.animations = await previewTricks(name, small, model.animations);
      model.trickPreview = true;
    }
    if (danceTrial !== "surf-source") model.animations = withSwagSurf(model);
    if (name === "marcus") model.animations = marcusDances(model, small, Boolean(updateDetail));
    if (danceTrial && danceTrial !== "surf-source") {
      const { danceTrials } = await import("./dance-trials.js");
      model.animations = danceTrials(model, danceTrial, small);
      model.root.updateMatrixWorld(true);
    }
  }
  return model;
}
