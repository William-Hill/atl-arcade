import { residency, tourBudget } from "./phone-streaming.js";
import { budgetPlugin } from "./stream-budget.js";
// Three.js loading and clean-up of repeated package arrivals (#475). The
// states, the timeout and the retry are in approach-loader.js (pure).
import { FileLoader, LoaderUtils } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { activationTrace, traceKey } from "./activation-trace.js";
import { attemptUrl } from "./approach-loader.js";
import { getDracoLoader } from "./skater-model.js";

const files = new FileLoader().setResponseType("arraybuffer");
const maps = new FileLoader().setResponseType("blob");
const shared = import.meta.glob("../../assets/eastside/shared/*.webp", {
  eager: true, import: "default", query: "?url&no-inline",
});
const downloaded = new Map();

// FileLoader joins concurrent requests. Remember successful compressed
// bytes across packages too. By default each GLTF owns its GPU textures.
// With residency on, the manager protects shared maps during a late retry.
async function sharedMap(image, info) {
  const name = image.uri.split("/").pop();
  const url = shared["../../assets/eastside/shared/" + name];
  if (!url) throw new Error("Missing Eastside map " + name);
  if (downloaded.has(url)) return downloaded.get(url);
  const blob = await maps.loadAsync(attemptUrl(url, info), info.alive);
  downloaded.set(url, blob);
  return blob;
}

// The trace name of a package: its file name without the folder and ".glb".
export function traceId(href) {
  return href.split("?")[0].split("/").pop().replace(/\.glb$/, "");
}

// The scene of the package at `href`. The download reports its bytes to the
// approach loader, which fails it when it stalls; the decode has no limit.
// A retry after a stall asks for a new URL.
export async function loadApproachArt(href, info) {
  // One trace record for each attempt (#489): a retry can run next to a
  // stalled attempt. The fetch stage holds the package and its shared maps.
  const id = traceKey(traceId(href), info.attempt);
  activationTrace.start(id, "fetch");
  const data = await files.loadAsync(attemptUrl(href, info), info.alive);
  const urls = [];
  const sources = residency ? new Map() : null;
  const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
  loader.register(({ json }) => ({
    name: "ATL_shared_maps",
    async beforeRoot() {
      const images = (json.images ?? []).filter(image => image.uri);
      const blobs = await Promise.all(images.map(image => sharedMap(image, info)));
      info.fetched?.();
      activationTrace.end(id, "fetch");
      activationTrace.start(id, "decode");
      // GLTFLoader runs registered beforeRoot hooks in parallel. Queue the
      // decode here so a slow map cannot consume the package's turn early.
      await budgetPlugin().beforeRoot();
      for (const [index, image] of images.entries()) {
        sources?.set(image, blobs[index]);
        image.uri = URL.createObjectURL(blobs[index]);
        urls.push(image.uri);
      }
    },
  }));
  try {
    const { scene, parser } = await activationTrace.block(id, "decode", () => loader.parseAsync(data, LoaderUtils.extractUrlBase(href)));
    if (residency) await residency.register(scene, parser, sources);
    activationTrace.end(id, "decode");
    // The prewarm step and the attach write to the same trace record.
    scene.userData.activationId = id;
    return scene;
  } finally {
    for (const url of urls) URL.revokeObjectURL(url);
  }
}

// Wraps the attach of a zone view, so the trace keeps the attach stage.
export function tracedAttach(attach) {
  return (entry, art) => {
    const id = art.userData.activationId ?? entry.id;
    activationTrace.start(id, "attach");
    activationTrace.block(id, "attach", () => {
      tourBudget?.pack(art);
      attach(entry, art);
    });
    activationTrace.end(id, "attach");
  };
}

// Frees the geometry, the materials and the textures of an art that is not
// in the scene (a second copy of a package).
export function disposeArt(root) {
  const sharedTextures = residency?.release(root);
  root.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry?.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture && !sharedTextures?.has(value)) value.dispose();
      material.dispose();
    }
  });
}
