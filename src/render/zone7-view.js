import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MCGRUDER_BUILDINGS } from "../level/geo/mcgruder-route.js";
import { ZONE7_BUILDINGS } from "../level/geo/zone7.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { getDracoLoader } from "./skater-model.js";

const KROG_REPLACEMENTS = [
  ZONE7_BUILDINGS.gravel, ZONE7_BUILDINGS.junction, ZONE7_BUILDINGS.stove, ZONE7_BUILDINGS.southRetail,
];

export const ZONE7_REPLACEMENTS = [...MCGRUDER_BUILDINGS, ...KROG_REPLACEMENTS];

const PACKAGES = [
  { id: "mcgruder", url: new URL("../../assets/landmarks/mcgruder/mcgruder-pbr.glb", import.meta.url), bounds: [-210, -48, 650, 751], prefetch: 100, buildings: MCGRUDER_BUILDINGS },
  { id: "irwin-krog", url: new URL("../../assets/landmarks/zone7/irwin-krog.glb", import.meta.url), bounds: [-297, 18, 729, 973], prefetch: 115, buildings: KROG_REPLACEMENTS },
  { id: "west", url: new URL("../../assets/landmarks/zone7/west-sidewalks.glb", import.meta.url), bounds: [-486, -245, 760, 973], prefetch: 65 },
  { id: "east", url: new URL("../../assets/landmarks/zone7/east-sidewalks.glb", import.meta.url), bounds: [18, 486, 760, 973], prefetch: 65 },
];

export function createZone7View(scene, { showProps, approaches = true }) {
  const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
  const chunks = PACKAGES.filter(chunk => approaches || chunk.id === "mcgruder").map(chunk => ({ ...chunk, state: "idle" }));

  function update({ x, z }) {
    for (const chunk of chunks) {
      if (chunk.state !== "idle") continue;
      const [left, right, north, south] = chunk.bounds;
      if (Math.hypot(Math.max(left - x, 0, x - right), Math.max(north - z, 0, z - south)) > chunk.prefetch) continue;
      chunk.state = "loading";
      loader.loadAsync(chunk.url.href).then(({ scene: art }) => {
        art.name = "Eastside Zone 7 " + chunk.id;
        art.traverse(object => {
          if (!object.isMesh) return;
          if (object.name.startsWith("Landscape_")) object.visible = showProps;
          object.castShadow = !object.name.startsWith("Trail_");
          object.receiveShadow = true;
        });
        applyDecalDepth(art);
        scene.add(art);
        groundCull.add(art);
        chunk.state = "ready";
      }).catch(error => {
        chunk.state = "failed";
        console.error("Eastside Zone 7 " + chunk.id, error);
      });
    }
  }

  return {
    update,
    get replacedBuildings() {
      return chunks.flatMap(chunk => chunk.state === "ready" ? chunk.buildings ?? [] : []);
    },
    get status() {
      return Object.fromEntries(chunks.map(({ id, state }) => [id, state]));
    },
  };
}
