import { ponceTrialTreeFilter } from "../level/geo/ponce-trial-route.js";
import { ZONE_1_SOUTH } from "../level/geo/eastside-zone-1.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { disposeArt, loadApproachArt, tracedAttach } from "./approach-art.js";
import { createApproachLoader } from "./approach-loader.js";

const legacy = new URL("../../assets/landmarks/ponce-trial/ponce-trail.glb", import.meta.url);
const north = new URL("../../assets/landmarks/eastside-zone-1/north-approaches.glb", import.meta.url);
const ponce = new URL("../../assets/landmarks/eastside-zone-1/ponce-approaches.glb", import.meta.url);
const LOAD_AHEAD = 210;

// The three files load together when the view comes within LOAD_AHEAD of the
// zone line: a half-plane, so the bounds are open on three sides.
const BOUNDS = [-Infinity, Infinity, -Infinity, ZONE_1_SOUTH];

export function createEastsideZone1Art(scene, level, { showTrees, approaches = true }) {
  const replaceTree = ponceTrialTreeFilter(level);
  const loader = createApproachLoader([
    { id: "legacy", url: legacy, bounds: BOUNDS, prefetch: LOAD_AHEAD },
    { id: "north", url: north, bounds: BOUNDS, prefetch: LOAD_AHEAD, enabled: approaches },
    { id: "ponce", url: ponce, bounds: BOUNDS, prefetch: LOAD_AHEAD, enabled: approaches },
  ], {
    label: "Eastside Ponce art",
    async load(entry, info, prepare) {
      const model = await loadApproachArt(entry.url.href, info);
      model.traverse((object) => {
        if (!object.isMesh) return;
        if (/^Landscape_(Tree|Lamp|Furniture)_/.test(object.name)) object.visible = showTrees;
        object.castShadow = !object.name.startsWith("Trail_");
        object.receiveShadow = true;
      });
      applyDecalDepth(model);
      await prepare?.(model);
      return model;
    },
    attach: tracedAttach((entry, model) => {
      scene.add(model);
      groundCull.add(model);
      if (loader.entries.every(({ state }) => state === "ready" || state === "disabled")) {
        performance.mark("atl:eastside-zone-1-art");
      }
    }),
    discard: (entry, model) => disposeArt(model),
  });
  const priorArt = loader.get("legacy");

  return {
    update(position, prepare) {
      loader.update(position.x, position.z, prepare);
    },
    replacesProp: replaceTree,
    get landscapeVisible() { return showTrees && Boolean(priorArt.art); },
    get status() { return loader.status; },
    get attempts() { return loader.attempts; },
  };
}
