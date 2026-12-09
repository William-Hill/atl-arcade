import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { COTTON_DOCKS_BUILDINGS } from "../level/geo/dobbs-route.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { getDracoLoader } from "./skater-model.js";

export const ZONE5_REPLACEMENTS = COTTON_DOCKS_BUILDINGS;

const packages = [
  { id: "dobbs", bounds: [-246, -50, 470, 760], prefetch: 105,
    url: new URL("../../assets/landmarks/eastside-zone-5/dobbs.glb", import.meta.url) },
  { id: "west", bounds: [-485.31, -246, 470, 760], prefetch: 80,
    url: new URL("../../assets/landmarks/eastside-zone-5/west-blocks.glb", import.meta.url) },
];

export function createEastsideZone5Art(scene, { showProps }) {
  const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
  const chunks = packages.map(chunk => ({ ...chunk, state: "idle" }));

  function update({ x, z }, prepare) {
    for (const chunk of chunks) {
      if (chunk.state !== "idle") continue;
      const [west, east, north, south] = chunk.bounds;
      const distance = Math.hypot(Math.max(west - x, x - east, 0), Math.max(north - z, z - south, 0));
      if (distance > chunk.prefetch) continue;

      chunk.state = "loading";
      loader.loadAsync(chunk.url.href).then(async ({ scene: model }) => {
        model.name = "Eastside Zone 5 " + chunk.id;
        model.traverse(object => {
          if (!object.isMesh) return;
          if (object.name.startsWith("Landscape_")) object.visible = showProps;
          object.castShadow = !object.name.startsWith("Trail_");
          object.receiveShadow = true;
        });
        applyDecalDepth(model);
        await prepare?.(model);
        scene.add(model);
        groundCull.add(model);
        chunk.state = "ready";
      }).catch(error => {
        chunk.state = "failed";
        console.warn("Eastside Zone 5 " + chunk.id + " art could not load", error);
      });
    }
  }

  return {
    update,
    get replacedBuildings() {
      return chunks[0].state === "ready" ? ZONE5_REPLACEMENTS : [];
    },
    get status() {
      return Object.fromEntries(chunks.map(({ id, state }) => [id, state]));
    },
  };
}
