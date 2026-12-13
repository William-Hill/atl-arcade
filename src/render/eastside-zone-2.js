import { ZONE_2_BOUNDS } from "../level/geo/eastside-zone-2.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { disposeArt, loadApproachArt, tracedAttach } from "./approach-art.js";
import { createApproachLoader } from "./approach-loader.js";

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
    ...chunk, legacy: compact.includes(chunk), prefetch: loadAhead,
  }));
  const loader = createApproachLoader(chunks, {
    label: "Eastside Zone 2",
    async load(chunk, info) {
      const model = await loadApproachArt(chunk.url.href, info);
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
      return model;
    },
    attach: tracedAttach((chunk, model) => {
      scene.add(model);
      groundCull.add(model);
    }),
    discard: (chunk, model) => disposeArt(model),
  });

  return {
    update({ x, z }) {
      loader.update(x, z);
      for (const chunk of loader.entries) {
        if (chunk.art) chunk.art.visible = chunk.distance <= visibleRange;
      }
    },
    get status() {
      return loader.status;
    },
    get attempts() {
      return loader.attempts;
    },
  };
}
