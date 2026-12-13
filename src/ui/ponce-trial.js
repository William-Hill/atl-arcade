import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Group } from "three";
import { getDracoLoader } from "../render/skater-model.js";
import { ponceTrialAngierPropFilter, ponceTrialCommonGroundPropFilter, ponceTrialJunctionPropFilter,
  ponceTrialRalphMcGillPropFilter, ponceTrialTelephoneFactoryPropFilter, ponceTrialTreeFilter } from "../level/geo/ponce-trial-route.js";
import { isTreeKind } from "../level/geo/trees.js";
import { berninaTreeFilter, BERNINA_START } from "../level/geo/bernina-route.js";
import { freedomSouthTreeFilter, FREEDOM_SOUTH_START, FREEDOM_SOUTH_TRAIL } from "../level/geo/freedom-south-route.js";
import { highlandSteelTreeFilter, HIGHLAND_STEEL_START } from "../level/geo/highland-steel-route.js";
import { paintedParkTreeFilter, PAINTED_PARK_START } from "../level/geo/painted-park-route.js";
import { highlandBridgePropFilter } from "../level/geo/highland-bridge-route.js";
import { montagTreeFilter, MONTAG_START } from "../level/geo/montag-route.js";
import { inmanWayTreeFilter, INMAN_WAY_START } from "../level/geo/inman-way-route.js";
import { inmanCurvePropFilter, INMAN_CURVE_START } from "../level/geo/inman-curve-route.js";
import { inmanSouthTreeFilter, INMAN_SOUTH_START } from "../level/geo/inman-south-route.js";
import { COTTON_DOCKS_BUILDINGS, dobbsTreeFilter, DOBBS_START, RATHBUN_BUILDING } from "../level/geo/dobbs-route.js";
import { MCGRUDER_BUILDINGS, MCGRUDER_START, mcgruderTreeFilter } from "../level/geo/mcgruder-route.js";
import { pointInRings } from "../level/geo/geo-ground.js";
import { projectOnLine } from "../playtest/trail-script.js";
import "./ponce-trial.css";

export { ponceTrialSpawn, RALPH_MCGILL_BRIDGE_ID } from "../level/geo/ponce-trial-route.js";
export { HIGHLAND_BRIDGE_IDS, HIGHLAND_BRIDGE_START } from "../level/geo/highland-bridge-route.js";
export { INMAN_CURVE_START, INMAN_WAY_START, MONTAG_START };
export { INMAN_CURVE_TOWNHOMES } from "../level/geo/inman-curve-route.js";
export { INMAN_SOUTH_START, LADYBIRD_BUILDING } from "../level/geo/inman-south-route.js";
export { DOBBS_START, RATHBUN_BUILDING, COTTON_DOCKS_BUILDINGS } from "../level/geo/dobbs-route.js";
export { MCGRUDER_START, MCGRUDER_BUILDINGS };
export { INMAN_WAY_TOWNHOMES } from "../level/geo/inman-way-route.js";
export { MARIPOSA_POOL_STRUCTURE } from "../level/geo/montag-route.js";
export { BERNINA_START, FREEDOM_SOUTH_START, HIGHLAND_STEEL_START, PAINTED_PARK_START };

function createTrial(scene, { title, queryKey, urls, baseUrls = [], hidesBaseProp, replacesProp, swapBridge = false, baseReplacesBridge = false, baseReplacesBuilding = false, initial, restart, showTrees }) {
  const panel = document.createElement("section");
  panel.className = "ponce-trial";
  panel.setAttribute("aria-label", `${title} visual comparison`);
  panel.innerHTML = `
    <strong>${title}</strong>
    <div class="ponce-trial-controls">
      <button type="button" data-variant="before" aria-pressed="true">Before</button>
      <button type="button" data-variant="after" aria-pressed="false" title="V switches the view" disabled>After</button>
      <button type="button" data-restart>Restart stretch</button>
    </div>
    <output aria-live="off">Loading Blender detail…</output>`;
  document.body.append(panel);

  const before = panel.querySelector('[data-variant="before"]');
  const after = panel.querySelector('[data-variant="after"]');
  const output = panel.querySelector("output");
  let requested = initial;
  let asset;
  let baseLoaded = false;
  let samples = [];
  let interval = 0;

  function show(variant) {
    requested = variant;
    const enhanced = variant === "after";
    if (enhanced && !asset) return;
    if (asset) asset.visible = enhanced;
    before.setAttribute("aria-pressed", String(!enhanced));
    after.setAttribute("aria-pressed", String(enhanced));
    const url = new URL(location.href);
    url.searchParams.set(queryKey, variant);
    history.replaceState(history.state, "", url);
    samples = [];
    interval = 0;
    output.textContent = asset ? "Measuring frame time…" : "Loading Blender detail…";
  }

  before.addEventListener("click", () => show("before"));
  after.addEventListener("click", () => show("after"));
  panel.querySelector("[data-restart]").addEventListener("click", restart);
  window.addEventListener("keydown", (event) => {
    if (event.code === "KeyV" && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && asset) {
      show(asset.visible ? "before" : "after");
    }
  });

  const loader = new GLTFLoader().setDRACOLoader(getDracoLoader());
  function loadGroup(sources, label) {
    const model = new Group();
    model.name = label;
    return Promise.all(sources.map((url) => loader.loadAsync(url.href))).then((models) => {
      model.add(...models.map((gltf) => gltf.scene));
      model.traverse((object) => {
        if (!object.isMesh) return;
        if (/^Landscape_(Tree|Lamp|Furniture)_/.test(object.name)) object.visible = showTrees;
        object.castShadow = !object.name.startsWith("Trail_");
        object.receiveShadow = true;
      });
      return model;
    });
  }
  const base = baseUrls.length ? loadGroup(baseUrls, `${title} prior art`).then((model) => {
    scene.add(model);
    baseLoaded = true;
  }) : null;
  Promise.all([loadGroup(urls, `${title} Blender study`), base]).then(([model]) => {
    asset = model;
    scene.add(model);
    show(requested);
    after.disabled = false;
  }).catch((error) => {
    output.textContent = "Blender detail failed to load";
    console.error(error);
  });

  return {
    hidesBaseProp,
    replacesProp,
    get bridgeVisible() { return (baseReplacesBridge && baseLoaded) || (swapBridge && (asset?.visible ?? false)); },
    get baseBuildingVisible() { return baseReplacesBuilding && baseLoaded; },
    get detailVisible() { return asset?.visible ?? false; },
    get landscapeVisible() { return showTrees && (asset?.visible ?? false); },
    update(elapsed) {
      if (!asset || document.hidden || elapsed <= 0) return;
      samples.push(elapsed * 1000);
      interval += elapsed;
      if (interval < 1) return;
      samples.sort((a, b) => a - b);
      const median = samples[Math.floor(samples.length / 2)];
      const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
      output.textContent = `${Math.round(1000 / median)} FPS · p95 ${p95.toFixed(1)} ms`;
      samples = [];
      interval = 0;
    },
  };
}

export function createPonceTrial(scene, { level, ...options }) {
  const urls = [
    new URL("../../assets/landmarks/ponce-trial/ponce-trail.glb", import.meta.url),
    new URL("../../assets/landmarks/ponce-trial/angier/angier-approach.glb", import.meta.url),
    new URL("../../assets/landmarks/ponce-trial/junction/angier-junction.glb", import.meta.url),
    new URL("../../assets/landmarks/ponce-trial/common-ground/common-ground.glb", import.meta.url),
    new URL("../../assets/landmarks/ponce-trial/telephone-factory/telephone-factory.glb", import.meta.url),
    new URL("../../assets/landmarks/ponce-trial/ralph-mcgill/ralph-mcgill-bridge.glb", import.meta.url),
  ];
  const filters = [ponceTrialTreeFilter(level), ponceTrialAngierPropFilter(level),
    ponceTrialJunctionPropFilter(level), ponceTrialCommonGroundPropFilter(level),
    ponceTrialTelephoneFactoryPropFilter(level), ponceTrialRalphMcGillPropFilter(level)];
  return createTrial(scene, { ...options, title: "Ponce City Market", queryKey: "ponce", urls, swapBridge: true,
    replacesProp: (prop) => filters.some((filter) => filter(prop)),
  });
}

const freedomArt = new URL("../../assets/landmarks/freedom-spawn/freedom-spawn.glb", import.meta.url);
const freedomSouthArt = new URL("../../assets/landmarks/freedom-south/freedom-south-pbr.glb", import.meta.url);
const berninaArt = new URL("../../assets/landmarks/bernina-access/bernina-access-pbr.glb", import.meta.url);
const highlandSteelArt = new URL("../../assets/landmarks/highland-steel/highland-steel-pbr.glb", import.meta.url);
const paintedParkArt = new URL("../../assets/landmarks/painted-park/painted-park-pbr.glb", import.meta.url);
const highlandBridgeArt = new URL("../../assets/landmarks/highland-bridge/highland-bridge-pbr.glb", import.meta.url);
const montagArt = new URL("../../assets/landmarks/montag-access/montag-access-pbr.glb", import.meta.url);
const inmanWayArt = new URL("../../assets/landmarks/inman-way/inman-way-pbr.glb", import.meta.url);
const inmanCurveArt = new URL("../../assets/landmarks/inman-curve/inman-curve-pbr.glb", import.meta.url);
const inmanSouthArt = new URL("../../assets/landmarks/inman-south/inman-south-pbr.glb", import.meta.url);
const dobbsArt = new URL("../../assets/landmarks/dobbs/dobbs-pbr.glb", import.meta.url);

function freedomUnderpassTreeFilter(level) {
  const spanIds = new Set(["w156324725", "w29094065", "w44851092"]);
  const spans = level.strips.filter(({ id }) => spanIds.has(id));
  return (prop) => isTreeKind(prop.kind) && spans.some((span) =>
    projectOnLine(span.points, prop.x, prop.z).d < span.width / 2 + 1.1);
}

export function createFreedomTrial(scene, { level, ...options }) {
  return createTrial(scene, { ...options, title: "Freedom Parkway", queryKey: "freedom", urls: [freedomArt],
    replacesProp: freedomUnderpassTreeFilter(level),
  });
}

export function createFreedomSouthTrial(scene, { level, ...options }) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const [x, , z] = FREEDOM_SOUTH_START.position;
  const start = projectOnLine(trail.points, x, z).s;
  return createTrial(scene, { ...options, title: "Freedom Parkway to Bernina Avenue", queryKey: "freedom-south",
    baseUrls: [freedomArt],
    urls: [freedomSouthArt],
    hidesBaseProp: freedomUnderpassTreeFilter(level),
    replacesProp: freedomSouthTreeFilter(trail, start),
  });
}

export function createBerninaTrial(scene, { level, ...options }) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
  const underpassTrees = freedomUnderpassTreeFilter(level);
  const arboretumTrees = freedomSouthTreeFilter(trail, station(FREEDOM_SOUTH_START.position));
  return createTrial(scene, {
    ...options,
    title: "Bernina Avenue access",
    queryKey: "bernina",
    baseUrls: [freedomArt, freedomSouthArt],
    urls: [berninaArt],
    hidesBaseProp: (prop) => underpassTrees(prop) || arboretumTrees(prop),
    replacesProp: berninaTreeFilter(trail, station(BERNINA_START.position)),
  });
}

export function createHighlandSteelTrial(scene, { level, ...options }) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
  const earlierTrees = [
    freedomUnderpassTreeFilter(level),
    freedomSouthTreeFilter(trail, station(FREEDOM_SOUTH_START.position)),
    berninaTreeFilter(trail, station(BERNINA_START.position)),
  ];
  return createTrial(scene, {
    ...options,
    title: "North Highland Steel approach",
    queryKey: "highland-steel",
    baseUrls: [freedomArt, freedomSouthArt, berninaArt],
    urls: [highlandSteelArt],
    hidesBaseProp: (prop) => earlierTrees.some((filter) => filter(prop)),
    replacesProp: highlandSteelTreeFilter(trail, station(HIGHLAND_STEEL_START.position)),
  });
}

export function createPaintedParkTrial(scene, { level, ...options }) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
  const earlierTrees = [
    freedomUnderpassTreeFilter(level),
    freedomSouthTreeFilter(trail, station(FREEDOM_SOUTH_START.position)),
    berninaTreeFilter(trail, station(BERNINA_START.position)),
    highlandSteelTreeFilter(trail, station(HIGHLAND_STEEL_START.position)),
  ];
  return createTrial(scene, {
    ...options,
    title: "Painted Park and Inman Park Village",
    queryKey: "painted-park",
    baseUrls: [freedomArt, freedomSouthArt, berninaArt, highlandSteelArt],
    urls: [paintedParkArt],
    hidesBaseProp: (prop) => earlierTrees.some((filter) => filter(prop)),
    replacesProp: paintedParkTreeFilter(trail, station(PAINTED_PARK_START.position)),
  });
}

export function createHighlandBridgeTrial(scene, { level, ...options }) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
  const earlierTrees = [
    freedomUnderpassTreeFilter(level),
    freedomSouthTreeFilter(trail, station(FREEDOM_SOUTH_START.position)),
    berninaTreeFilter(trail, station(BERNINA_START.position)),
    highlandSteelTreeFilter(trail, station(HIGHLAND_STEEL_START.position)),
    paintedParkTreeFilter(trail, station(PAINTED_PARK_START.position)),
  ];
  return createTrial(scene, {
    ...options,
    title: "Highland Avenue bridge",
    queryKey: "highland-bridge",
    baseUrls: [freedomArt, freedomSouthArt, berninaArt, highlandSteelArt, paintedParkArt],
    urls: [highlandBridgeArt],
    hidesBaseProp: (prop) => earlierTrees.some((filter) => filter(prop)),
    replacesProp: highlandBridgePropFilter(level),
    swapBridge: true,
  });
}

export function createMontagTrial(scene, { level, ...options }) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
  const earlierTrees = [
    freedomUnderpassTreeFilter(level),
    freedomSouthTreeFilter(trail, station(FREEDOM_SOUTH_START.position)),
    berninaTreeFilter(trail, station(BERNINA_START.position)),
    highlandSteelTreeFilter(trail, station(HIGHLAND_STEEL_START.position)),
    paintedParkTreeFilter(trail, station(PAINTED_PARK_START.position)),
    highlandBridgePropFilter(level),
  ];
  const montagTrees = montagTreeFilter(trail, station(MONTAG_START.position));
  return createTrial(scene, {
    ...options,
    title: "Montag Circle and Mariposa Lofts",
    queryKey: "montag",
    baseUrls: [freedomArt, freedomSouthArt, berninaArt, highlandSteelArt, paintedParkArt, highlandBridgeArt],
    urls: [montagArt],
    hidesBaseProp: (prop) => earlierTrees.some((filter) => filter(prop)),
    replacesProp: montagTrees,
    baseReplacesBridge: true,
  });
}

export function createInmanWayTrial(scene, { level, ...options }) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
  const earlierTrees = [
    freedomUnderpassTreeFilter(level),
    freedomSouthTreeFilter(trail, station(FREEDOM_SOUTH_START.position)),
    berninaTreeFilter(trail, station(BERNINA_START.position)),
    highlandSteelTreeFilter(trail, station(HIGHLAND_STEEL_START.position)),
    paintedParkTreeFilter(trail, station(PAINTED_PARK_START.position)),
    highlandBridgePropFilter(level),
    montagTreeFilter(trail, station(MONTAG_START.position)),
  ];
  return createTrial(scene, {
    ...options,
    title: "Highland Walk access and Inman Way",
    queryKey: "inman-way",
    baseUrls: [freedomArt, freedomSouthArt, berninaArt, highlandSteelArt, paintedParkArt, highlandBridgeArt, montagArt],
    urls: [inmanWayArt],
    hidesBaseProp: (prop) => earlierTrees.some((filter) => filter(prop)),
    replacesProp: inmanWayTreeFilter(trail, station(INMAN_WAY_START.position)),
    baseReplacesBridge: true,
    baseReplacesBuilding: true,
  });
}

function inmanCurveTrialOptions(level) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
  const earlierTrees = [
    freedomUnderpassTreeFilter(level),
    freedomSouthTreeFilter(trail, station(FREEDOM_SOUTH_START.position)),
    berninaTreeFilter(trail, station(BERNINA_START.position)),
    highlandSteelTreeFilter(trail, station(HIGHLAND_STEEL_START.position)),
    paintedParkTreeFilter(trail, station(PAINTED_PARK_START.position)),
    highlandBridgePropFilter(level),
    montagTreeFilter(trail, station(MONTAG_START.position)),
    inmanWayTreeFilter(trail, station(INMAN_WAY_START.position)),
  ];
  return {
    baseUrls: [freedomArt, freedomSouthArt, berninaArt, highlandSteelArt, paintedParkArt, highlandBridgeArt, montagArt, inmanWayArt],
    hidesBaseProp: (prop) => earlierTrees.some((filter) => filter(prop)),
    replacesProp: inmanCurvePropFilter(trail, station(INMAN_CURVE_START.position)),
    baseReplacesBridge: true,
    baseReplacesBuilding: true,
  };
}

export function createInmanCurveTrial(scene, { level, ...options }) {
  return createTrial(scene, {
    ...options,
    ...inmanCurveTrialOptions(level),
    title: "Inman Lane and Inman Village Curve",
    queryKey: "inman-curve",
    urls: [inmanCurveArt],
  });
}

function inmanSouthTrialOptions(level) {
  const previous = inmanCurveTrialOptions(level);
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const [x, , z] = INMAN_SOUTH_START.position;
  return {
    ...previous,
    baseUrls: [...previous.baseUrls, inmanCurveArt],
    hidesBaseProp: (prop) => previous.hidesBaseProp(prop) || previous.replacesProp(prop),
    replacesProp: inmanSouthTreeFilter(trail, projectOnLine(trail.points, x, z).s),
  };
}

export function createInmanSouthTrial(scene, { level, ...options }) {
  return createTrial(scene, {
    ...options,
    ...inmanSouthTrialOptions(level),
    title: "Inman Village to Ladybird Grove",
    queryKey: "inman-south",
    urls: [inmanSouthArt],
  });
}

function replaceTreesAndRoofs(level, treeFilter, start, buildingIds) {
  const trail = level.strips.find(({ id }) => id === FREEDOM_SOUTH_TRAIL);
  const [x, , z] = start.position;
  const roofs = level.buildings.filter(({ id }) => buildingIds.includes(id))
    .map(({ outer, holes }) => [outer, ...(holes ?? [])]);
  const trees = treeFilter(trail, projectOnLine(trail.points, x, z).s);
  return (prop) => trees(prop) || (prop.roof && roofs.some((rings) => pointInRings(prop.x, prop.z, rings)));
}

function dobbsTrialOptions(level) {
  const previous = inmanSouthTrialOptions(level);
  return {
    ...previous,
    baseUrls: [...previous.baseUrls, inmanSouthArt],
    hidesBaseProp: (prop) => previous.hidesBaseProp(prop) || previous.replacesProp(prop),
    replacesProp: replaceTreesAndRoofs(level, dobbsTreeFilter, DOBBS_START, [RATHBUN_BUILDING, ...COTTON_DOCKS_BUILDINGS]),
  };
}

export function createDobbsTrial(scene, { level, ...options }) {
  return createTrial(scene, {
    ...options,
    ...dobbsTrialOptions(level),
    title: "John Wesley Dobbs Avenue access",
    queryKey: "dobbs",
    urls: [dobbsArt],
  });
}

export function createMcGruderTrial(scene, { level, ...options }) {
  const previous = dobbsTrialOptions(level);
  return createTrial(scene, {
    ...options,
    ...previous,
    title: "McGruder walk and Bicycle Barn",
    queryKey: "mcgruder",
    baseUrls: [...previous.baseUrls, dobbsArt],
    urls: [new URL("../../assets/landmarks/mcgruder/mcgruder-pbr.glb", import.meta.url)],
    hidesBaseProp: (prop) => previous.hidesBaseProp(prop) || previous.replacesProp(prop),
    replacesProp: replaceTreesAndRoofs(level, mcgruderTreeFilter, MCGRUDER_START, MCGRUDER_BUILDINGS),
  });
}
