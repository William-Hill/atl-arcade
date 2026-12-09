import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ponceTrialTreeFilter } from "../level/geo/ponce-trial-route.js";
import { ZONE_1_SOUTH } from "../level/geo/eastside-zone-1.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { getDracoLoader } from "./skater-model.js";

const legacy = new URL("../../assets/landmarks/ponce-trial/ponce-trail.glb", import.meta.url);
const north = new URL("../../assets/landmarks/eastside-zone-1/north-approaches.glb", import.meta.url);
const ponce = new URL("../../assets/landmarks/eastside-zone-1/ponce-approaches.glb", import.meta.url);
const LOAD_AHEAD = 210;

export function createEastsideZone1Art(scene, level, { showTrees, approaches = true }) {
  const replaceTree = ponceTrialTreeFilter(level);
  let priorArt;
  let started = false;

  function update(position, prepare) {
    if (started || position.z > ZONE_1_SOUTH + LOAD_AHEAD) return;
    started = true;
    const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
    const load = async (url) => {
      const { scene: model } = await loader.loadAsync(url.href);
      model.traverse((object) => {
        if (!object.isMesh) return;
        if (/^Landscape_(Tree|Lamp|Furniture)_/.test(object.name)) object.visible = showTrees;
        object.castShadow = !object.name.startsWith("Trail_");
        object.receiveShadow = true;
      });
      applyDecalDepth(model);
      await prepare?.(model);
      scene.add(model);
      groundCull.add(model);
      return model;
    };
    const assets = [load(legacy).then((model) => { priorArt = model; })];
    if (approaches) assets.push(load(north), load(ponce));
    Promise.all(assets)
      .then(() => performance.mark("atl:eastside-zone-1-art"))
      .catch((error) => console.warn("Eastside Ponce art could not load", error));
  }

  return {
    update,
    replacesProp: replaceTree,
    get landscapeVisible() { return showTrees && Boolean(priorArt); },
  };
}
