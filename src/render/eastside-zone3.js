import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { disposeArt, loadApproachArt, tracedAttach } from "./approach-art.js";
import { createApproachLoader } from "./approach-loader.js";
import { ponceTrialRalphMcGillPropFilter } from "../level/geo/ponce-trial-route.js";
import { RALPH_BRIDGE } from "../level/geo/zone3/placements.js";

export const ZONE3_BRIDGE_IDS = [RALPH_BRIDGE];

const assets = [
  { name: "ralph-mcgill", bounds: [180, 267, -356, -268], url: new URL("../../assets/landmarks/ponce-trial/ralph-mcgill/ralph-mcgill-bridge.glb", import.meta.url) },
  { name: "corridor", bounds: [235, 345, -283, -29], url: new URL("../../assets/landmarks/eastside-zone3/corridor.glb", import.meta.url) },
  { name: "skatepark", bounds: [213, 327, -134, 29], url: new URL("../../assets/landmarks/eastside-zone3/skatepark.glb", import.meta.url) },
  { name: "freedom", bounds: [235, 410, -30, 89], url: new URL("../../assets/landmarks/freedom-spawn/freedom-spawn.glb", import.meta.url) },
  { name: "arboretum", preload: 70, bounds: [300, 355, 74, 151], url: new URL("../../assets/landmarks/freedom-south/freedom-south-pbr.glb", import.meta.url) },
  { name: "south-join", bounds: [277, 486, 50, 195], url: new URL("../../assets/landmarks/eastside-zone3/south-join.glb", import.meta.url) },
];

const preloadMeters = 120;
const visibleMeters = 155;

export function createEastsideZone3Art(level, { enabled, approaches = true, showTrees }) {
  const root = new Group();
  root.name = "Eastside zone 3";
  const ledge = level.objects.find(({ id }) => id === "zone3:skatepark:manual-pad");
  const fallback = new Mesh(new BoxGeometry(...ledge.size), new MeshStandardMaterial({ color: 0xaaa49b, roughness: 0.85 }));
  fallback.position.set(...ledge.position);
  fallback.castShadow = fallback.receiveShadow = true;
  root.add(fallback);
  const legacy = new Set(["ralph-mcgill", "freedom", "arboretum"]);
  const loader = createApproachLoader(assets.map((asset) => ({
    ...asset,
    id: asset.name,
    prefetch: asset.preload ?? preloadMeters,
    enabled: enabled && (approaches || legacy.has(asset.name)),
  })), {
    label: "Eastside zone 3",
    async load(asset, info, prepare) {
      const scene = await loadApproachArt(asset.url.href, info);
      scene.name = asset.name;
      scene.traverse((object) => {
        if (!object.isMesh) return;
        if (/^Landscape_(Tree|Lamp|Furniture)_/.test(object.name)) object.visible = showTrees;
        object.castShadow = !object.name.startsWith("Trail_") && !object.name.startsWith("Park_Deck");
        object.receiveShadow = true;
      });
      applyDecalDepth(scene);
      await prepare?.(scene);
      scene.visible = false;
      return scene;
    },
    attach: tracedAttach((asset, scene) => {
      root.add(scene);
      groundCull.add(scene);
    }),
    discard: (asset, scene) => disposeArt(scene),
  });
  const park = loader.get("skatepark");
  const bridge = loader.get("ralph-mcgill");
  const corridor = loader.get("corridor");
  const replacesProp = ponceTrialRalphMcGillPropFilter(level);

  return {
    root,
    update(x, z, prepare) {
      loader.update(x, z, prepare);
      for (const asset of loader.entries) {
        if (asset.art) asset.art.visible = asset.distance <= visibleMeters;
      }
      const oldPaving = bridge.art?.getObjectByName("Trail_Ralph_McGill_Deck");
      if (oldPaving) oldPaving.visible = !corridor.art?.visible;
      fallback.visible = !park.art?.visible;
    },
    get bridgeVisible() { return bridge.art?.visible ?? false; },
    get landscapeVisible() { return showTrees && (bridge.art?.visible ?? false); },
    replacesProp,
    get status() { return loader.status; },
    get attempts() { return loader.attempts; },
  };
}
