// The Three.js side of the approach loader (#475): one GLTF loader for the
// zone packages, and the clean-up of a package that arrived twice. The
// states, the timeout and the retry are in approach-loader.js (pure).
import { FileLoader, LoaderUtils } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { activationTrace, traceKey } from "./activation-trace.js";
import { attemptUrl } from "./approach-loader.js";
import { getDracoLoader } from "./skater-model.js";

let loader;
let files;

// The trace name of a package: its file name without the folder and ".glb".
export function traceId(href) {
  return href.split("?")[0].split("/").pop().replace(/\.glb$/, "");
}

// The scene of the package at `href`. The download reports its bytes to the
// approach loader, which fails it when it stalls; the decode has no limit.
// A retry after a stall asks for a new URL.
export async function loadApproachArt(href, info) {
  loader ??= new GLTFLoader().setDRACOLoader(getDracoLoader());
  files ??= new FileLoader().setResponseType("arraybuffer");
  // One trace record for each attempt: a retry can run next to a stalled attempt.
  const id = traceKey(traceId(href), info.attempt);
  activationTrace.start(id, "fetch");
  const data = await files.loadAsync(attemptUrl(href, info), () => info.alive?.());
  info.fetched?.();
  activationTrace.end(id, "fetch");
  activationTrace.start(id, "decode");
  const { scene } = await activationTrace.block(id, "decode", () => loader.parseAsync(data, LoaderUtils.extractUrlBase(href)));
  activationTrace.end(id, "decode");
  // The prewarm step and the attach write to the same trace record.
  scene.userData.activationId = id;
  return scene;
}

// Wraps the attach of a zone view, so the trace keeps the attach stage.
export function tracedAttach(attach) {
  return (entry, art) => {
    const id = art.userData.activationId ?? entry.id;
    activationTrace.start(id, "attach");
    activationTrace.block(id, "attach", () => attach(entry, art));
    activationTrace.end(id, "attach");
  };
}

// Frees the geometry, the materials and the textures of an art that is not
// in the scene (a second copy of a package).
export function disposeArt(root) {
  root.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry?.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}
