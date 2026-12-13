import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { groundCull } from "./ground-cull.js";
import { applyDecalDepth } from "./overlay-depth.js";
import { getDracoLoader } from "./skater-model.js";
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

function distanceToBounds(x, z, [minX, maxX, minZ, maxZ]) {
  return Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));
}

export function createEastsideZone3Art(level, { enabled, approaches = true, showTrees }) {
  const root = new Group();
  root.name = "Eastside zone 3";
  const ledge = level.objects.find(({ id }) => id === "zone3:skatepark:manual-pad");
  const fallback = new Mesh(new BoxGeometry(...ledge.size), new MeshStandardMaterial({ color: 0xaaa49b, roughness: 0.85 }));
  fallback.position.set(...ledge.position);
  fallback.castShadow = fallback.receiveShadow = true;
  root.add(fallback);
  const legacy = new Set(["ralph-mcgill", "freedom", "arboretum"]);
  const states = assets.map((asset) => ({
    ...asset,
    state: enabled && (approaches || legacy.has(asset.name)) ? "idle" : "disabled",
    group: null,
  }));
  const park = states.find(({ name }) => name === "skatepark");
  const bridge = states.find(({ name }) => name === "ralph-mcgill");
  const corridor = states.find(({ name }) => name === "corridor");
  const replacesProp = ponceTrialRalphMcGillPropFilter(level);
  let loader;

  function load(asset, prepare) {
    asset.state = "loading";
    loader ??= new GLTFLoader().setDRACOLoader(getDracoLoader());
    loader.loadAsync(asset.url.href).then(async ({ scene }) => {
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
      root.add(scene);
      groundCull.add(scene);
      asset.group = scene;
      asset.state = "ready";
    }).catch((error) => {
      asset.state = "failed";
      console.error(`Eastside zone 3 ${asset.name}: ${error.message}`);
    });
  }

  return {
    root,
    update(x, z, prepare) {
      for (const asset of states) {
        const distance = distanceToBounds(x, z, asset.bounds);
        if (asset.state === "idle" && distance <= (asset.preload ?? preloadMeters)) load(asset, prepare);
        if (asset.group) asset.group.visible = distance <= visibleMeters;
      }
      const oldPaving = bridge.group?.getObjectByName("Trail_Ralph_McGill_Deck");
      if (oldPaving) oldPaving.visible = !corridor.group?.visible;
      fallback.visible = !park.group?.visible;
    },
    get bridgeVisible() { return bridge.group?.visible ?? false; },
    get landscapeVisible() { return showTrees && (bridge.group?.visible ?? false); },
    replacesProp,
    get status() { return Object.fromEntries(states.map(({ name, state }) => [name, state])); },
  };
}
