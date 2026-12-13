import { Group } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HIGHLAND_BRIDGE_IDS } from "../level/geo/highland-bridge-route.js";
import { ZONE4_NORTH, ZONE4_SOUTH } from "../level/geo/zone4/streets.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { getDracoLoader } from "./skater-model.js";

const PACKAGES = [
  { id: "bernina", bounds: [269, 312, ZONE4_NORTH, 223], url: new URL("../../assets/landmarks/eastside-zone4/bernina-south.glb", import.meta.url) },
  { id: "steel", bounds: [231, 307, 208, 294], url: new URL("../../assets/landmarks/highland-steel/highland-steel-pbr.glb", import.meta.url) },
  { id: "painted-park", bounds: [174, 285, 260, 367], url: new URL("../../assets/landmarks/painted-park/painted-park-pbr.glb", import.meta.url) },
  { id: "highland", bounds: [70, 218, 335, 391], url: new URL("../../assets/landmarks/eastside-zone4/highland-current.glb", import.meta.url) },
  { id: "landings", bounds: [14, 301, ZONE4_NORTH, 427], url: new URL("../../assets/landmarks/eastside-zone4/highland-landings.glb", import.meta.url) },
  { id: "south-trail", bounds: [40, 181, 387, ZONE4_SOUTH], url: new URL("../../assets/landmarks/eastside-zone4/south-trail.glb", import.meta.url) },
  { id: "freedom-west", bounds: [-462, 65, ZONE4_NORTH, ZONE4_SOUTH], url: new URL("../../assets/landmarks/eastside-zone4/freedom-west.glb", import.meta.url), prefetch: 60 },
];

const SHARED_PAVEMENT = {
  "painted-park": /sidewalk and ramps|street asphalt|unmarked service pavement/,
  highland: /roadway asphalt|sidewalk concrete/,
};

export function createEastsideZone4Art(scene, { approaches = true }) {
  const root = new Group();
  root.name = "Eastside Zone 4";
  scene.add(root);
  const packages = PACKAGES.map((entry) => ({ ...entry, state: approaches ? "idle" : "disabled" }));
  const bridge = packages.find(({ id }) => id === "highland");
  let loader;

  function load(entry) {
    entry.state = "loading";
    loader ??= new GLTFLoader().setDRACOLoader(getDracoLoader());
    loader.loadAsync(entry.url.href).then(({ scene: chunk }) => {
      chunk.name = entry.id;
      chunk.visible = false;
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
      root.add(chunk);
      groundCull.add(chunk);
      entry.chunk = chunk;
      entry.state = "ready";
    }).catch((error) => {
      entry.state = "failed";
      console.warn(`Eastside Zone 4 ${entry.id}: ${error.message}`);
    });
  }

  return {
    update({ x, z }) {
      for (const entry of packages) {
        const [west, east, north, south] = entry.bounds;
        const padding = 22;
        const distance = Math.hypot(Math.max(west - x, 0, x - east), Math.max(north - z, 0, z - south));
        const prefetch = entry.prefetch ?? 95;
        if (entry.state === "idle" && distance <= prefetch) load(entry);
        if (entry.chunk) entry.chunk.visible = distance <= prefetch + padding;
      }
    },
    get replacedBridges() { return bridge.chunk?.visible ? HIGHLAND_BRIDGE_IDS : []; },
    get status() { return Object.fromEntries(packages.map(({ id, state }) => [id, state])); },
  };
}
