import { MCGRUDER_BUILDINGS } from "../level/geo/mcgruder-route.js";
import { ZONE7_BUILDINGS } from "../level/geo/zone7.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { disposeArt, loadApproachArt, tracedAttach } from "./approach-art.js";
import { createApproachLoader } from "./approach-loader.js";

const KROG_REPLACEMENTS = [
  ZONE7_BUILDINGS.gravel, ZONE7_BUILDINGS.junction, ZONE7_BUILDINGS.stove, ZONE7_BUILDINGS.southRetail,
];

export const ZONE7_REPLACEMENTS = [...MCGRUDER_BUILDINGS, ...KROG_REPLACEMENTS];

const PACKAGES = [
  { id: "mcgruder", url: new URL("../../assets/eastside/mcgruder/mcgruder-pbr.glb", import.meta.url), bounds: [-210, -48, 650, 751], prefetch: 100, buildings: MCGRUDER_BUILDINGS },
  { id: "irwin-krog", url: new URL("../../assets/eastside/zone7/irwin-krog.glb", import.meta.url), bounds: [-297, 18, 729, 973], prefetch: 115, buildings: KROG_REPLACEMENTS },
  { id: "west", url: new URL("../../assets/eastside/zone7/west-sidewalks.glb", import.meta.url), bounds: [-486, -245, 760, 973], prefetch: 65 },
  { id: "east", url: new URL("../../assets/eastside/zone7/east-sidewalks.glb", import.meta.url), bounds: [18, 486, 760, 973], prefetch: 65 },
];

export function createZone7View(scene, { showProps, approaches = true, krogPaint = false }) {
  const chunks = PACKAGES.map(chunk => ({ ...chunk, enabled: approaches || chunk.id === "mcgruder" }));
  const loader = createApproachLoader(chunks, {
    label: "Eastside Zone 7",
    async load(chunk, info) {
      const art = await loadApproachArt(chunk.url.href, info);
      art.name = "Eastside Zone 7 " + chunk.id;
      art.traverse(object => {
        if (!object.isMesh) return;
        if (object.name.startsWith("Landscape_")) object.visible = showProps;
        object.castShadow = !object.name.startsWith("Trail_");
        object.receiveShadow = true;
      });
      applyDecalDepth(art);
      if (krogPaint && chunk.id === "irwin-krog") {
        const { fitKrogPaint } = await import("./krog-paint.js");
        fitKrogPaint(art);
      }
      return art;
    },
    attach: tracedAttach((chunk, art) => {
      scene.add(art);
      groundCull.add(art);
    }),
    discard: (chunk, art) => disposeArt(art),
  });

  return {
    update({ x, z }) {
      loader.update(x, z);
    },
    get replacedBuildings() {
      return loader.entries.flatMap(chunk => chunk.state === "ready" ? chunk.buildings ?? [] : []);
    },
    get status() {
      return Object.fromEntries(loader.entries.filter(chunk => chunk.enabled).map(({ id, state }) => [id, state]));
    },
    get attempts() {
      return loader.attempts;
    },
  };
}
