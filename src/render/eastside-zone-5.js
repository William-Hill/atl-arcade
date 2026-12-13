import { COTTON_DOCKS_BUILDINGS } from "../level/geo/dobbs-route.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { disposeArt, loadApproachArt, tracedAttach } from "./approach-art.js";
import { createApproachLoader } from "./approach-loader.js";

export const ZONE5_REPLACEMENTS = COTTON_DOCKS_BUILDINGS;

const packages = [
  { id: "dobbs", bounds: [-246, -50, 470, 760], prefetch: 105,
    url: new URL("../../assets/landmarks/eastside-zone-5/dobbs.glb", import.meta.url) },
  { id: "west", bounds: [-485.31, -246, 470, 760], prefetch: 80,
    url: new URL("../../assets/landmarks/eastside-zone-5/west-blocks.glb", import.meta.url) },
];

export function createEastsideZone5Art(scene, { showProps }) {
  const loader = createApproachLoader(packages, {
    label: "Eastside Zone 5",
    async load(chunk, info, prepare) {
      const model = await loadApproachArt(chunk.url.href, info);
      model.name = "Eastside Zone 5 " + chunk.id;
      model.traverse(object => {
        if (!object.isMesh) return;
        if (object.name.startsWith("Landscape_")) object.visible = showProps;
        object.castShadow = !object.name.startsWith("Trail_");
        object.receiveShadow = true;
      });
      applyDecalDepth(model);
      await prepare?.(model);
      return model;
    },
    attach: tracedAttach((chunk, model) => {
      scene.add(model);
      groundCull.add(model);
    }),
    discard: (chunk, model) => disposeArt(model),
  });

  return {
    update({ x, z }, prepare) {
      loader.update(x, z, prepare);
    },
    get replacedBuildings() {
      return loader.entries[0].state === "ready" ? ZONE5_REPLACEMENTS : [];
    },
    get status() {
      return loader.status;
    },
    get attempts() {
      return loader.attempts;
    },
  };
}
