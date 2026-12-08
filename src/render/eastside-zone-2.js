import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ZONE_2_BOUNDS } from "../level/geo/eastside-zone-2.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { getDracoLoader } from "./skater-model.js";

const compact = [
  { id: "legacy-angier", bounds: [-54, 76, -602, -518], url: new URL("../../assets/landmarks/eastside-zone-2/legacy-angier.glb", import.meta.url) },
  { id: "legacy-junction", bounds: [-9, 147, -534, -411], url: new URL("../../assets/landmarks/eastside-zone-2/legacy-junction.glb", import.meta.url) },
  { id: "legacy-common-ground", bounds: [76, 161, -475, -403], url: new URL("../../assets/landmarks/eastside-zone-2/legacy-common-ground.glb", import.meta.url) },
  { id: "legacy-factory", bounds: [133, 236, -414, -322], url: new URL("../../assets/landmarks/eastside-zone-2/legacy-factory.glb", import.meta.url) },
];
const packages = [
  { id: "west", bounds: [-485.31, -220, ...ZONE_2_BOUNDS], url: new URL("../../assets/landmarks/eastside-zone-2/west.glb", import.meta.url) },
  { id: "park", bounds: [-220, -84, ...ZONE_2_BOUNDS], url: new URL("../../assets/landmarks/eastside-zone-2/park.glb", import.meta.url) },
  { id: "gateway", bounds: [-84, 175, ...ZONE_2_BOUNDS], url: new URL("../../assets/landmarks/eastside-zone-2/gateway.glb", import.meta.url) },
  { id: "east", bounds: [175, 485.31, ...ZONE_2_BOUNDS], url: new URL("../../assets/landmarks/eastside-zone-2/east.glb", import.meta.url) },
];

const loadAhead = 96;
const visibleRange = 156;
const legacyFurniture = /^Landscape_(Tree|Lamp|Furniture)_/;

export function createEastsideZone2Art(scene, { approaches, showProps }) {
  const chunks = [...compact, ...(approaches ? packages : [])].map((chunk) => ({
    ...chunk, legacy: compact.includes(chunk), state: "idle", model: null,
  }));
  let loader;

  function load(chunk) {
    chunk.state = "loading";
    loader ??= new GLTFLoader().setDRACOLoader(getDracoLoader());
    loader.loadAsync(chunk.url.href).then(({ scene: model }) => {
      model.name = `Eastside Zone 2 ${chunk.id}`;
      model.visible = false;
      model.traverse((object) => {
        if (!object.isMesh) return;
        // Shared geodata props already cover the trail. The old studies
        // carry their own trees and lamps for the standalone comparison.
        if (chunk.legacy && legacyFurniture.test(object.name)) object.visible = false;
        else if (object.name.startsWith("Landscape_")) object.visible = showProps;
        object.castShadow = !object.name.startsWith("Trail_") && !object.name.startsWith("Landscape_Grass_");
        object.receiveShadow = true;
      });
      applyDecalDepth(model);
      scene.add(model);
      groundCull.add(model);
      chunk.model = model;
      chunk.state = "ready";
    }).catch((error) => {
      chunk.state = "failed";
      console.warn(`Eastside Zone 2 ${chunk.id} could not load`, error);
    });
  }

  return {
    update({ x, z }) {
      for (const chunk of chunks) {
        const [west, east, north, south] = chunk.bounds;
        const distance = Math.hypot(Math.max(west - x, 0, x - east), Math.max(north - z, 0, z - south));
        if (chunk.state === "idle" && distance <= loadAhead) load(chunk);
        if (chunk.model) chunk.model.visible = distance <= visibleRange;
      }
    },
    get status() {
      return Object.fromEntries(chunks.map(({ id, state }) => [id, state]));
    },
  };
}
