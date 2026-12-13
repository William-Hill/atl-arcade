import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ZONE_6_BAND, ZONE6_LADYBIRD_BUILDINGS, ZONE6_MARIPOSA_BUILDINGS, ZONE6_VILLAGE_BUILDINGS } from "../level/geo/eastside-zone-6.js";
import { getDracoLoader } from "./skater-model.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";

export const ZONE6_REPLACEMENTS = [...ZONE6_VILLAGE_BUILDINGS, ...ZONE6_LADYBIRD_BUILDINGS, ...ZONE6_MARIPOSA_BUILDINGS];

const { north, south, west } = ZONE_6_BAND;
const packages = [
  { id: "village", bounds: [west, 130, north, south], prefetch: 105, buildings: ZONE6_VILLAGE_BUILDINGS,
    url: new URL("../../assets/landmarks/eastside-zone-6/inman-village.glb", import.meta.url) },
  { id: "ladybird", bounds: [-130, west, 515, 592], prefetch: 105, buildings: ZONE6_LADYBIRD_BUILDINGS,
    url: new URL("../../assets/landmarks/eastside-zone-6/ladybird-grove.glb", import.meta.url) },
  { id: "mid", bounds: [130, 310, north, south], prefetch: 80,
    url: new URL("../../assets/landmarks/eastside-zone-6/lake-avenue-mid.glb", import.meta.url) },
  { id: "east", bounds: [310, 485.31, north, south], prefetch: 80,
    url: new URL("../../assets/landmarks/eastside-zone-6/lake-avenue-east.glb", import.meta.url) },
  // The Montag Circle approach, north of the zone line: Mariposa Lofts, the
  // pool house and the Montag streets. Zone 4 draws the trail beside it.
  { id: "mariposa", bounds: [69, 168, 386, 573], prefetch: 80, buildings: ZONE6_MARIPOSA_BUILDINGS,
    url: new URL("../../assets/landmarks/eastside-zone-6/mariposa.glb", import.meta.url) },
];

// The Inman Village and Lake Avenue east blocks. Each package loads when the
// view comes near its bounds. The base buildings stay until their package is ready.
export function createEastsideZone6Art(scene, { showProps }) {
  const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
  const chunks = packages.map(chunk => ({ ...chunk, state: "idle" }));

  function update({ x, z }, prepare) {
    for (const chunk of chunks) {
      if (chunk.state !== "idle") continue;
      const [minX, maxX, minZ, maxZ] = chunk.bounds;
      const distance = Math.hypot(Math.max(minX - x, x - maxX, 0), Math.max(minZ - z, z - maxZ, 0));
      if (distance > chunk.prefetch) continue;

      chunk.state = "loading";
      loader.loadAsync(chunk.url.href).then(async ({ scene: model }) => {
        model.name = "Eastside Zone 6 " + chunk.id;
        model.traverse(object => {
          if (!object.isMesh) return;
          if (object.name.startsWith("Landscape_")) object.visible = showProps;
          object.castShadow = !object.name.startsWith("Trail_") && !object.name.startsWith("Landscape_");
          object.receiveShadow = true;
        });
        applyDecalDepth(model);
        await prepare?.(model);
        scene.add(model);
        groundCull.add(model);
        chunk.state = "ready";
      }).catch(error => {
        chunk.state = "failed";
        console.warn("Eastside Zone 6 " + chunk.id + " art could not load", error);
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
