import { ZONE_6_BAND, ZONE6_LADYBIRD_BUILDINGS, ZONE6_MARIPOSA_BUILDINGS, ZONE6_VILLAGE_BUILDINGS } from "../level/geo/eastside-zone-6.js";
import { disposeArt, loadApproachArt, tracedAttach } from "./approach-art.js";
import { createApproachLoader } from "./approach-loader.js";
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
  const loader = createApproachLoader(packages, {
    label: "Eastside Zone 6",
    async load(chunk, info, prepare) {
      const model = await loadApproachArt(chunk.url.href, info);
      model.name = "Eastside Zone 6 " + chunk.id;
      model.traverse(object => {
        if (!object.isMesh) return;
        if (object.name.startsWith("Landscape_")) object.visible = showProps;
        object.castShadow = !object.name.startsWith("Trail_") && !object.name.startsWith("Landscape_");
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
      return loader.entries.flatMap(chunk => chunk.state === "ready" ? chunk.buildings ?? [] : []);
    },
    get status() {
      return loader.status;
    },
    get attempts() {
      return loader.attempts;
    },
  };
}
