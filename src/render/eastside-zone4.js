import { Group } from "three";
import { HIGHLAND_BRIDGE_IDS } from "../level/geo/highland-bridge-route.js";
import { ZONE4_NORTH, ZONE4_SOUTH } from "../level/geo/zone4/streets.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { disposeArt, loadApproachArt, tracedAttach } from "./approach-art.js";
import { createApproachLoader } from "./approach-loader.js";

const PACKAGES = [
  { id: "bernina", bounds: [269, 312, ZONE4_NORTH, 223], url: new URL("../../assets/eastside/eastside-zone4/bernina-south.glb", import.meta.url) },
  { id: "steel", bounds: [231, 307, 208, 294], url: new URL("../../assets/eastside/highland-steel/highland-steel-pbr.glb", import.meta.url) },
  { id: "painted-park", bounds: [174, 285, 260, 367], url: new URL("../../assets/eastside/painted-park/painted-park-pbr.glb", import.meta.url) },
  { id: "highland", bounds: [70, 218, 335, 391], url: new URL("../../assets/eastside/eastside-zone4/highland-current.glb", import.meta.url) },
  { id: "landings", bounds: [14, 301, ZONE4_NORTH, 427], url: new URL("../../assets/eastside/eastside-zone4/highland-landings.glb", import.meta.url) },
  { id: "south-trail", bounds: [40, 181, 387, ZONE4_SOUTH], url: new URL("../../assets/eastside/eastside-zone4/south-trail.glb", import.meta.url) },
  { id: "freedom-west", bounds: [-462, 65, ZONE4_NORTH, ZONE4_SOUTH], url: new URL("../../assets/eastside/eastside-zone4/freedom-west.glb", import.meta.url), prefetch: 60 },
];

const SHARED_PAVEMENT = {
  "painted-park": /sidewalk and ramps|street asphalt|unmarked service pavement/,
  highland: /roadway asphalt|sidewalk concrete/,
};

const PADDING = 22;

export function createEastsideZone4Art(scene, { approaches = true }) {
  const root = new Group();
  root.name = "Eastside Zone 4";
  scene.add(root);
  const packages = PACKAGES.map((entry) => ({ ...entry, prefetch: entry.prefetch ?? 95, enabled: approaches }));
  const loader = createApproachLoader(packages, {
    label: "Eastside Zone 4",
    async load(entry, info, prepare) {
      const chunk = await loadApproachArt(entry.url.href, info);
      chunk.name = entry.id;
      chunk.traverse((object) => {
        if (!object.isMesh) return;
        const name = object.userData.name ?? object.name;
        // Use the shared level canopy. The comparison trees are batched
        // with their own art and duplicate those anchors in normal play.
        if (name.startsWith("Landscape_Tree_")) object.visible = false;
        // Keep one surface under the paint, including at overhead camera distances.
        if (SHARED_PAVEMENT[entry.id]?.test(name)) object.visible = false;
        object.castShadow = !name.startsWith("Trail_");
        object.receiveShadow = true;
      });
      applyDecalDepth(chunk);
      // Preparation visits visible textures while the chunk is off-scene.
      await prepare?.(chunk);
      chunk.visible = false;
      return chunk;
    },
    attach: tracedAttach((entry, chunk) => {
      root.add(chunk);
      groundCull.add(chunk);
    }),
    discard: (entry, chunk) => disposeArt(chunk),
  });
  const bridge = loader.get("highland");

  return {
    update({ x, z }, prepare) {
      loader.update(x, z, prepare);
      for (const entry of loader.entries) {
        if (entry.art) entry.art.visible = entry.distance <= entry.prefetch + PADDING;
      }
    },
    get replacedBridges() { return bridge.art?.visible ? HIGHLAND_BRIDGE_IDS : []; },
    get status() { return loader.status; },
    get attempts() { return loader.attempts; },
  };
}
