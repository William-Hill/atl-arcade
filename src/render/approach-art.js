import { budgetPlugin } from "./stream-budget.js";
// Three.js loading and clean-up of repeated package arrivals (#475). The
// states, the timeout and the retry are in approach-loader.js (pure).
import { FileLoader, LoaderUtils } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { attemptUrl } from "./approach-loader.js";
import { getDracoLoader } from "./skater-model.js";

const files = new FileLoader().setResponseType("arraybuffer");
const maps = new FileLoader().setResponseType("blob");
const shared = import.meta.glob("../../assets/eastside/shared/*.webp", {
  eager: true, import: "default", query: "?url&no-inline",
});
const downloaded = new Map();

// FileLoader joins concurrent requests. Remember successful compressed
// bytes across packages too. Each GLTF still owns its GPU textures, so
// disposing a late copy cannot dispose a map used by the active scene.
async function sharedMap(image, info) {
  const name = image.uri.split("/").pop();
  const url = shared["../../assets/eastside/shared/" + name];
  if (!url) throw new Error("Missing Eastside map " + name);
  if (downloaded.has(url)) return downloaded.get(url);
  const blob = await maps.loadAsync(attemptUrl(url, info), info.alive);
  downloaded.set(url, blob);
  return blob;
}

// The scene of the package at `href`. The download reports its bytes to the
// approach loader, which fails it when it stalls; the decode has no limit.
// A retry after a stall asks for a new URL.
export async function loadApproachArt(href, info) {
  const data = await files.loadAsync(attemptUrl(href, info), info.alive);
  const urls = [];
  const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
  loader.register(({ json }) => ({
    name: "ATL_shared_maps",
    async beforeRoot() {
      const images = (json.images ?? []).filter(image => image.uri);
      const blobs = await Promise.all(images.map(image => sharedMap(image, info)));
      info.fetched?.();
      // GLTFLoader runs registered beforeRoot hooks in parallel. Queue the
      // decode here so a slow map cannot consume the package's turn early.
      await budgetPlugin().beforeRoot();
      for (const [index, image] of images.entries()) {
        image.uri = URL.createObjectURL(blobs[index]);
        urls.push(image.uri);
      }
    },
  }));
  try {
    const { scene } = await loader.parseAsync(data, LoaderUtils.extractUrlBase(href));
    return scene;
  } finally {
    for (const url of urls) URL.revokeObjectURL(url);
  }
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
