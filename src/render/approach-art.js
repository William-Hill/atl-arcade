import { budgetPlugin } from "./stream-budget.js";
// The Three.js side of the approach loader (#475): one GLTF loader for the
// zone packages, and the clean-up of a package that arrived twice. The
// states, the timeout and the retry are in approach-loader.js (pure).
import { FileLoader, LoaderUtils } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { attemptUrl } from "./approach-loader.js";
import { getDracoLoader } from "./skater-model.js";

let loader;
let files;

// The scene of the package at `href`. The download reports its bytes to the
// approach loader, which fails it when it stalls; the decode has no limit.
// A retry after a stall asks for a new URL.
export async function loadApproachArt(href, info) {
  loader ??= new GLTFLoader().register(budgetPlugin).setDRACOLoader(getDracoLoader());
  files ??= new FileLoader().setResponseType("arraybuffer");
  const data = await files.loadAsync(attemptUrl(href, info), () => info.alive?.());
  info.fetched?.();
  const { scene } = await loader.parseAsync(data, LoaderUtils.extractUrlBase(href));
  return scene;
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
