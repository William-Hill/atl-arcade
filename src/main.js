import * as THREE from "three";
import { releaseTileData } from "./level/geo/tour-heap.js";
import { tourEligible, setPhoneStreaming, useResidency } from "./render/phone-streaming.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createRenderer, fitToWindow } from "./render/renderer.js";
import { createLevelLights, createLevelView } from "./render/level-view.js";
import { createDebugColliders } from "./render/debug-colliders.js";
import { skateContacts } from "./render/marcus-detail.js";
import { createSkaterView } from "./render/skater-view.js";
import { previewRails } from "./render/rail-motion.js";
import { cloneSkaterModel, fetchSkaterModel, loadSkaterModel, parseSkaterGltf } from "./render/skater-model.js";
import { createLoader } from "./ui/loader.js";
import { pbrSkater, toonSkater } from "./render/toon.js";
import { createSilhouette } from "./render/silhouette.js";
import { createFollowCamera, skateFeatures } from "./render/follow-camera.js";
import { createScreenFlash } from "./ui/screen-flash.js";
import { advance, createStepper } from "./sim/fixed-step.js";
import { createSkaterEnv, oneButtonContext } from "./sim/skate/skater.js";
import { createRun, stepRun, teleportRun } from "./sim/skate/run.js";
import { createHud } from "./ui/hud.js";
import { createManualBar, barLabels } from "./ui/manual-bar.js";
import { createFlickCard } from "./ui/flick-card.js";
import { createTrickList } from "./ui/trick-list.js";
import { hitStopFor, startHitStop, stepHitStop } from "./sim/skate/hit-stop.js";
import { COMBO, SKATE } from "./sim/skate/constants.js";
import { createMinimap } from "./ui/minimap.js";
import { createFullMap } from "./ui/fullmap.js";
import { travelMode } from "./ui/travel-rule.js";
import { isoTilesFor } from "./ui/iso-tiles.js";
import { travelSpot, landingProbe } from "./level/geo/travel.js";
import { ISO, isoBasis, isoCameraPose, levelIsoGrid, tileCenter } from "./level/geo/iso-map.js";
import { createIconSource } from "./ui/landmark-icons.js";
import { createScreenControls } from "./ui/screen-controls.js";
import { createSkaterSelect, createSkaterSwitch, resolveSkater, skaterUrl } from "./ui/skater-select.js";
import { isCompact, shortAttribution } from "./ui/layout.js";
import { BeatClock } from "./audio/beat-clock.js";
import { beatClockOptions, trackChoices, writeChoice } from "./audio/music-tracks.js";
import { createSfx } from "./audio/sfx.js";
import { createAccents } from "./audio/accents.js";
import { loadLandmarks, loadLevel, resolveLevelName } from "./level/levels.js";
import { LANDMARKS, createLandmarkTracker, landmarkTestHook } from "./sim/landmarks.js";
import { goalsFor } from "./level/goals.js";
import { computeResults, createGoals, goalsJson, stepGoals } from "./sim/skate/goals.js";
import { modeHref, modeRules, runMode } from "./sim/skate/run-mode.js";
import { roundPhase, roundStatus } from "./sim/skate/round-end.js";
import { guideLine } from "./landmarks/guide.js";
import { createResults } from "./ui/results.js";
import { createStoryView } from "./ui/story-card-view.js";
import { isFirstClaim, resultsCards, storyCardModel } from "./landmarks/story-card.js";
import { cardArtUrl } from "./landmarks/card-art.js";
import { claimRim, claimSpecs, rimBuildings } from "./landmarks/claim-fx.js";
import { createLandmarkRim } from "./render/landmark-rim.js";
import { createLevelEnv } from "./level/ground.js";
import { createSkateparkView } from "./render/skatepark-view.js";
import { meshWorkerCount, startGeoMeshBuild, startLevelProps } from "./level/geo/geo-mesh-async.js";
import { buildingSpan, terrainOf } from "./level/geo/terrain.js";
import { FAR_TERRAIN_BUILD, createGeoLights, createGeoView, loadPropTemplates } from "./render/geo-view.js";
import { FAR_TREE_DISTANCE } from "./render/far-trees.js";
import { LANDMARK_LOAD_MARGIN, createLandmarksView } from "./render/landmarks-view.js";
import { createLandmarkModels } from "./render/landmark-models.js";
import { createEastsideZone1Art } from "./render/eastside-zone-1.js";
import { createEastsideZone2Art } from "./render/eastside-zone-2.js";
import { createEastsideZone3Art, ZONE3_BRIDGE_IDS } from "./render/eastside-zone3.js";
import { createEastsideZone4Art } from "./render/eastside-zone4.js";
import { createEastsideZone5Art, ZONE5_REPLACEMENTS } from "./render/eastside-zone-5.js";
import { createEastsideZone6Art, ZONE6_REPLACEMENTS } from "./render/eastside-zone-6.js";
import { HIGHLAND_BRIDGE_IDS } from "./level/geo/highland-bridge-route.js";
import { claimLandmarkModels } from "./level/geo/landmarks.js";
import { QUALITY, pixelRatioFor, qualityFor, readDevice, rendererName } from "./render/quality.js";
import { leafCutFor } from "./render/leaf-cut.js";
import { setPostToggles } from "./render/post-toggles.js";
import { choiceFrom, paramFor, readSettings, reloadHref, safeStorage, sourcesOf, writeSettings } from "./ui/settings.js";
import { createSettingsMenu } from "./ui/settings-menu.js";
import { GOVERNOR, HIGH_PBR_GOVERNOR, LITE_GOVERNOR, createGovernor, currentRung, governorStep, ladderFor } from "./render/governor.js";
import { LOOK_DOWN_NOTICE_MS, isLookDown, lookDownNotice, lookDownPlan } from "./render/look-down.js";
import { PBR_LITE, isPbrLite } from "./render/pbr-lite.js";
import { createFrameReadout, loadStats, loadText, readoutDue, readoutPush, readoutStats, readoutText } from "./perf/frame-readout.js";
import { sceneTextureMemory } from "./perf/texture-memory.js";
import { createSky } from "./render/sky.js";
import { LOOKS, createSkyEnvironment, lookFor, toneMappingOf } from "./render/look.js";
import { labBuildings, labCamera } from "./level/geo/lab.js";
import { loadFacadeKit } from "./render/facade-kit-view.js";
import { createLitePost, createPost } from "./render/post.js";
import { createTrailArtPreparation } from "./render/prepare-trail-art.js";
import { enableStreamBudget, sceneryTurn } from "./render/stream-budget.js";
import { prepareOpeningPrograms } from "./render/opening-programs.js";
import { createWeatherView, weatherClock } from "./render/weather-view.js";
import { createRain } from "./render/rain.js";
import { ATLANTA } from "./sim/weather.js";
import { addTiltShift } from "./render/tilt-shift.js";
import { createPhotoPanel } from "./ui/photo-panel.js";
import { createStreetSigns } from "./render/street-signs.js";
import { createEdgeFenceView } from "./render/edge-fence-view.js";
import { EDGE_FENCE_ID } from "./level/edge-fence.js";
import { createPhysicsWorld, initPhysics, isGeoLevel } from "./physics/world.js";
import { createInput } from "./input/input.js";
import { createOneButton, oneButtonFrame, oneButtonNeedsRail } from "./input/one-button.js";
import { simTricks } from "./input/trick-constants.js";
import { createTouchInput } from "./input/touch.js";
import { bindingsOf, readControls, writeControls } from "./input/controls-store.js";
import { createRemapScreen } from "./ui/remap-screen.js";
import { wantsTouch } from "./input/touch-map.js";
import { createLookInput } from "./input/look.js";
import { mapLook } from "./sim/camera.js";
import { createScriptPlayer, startFault } from "./input/scripted.js";
import { createCrowd, minGap, stepCrowd } from "./sim/npc/crowd.js";
import { replayEvents, replayRecord, replaySnapshot } from "./sim/replay.js";
import { worldSeeds } from "./sim/seed.js";
import { createNpcView, NPC_DRAW_DISTANCE } from "./render/npc-view.js";
import { createTrailModels } from "./render/trail-models.js";
import { PED_RADIUS, createPedSpawner, pedActivities, pedCount, pedMinGap, stepPeds } from "./sim/peds.js";
import { createPedsView } from "./render/peds-view.js";
import { createPedModels, PED_MODEL_COUNT } from "./render/ped-models.js";
import { createMeshyPropsView } from "./render/people-props-view.js";
import { cachedPitch, carGroundSampler, carPitch, createTraffic, stepTraffic, streetHeightSampler, streetsOnly, trafficLanes } from "./sim/traffic/traffic.js";
import { createGeoGroundSampler, createSurfaceIndex, GEO_CELL } from "./level/geo/geo-ground.js";
import { parkedCars } from "./sim/traffic/parking.js";
import { createCarView } from "./render/car-view.js";
import { carModelOptions, createCarModelView, loadCarModels } from "./render/car-models.js";
import { bodyFor, skateFor } from "./sim/skate/body.js";
import { createNpcSkaters, skaterObstacles, stepNpcSkaters } from "./sim/npc/skaters.js";
import { NPC_DRAW, createNpcSkatersView } from "./render/npc-skaters-view.js";
import { createPbrLook, installHeightFog, installMaterialGrade, installSkySh, setSkySh, validSkySh } from "./render/pbr-look.js";
import { materialAudit } from "./render/pbr-palette.js";
import { districtAnchors } from "./level/geo/styles.js";
import { factsMode, fixtureFacts } from "./facts/client.js";
import { LEVEL_FACTS } from "./facts/level-facts.js";
import { createFactCardsView } from "./render/fact-cards-view.js";
import { createFactPopup } from "./ui/fact-popup.js";
import { LANDED, buildInMode, landedCount, patchBuildIn } from "./render/build-in.js";
import { createBuildInCounter, shortLevelName } from "./ui/build-in-counter.js";
import { introAt, introCutStrength, introStart, introWeight } from "./render/intro-camera.js";
import { patchSightCut } from "./render/sight-cut.js";
import { NO_PERF, createFrameCost } from "./perf/frame-cost.js";
import { createDrawSplit } from "./perf/draw-split.js";
import { createShadowPass } from "./render/shadow-pass.js";
import { createViewCull } from "./render/view-cull.js";
import { groundCull } from "./render/ground-cull.js";
import { createEffects } from "./render/effects/effects-view.js";
import { EFFECT_CAPS, EFFECT_TIERS, parseList } from "./render/effects/fx.js";
import { busySequence, replaySequence } from "./render/effects/busy-sequence.js";
import { createLateLoads, lateLoadPlan, propTimeoutFor } from "./render/late-load.js";
import { medalScore } from "./sim/landmarks.js";
import { landmarkStepArgs, withClaimMedal, withGapGoal } from "./landmarks/play.js";
import { createLandmarkRings } from "./render/landmark-rings.js";
import { createClaimTargets } from "./render/claim-target.js";
import { ringCapacity } from "./render/landmark-rings-math.js";
import { createLandmarkBanner, districtAccent } from "./ui/landmark-banner.js";
import { createChimes } from "./audio/chimes.js";
import { createTeachPrompts } from "./ui/teach-prompt.js";
import { createCallouts } from "./ui/callouts.js";
import { flightLine, frontHeld, introPlan, introPose, introSeen, markIntroSeen, nearestDistance, titlePose } from "./ui/intro.js";
import { createFrontScreen } from "./ui/front-screen.js";
import { applyCaptureDefaults, captureOn, createCaptureClock, requestFrames, tickCapture } from "./ui/capture.js";

const params = new URLSearchParams(window.location.search);
// Capture mode (?capture=1, src/ui/capture.js): no DOM game UI, and fixed
// defaults for the flags the URL leaves out, for repeatable video takes.
const captureMode = captureOn(params.get("capture"));
if (captureMode) {
  // The defaults go into the URL too: later readers of location.search (the
  // weather resample) keep the fixed capture date.
  if (applyCaptureDefaults(params).length) history.replaceState(history.state, "", `${location.pathname}?${params}${location.hash}`);
  document.body.classList.add("capture");
}
// ?perf=1 times each system per frame with performance.now() (scripts/perf.mjs
// reads __atl.perf). Off by default: NO_PERF does nothing.
const perf = params.get("perf") === "1" ? createFrameCost(() => performance.now()) : NO_PERF;
// The player settings (#94, src/ui/settings.js): a URL flag wins, then the
// saved choice, then the device default.
const settingsStorage = safeStorage();
const savedSettings = readSettings(settingsStorage);
const qualityParam = paramFor("quality", params, savedSettings);
const deviceFacts = readDevice();
// A number URL parameter, or undefined.
const numParam = (name) => (params.has(name) && Number.isFinite(Number(params.get(name))) ? Number(params.get(name)) : undefined);
// Start the slow downloads at once, in parallel with the level (#74): the
// physics WASM and the skater GLB. A test that started the GLB after the
// physics gave the same first frame (the WASM compile, not the link, is the
// limit) and a skater 1.6 s later.
const physicsReady = initPhysics();
const skaterName = resolveSkater(params.get("skater"));
const loader = createLoader(document.getElementById("loader"), { skater: skaterName !== "capsule" });
// Start before WebGL is available. Use the phone tier's device rules,
// including low-core CPUs, unless the player forces full detail.
const smallSkater = qualityParam === "phone" || (qualityParam !== "high" && qualityFor(null, null, deviceFacts) === "phone");
const eastsideTransfer = resolveLevelName(params.get("level")) === "beltline-eastside";
const leanRequested = params.get("leanphone") === "1" && eastsideTransfer;
const predictedPhone = qualityFor(qualityParam, null, deviceFacts) === "phone";
// Only the implicit opt-in needs the final GPU tier, scene and shadow rules.
const waitForTier = predictedPhone && eastsideTransfer && !params.has("leanphone") && params.get("tourbudget") === "1";
const compactTransfer = leanRequested && predictedPhone;
const trickPreview = params.get("trickpreview") === "1";
const playerVariant = { small: smallSkater, compact: compactTransfer, preview: !smallSkater && (trickPreview || params.get("skinpreview") === "1"), trickPreview };
const startSkaterFetch = () => skaterName !== "capsule" ? fetchSkaterModel(skaterName, (n, total) => loader.progress("skater", n, total), playerVariant) : null;
let skaterBytes = waitForTier ? null : startSkaterFetch();
// Decode the desktop player while the mesh workers build the level. The
// download promise keys the shared parse that skaterLoad consumes below.
skaterBytes?.catch(() => {});
if (skaterBytes && !smallSkater) parseSkaterGltf(skaterName, skaterBytes, playerVariant);
// What is not near the spawn loads after the first frame (#187, #190): the
// NPC-only skater model, the car GLBs, the Meshy people and props, the
// landmark GLBs, and the GLB tree batch (its impostor bake takes 1 to 2 s
// on a software GPU).
let firstFrameDone;
const firstFrame = new Promise((resolve) => (firstFrameDone = resolve));
let eastsideArtCanLoad = false;
firstFrame.then(() => { eastsideArtCanLoad = true; });
// ?level=beltline-eastside (default, alias: beltline) or ?level=greybox (the debug level).
const level = await loadLevel(params.get("level"));
performance.mark("atl:level");
// The fact card text loads now, so main.js does not wait on it later (#190):
// while it waited, the late loads ran first and held the first frame.
const factsModeNow = factsMode(params.get("facts"));
const factDataLoad = factsModeNow !== "off" && Object.hasOwn(LEVEL_FACTS, level.name) ? LEVEL_FACTS[level.name]() : null;
factDataLoad?.catch(() => {});
loader.step("level");
const geo = isGeoLevel(level);
const trialKey = ["mcgruder", "dobbs", "inman-south", "inman-curve", "inman-way", "montag", "highland-bridge", "painted-park", "highland-steel", "bernina", "freedom-south", "freedom", "ponce"].find((key) => ["before", "after"].includes(params.get(key)));
const trialModule = import.meta.env.DEV && level.name === "beltline-eastside" && trialKey
  ? await import("./ui/ponce-trial.js")
  : null;
const artTrials = trialModule && {
  ponce: { create: trialModule.createPonceTrial, spawn: () => trialModule.ponceTrialSpawn(level, env), bridgeIds: [trialModule.RALPH_MCGILL_BRIDGE_ID] },
  freedom: { create: trialModule.createFreedomTrial },
  "freedom-south": { create: trialModule.createFreedomSouthTrial, spawn: () => trialModule.FREEDOM_SOUTH_START },
  bernina: { create: trialModule.createBerninaTrial, spawn: () => trialModule.BERNINA_START },
  "highland-steel": { create: trialModule.createHighlandSteelTrial, spawn: () => trialModule.HIGHLAND_STEEL_START },
  "painted-park": { create: trialModule.createPaintedParkTrial, spawn: () => trialModule.PAINTED_PARK_START },
  "highland-bridge": { create: trialModule.createHighlandBridgeTrial, spawn: () => trialModule.HIGHLAND_BRIDGE_START, bridgeIds: trialModule.HIGHLAND_BRIDGE_IDS },
  montag: { create: trialModule.createMontagTrial, spawn: () => trialModule.MONTAG_START, bridgeIds: trialModule.HIGHLAND_BRIDGE_IDS, buildingIds: [trialModule.MARIPOSA_POOL_STRUCTURE] },
  "inman-way": {
    create: trialModule.createInmanWayTrial,
    spawn: () => trialModule.INMAN_WAY_START,
    bridgeIds: trialModule.HIGHLAND_BRIDGE_IDS,
    baseBuildingIds: [trialModule.MARIPOSA_POOL_STRUCTURE],
    buildingIds: [trialModule.INMAN_WAY_TOWNHOMES],
  },
  "inman-curve": {
    create: trialModule.createInmanCurveTrial,
    spawn: () => trialModule.INMAN_CURVE_START,
    bridgeIds: trialModule.HIGHLAND_BRIDGE_IDS,
    baseBuildingIds: [trialModule.MARIPOSA_POOL_STRUCTURE, trialModule.INMAN_WAY_TOWNHOMES],
    buildingIds: [trialModule.INMAN_CURVE_TOWNHOMES],
  },
  "inman-south": {
    create: trialModule.createInmanSouthTrial,
    spawn: () => trialModule.INMAN_SOUTH_START,
    bridgeIds: trialModule.HIGHLAND_BRIDGE_IDS,
    baseBuildingIds: [trialModule.MARIPOSA_POOL_STRUCTURE, trialModule.INMAN_WAY_TOWNHOMES, trialModule.INMAN_CURVE_TOWNHOMES],
    buildingIds: [trialModule.LADYBIRD_BUILDING],
  },
  dobbs: {
    create: trialModule.createDobbsTrial,
    spawn: () => trialModule.DOBBS_START,
    bridgeIds: trialModule.HIGHLAND_BRIDGE_IDS,
    baseBuildingIds: [trialModule.MARIPOSA_POOL_STRUCTURE, trialModule.INMAN_WAY_TOWNHOMES, trialModule.INMAN_CURVE_TOWNHOMES, trialModule.LADYBIRD_BUILDING],
    buildingIds: [trialModule.RATHBUN_BUILDING, ...trialModule.COTTON_DOCKS_BUILDINGS],
  },
  mcgruder: {
    create: trialModule.createMcGruderTrial,
    spawn: () => trialModule.MCGRUDER_START,
    bridgeIds: trialModule.HIGHLAND_BRIDGE_IDS,
    baseBuildingIds: [trialModule.MARIPOSA_POOL_STRUCTURE, trialModule.INMAN_WAY_TOWNHOMES, trialModule.INMAN_CURVE_TOWNHOMES, trialModule.LADYBIRD_BUILDING, trialModule.RATHBUN_BUILDING, ...trialModule.COTTON_DOCKS_BUILDINGS],
    buildingIds: trialModule.MCGRUDER_BUILDINGS,
  },
};
const selectedTrial = artTrials?.[trialKey];

const canvas = document.getElementById("stage");
const renderer = createRenderer(canvas);
const scene = new THREE.Scene();
const artTrial = selectedTrial?.create(scene, { level, initial: params.get(trialKey), restart: () => resetSkater(), showTrees: params.get("props") !== "0" });
// The render tier (src/render/quality.js): low for a software GPU, phone
// for a phone or a 2-core CPU, high for every other GPU.
// ?quality=low|phone|high or the settings menu sets it.
const gpuName = rendererName(renderer);
const autoQuality = geo ? qualityFor(null, gpuName, deviceFacts) : "low";
const quality = geo ? qualityFor(qualityParam, gpuName, deviceFacts) : "low";
// The settings menu can turn the shadow map on or off for any tier.
const tier = { ...QUALITY[quality], shadows: typeof savedSettings.shadows === "boolean" ? savedSettings.shadows : QUALITY[quality].shadows };
renderer.setPixelRatio(pixelRatioFor(window.devicePixelRatio, tier.pixelRatio));
// Count the draw calls of the whole frame (all post passes), not only the
// last pass. The frame loop resets the counters.
renderer.info.autoReset = false;
// Draw distance on a geodata level. The fog ends at the far plane, so the
// cut is not visible. On the low tier, 320 m keeps the playtest at 60 FPS
// in headless SwiftShader with video capture on (see docs/decisions.md).
const GEO_FAR = tier.far;
// The far plane of the perspective camera: the tier far plane, or 4000 m
// with ?fog=0 (an overview with no fog).
const GEO_CAMERA_FAR = params.get("fog") === "0" ? 4000 : GEO_FAR;
const GEO_FOG_NEAR = tier.fogNear;
// The Eastside defaults to the tuned PBR look. Settings and ?look= can override it.
const look = geo ? lookFor(paramFor("look", params, savedSettings)) : "toon";
const eastsidePhoto = level.name === "beltline-eastside" && look === "pbr" && !artTrial;
// The coarse far ground: past 60 m on low, past 350 m on high (#188).
// ?farterrain=0 keeps the exact ground everywhere; ?farterrain=<m> sets the distance.
const farTerrainParam = params.get("farterrain");
const terrainDetailDistance = eastsidePhoto && quality === "high" ? 190 : tier.farTerrain;
const farTerrainDistance = farTerrainParam !== null && Number(farTerrainParam) > 0 ? Number(farTerrainParam) : terrainDetailDistance;
// The isometric map bake (view=iso) stands 600 m back: it keeps the exact ground.
const farTerrain = geo && farTerrainParam !== "0" && farTerrainDistance > 0 && params.get("view") !== "iso";
const eligible = tourEligible(params, eastsidePhoto, quality, tier.shadows, farTerrain);
const tourHeap = eligible && params.get("tourheap") === "1";
const leanPhone = quality === "phone" && (leanRequested || (eligible && !params.has("leanphone")));
if (waitForTier) {
  playerVariant.compact = leanPhone;
  skaterBytes = startSkaterFetch();
  skaterBytes?.catch(() => {});
}
const previousEastsideArt = import.meta.env.DEV && params.get("eastside-art") === "before";
const wave2ArtEnabled = eastsidePhoto
  && (!import.meta.env.DEV || params.get("eastside-wave2") !== "before");
const eastsideZone1 = eastsidePhoto
  ? createEastsideZone1Art(scene, level, {
    showTrees: params.get("props") !== "0",
    approaches: !previousEastsideArt && (!import.meta.env.DEV || params.get("zone1") !== "before"),
  })
  : null;
// Pbr lite (#246, src/render/pbr-lite.js): the pbr look on the phone tier,
// with the costly parts cut. ?pbrlite=0 keeps the phone pbr look as it was
// (for a before/after check in one build).
const eastsideZone3 = eastsidePhoto
  ? createEastsideZone3Art(level, {
    enabled: !import.meta.env.DEV || params.get("zone3") !== "base",
    approaches: !previousEastsideArt,
    showTrees: params.get("props") !== "0",
  })
  : null;
if (eastsideZone3) scene.add(eastsideZone3.root);
const zone7Module = eastsidePhoto
  ? await import("./render/zone7-view.js")
  : null;
const zone7Art = zone7Module?.createZone7View(scene, {
  krogPaint: params.get("krogpaint") === "1",
  showProps: params.get("props") !== "0",
  approaches: !previousEastsideArt && (!import.meta.env.DEV || params.get("zone7") !== "before"),
});
const zone2Art = wave2ArtEnabled
  ? createEastsideZone2Art(scene, { approaches: !previousEastsideArt, showProps: params.get("props") !== "0" })
  : null;
const zone4Art = wave2ArtEnabled ? createEastsideZone4Art(scene, { approaches: !previousEastsideArt }) : null;
const zone5Art = wave2ArtEnabled && !previousEastsideArt
  ? createEastsideZone5Art(scene, { showProps: params.get("props") !== "0" })
  : null;
// Zone 6 (#509). In development, ?zone6=before keeps the art of the other zones only.
const zone6Art = wave2ArtEnabled && !previousEastsideArt && (!import.meta.env.DEV || params.get("zone6") !== "before")
  ? createEastsideZone6Art(scene, { showProps: params.get("props") !== "0" })
  : null;
const pbrLite = isPbrLite({ look, quality, param: params.get("pbrlite") });
const lite = pbrLite ? PBR_LITE : null;
// A pbr lite value, or its URL override (to tune one cut at a time).
const liteNum = (name, value) => numParam(name) ?? value;
// The pbr street kit, GLB trees, mural atlas and ground maps load after the
// first frame (#190, src/render/late-load.js). ?lateload=0 loads them at once.
const lateLoads = createLateLoads(lateLoadPlan({ look, lateload: params.get("lateload") }), firstFrame, { now: () => Math.round(performance.now()) });
// The pbr look draws the Blender landmark GLBs (src/render/landmark-models.js)
// in place of the buildings on their footprints, so the footprints are claimed
// before the meshes build. ?landmarkglb=0 keeps the generic buildings.
const landmarkGlbs = look === "pbr" && params.get("landmarks") !== "0" && params.get("landmarkglb") !== "0";
if (landmarkGlbs) claimLandmarkModels();
// The pbr look's Blender facade kit (src/render/facade-kit-view.js) loads while
// the meshes build. ?kitglb=0, a failed load or a slow one keeps the full procedural kit.
// One BatchedMesh: one draw call with WEBGL_multi_draw (as the prop batch), one per instance without.
const facadeKitNodes = look === "pbr" && tier.detail && renderer.extensions.has("WEBGL_multi_draw") && params.get("kit") !== "0" && params.get("kitglb") !== "0" && params.get("depth") !== "0"
  ? loadFacadeKit().catch((err) => { console.warn("facade kit GLB failed to load; the procedural kit stays", err); return null; })
  : null;

// The level builds in Web Workers (#98), while this thread makes the lights
// and the sky, and the physics WASM compiles: the meshes (built once and
// shared with the physics, split over up to 2 workers), the low tier's far
// surface tiles, and the street prop placements, one more worker each. One
// core stays for this thread. ?meshworker=0 builds them all here, as before;
// ?meshshards=<n> sets the mesh worker count (for perf checks).
let meshWorkers = params.get("meshworker") !== "0" ? undefined : null;
// One module download for all desktop mesh jobs, even with caching disabled.
// Vite's inline worker factory starts each job in a separate worker.
if (geo && !smallSkater && meshWorkers !== null && typeof Worker === "function") {
  try {
    const { default: MeshWorker } = await import("./level/geo/geo-mesh-worker.js?worker&inline");
    meshWorkers = () => new MeshWorker();
  } catch {
    // Fall back to the standalone worker URL used on phones.
  }
}
const meshFallback = (why) => why && console.warn("level worker failed; building on the main thread", why);
const levelPropsOn = params.get("props") !== "0";
const meshShards = numParam("meshshards") ?? meshWorkerCount(navigator.hardwareConcurrency - (farTerrain ? 1 : 0) - (geo && levelPropsOn ? 1 : 0));
const trialBuildingIds = [...(selectedTrial?.baseBuildingIds ?? []), ...(selectedTrial?.buildingIds ?? [])];
const replaceableBuildingIds = [
  ...trialBuildingIds, ...(zone7Module?.ZONE7_REPLACEMENTS ?? []), ...(zone5Art ? ZONE5_REPLACEMENTS : []),
  ...(zone6Art ? ZONE6_REPLACEMENTS : []),
];
const replaceableBridgeIds = selectedTrial?.bridgeIds ?? [
  ...(eastsideZone3 ? ZONE3_BRIDGE_IDS : []), ...(zone4Art ? HIGHLAND_BRIDGE_IDS : []),
];
const meshBuild = geo ? startGeoMeshBuild(level, { replaceableBridgeIds, replaceableBuildingIds }, { workers: meshShards, claimLandmarks: landmarkGlbs, createWorker: meshWorkers, onFallback: meshFallback }) : null;
const farBuild = farTerrain ? startGeoMeshBuild(level, FAR_TERRAIN_BUILD, { claimLandmarks: landmarkGlbs, createWorker: meshWorkers, onFallback: meshFallback }) : null;
const propsBuild = geo && levelPropsOn ? startLevelProps(level, { createWorker: meshWorkers, onFallback: meshFallback }) : null;
// A worker boots only while this thread is free, so the next long step
// waits until the workers have loaded (at most 2 s).
await Promise.all([meshBuild?.ready, farBuild?.ready, propsBuild?.ready]);

// A geodata level gets a day sky, a far fog, and a sun that follows the
// skater.
let geoLights = null;
let shadowPass = null;
let sky = null;
let bakeEnvironment = null;
// The pbr look on a tier with no cloud sky lights with sky SH (#191).
const skySh = look === "pbr" && !tier.clouds && params.get("skysh") !== "0";
if (geo) {
  // The low tier has no shadow map: in headless SwiftShader it halved the
  // frame rate. The kit trees carry a shadow disc and the skater a blob.
  renderer.shadowMap.enabled = tier.shadows;
  // Three substitutes PCF on the first shadow draw. Use the same program
  // key when compiling materials before that draw.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The skater shadow stand-ins and the cull of the casters whose shadow is
  // off screen (src/render/shadow-pass.js, #188). ?shadowcull=0 keeps every
  // caster (for a before/after check).
  shadowPass = createShadowPass(renderer, { cull: params.get("shadowcull") !== "0" });
  if (tier.post || look === "pbr") {
    // Toon: neutral tone mapping keeps the art colors and rolls off the
    // bright sun. Pbr uses the same curve (see src/render/look.js).
    renderer.toneMapping = toneMappingOf(look);
    renderer.toneMappingExposure = LOOKS[look].exposure;
  }
  // The isometric bake (view=iso) renders a 192 m square at a time, so its
  // shadow box is larger.
  const isoBake = params.get("view") === "iso";
  geoLights = createGeoLights({ shadowRadius: isoBake ? 140 : tier.shadows ? 70 : 45, shadowMapSize: tier.shadows || isoBake ? 4096 : 2048, look });
  scene.add(geoLights.group);
  // The low tier has no sky dome (a flat horizon color), to keep the
  // headless frame budget. ?sky=0 leaves it out on the high tier too.
  sky = tier.post !== "full" || params.get("sky") === "0" ? null : createSky({ radius: GEO_FAR * 0.9, sunDirection: geoLights.sunDirection, clouds: tier.clouds, pbr: look === "pbr" });
  // ?skydome=0 hides the dome but keeps the sky for the light, the env map
  // and the fog color: the iso map bake (scripts/bake-iso-map.mjs) needs one
  // background color in every tile, with the same light as the game.
  if (sky) scene.add(sky.mesh);
  if (sky && params.get("skydome") === "0") sky.mesh.visible = false;
  if (look === "pbr") {
    // The height fog (src/render/pbr-look.js): before the first material compiles.
    if (params.get("heightfog") !== "0") installHeightFog();
    // The sky environment map: ambient light and reflections. A tier with
    // no sky dome gets one made only for the map. It bakes once the level
    // workers are done (#190): with a software GPU the bake runs on the same
    // CPUs and held the workers back by about 1.2 s. It still runs before
    // any material compiles (before createGeoView), as the sky SH needs.
    bakeEnvironment = () => {
      const envSky = sky ?? createSky({ radius: 400, sunDirection: geoLights.sunDirection, pbr: true });
      scene.environment = createSkyEnvironment(renderer, envSky, { sh: skySh });
      // A tier with no cloud sky lights with 9 spherical harmonics of the
      // same sky, not the env map lookup (#191). ?skysh=0 keeps the lookup,
      // and so does a failed SH read. No standard material has compiled yet.
      if (skySh && validSkySh(scene.environment.userData.sh)) {
        installSkySh();
        setSkySh(scene.environment.userData.sh);
      }
      scene.environmentIntensity = LOOKS.pbr.environment;
      if (!sky) {
        envSky.mesh.geometry.dispose();
        envSky.mesh.material.dispose();
      }
    };
  }
  const horizon = sky ? sky.fogColor : new THREE.Color(0xbfe4ff);
  scene.background = horizon.clone();
  // ?fog=0 removes the fog (for an overview screenshot).
  scene.fog = params.get("fog") === "0" ? null : new THREE.Fog(horizon, GEO_FOG_NEAR, GEO_FAR);
} else {
  scene.background = new THREE.Color(0x10101c);
  scene.fog = new THREE.Fog(0x10101c, 60, 160);
  scene.add(createLevelLights());
}

// ODbL: a level built from OpenStreetMap shows its attribution on screen.
const attribution = document.getElementById("attribution");
if (attribution && level.attribution) {
  // A compact screen shows the short credit; a tap shows the full text (#73).
  const short = Object.assign(document.createElement("button"), { type: "button", className: "attr-short", textContent: shortAttribution(level.attribution) });
  const full = Object.assign(document.createElement("span"), { id: "attr-full", className: "attr-full", textContent: level.attribution });
  short.setAttribute("aria-expanded", "false");
  short.setAttribute("aria-controls", full.id);
  short.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = attribution.classList.toggle("open");
    short.setAttribute("aria-expanded", String(open));
    // A tap or a mouse click (detail > 0) removes the focus, so the Space key
    // jumps and does not toggle the credit. A keyboard user keeps the focus.
    if (e.detail > 0) short.blur();
  });
  attribution.replaceChildren(short, full);
  attribution.hidden = false;
}
// ?dev=1 or ?debug=1 shows the developer hints.
if (params.get("dev") === "1" || params.get("debug") === "1") document.body.classList.add("dev");

// ?lod0=<m> and ?propdist=<m> tune the prop distances (for perf checks).
// The level does not wait on a slow facade GLB: past ?kitwait=<ms> (3 s) after
// the meshes are built, the full procedural kit goes in instead.
const facadeKitReady = (nodes, ms = numParam("kitwait") ?? 3000) => nodes && new Promise((done) => {
  // A load in time stops the timer, so the warning shows only for a real fallback (#519).
  const timer = setTimeout(() => { console.warn(`facade kit GLB not loaded in ${ms} ms; the procedural kit stays`); done(null); }, ms);
  nodes.then((kit) => { clearTimeout(timer); done(kit); });
});
// The skate env: the ground sampler, the props, the grindables.
const surfaceIndex = leanPhone ? createSurfaceIndex(level, GEO_CELL, { compact: tourHeap }) : null;
const env = createLevelEnv(level, { surfaceIndex, props: levelPropsOn, placed: propsBuild && (await propsBuild.props) });
const phoneResidency = useResidency(params, eastsidePhoto, quality, eligible) && typeof createImageBitmap === "function"
  ? (await import("./render/phone-residency.js")).createResidency()
  : null;
const tour = eligible
  ? (await import("./render/tour-budget.js")).createTourBudget({ batch: params.get("tourbatch") === "1" })
  : null;
setPhoneStreaming(phoneResidency, tour, tourHeap);
const skaterEnv = createSkaterEnv(level, env.grindables);
const spawn = selectedTrial?.spawn?.() ?? level.spawn;
// The style moves pick from this skater's dances (STYLE dances with `skaters`).
skaterEnv.skater = skaterName;
// The skate constants follow the skater's body (src/sim/skate/body.js and the
// dossiers in docs/characters/). The capsule keeps SKATE.
skaterEnv.skate = skateFor(bodyFor(skaterName));
const geoMeshes = geo ? await meshBuild.meshes : null;
performance.mark("atl:meshes");
// Before the level view: its main-thread build leaves the other CPUs free.
bakeEnvironment?.();
// ?farTrees=0 leaves out the far tree cards (#281). The cards end at the
// far plane of the tier, and the iso map bake does not show them. The low
// tier has no cards (they cost about 10% of the SwiftShader frame, in thick
// fog); ?farTrees=1 turns them on there.
// The build-in (src/render/build-in.js): the buildings land one by one from
// the spawn out. ?buildin=0 turns it off, ?buildin=1 on. It is off in an
// automated browser, in an art trial, with a fixed camera, and with reduced
// motion (the saved choice, else the device), unless ?buildin=1 asks for it.
const startReducedMotion = typeof savedSettings.reduceMotion === "boolean" ? savedSettings.reduceMotion : Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
const buildInOn = geo && buildInMode(params.get("buildin"), { webdriver: Boolean(navigator.webdriver) }) === "on"
  && (params.get("buildin") === "1" || (!startReducedMotion && !trialKey && (params.get("view") ?? "follow") === "follow" && !params.get("cam") && !params.get("lab")));
// Pbr lite draws procedural trees without the Blender tree GLBs.
const glbTrees = look === "pbr" && params.get("glbtrees") !== "0" && typeof liteNum("leafcards", lite?.leafCards) !== "number";
const warmProps = eastsidePhoto && quality === "high" && glbTrees && params.get("props") !== "0"
  && params.get("impostors") !== "0" && renderer.extensions.has("KHR_parallel_shader_compile")
  ? { renderer, scene, lights: geoLights.group, placements: env.props, next: sceneryTurn } : null;
// Install the same shader chunks as createPbrLook before compiling props.
if (warmProps && params.get("pbrgrade") !== "0") installMaterialGrade();
if (warmProps) enableStreamBudget();
let drawOpeningSamples = warmProps && tier.post === "full" ? prepareOpeningPrograms(warmProps) : null;
// Upload decoded murals as their own work item. Otherwise the 2048px
// atlas, ground arrays and an entire model assembly can share one draw.
const prepareTexture = warmProps ? (texture) => renderer.initTexture(texture) : null;
const defer = {
  prepareTexture,
  ground: (load) => lateLoads.run("ground", load),
  murals: (load) => lateLoads.run("murals", async () => {
    const texture = await load();
    prepareTexture?.(texture);
    return texture;
  }),
};
const levelView = geo ? createGeoView(level, geoMeshes, { warmProps, buildIn: buildInOn ? { origin: [spawn.position[0], spawn.position[2]] } : null, lod0Distance: numParam("lod0"), drawDistance: numParam("propdist"), groundDetail: tier.detail, markings: tier.detail && params.get("markings") !== "0", aprons: tier.detail && params.get("aprons") !== "0", kit: tier.detail && params.get("kit") !== "0", kitGlb: await facadeKitReady(facadeKitNodes), depth: params.get("depth") !== "0", interiors: tier.detail && params.get("interiors") !== "0", farTerrain, farTerrainDistance, farMeshes: farBuild && (await farBuild.meshes), trees: params.get("trees") !== "kit", wind: params.get("wind") !== "0", season: params.get("season") ?? "summer", look, leafCoverage: tier.post === "full", leafCut: leafCutFor(quality, params.get("leafcut")), leafCards: liteNum("leafcards", lite?.leafCards) ?? true, smallMurals: (liteNum("muralsize", lite?.muralSize) ?? 2048) <= 1024, groundAnisotropy: numParam("groundaniso") ?? null, groundCuts: params.has("groundcuts") ? params.get("groundcuts").split(",").filter(Boolean) : (lite?.groundCuts ?? []), defer, farTrees: (params.get("farTrees") ?? (quality === "low" ? "0" : "1")) !== "0" && params.get("view") !== "iso", farTreeDistance: Math.min(FAR_TREE_DISTANCE, GEO_FAR), farBatch: params.get("farbatch") !== "0" }) : level.rink
  ? (await import("./render/rink.js")).createRinkView(level)
  : createLevelView(level);
const phoneDraw = (params.get("drawpack") ?? (tour && "1")) === "1" && eastsidePhoto && quality === "phone" && !farTerrain && params.get("view") !== "iso"
  ? (await import("./render/phone-draw.js")).createPhoneDraw(levelView.root, { triangles: params.get("trianglepack") !== "0" && !tier.shadows })
  : null;
scene.add(levelView.root);
performance.mark("atl:view");

// The day and season weather (src/sim/weather.js, render/weather-view.js):
// the sun, the sky, the fog, the windows, and the wet streets follow the
// date and the time of day at the level's own latitude. The first load is
// a clear afternoon in Atlanta (#353). ?date=MM-DD and ?time=HH.HH set the
// clock (?time=now: the real Atlanta time), ?weather=clear|clouds|rain|storm
// picks the weather (?weather=auto: the seasonal draw), ?timescale=<s clock / s real> speeds the clock, and ?weather=0
// turns the system off.
let weatherView = null;
let rain = null;
if (geo && params.get("weather") !== "0") {
  rain = createRain({ count: quality === "high" ? 1800 : 600 });
  scene.add(rain.mesh);
  weatherView = createWeatherView({
    scene,
    renderer,
    geoLights,
    sky,
    levelView,
    fog: { near: GEO_FOG_NEAR, far: GEO_FAR },
    place: level.origin ?? ATLANTA,
    clock: weatherClock(params),
    exposureBase: 1.05,
  });
}

// Street name signs at the real intersections (src/level/geo/signs.js).
// ?signs=0 leaves them out.
const streetSigns = geo && params.get("signs") !== "0" ? createStreetSigns(env.props.filter((p) => p.kind === "street_sign"), { look }) : null;
if (streetSigns) scene.add(streetSigns.group);

// The construction fence at the level edge (#229, src/level/edge-fence.js).
// The controller wall is in env.sampleGround; this is its picture. On a
// building or a street prop the fence stands on the terrain.
const buildingIds = geo ? new Set((level.buildings ?? []).map((b) => b.id)) : null;
const edgeFence = geo && env.fence
  ? createEdgeFenceView(env.fence, {
      sample: env.sampleGroundNoFence,
      floor: (x, z) => terrainOf(level).height(x, z) + (level.surfaces?.ground ?? 0),
      isSolid: (id) => buildingIds.has(id) || String(id).startsWith("prop:"),
      look,
    })
  : null;
if (edgeFence) scene.add(edgeFence.group);
if (level.name === "beltline-eastside" && params.get("edgefinish") === "1") {
  const { edgeFinishCues } = await import("./render/edge-finish.js");
  for (const cue of edgeFinishCues(level, env, params)) scene.add(cue);
}

// Landmark models on the real roofs (img2threejs towers, rooftop signs).
// ?landmarks=0 leaves them out. Each template loads when the camera comes
// within the camera far plane + LANDMARK_LOAD_MARGIN of its model (#431).
// ?landmarkload=all, and the iso view (a wide orthographic view), load
// every template at once, after the first frame (#413).
const landmarkLoadAll = params.get("landmarkload") === "all" || params.get("view") === "iso";
const landmarkLoadDistance = landmarkLoadAll ? Infinity : GEO_CAMERA_FAR + LANDMARK_LOAD_MARGIN;
const landmarks = geo && params.get("landmarks") !== "0" ? createLandmarksView(level, { renderer, look, loadDistance: landmarkLoadDistance, after: firstFrame }) : null;
if (landmarks) {
  scene.add(landmarks.root);
  landmarks.ready.catch((err) => console.error(err));
}
// The skatepark features (#222): the models of level.skatepark, one draw
// call. ?skatepark=0 hides the models (the ground and the rails stay).
const skateparkView = geo && level.skatepark && params.get("skatepark") !== "0" ? createSkateparkView(level.skatepark, { look, after: firstFrame, low: quality !== "high", shadows: tier.shadows }) : null;
if (skateparkView) {
  scene.add(skateparkView.group);
  skateparkView.ready.catch((err) => console.error(err));
}
// The skate objects on mapped features (#14): the same feature models at the
// placements of level.skateObjects, one more draw call. ?skateobjects=0 hides
// the models (the ground and the grind edges stay). The two views share one
// material, so the trim textures load one time (#518).
const skateObjectsView = geo && level.skateObjects?.placements.length && params.get("skateobjects") !== "0" ? createSkateparkView(level.skateObjects, { look, after: firstFrame, low: quality !== "high", shadows: tier.shadows, shared: skateparkView?.material }) : null;
if (skateObjectsView) {
  scene.add(skateObjectsView.group);
  skateObjectsView.ready.catch((err) => console.error(err));
}
// Landmark discovery (#217): the spot states of this level, with the save
// under `atl.landmarks`. It takes the loaded level: the skatepark pad that
// a spot names is an area of the loaded level only (#222).
// The run mode (#260, src/sim/skate/run-mode.js): ?run=tour plays the
// landmark loop with no timer, ?run=free is free skate, and no `run` is a
// timed round. A tour has no medal, so its claims have no run cap.
const runRules = modeRules(runMode(params.get("run")), { hasGoals: Boolean(goalsFor(resolveLevelName(params.get("level")))) });
const landmarkData = geo ? await loadLandmarks(level.name) : null;
const landmarkTracker = landmarkData ? createLandmarkTracker({ data: landmarkData, level, storage: settingsStorage, k: runRules.capped ? LANDMARKS : { ...LANDMARKS, runCap: Infinity } }) : null;
// The challenge rings (#219, src/render/landmark-rings.js): 1 draw call for
// all rings, and none when no spot is Found. ?rings=0 leaves them out.
const landmarkGround = env.sampleGroundNoFence ?? env.sampleGround;
const landmarkRings = landmarkTracker && params.get("rings") !== "0"
  ? createLandmarkRings({
      capacity: ringCapacity(landmarkTracker.state.spots),
      look,
      tier: quality,
      // The ground near the height y: a roof or a bridge deck high over it is left out.
      groundAt: (x, z, y) => landmarkGround(x, z, y)?.height ?? null,
      // The ground of a zone center: the deck when the zone is on a bridge,
      // the trail under it otherwise (as fast travel lands).
      centerAt: (x, z) => {
        const terrain = terrainOf(level).height(x, z);
        const spot = travelSpot(level, x, z);
        const strip = spot && Math.hypot(spot.x - x, spot.z - z) < 4 ? spot : null;
        return landmarkGround(x, z, strip ? landingProbe(level, strip, terrain) : terrain + 2)?.height ?? terrain;
      },
      reducedMotion: () => effects.reducedMotion,
    })
  : null;
if (landmarkRings) scene.add(landmarkRings.group);
// The golden-hour rim of Found landmark buildings (#221): high tier only,
// an emissive overlay band, 1 draw call while the sun is low.
const landmarkRim = landmarkTracker && claimRim(quality, { off: params.get("fx") === "0" }) ? createLandmarkRim({ level, spots: landmarkData.spots, spanOf: (b) => {
        const span = buildingSpan(level, b);
        return { base: span.foot, top: span.top };
      } }) : null;
if (landmarkRim) scene.add(landmarkRim.mesh);
// The grind claim target (#264, src/render/claim-target.js): the curb or rail
// of a Found grind claim, near its zone. ?rings=0 leaves it out too.
const claimTargets = landmarkRings ? createClaimTargets({ look, reducedMotion: () => effects.reducedMotion }) : null;
if (claimTargets) scene.add(claimTargets.group);
const landmarkModels = landmarkGlbs ? createLandmarkModels(level.name, {
  after: firstFrame, prepareTexture,
  mcGillBank: level.name === "beltline-eastside" && params.get("mcgillfeet") === "1"
    ? (x, z) => terrainOf(level).height(x, z) + (level.surfaces?.ground ?? 0)
    : null,
}) : null;
if (landmarkModels) {
  scene.add(landmarkModels.root);
  landmarkModels.ready.catch((err) => console.error(err));
}
// True when the landmark GLBs are placed (or failed) and the roof models in
// load range are placed (or failed), for scripts/card-art.mjs (#220).
// `landmarksFailed` counts the loads that failed: the card art stops then.
let landmarkGlbsDone = false;
let landmarkGlbsFailed = 0;
Promise.allSettled([landmarkModels?.ready]).then((all) => {
  landmarkGlbsFailed = all.filter((r) => r.status === "rejected").length;
  landmarkGlbsDone = true;
});
const landmarksLoaded = () => landmarkGlbsDone && (!landmarks || landmarks.settled());
const landmarksFailed = () => landmarkGlbsFailed + (landmarks?.info.failed ?? 0);

// The street kit (trees, lamps, benches, roof units) loads after the level
// shows. ?props=0 leaves it out. With the GLB trees (pbr), the batch goes in
// after the first frame: the impostor bake is long (#190).
if (geo && params.get("props") !== "0") {
  const renderProps = artTrial?.hidesBaseProp ? env.props.filter((prop) => !artTrial.hidesBaseProp(prop)) : env.props;
  Promise.all([lateLoads.run("props", () => loadPropTemplates({ glbTrees, timeoutMs: propTimeoutFor(lateLoads.plan) })), glbTrees ? firstFrame : null])
    .then(([templates]) => levelView.addProps(renderProps, templates, { renderer, tourFrame: eastsidePhoto && quality === "high" && params.get("tourframe") === "1", replacedByOverlay: artTrial?.replacesProp ?? eastsideZone1?.replacesProp, impostors: params.get("impostors") !== "0" }))
    .catch((err) => {
      levelView.props.error = String(err);
      console.error(err);
    });
}

// NPCs on the trail and the park paths (M1-09). ?npcs=0 leaves them out,
// and ?npcseed=<n> picks another seeded crowd.
// The seeds of the world (src/sim/seed.js, #485): ?seed=<n> sets the crowd,
// the walkers and the traffic together. ?npcseed and ?carseed set one apart.
const seeds = worldSeeds(params.get("seed"), { crowd: params.get("npcseed"), peds: params.get("npcseed"), traffic: params.get("carseed") });
const npcSeed = seeds.crowd;
const npcsOn = geo && params.get("npcs") !== "0";
// stepCrowd is pure. Reuse the seeded start and its ground profiles on
// reset, before parked and moving cars are added to the ground sampler.
const reusePath = eastsidePhoto && params.get("tourpaths") === "1";
const initialCrowd = npcsOn ? createCrowd(level, {
  seed: npcSeed, ground: env.sampleGround,
  freedomYield: import.meta.env.DEV && params.get("dev") === "1" && params.get("zone3") === "corner-yield",
}) : null;
let crowd = initialCrowd;
const npcView = crowd ? createNpcView(crowd, { look }) : null;
if (npcView) {
  npcView.sync(crowd);
  scene.add(npcView.group);
}

// Parked cars and calm traffic on the main streets (#132). ?cars=0 leaves
// them out, ?traffic=0 keeps only the parked cars, and ?carseed=<n> picks
// another seeded traffic. A parked car is a solid box for the skater: the
// controller bonks or slides on it as on a wall. A moving car is a soft
// wall (#261): she glances off it, with no bonk and no bail.
const carsOn = geo && params.get("cars") !== "0";
const carSeed = seeds.traffic;
const levelSample = env.sampleGround;
const levelTerrain = geo ? terrainOf(level) : null;
// The car heights come from the streets alone (streetsOnly).
const carHeight = carsOn ? streetHeightSampler(createGeoGroundSampler(streetsOnly(level), GEO_CELL, { surfaceIndex }), (x, z) => (levelTerrain && !levelTerrain.flat ? levelTerrain.height(x, z) : 0)) : null;
const parked = carsOn
  ? parkedCars(level, levelSample, { heightAt: (x, z) => carHeight(x, z, -Infinity) }).map((c) => ({ ...c, pitch: carPitch(c, (x, z) => carHeight(x, z, c.y)) }))
  : [];
const trafficNetwork = carsOn && params.get("traffic") !== "0" ? trafficLanes(level) : null;
const makeTraffic = () => createTraffic(level, { seed: carSeed, heightAt: carHeight, network: trafficNetwork });
// Walkers on the trail, the sidewalks and the street edges, more of them
// near the shops and the landmarks (src/sim/peds.js). ?peds=0 leaves them
// out, and ?peds=<n> sets the count.
const pedTotal = pedCount(quality, paramFor("peds", params, savedSettings));
const pedsOn = geo && pedTotal > 0;
// The walker heights come from the level less the buildings, so a walker
// at a footprint edge stays on the sidewalk, not on the roof.
const pedHeight = pedsOn ? streetHeightSampler(createGeoGroundSampler({ ...level, buildings: [] }, GEO_CELL, { surfaceIndex }), (x, z) => (levelTerrain && !levelTerrain.flat ? levelTerrain.height(x, z) : 0)) : null;
const makePeds = pedsOn ? createPedSpawner(level, {
  surfaceIndex, reusePath, seed: npcSeed, count: pedTotal, radius: PED_RADIUS[quality], heightAt: pedHeight, props: env.props,
  pathYield: params.get("pathyield") === "1",
  lakeYield: import.meta.env.DEV && params.get("dev") === "1" && params.get("zone6") === "lake-yield",
}) : null;
let peds = makePeds?.() ?? null;
// Combo points for the walker cheer on the next step, from __atl.peds.cheer().
let pedCheer = 0;
const pedsView = peds ? createPedsView(peds, { look }) : null;
if (pedsView) scene.add(pedsView.group);
// The Meshy people (assets/people/) for the walkers, pbr look only: rigged
// for the nearest, baked poses for the rest (src/render/ped-crowd.js), so
// no walker turns from a blocky figure into a person as the camera comes
// near. The figures stay hidden while the GLBs load. ?pedglb=0 leaves the
// people out, ?pedcrowd=0 keeps the figures for the far walkers, and
// ?pedrigs=<n> sets how many walkers get a rigged person, ?crowdframes=<n>
// how many baked walk poses the rest step through
// (src/render/ped-models.js).
const pedModels = pedsView && look === "pbr" && params.get("pedglb") !== "0" && PED_MODEL_COUNT[quality] > 0 ? createPedModels({ retainParser: !tourHeap, compact: leanPhone, prepare: prepareTexture, count: numParam("pedrigs") ?? PED_MODEL_COUNT[quality], crowdFrames: numParam("crowdframes"), after: firstFrame, ...(params.get("pedvariants") === "0" ? { variants: {}, variantUrls: {} } : {}), crowd: params.get("pedcrowd") !== "0" && renderer.extensions.has("WEBGL_multi_draw") ? peds.peds.length : 0 }) : null;
if (pedModels) {
  scene.add(pedModels.group);
  pedModels.ready.catch((err) => console.error(err));
}
// The Meshy fountains, bollards and BeltLine props at their placements in
// env.props (src/render/people-props-view.js); ?meshyprops=0 hides them.
const meshyProps = geo && params.get("props") !== "0" && params.get("meshyprops") !== "0" ? createMeshyPropsView(env.props, { after: firstFrame, prepareMaps: phoneResidency?.phonePropMaps }) : null;
if (meshyProps) {
  scene.add(meshyProps.group);
  meshyProps.ready.catch((err) => console.error(err));
}
const trailModels = npcView && pedModels && quality === "high" ? createTrailModels(pedModels, meshyProps) : null;
if (trailModels) scene.add(trailModels.group);
let traffic = trafficNetwork ? makeTraffic() : null;
const carView = carsOn ? createCarView(parked, traffic ? traffic.cars : [], { pitchAt: cachedPitch((c) => (x, z) => carHeight(x, z, c.y)), look }) : null;
if (carView) {
  carView.update({ x: level.spawn.position[0], z: level.spawn.position[2] }, traffic?.cars);
  scene.add(carView.mesh);
  env.sampleGround = carGroundSampler(levelSample, parked, () => (traffic ? traffic.cars : []));
  // The pbr look swaps the near cars for the rigged GLB vehicles
  // (src/render/car-models.js). ?carglb=0 keeps the kit cars.
  if (look === "pbr" && params.get("carglb") !== "0") {
    const cars = [...parked, ...(traffic ? traffic.cars : [])];
    const options = carModelOptions(quality);
    firstFrame
      .then(() => loadCarModels([...new Set(cars.map((c) => c.kind))], options))
      .then((models) => {
        const view = createCarModelView(models, cars, options);
        scene.add(view.group);
        carView.setModels(view);
      })
      .catch((err) => {
        carView.info.modelError = String(err);
        console.error(err);
      });
  }
}

// Fact cards (M1-07): 3 cards on the trail, from the recorded fixture. The
// game sends no request for a card (#372). ?facts=0 removes the cards
// (src/facts/client.js).
const facts = { mode: factsModeNow, cards: [] };
const factData = factDataLoad ? await factDataLoad : null;
if (factData) {
  facts.cards = fixtureFacts(factData.specs, factData.fixture).map((card, i) => {
    const [x, z] = factData.specs[i].at;
    const g = env.sampleGround(x, z);
    return { ...card, position: [x, g ? g.height : 0, z] };
  });
}
const factCardsView = facts.cards.length ? createFactCardsView(facts.cards) : null;
if (factCardsView) scene.add(factCardsView.group);
const factPopup = facts.cards.length ? createFactPopup(document.body) : null;
const factCardSpots = () => facts.cards.map((c) => ({ id: c.id, position: c.position }));

// Foot IK (#107): the skates touch stairs and ramps. Off on the phone tier
// and on a phone (the same check as the small skater model), to keep the
// frame time; ?footik=1 turns it on and ?footik=0 turns it off.
const footIkOn = params.get("footik") === "1" || (params.get("footik") !== "0" && quality !== "phone" && !smallSkater);
const skaterView = createSkaterView({
  footIk: footIkOn,
  sampleGround: (x, z, y) => groundCull.skateGround(env.sampleGround(x, z, y), x, z),
  grindables: trickPreview ? previewRails(skaterEnv.grindables, level.objects) : skaterEnv.grindables,
  lean: params.get("lean") !== "0",
});
scene.add(skaterView.group);
// The isometric map bake shows the city only.
if (params.get("view") === "iso") skaterView.group.visible = false;

// NPC skaters (#134): other skaters on the trail, on the same controller as
// the player.
// The NPC skaters reuse the Nia and Marcus models, so they are off by default:
// other copies of the playable skaters must not ride the trail. ?skaters=1
// turns them on (for the NPC tests and later NPC work).
const skatersOn = params.get("skaters") === "1";
let npcSkaters = skatersOn ? createNpcSkaters(level, { env, avoid: crowd ? crowd.npcs : [] }) : null;
// One download for each model: the NPCs of one model share the bytes.
const npcByteCache = new Map();
// A model that only the NPCs use downloads after the first frame (#187), so
// it does not slow the player's skater and the level. NPCs need compact
// geometry to match their far LOD. A phone Nia already has this geometry.
function loadNpcSkater(model, options) {
  if (model === skaterName && model === "nia" && smallSkater) {
    return cloneSkaterModel(model, skaterBytes, { ...options, small: true });
  }
  if (!npcByteCache.has(model)) {
    const bytes = firstFrame.then(() => fetchSkaterModel(model, null, { npc: true }));
    // A failed download is reported where the model loads, not here.
    bytes.catch(() => {});
    npcByteCache.set(model, bytes);
  }
  return cloneSkaterModel(model, npcByteCache.get(model), { ...options, npc: true });
}
const viewCull = createViewCull();
let groundCullOn = params.get("groundcull") !== "0";
// Far NPC skaters use the LOD1 model (#280); ?npclod=0 keeps the full model.
// ?npcmax=, ?npcdist=, ?npclod1=, and ?npcfull= change the draw limits of the tier.
const npcDraw = { ...(NPC_DRAW[quality] ?? NPC_DRAW.low) };
for (const [param, key] of [["npcmax", "max"], ["npcdist", "distance"], ["npclod1", "lod1From"], ["npcfull", "full"]]) if (numParam(param) !== undefined) npcDraw[key] = numParam(param);
const npcSkatersView = npcSkaters ? createNpcSkatersView(npcSkaters, { load: loadNpcSkater, toon: params.get("toon") !== "0", draw: npcDraw, lod: params.get("npclod") !== "0", look }) : null;
if (npcSkatersView) scene.add(npcSkatersView.group);

// A blob shadow under the skater for a level with no shadow map.
let blob = null;
if (geo && !tier.shadows) {
  blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  blob.name = "skater-blob";
  blob.renderOrder = 1;
  scene.add(blob);
}

// The GLB skater replaces the capsule when it loads. ?skater=<id> picks the
// skater (src/ui/skater-select.js), and ?skater=capsule keeps the capsule.
// The skater gets the toon look (src/render/toon.js); ?toon=0 keeps the GLB
// materials.
const skaterModel = { name: skaterName, loaded: false, error: null, swaps: 0 };
// One load for each skater, with its look applied. A switch back reuses it.
const skaterLoads = new Map();
function skaterLoad(name) {
  if (!skaterLoads.has(name)) {
    // A phone keeps the 1024 px skater after a switch too (#74).
    const bytes = name === skaterName ? skaterBytes : fetchSkaterModel(name, null, { ...playerVariant, compact: leanPhone });
    const p = loadSkaterModel(name, bytes, { ...playerVariant, chase: true, danceTrial: params.get("dancetrial") }).then((loaded) => {
      // The look picks the skater's materials: toon swap + ink hull, or the
      // pbr env-lit standard materials. ?toon=0 keeps the raw GLB shading.
      if (params.get("toon") !== "0") (look === "pbr" ? pbrSkater : toonSkater)(loaded);
      if (loaded.controls?.wheelGaps && tier.shadows) loaded.contacts = skateContacts(loaded);
      // The download promise also keys the parsed GLTF WeakMap. Only NPC
      // cloning needs that key after the playable model has been cached.
      if (tourHeap && !skatersOn && name === skaterName) skaterBytes = null;
      return loaded;
    });
    p.catch(() => skaterLoads.delete(name));
    skaterLoads.set(name, p);
  }
  return skaterLoads.get(name);
}
// True when the run state exists (below), so a switch can pose the new model.
let runReady = false;
// The skater select switches the skater in place (#97, MOB-13): the run,
// the score and the place stay. The skate constants and the dances follow
// the new skater, as after a reload.
const skaterSwitch = createSkaterSwitch({
  current: skaterName,
  load: skaterLoad,
  apply: (name, loaded) => {
    skaterView.attachModel(loaded);
    skaterEnv.skater = name;
    skaterEnv.skate = skateFor(bodyFor(name));
    if (runReady) skaterView.respawn(skater);
    skaterModel.name = name;
    skaterModel.loaded = true;
    skaterModel.error = null;
    skaterModel.swaps += 1;
    history.replaceState(history.state, "", skaterUrl(window.location.href, name));
  },
  onError: (name, err) => {
    skaterModel.error = String(err);
    console.error(err);
  },
});
const skaterNav = createSkaterSelect(document.body, skaterName, { onSelect: (name) => skaterSwitch.select(name) });
if (skaterName !== "capsule") {
  skaterLoad(skaterName)
    .then((loaded) => {
      loader.step("skater");
      // A switch that applied first keeps its skater.
      if (skaterModel.swaps > 0) return;
      skaterView.attachModel(loaded);
      skaterModel.loaded = true;
      if (warmProps && post?.sceneTarget) {
        const previous = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(post.sceneTarget);
          renderer.compile(skaterView.group, camera, scene);
          renderer.getContext().flush();
        } finally {
          renderer.setRenderTarget(previous);
        }
      }
    })
    .catch((err) => {
      skaterModel.error = String(err);
      console.error(err);
    });
}

// view=iso is the isometric map bake (scripts/bake-iso-map.mjs,
// src/level/geo/iso-map.js): an orthographic camera, ISO.mpp meters for
// each screen pixel. It stands far back on the view line, so the depth
// buffer and the screen space passes see positive depths.
const ISO_BACK = 600;
const camera =
  params.get("view") === "iso" && geo
    ? Object.assign(new THREE.OrthographicCamera(-1, 1, 1, -1, 1, ISO_BACK * 3), { userData: { mpp: ISO.mpp } })
    : new THREE.PerspectiveCamera(60, 1, 0.1, geo ? GEO_CAMERA_FAR : 500);
// view=follow (default), view=orbit (drag to look), view=fixed (screenshot reference).
const view = params.get("view") ?? "follow";
// ?cam=x,y,z,lookX,lookY,lookZ sets the fixed camera (for screenshots).
// ?lab=building&kind=<style>&pick=<n>&labview=<view> (src/level/geo/lab.js)
// sets the fixed camera on one building, for the art loop.
const labBuilding = geo && params.get("lab") === "building" ? labBuildings(level, params.get("kind") || null)[Number(params.get("pick") ?? 0)] ?? null : null;
const camParam = labBuilding ? labCamera(labBuilding, params.get("labview") ?? "street", level, (x, z) => terrainOf(level).height(x, z)) : (params.get("cam") ?? "").split(",").map(Number);
// On a level with terrain each height is over the terrain under that point,
// so a camera from before the terrain still sees the same place.
const terrainY = (x, z) => (geo ? terrainOf(level).height(x, z) : 0);
// The place a fixed camera looks at, over the terrain: the shadow box goes
// there (see the frame loop).
let shadowFocus = view === "fixed" && camParam.length === 6 && camParam.every(Number.isFinite) ? [camParam[3], camParam[4] + terrainY(camParam[3], camParam[5]), camParam[5]] : null;
if (camParam.length === 6 && camParam.every(Number.isFinite)) {
  camera.position.set(camParam[0], camParam[1] + terrainY(camParam[0], camParam[2]), camParam[2]);
  camera.lookAt(camParam[3], camParam[4] + terrainY(camParam[3], camParam[5]), camParam[5]);
} else if (geo) {
  // The fixed view looks at the spawn on the trail from the south-west.
  const [sx, sy, sz] = level.spawn.position;
  camera.position.set(sx - 40, sy + 45, sz + 60);
  camera.lookAt(sx, sy, sz);
} else if (level.rink && view === "fixed") {
  // Look past the spawn along the floor from below the acoustic ceiling.
  camera.position.set(-20, 6, 5);
  camera.lookAt(-10, 1, 0);
} else {
  camera.position.set(-6, 38, 44);
  camera.lookAt(0, 0, 2);
}

// The isometric bake: the grid of the whole level, and shot(col, row) puts
// the camera on one tile. The game picks its detail and the shadow box from
// the ground point of the tile (isoFocus), not from the far camera.
let isoFocus = null;
let iso = null;
if (view === "iso" && geo) {
  const basis = isoBasis();
  const t = terrainOf(level);
  const { grid, minY, maxY } = levelIsoGrid(level, (x, z) => t.height(x, z), basis);
  const groundY = (minY + Math.min(maxY, minY + 40)) / 2;
  iso = {
    grid,
    basis,
    shot(col, row) {
      const [a, b] = tileCenter(grid, col, row);
      const pose = isoCameraPose(basis, a, b, groundY);
      // The ground point under the tile center, for the detail and the shadows.
      const p = pose.position;
      const ground = t.height(p[0], p[2]);
      const focus = isoCameraPose(basis, a, b, ground).position;
      isoFocus = new THREE.Vector3(...focus);
      camera.up.set(...basis.u);
      camera.position.set(...p.map((v, k) => v - basis.d[k] * ISO_BACK));
      camera.lookAt(p[0], p[1], p[2]);
      camera.updateMatrixWorld();
      return { col, row, focus };
    },
  };
  const [c0, r0] = (params.get("iso") ?? "0,0").split(",").map(Number);
  iso.shot(Number.isFinite(c0) ? c0 : 0, Number.isFinite(r0) ? r0 : 0);
}

let controls = null;
if (view === "orbit") {
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  camera.position.set(level.spawn.position[0] - 8, level.spawn.position[1] + 6, level.spawn.position[2] + 10);
}

// The post chain (src/render/post.js): the full chain on the high tier,
// the lite ink pass on the phone tier, none on the low tier.
// The pbr look has no halftone dots: on glass and in shade they read as speckle
// (docs/art-loop/reports/brick-loft-r0-judge.md).
const postOptions = { resolveScene: eastsidePhoto && quality === "high" && !iso && params.get("tourresolve") === "1", fadeNear: iso ? ISO_BACK * 4 : GEO_FOG_NEAR * 0.5, fadeFar: iso ? ISO_BACK * 5 : GEO_FAR * 0.8, halftone: look !== "pbr" && params.get("halftone") !== "0", ink: LOOKS[look].ink, grade: LOOKS[look].grade, look };
let post = tier.post === "full" ? createPost(renderer, scene, camera, postOptions) : tier.post === "lite" ? createLitePost(renderer, scene, camera, postOptions) : null;
// The build-in and the sight cut of its camera also go on the AO normal
// pass (the toon look draws every mesh with this one material), or the AO
// and the ink show the buildings at their final places. A mesh with no
// buildIn attribute reads the default: landed.
if (post?.gtao && levelView.buildIn) {
  const normalMaterial = post.gtao.normalMaterial;
  // The sight cut there is gated: only the props (sightCutOn = 1) dissolve,
  // as in the color pass.
  normalMaterial.defaultAttributeValues = { ...normalMaterial.defaultAttributeValues, buildIn: [0, 0, 0, LANDED], sightCutOn: [0] };
  patchBuildIn(normalMaterial, levelView.buildIn.time);
  if (levelView.sightCut) patchSightCut(normalMaterial, levelView.sightCut, undefined, { gate: true });
  normalMaterial.needsUpdate = true;
}
const prepareTrailArt = eastsidePhoto ? createTrailArtPreparation(renderer, scene, camera, () => Boolean(post)) : null;
// These groups load near spawn but their first visible draw can come much
// later. Warm their PBR programs before the rider reaches the first sign,
// skate feature and bridge fence. All sign tiles share one material.
if (prepareTrailArt && streetSigns?.count && (quality === "high" || quality === "phone")) {
  firstFrame.then(() => prepareTrailArt(streetSigns.group.children[0]));
}
if (prepareTrailArt && quality === "high") {
  // Each template arrives inside the load margin, before its first draw.
  // Warm it independently: the Krog sign enters view at Highland Steel
  // even on rides that never load the Ponce template.
  landmarks?.root.addEventListener("childadded", ({ child }) => prepareTrailArt(child));
  for (const view of [skateparkView, skateObjectsView, landmarkModels]) {
    if (view) view.ready.then(() => prepareTrailArt(view.group ?? view.root), () => {});
  }
}
// Photo mode's tilt-shift blur (src/render/tilt-shift.js): on the full
// chain only, and off in play.
let tiltShift = post && post.kind === "full" ? addTiltShift(post, camera, renderer) : null;
// The ink and bloom switches of the settings menu.
setPostToggles(post, savedSettings);
// The pbr look's per-frame light (src/render/pbr-look.js): the grade by
// time of day and district, the fog tint, the env map bake, the skater rim.
// ?pbrgrade=0 keeps the fixed day values (for a before/after check).
// ?districtgrade=0 keeps the trail grade everywhere (no district tint), so
// the tiles of the iso map bake (scripts/bake-iso-map.mjs) share one grade.
const pbrLook = geo && look === "pbr" && params.get("pbrgrade") !== "0" ? createPbrLook({ scene, renderer, sky, geoLights, anchors: params.get("districtgrade") === "0" ? [] : districtAnchors(level), getPost: () => post, skySh }) : null;
// Comic effects (#113, src/render/effects/): speed lines, impact frames and
// bursts from the controller flags. Emissive overlays: no material or grade
// change. Off on the low tier, with prefers-reduced-motion, and with ?fx=0.
// The switches of #495, for a comparison on a phone: ?fxonly=dust,sparks
// draws only those effect rows, ?fxtrim=0 draws the full quads, and
// ?fxcap=dust applies a candidate cap (fx.js EFFECT_CAPS).
const effects = createEffects({ scene, camera, renderer, tier: quality, anchors: geo ? districtAnchors(level) : [], off: params.get("fx") === "0", only: parseList(params.get("fxonly"), EFFECT_TIERS), trim: params.get("fxtrim") !== "0", cap: parseList(params.get("fxcap"), EFFECT_CAPS), time: params.get("fxtime") || savedSettings.fxTime });
// The reduced-motion choice of the settings menu (#97) wins over the media query.
const motionChoice = (s) => (typeof s.reduceMotion === "boolean" ? s.reduceMotion : null);
effects.setReducedMotion(motionChoice(savedSettings));
if (warmProps && post?.sceneTarget) {
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(post.sceneTarget);
    for (const object of [...effects.meshes, edgeFence?.group, pedsView?.group, npcView?.group, carView?.mesh, sky?.mesh]) {
      if (object) renderer.compile(object, camera, scene);
    }
    // Resolve the deferred ANGLE links here, before the much larger
    // skater compile, so streamed draws need no blocking GL queries.
    for (const program of renderer.info.programs) program.getUniforms();
    drawOpeningSamples?.(streetSigns?.group.children[0]);
    drawOpeningSamples = null;
  } finally {
    renderer.setRenderTarget(previous);
  }
}
// ?perf=1: the draw calls of each frame by pass and object kind (#188).
const drawSplit = perf.enabled ? createDrawSplit(renderer) : null;
function labelPostPasses() {
  if (!drawSplit || !post?.composer) return;
  for (const p of post.composer.passes) {
    const label = p === post.gtao ? "gtao" : p === post.ink ? "ink" : p === post.grade ? "grade" : p === post.bloom ? "bloom" : p.isRenderPass ? "main" : "post";
    drawSplit.wrapPass(p, label);
  }
}
labelPostPasses();
function draw(trim = phoneDraw?.info.trimming) {
  const player = skaterView.model;
  player?.updateDetail?.(camera, player.root);
  renderer.info.reset();
  drawSplit?.begin();
  phoneDraw?.update(camera, post?.sceneTarget, pedModels?.bakedCrowd, trim);
  if (post) post.render();
  else renderer.render(scene, camera);
  drawSplit?.end();
}

// The frame-time governor (src/render/governor.js) steps the phone and high
// tiers down when the frame rate is too low. The low tier is the floor of
// the headless playtest gate, so it has no governor. ?governor=0 turns it off,
// and ?govbudget=<ms> sets the frame budget (for tests and tuning).
const govBudget = Number(params.get("govbudget"));
// Pbr lite (#246) has one more step at the end: the toon look
// (src/render/look-down.js). ?lookdown=0 leaves that step out.
const lookDownOn = pbrLite && params.get("lookdown") !== "0";
const gradedFallback = quality === "high" && look === "pbr";
const govBase = lookDownOn ? LITE_GOVERNOR : gradedFallback ? HIGH_PBR_GOVERNOR : GOVERNOR;
const govConfig = Number.isFinite(govBudget) && govBudget > 0 ? { ...govBase, budgetMs: govBudget } : govBase;
let governor = geo && quality !== "low" && params.get("governor") !== "0" ? createGovernor(ladderFor(tier, { lookDown: lookDownOn, gradedFallback }), govConfig) : null;
// The step from pbr lite to toon. The look builds the scene, so it is a
// reload: the saved look and the ?look flag go to toon, and the next page
// shows one HUD line.
let lookDownDone = null;
function stepLookDown(to) {
  if (lookDownDone) return;
  let plan = lookDownPlan(window.location.href, settingsStorage ? readSettings(settingsStorage) : null, to);
  // The save can fail (full or blocked storage). Then the address carries the
  // look: with neither, the next page starts in pbr again and steps down
  // again, in a loop.
  if (plan.saved && !writeSettings(settingsStorage, plan.saved)) plan = lookDownPlan(window.location.href, null, to);
  lookDownDone = { to, href: plan.href, medianMs: governor?.last ?? null };
  governor = null;
  // replace(), not assign(): the Back button must not go to the slow page,
  // which would step down and come here again.
  window.location.replace(plan.href);
}
function applyRung(rung) {
  if (isLookDown(rung, look)) return stepLookDown(rung.look);
  // At DPR 1 the first High rungs have identical backing buffers.
  // Reapplying the ratio clears and reallocates the canvas mid-ride.
  const ratio = pixelRatioFor(window.devicePixelRatio, rung.pixelRatio);
  if (ratio === renderer.getPixelRatio() && rung.post === post?.kind) return;
  renderer.setPixelRatio(ratio);
  if (post && rung.post !== post.kind) {
    post.dispose();
    post = rung.post === "lite" ? createLitePost(renderer, scene, camera, postOptions) : null;
    tiltShift = null;
    labelPostPasses();
  }
  resize();
}
function resize() {
  fitToWindow(renderer, camera);
  if (post) post.setSize();
}
resize();
window.addEventListener("resize", resize);

const silhouette = createSilhouette(renderer);

performance.mark("atl:scene");
const RAPIER = await physicsReady;
performance.mark("atl:physics");
loader.step("physics");
const physics = createPhysicsWorld(RAPIER, level, { geoMeshes });
if (tourHeap) releaseTileData(geoMeshes, levelView);
performance.mark("atl:world");
const debug = createDebugColliders(physics.world);
scene.add(debug.lines);
debug.visible = params.get("debug") === "1";
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyH") debug.visible = !debug.visible;
});

// Simulation.
// Touch controls on a touch screen (?touch=1 forces them on, ?touch=0 off).
const touch = wantsTouch(params.get("touch"), { maxTouchPoints: navigator.maxTouchPoints ?? 0, coarse: window.matchMedia?.("(pointer: coarse)").matches ?? false })
  ? createTouchInput({ parent: document.body })
  : null;
if (touch) document.body.classList.add("touch");
// The fullscreen button and the "turn your phone" hint (#97), touch only.
createScreenControls({ touch: Boolean(touch), after: firstFrame });
const input = createInput({ target: window, touch });
// The saved controls (#328): the remap, One-button tricks, Relaxed timing.
const controlsStorage = safeStorage();
const savedControls = readControls(controlsStorage);
input.bindings = bindingsOf(savedControls);
input.mode = { oneButton: savedControls.oneButton, relaxed: savedControls.relaxed, r3Only: params.has("gddRule") };
// The trick rules (#327, docs/gdd/trick-input.md) play in the game: the sim
// reads the direction fields of the input frame (dir, lastDir, lastDirAt,
// lastDirHeld, dirHist, flick). The axis rule (R3a) is the default;
// `?gddRule` (toggle 7) plays the R3 rule only, in the input and in the sim.
// The NPC skaters keep the old rules (src/sim/npc/skaters.js).
skaterEnv.tricks = simTricks(input.mode);
// One-button mode (R12.1, #328): the state of the one-button sets.
let oneButton = createOneButton();
// A press that the sim never sees end (a reset, a fast travel, the Controls
// screen) must not start a dance or a manual later: drop the press, keep the
// place in each set.
const releaseOneButton = (ob) => ({ ...createOneButton(), next: ob.next });
let run = createRun(level, { ...spawn, cards: factCardSpots() });
let skater = run.skater;
runReady = true;
// The goals of the run (M1-05), or null with ?run=free or ?run=tour. The HUD shows them (#268).
const goalDef = !artTrial && runRules.timer ? goalsFor(resolveLevelName(params.get("level"))) : null;
const hud = createHud(document.getElementById("hud"), { touch: Boolean(touch), fence: env.fence, reducedMotion: () => effects.reducedMotion, goalDef, tour: runRules.mode === "tour", oneButton: () => Boolean(input.mode?.oneButton) });
// The trick HUD (#330, docs/ux/trick-hud.md): the manual balance bar beside
// the skater (E4) and the touch flick card (E5). Rendering only.
const hudBlockers = () =>
  ["#hud", ".touch-buttons", ".touch-stick-base", "#minimap"]
    .map((q) => document.querySelector(q)?.getBoundingClientRect())
    .filter((r) => r && r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
const manualBar = createManualBar(document.body, { reducedMotion: () => effects.reducedMotion, blockers: hudBlockers });
const flickCardView = touch ? createFlickCard(document.body) : null;
const hipProbe = new THREE.Vector3();
// The PERFECT hit stop (#338): the ms left. ?hitstop=<ms> sets the knob (0 turns it off).
const hitStopK = numParam("hitstop") != null ? { ...COMBO, perfectHitStopMs: numParam("hitstop") } : COMBO;
let hitStopLeft = 0;
let hitStops = 0;
// The sim time (s) of the steps that a hit stop put off: they run when it ends.
let hitStopDebt = 0;
// The last manual balance out (#330, E4): the bar holds the marker at its end.
let manualOut = { seq: 0, side: 0 };
// Teach the moves in the world (#76): one prompt at a time, ?teach=1 or 0.
const teach = createTeachPrompts({ levelName: level.name, geo, param: params.get("teach"), storage: safeStorage(), grindables: skaterEnv.grindables, touch: Boolean(touch), gamepad: () => input.gamepadId !== null, oneButton: () => Boolean(input.mode?.oneButton), reducedMotion: () => effects.reducedMotion });
// After the step from pbr lite to toon (#246): one line, one time. The flag
// leaves the address, so a refresh does not show the line again.
const lookNotice = lookDownNotice(window.location.href);
if (lookNotice.text) {
  // After the first frame: before it, the loader covers the HUD.
  // ?noticems=<ms> sets how long it stays (for a screenshot on a slow machine).
  firstFrame.then(() => hud.notice(lookNotice.text, numParam("noticems") ?? LOOK_DOWN_NOTICE_MS));
  window.history.replaceState(window.history.state, "", lookNotice.href);
}
// ?fps=1: the median frame time of the last 2 minutes on the screen (#246),
// to read on a real phone (src/perf/frame-readout.js).
const frameReadout = params.get("fps") === "1" ? createFrameReadout() : null;
const frameReadoutEl = frameReadout ? document.body.appendChild(Object.assign(document.createElement("div"), { id: "fps-readout" })) : null;
// Goals, the run timer, and the results screen (M1-05). The goal list is
// data per level (src/level/goals.js). ?run=free turns the timer off.
let goals = goalDef ? createGoals(goalDef) : null;
// The fact cards for the goal list. The run collects the cards on the trail
// (run.cards, #17). collectFactCard(id) also adds a card, for the tests. A
// card counts once, by its id; the goal module reads only the count.
const factCards = new Set();
const cardCount = () => new Set([...run.cards.collected, ...factCards]).size;
function collectFactCard(id) {
  if (!goals || goals.ended || factCards.has(id)) return false;
  factCards.add(id);
  events.push({ tick: run.tick, type: "card", id, count: cardCount() });
  return true;
}
// Music (#110): the beat clock plays a track from assets/music/tracks.json;
// the results screen picks it and localStorage keeps the choice.
const beat = new BeatClock(beatClockOptions(params, settingsStorage));
beat.muted = params.get("mute") === "1";
if (warmProps) beat.prepare();
beat.preload();
// Game-feel sounds (#105): bonk, landing and wall scrape on the beat clock's context.
const sfx = createSfx(beat);
// Beat accents (#503): recorded SFX Kit sounds at the effect peaks, on the
// nearest beat. The files load after the first gesture.
const accents = createAccents(beat);
// The landmark banner and chimes (#219). The banner is its own element: it is
// not the HUD notice line. A timed run and a tour (#260) claim spots; a free
// run finds spots and claims none.
const landmarkTimed = runRules.claims;
const landmarkBanner = landmarkTracker ? createLandmarkBanner(document.body, { reducedMotion: () => effects.reducedMotion }) : null;
const landmarkAnchors = geo ? districtAnchors(level) : [];
const chimes = createChimes(beat);
// True for the first tick after "Travel here": a challenge ignores that tick.
let landmarkTravel = false;
// The landmark view of the last frame, and the state it was made from.
let landmarkViewOf = null;
let landmarkViewNow = null;
// The guide line of the last frame (src/landmarks/guide.js), for the tests.
let landmarkGuide = null;
const musicChoices = beat.tracks.length ? trackChoices(beat.tracks) : [];
const onTrack = (id) => {
  writeChoice(settingsStorage, id);
  beat.setTrack(id).catch(() => {});
};
// The text callouts (#305): 3, 2, 1, SKATE!, SPOT CLAIMED, the combo name,
// ROUND OVER and the medal, on the music beat. ?callouts=0 turns them off.
const callouts = params.get("callouts") === "0" ? null : createCallouts(document.body, { reducedMotion: () => effects.reducedMotion, beat: () => ({ phase: beat.running && beat.musicState !== "loading" && beat.now() >= 0 ? beat.phase() : null, bpm: beat.bpm }) });
// The count-in plays at the first key or tap of a timed run, and after a replay. It waits
// while the track loads (no phase), so the first card does not slow the music start.
let calloutStart = Boolean(goalDef);
const replayRun = () => {
  resetSkater();
  callouts?.start();
};
// "Tour (no timer)" on the results screen (#260) loads the same level as a tour.
const onTour = landmarkTracker ? () => window.location.assign(modeHref(window.location.href, "tour")) : null;
// The landmark story cards (#220): the full map panel of an unlocked spot,
// and the row of this run's claims on the results screen. A card shows
// only there, never during play (GDD rule 7). The band is the district
// accent at the spot; the art is the render of scripts/card-art.mjs.
const storyView = landmarkTracker ? createStoryView(document.body, { reducedMotion: () => effects.reducedMotion }) : null;
const storyParts = {
  cardOf: (id) => landmarkTracker?.state.spots.find((s) => s.id === id)?.card ?? [],
  accentOf: (spot) => (spot ? districtAccent(spot.at[0], spot.at[1], landmarkAnchors) : null),
  artOf: (id) => (params.get("cardart") === "0" ? null : cardArtUrl(id, import.meta.env.BASE_URL)),
};
// An optional itinerary on the existing untimed Tour (#771–773).
const mission = runRules.mode === "tour" && landmarkTracker && level.name === "beltline-eastside"
  && params.get("mission") === "made-eastside" && params.get("fullmap") !== "0"
  ? (await import("./ui/eastside.js")).createEastside(landmarkTracker.state.spots, settingsStorage, Boolean(touch), storyParts.artOf)
  : null;
// #824: only a started Eastside itinerary can dock Found notices. Leave
// the simulation, claim banners and the ordinary Tour alone.
const tourHud = mission && params.get("tourfocus") === "1" ? document.getElementById("hud") : null;
const storyOf = (spot) => storyCardModel(spot, storyParts.cardOf(spot.id), { first: isFirstClaim(landmarkTracker?.state.run, spot.id), accent: storyParts.accentOf(spot), art: storyParts.artOf(spot.id) });
const results = goalDef ? createResults(document.body, { level: goalDef.level, storage: settingsStorage, title: level.title ?? "", onReplay: replayRun, tracks: musicChoices, trackId: beat.track ? beat.track.id : "click", onTrack, onTour, rink: level.name === "beltline-eastside" && params.get("rink") === "1", onCard: (model, from) => storyView?.open(model, from), busy: () => Boolean(storyView?.isOpen) }) : null;
// The sim time since the run ended: the soft round end (#260) holds the
// results screen for ROUND_END.hold s while the skater rolls on.
let roundEndedFor = 0;
let roundStatusText = null;
// True when the round end callout of this run has started.
let roundEndCalled = false;
// The minimap (#86) on a geodata level. ?minimap=0 leaves it out, and
// ?minimap=north or ?minimap=heading sets the mode.
const minimapParam = params.get("minimap");
// The full map (src/ui/fullmap.js) is made after photo mode, below; the
// minimap expand button opens it.
let fullmap = null;
const fastTravelMode = travelMode(params.get("travel"), { dev: import.meta.env.DEV });
// The map icons (#218): the landmark spots with their states, read from the
// tracker, and the parks that no spot stands for.
const mapIconSource = geo ? createIconSource({ tracker: landmarkTracker, level, data: landmarkData }) : null;
const minimap =
  geo && minimapParam !== "0"
    ? createMinimap(document.body, level, {
        mode: ["north", "heading"].includes(minimapParam) ? minimapParam : undefined,
        onExpand: () => fullmap?.open(),
        mission,
        source: mapIconSource,
        reducedMotion: () => effects.reducedMotion,
      })
    : null;
// Simulation events for the tests and the playtest harness.
const events = [];
// The index of the first event the camera effects (#253) have not read yet.
let camFxEvent = 0;

// Beat clock: starts on the first key or pointer press (browser audio
// policy). The beat never gates input; moves that land near a beat earn
// the on-beat bonus and a PERFECT / GOOD tag.
// Call start() on every gesture: a context made too early stays suspended
// until a gesture resumes it.
// The intro and the title screen (#301), made below, or null in the game.
let front = null;
// The held capture clock (__atl.capture.hold), or null: real time.
let captureClock = null;
// The beat time for the groove clips, or null. A held capture clock gives
// null: the audio clock runs on wall time, so the clips would jump.
function beatTime() {
  return beat.running && !captureClock ? { time: beat.now(), bpm: beat.bpm } : null;
}
function startBeat() {
  if (!beat.running) beat.start().catch(() => {});
  // On the title screen the music starts, the count-in waits for the game.
  if (calloutStart && goals && !goals.ended && !front?.active) {
    calloutStart = false;
    callouts?.start();
  }
}
window.addEventListener("keydown", startBeat, { once: false });
window.addEventListener("pointerdown", startBeat);
let script = null;
let scriptResolve = null;
// The seeded replay (#485), or null: { location, start, trace, initial,
// events }. It is set by runScript(script, { seed }) while the script plays.
// The camera and the beat clock then do not reach the simulation, so the
// same seed and script give the same record (src/sim/replay.js).
let seeded = null;
let lastReplay = null;
const worldSnapshot = () => replaySnapshot({ skater, crowd, traffic, parked, peds, props: env.props });

// `t` is the sim time of the step that reads the input (src/input/input.js).
function sampleInput(t) {
  if (script) {
    const next = script.next();
    if (next) {
      // The script drives the skater: drop the key events of this frame.
      input.skip();
      return next;
    }
    const done = scriptResolve;
    script = null;
    scriptResolve = null;
    endSeededReplay();
    if (done) done({ ...skater, combo: run.combo });
  }
  const frame = input.sample(t);
  if (!frame.oneButton) return frame;
  // One-button mode: stepOneButton() gets the sim context, and its intent
  // (grind, manual, start) goes on the frame for the sim (#328).
  const ctx = oneButtonContext(run.skater, skaterEnv, { rail: oneButtonNeedsRail(oneButton, frame) });
  const r = oneButtonFrame(oneButton, frame, ctx, t);
  oneButton = r.ob;
  return r.frame;
}

function simulate(dt) {
  // After the run ends the skater gets no input and rolls to a stop. In the
  // intro and on the title screen (#301) the world moves, the skater stands,
  // and the goals, the lessons and the landmarks wait for the game.
  const attract = Boolean(front?.active);
  if (attract) input.skip();
  const sampled = attract ? {} : sampleInput(run.time + dt);
  const before = run.skater;
  const comboBefore = run.combo;
  perf.begin("skater");
  const applied = attract || (goals && goals.ended) ? {} : sampled;
  run = stepRun(run, applied, dt, env, skaterEnv, beat.running && !seeded ? beat : null);
  if (seeded) seeded.events.push(...replayEvents(run));
  perf.end("skater");
  // A PERFECT link starts the hit stop (#338). The HUD does not stop.
  const end = run.skater.manualEnd;
  if (end && end.reason === "balance") manualOut = { seq: manualOut.seq + 1, side: Math.sign(end.balance) || 1 };
  const stopMs = hitStopFor(run.moves, hitStopK);
  if (stopMs) {
    hitStopLeft = startHitStop(hitStopLeft, stopMs);
    hitStops += 1;
  }
  skater = run.skater;
  if (!attract) teach.observe(before, skater, applied, run.combo, dt);
  effects.observe(before, skater, run.moves, dt);
  sfx.observe(before, skater);
  accents.observe(before, skater, run.moves);
  follow?.observe(before, skater);
  if (goals && goals.ended) roundEndedFor += dt;
  if (goals && !goals.ended && !attract) {
    goals = stepGoals(goals, run, goalDef, dt, { cards: cardCount() });
    for (const id of goals.justCleared) events.push({ tick: run.tick, type: "gap", id });
    if (goals.ended) {
      // Persist the banked score on the final tick, before the round-end
      // hold. A player can leave before the results panel opens.
      const finish = goalsJson(goals, goalDef);
      events.push({ tick: run.tick, type: "run-end", ...finish });
      results.recordRun(finish, skaterEnv.skater);
    }
  }
  // The viewer of the far-step and of the walker pool: the camera, or the
  // skater in a seeded replay (the camera moves with the render frames).
  const focus = seeded ? [skater.position[0], skater.position[2]] : [camera.position.x, camera.position.z];
  perf.begin("crowd");
  if (crowd) crowd = stepCrowd(crowd, dt, skater.position, npcSkaters ? skaterObstacles(npcSkaters) : [], { focus, reusePath });
  perf.end("crowd");
  perf.begin("traffic");
  if (traffic) traffic = stepTraffic(traffic, dt, skater.position, { focus });
  perf.end("traffic");
  perf.begin("walkers");
  if (peds) stepPeds(peds, dt, { focus, nia: skater.position, others: [...(crowd ? crowd.npcs : []), ...(npcSkaters ? skaterObstacles(npcSkaters) : [])], banked: run.banked + pedCheer });
  pedCheer = 0;
  perf.end("walkers");
  perf.begin("npcSkaters");
  if (npcSkaters) npcSkaters = stepNpcSkaters(npcSkaters, dt, env, skaterEnv, { player: skater.position, crowd: crowd ? crowd.npcs : [], focus, beat: seeded ? null : beatTime() });
  perf.end("npcSkaters");
  for (const m of run.moves) events.push({ tick: run.tick, type: "move", ...m });
  if (run.banked) {
    events.push({ tick: run.tick, type: "bank", points: run.banked, score: run.combo.score });
    callouts?.combo(run.banked, comboBefore);
    skaterView.cheer();
  }
  if (skater.justFell || skater.respawned) events.push({ tick: run.tick, type: "bail" });
  if (skater.respawned) {
    events.push({ tick: run.tick, type: "respawn" });
    // An out-of-bounds respawn in the sim: the view goes to the spawn at once, as after a reset (#231).
    skaterView.respawn(skater);
  }
  for (const id of run.factsCollected) {
    events.push({ tick: run.tick, type: "fact", id, count: run.cards.count });
    const card = facts.cards.find((c) => c.id === id);
    if (card && factPopup) factPopup.show(card, performance.now(), { count: run.cards.count, total: run.cards.total });
  }
  if (skater.justSnapped) events.push({ tick: skater.tick, type: "snap", id: skater.grind.id, s: skater.grind.s });
  if (skater.justExited) events.push({ tick: skater.tick, type: "exit", reason: skater.exitReason, position: [...skater.position] });
  if (skater.justFell) events.push({ tick: skater.tick, type: "fall", position: [...skater.position] });
  if (skater.justLanded) events.push({ tick: skater.tick, type: "land", groundId: skater.groundId, speed: skater.speed, fall: skater.landFall ?? 0 });
  if (skater.justJumped) events.push({ tick: skater.tick, type: "jump" });
  // Landmark discovery, after the goals and the fact cards of this tick. A
  // banner waits while the fact pop-up shows. Play never pauses for it.
  if (landmarkTracker && !attract) {
    const step = landmarkStepArgs(run, { timed: landmarkTimed, goals, teleported: landmarkTravel, tour: runRules.mode === "tour" });
    landmarkTravel = false;
    const changed = landmarkTracker.step(step.obs, dt, { active: step.active, hold: Boolean(factPopup?.state.visible) });
    if (mission && step.active && !step.obs.teleported) mission.step(step.obs.position);
    for (const id of changed.found) {
      events.push({ tick: run.tick, type: "landmark-found", id });
      chimes.play("found");
    }
    for (const c of changed.claimed) {
      events.push({ tick: run.tick, type: "landmark-claimed", id: c.id, points: c.points, first: c.first });
      chimes.play("claimed");
      callouts?.claim(c.points);
      spawnClaimFx(run.skater.position, run.tick);
      // A gap claim at the zone of a gap goal marks that goal in this run.
      const marked = withGapGoal(goals, c.goal, goalDef);
      if (marked !== goals) {
        goals = marked;
        events.push({ tick: run.tick, type: "gap", id: c.goal });
      }
    }
  }
}

// The claim effects (#221, src/landmarks/claim-fx.js): the burst at the
// feet and the dogwood petals, as particles of the effects layer. Its
// policy gates them by tier, reduced motion and ?fx=0.
const claimFxInfo = { claims: 0, particles: 0, last: [] };
function spawnClaimFx(position, seed = 0) {
  const specs = claimSpecs(position, effects.accentAt(position[0], position[2]).color, effects.policy, seed);
  for (const spec of specs) effects.burst(spec);
  claimFxInfo.claims += 1;
  claimFxInfo.particles += specs.length;
  claimFxInfo.last = specs.map((sp) => sp.shape);
  return specs.length;
}

let follow = null;

// Fast travel (the full map): the skater goes to the nearest trail, path,
// sidewalk, or street point, at rest, on the ground there. Returns the spot.
function fastTravel(x, z) {
  const spot = travelSpot(level, x, z);
  if (!spot) return null;
  const ground = terrainOf(level).height(spot.x, spot.z);
  // The top surface of the spot's own strip: the deck when the strip is a
  // bridge, the road under it otherwise (the spot is on a strip, so never on
  // a roof).
  const y = env.sampleGround(spot.x, spot.z, landingProbe(level, spot, ground))?.height ?? ground;
  run = teleportRun(run, level, { position: [spot.x, y, spot.z], yaw: spot.yaw });
  skater = run.skater;
  oneButton = releaseOneButton(oneButton);
  skaterView.respawn(skater);
  if (follow) follow.reset(skater);
  events.push({ type: "travel", x: spot.x, z: spot.z });
  landmarkTravel = true;
  return { ...spot, y };
}

function resetSkater(position = spawn.position, yaw = spawn.yaw) {
  run = createRun(level, { position, yaw, cards: factCardSpots() });
  skater = run.skater;
  oneButton = releaseOneButton(oneButton);
  if (goalDef) {
    goals = createGoals(goalDef);
    factCards.clear();
    storyView?.close();
    results.hide();
    roundEndedFor = 0;
    roundEndCalled = false;
  }
  crowd = initialCrowd;
  if (traffic) traffic = makeTraffic();
  if (peds) peds = makePeds();
  if (npcSkaters) npcSkaters = createNpcSkaters(level, { env, avoid: crowd ? crowd.npcs : [] });
  // A new run: the spot states stay, the run record and the attempts start again.
  landmarkTracker?.startRun();
  landmarkRings?.reset();
  landmarkTravel = false;
  callouts?.clear();
  events.length = 0;
  camFxEvent = 0;
  // Old sparks and ribbons do not stay at the old place (review of #516).
  effects.clear();
  // The model faces the new heading at once, also while the render is
  // paused (#231).
  skaterView.respawn(skater);
  if (follow) follow.reset(skater);
}

// Closes the seeded replay and keeps its record for __atl.replay.
function endSeededReplay() {
  if (!seeded) return;
  lastReplay = replayRecord({ build: typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : null, location: seeded.location, seeds: { ...seeds }, dt: stepper.dt, start: seeded.start, initial: seeded.initial, trace: seeded.trace, events: seeded.events, final: worldSnapshot() });
  seeded = null;
}

// Plays a scripted input list from a reset skater and resolves with the end
// state. Used by Playwright. Deterministic: one script tick per fixed step.
// `seed` (#485) makes a seeded replay: the world starts again from the page
// seed, the camera and the beat clock do not reach the simulation, and
// __atl.replay gives the record at the end. `seed` must be the world seed of
// the page (?seed=<n>): the views are made for that crowd. `location` is a
// name for the record, such as a case of src/playtest/replay-cases.js.
function runScript(entries, { position, yaw, seed, location = null } = {}) {
  if (seed !== undefined && worldSeeds(seed).seed !== seeds.seed) {
    return Promise.reject(new Error(`runScript: seed ${seed} is not the page seed ${seeds.seed}. Load the page with ?seed=${seed}.`));
  }
  // The NPC skaters have no seed and are not in the record, and the crowd
  // and the walkers look ahead at them (review of #707).
  if (seed !== undefined && npcSkaters) {
    return Promise.reject(new Error("runScript: a seeded replay does not run with ?skaters=1. Load the page with no NPC skaters."));
  }
  // A throw, not a rejected promise: most callers do not read the rejection,
  // and then the test ends only at its timeout (#711).
  const fault = position ? startFault(position, env.sampleGround(position[0], position[2], position[1]), SKATE.maxStep) : null;
  if (fault) throw new Error(fault);
  // A script that still plays ends here: its promise resolves with the
  // state now, and a seeded replay keeps its record (review of #707).
  if (script) {
    const earlier = scriptResolve;
    script = null;
    scriptResolve = null;
    endSeededReplay();
    if (earlier) earlier({ ...skater, combo: run.combo });
  }
  seeded = null;
  resetSkater(position, yaw);
  if (seed !== undefined) {
    seeded = { location: { level: resolveLevelName(params.get("level")), case: location, name: null }, start: { position: [...skater.position], yaw: skater.yaw }, trace: entries, initial: worldSnapshot(), events: [] };
  }
  script = createScriptPlayer(entries);
  return new Promise((resolve) => {
    scriptResolve = resolve;
    if (script.done) {
      script = null;
      scriptResolve = null;
      endSeededReplay();
      resolve({ ...skater, combo: run.combo });
    }
  });
}

// Mouse drag on the canvas and the right stick turn the follow camera.
let lookInput = null;
if (view === "follow") {
  follow = createFollowCamera(camera, { cameraBoundary: levelView.cameraBoundary, RAPIER, world: physics.world, skater, props: env.props, canopy: params.get("canopycam") !== "0", fence: env.fence, motion: () => ({ reducedMotion: effects.reducedMotion, off: params.get("fx") === "0" || camFxOff }), features: skateFeatures(skaterEnv.grindables, level.skateObjects?.placements), lead: params.get("camlead") !== "0" });
  lookInput = createLookInput({ element: renderer.domElement });
}

// Camera effects (#253): ?camfx=0 or the system reduced-motion setting
// keeps only a smaller speed FOV. The media query is live.
const reducedMotionQuery = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
const camFxOff = params.get("camfx") === "0";
const camFxReduced = () => camFxOff || Boolean(reducedMotionQuery?.matches);
const screenFlash = follow ? createScreenFlash(renderer.domElement) : null;

// Photo mode (#90, src/ui/photo-panel.js): P or the PHOTO button. The
// simulation stops and a free camera moves while it is open.
const photoLook = lookInput ?? createLookInput({ element: renderer.domElement });
const photo = createPhotoPanel({
  canvas,
  camera,
  tiltShift: () => tiltShift,
  render: draw,
  sampleLook: (dt) => mapLook(photoLook.sample(), dt),
  // The camera height selects the floor below the camera, not a bridge deck above it.
  // The edge fence wall is for the skater only: the camera has no floor there.
  floor: (x, z, y) => {
    const g = env.sampleGround(x, z, y);
    return g && g.id !== EDGE_FENCE_ID ? g.height : null;
  },
  onChange: (open) => {
    if (controls) controls.enabled = !open;
    input.reset();
  },
});

// The settings menu (#94, src/ui/settings-menu.js): O or the SETTINGS
// button. The game stops while it is open. The ink and the bloom switch at
// once; the tier, the look, the walkers and the shadows apply on a reload.
// The Controls screen (#328, src/ui/remap-screen.js). The settings menu opens it.
const remapScreen = createRemapScreen({
  controls: savedControls,
  // Returns false when the save failed: the screen then says that the
  // change lasts for this page only. The change applies either way.
  onApply: (c, b) => {
    const saved = writeControls(controlsStorage, c);
    input.bindings = b;
    input.mode = { oneButton: c.oneButton, relaxed: c.relaxed, r3Only: params.has("gddRule") };
    skaterEnv.tricks = simTricks(input.mode);
    oneButton = releaseOneButton(oneButton);
    return saved;
  },
  onChange: () => {
    input.reset();
    oneButton = releaseOneButton(oneButton);
  },
});
const runningSettings = { quality, look, peds: pedTotal, shadows: tier.shadows, ink: savedSettings.ink, bloom: savedSettings.bloom };
const settingsMenu = createSettingsMenu({
  running: runningSettings,
  choice: choiceFrom(params, savedSettings),
  sources: sourcesOf(params, savedSettings),
  autoQuality,
  post: () => ({ kind: post ? post.kind : null, look }),
  onSave: (s) => writeSettings(settingsStorage, s),
  onLive: (s) => setPostToggles(post, s),
  onMotion: (s) => effects.setReducedMotion(motionChoice(s)),
  // The effect time row (#502, #302): smooth or stepped, at once.
  onFxTime: (s) => effects.setTime(s.fxTime),
  deviceMotion: () => effects.deviceReducedMotion,
  reload: (keys, carry) => window.location.assign(reloadHref(window.location.href, keys, carry)),
  canOpen: () => !photo.isOpen && !fullmap?.isOpen,
  onChange: () => input.reset(),
  controls: remapScreen,
  tricks: { open: () => trickList.open() },
  // "Reset progress" and the notice when the storage fails (#220, E-5, E-8).
  progress: landmarkTracker ? { saved: () => landmarkTracker.saved, onReset: () => landmarkTracker.reset() } : null,
  // The version button and "What is new" (#453). vite.config.js sets the
  // version from src/content/changelog.js; the list loads on open.
  version: typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : null,
});

// The trick list (#330, docs/ux/trick-hud.md 9): T, the TRICKS button, the
// "Trick list" button in the settings, or the gamepad View/Back button. The
// game stops while it is open.
const trickList = createTrickList({
  skater: () => skaterEnv.skater,
  source: () => input.source,
  bindings: () => input.bindings,
  oneButton: () => Boolean(input.mode?.oneButton),
  touch: Boolean(touch),
  canOpen: () => !photo.isOpen && !fullmap?.isOpen && !settingsMenu.isOpen && !remapScreen?.isOpen && !storyView?.isOpen && !front?.active && !results?.shown,
  onChange: () => {
    input.reset();
    // A pad button that closes the list (B, A, View) must not reach the game.
    input.latchPad();
    oneButton = releaseOneButton(oneButton);
  },
});
// On a touch screen the TRICKS button sits beside SETTINGS: to its right in
// a landscape phone (the top center pair), else to its left.
function placeTricksToggle() {
  if (!touch) return;
  const t = trickList.toggle;
  const r = document.getElementById("settings-toggle")?.getBoundingClientRect();
  if (!r || !r.width) return;
  const w = t.getBoundingClientRect().width || 80;
  const landscape = window.innerWidth > window.innerHeight;
  t.style.position = "fixed";
  t.style.top = `${r.top}px`;
  t.style.bottom = "auto";
  t.style.right = "auto";
  t.style.left = `${landscape ? r.right + 8 : r.left - 8 - w}px`;
}
window.addEventListener("resize", () => requestAnimationFrame(placeTricksToggle));
firstFrame.then(() => requestAnimationFrame(placeTricksToggle));
// The first lesson resizes the action row without resizing the viewport.
// When it ends, restore the gap beside SETTINGS using the normal width.
if (touch && teach.enabled && landmarkBanner) {
  const lessonLayout = new MutationObserver(() => requestAnimationFrame(placeTricksToggle));
  lessonLayout.observe(document.getElementById("teach"), { attributeFilter: ["data-step", "hidden"] });
}
let touchButtonsBox = null;
window.addEventListener("resize", () => (touchButtonsBox = null));
function touchButtonsRect() {
  if (!touchButtonsBox) {
    const r = document.querySelector(".touch-buttons")?.getBoundingClientRect();
    touchButtonsBox = r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
  }
  return touchButtonsBox;
}
// The pad that the game input reads (input.gamepadId), else the first pad.
function firstPad() {
  const pads = [...((typeof navigator.getGamepads === "function" ? navigator.getGamepads() : []) ?? [])].filter((p) => p && p.connected !== false);
  return pads.find((p) => (p.id ?? "gamepad") === input.gamepadId) ?? pads[0] ?? null;
}

// The full map of the level (M key, or the minimap expand button). The game
// stops while it is open. ?fullmap=0 leaves it out.
fullmap =
  geo && params.get("fullmap") !== "0"
    ? createFullMap(document.body, level, {
        mission,
        source: mapIconSource,
        // A free run claims no spot. A timed run and a tour (#260) claim.
        freeRun: !landmarkTimed,
        reducedMotion: () => effects.reducedMotion,
        // Not while a story card of the results screen is open (#220).
        canOpen: () => !photo.isOpen && !settingsMenu.isOpen && !storyView?.isOpen,
        onChange: () => input.reset(),
        // The baked isometric map of the level (scripts/bake-iso-map.mjs).
        iso: params.get("isomap") === "0" ? null : isoTilesFor(level.name),
        groundAt: (x, z) => terrainOf(level).height(x, z),
        // Fast travel: on in the dev server, off in a production build.
        // ?travel=1 or ?travel=0 sets it either way. ?travel=found allows
        // only Found and Claimed spots (opt-in, #271; src/ui/travel-rule.js).
        onTravel: fastTravelMode !== "off" ? (x, z) => fastTravel(x, z) : null,
        travelMode: fastTravelMode,
        storyOf,
      })
    : null;

// The intro and the title screen (#301, src/ui/intro.js). The intro flies
// the camera along the BeltLine trail under the logo; any key, click, tap or
// pad button skips it. The title screen circles the skater and shows the
// skater select and Settings. The level and the physics are ready before the
// first frame; the skater GLB and the late loads (#187) arrive during the
// intro. ?intro=0 goes straight to the game, ?intro=1 plays the intro, and
// ?intro=title shows the title screen. A WebDriver browser (Playwright) goes
// to the game unless the flag says otherwise. Reduced motion: no flight.
const introStorage = safeStorage();
const introLine = geo ? flightLine(level.strips) : null;
// The skater's point on the flight line: the intro starts close on her.
const introAnchor = introLine ? nearestDistance(introLine, level.spawn.position) : NaN;
const frontPlan = introPlan({ param: params.get("intro"), webdriver: Boolean(navigator.webdriver), seen: introSeen(introStorage), reducedMotion: effects.reducedMotion, geo: Boolean(introLine), view, autopilot: params.get("autopilot") === "1" });
front = createFrontScreen({
  plan: frontPlan,
  touch: Boolean(touch),
  skaterNav,
  reducedMotion: () => effects.reducedMotion,
  settingsOpen: () => settingsMenu.isOpen,
  onSettings: () => settingsMenu.open(),
  onGesture: startBeat,
  onPhase: (phase) => {
    if (phase === "title") markIntroSeen(introStorage);
    if (phase === "play") {
      // A clean run from the spawn: the timer, the goals, and the count-in start now.
      resetSkater();
      calloutStart = false;
      if (goalDef) callouts?.start();
      input.reset();
      events.push({ tick: run.tick, type: "front-play" });
    }
  },
});
if (front && frontPlan.start === "title") markIntroSeen(introStorage);
// The camera of the intro and the title screen, for one frame.
// The point the intro camera looks at: the shadow box follows it, because
// the flight goes far from the skater.
let frontFocus = null;
// The front screen waits for the skater model (frontHeld in src/ui/intro.js):
// the load screen stays and the front clock does not run. `frontWaitFrom` is
// the time of the first frame (ms). The wait ends one time and stays ended.
let frontWaiting = Boolean(front);
let frontWaitFrom = null;
function frontWait() {
  if (!frontWaiting) return false;
  const ms = performance.now();
  if (frontWaitFrom === null) frontWaitFrom = ms;
  frontWaiting = Boolean(front?.active) && frontHeld({ loaded: skaterModel.loaded, error: skaterModel.error, capsule: skaterName === "capsule", waited: (ms - frontWaitFrom) / 1000 });
  return frontWaiting;
}
function frontCamera(state) {
  const height = (x, z) => terrainOf(level).height(x, z);
  const pose = state.phase === "intro" ? introPose(state, introLine, introAnchor, skater.position, height) : titlePose(skater.position, skater.yaw, state.orbit);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  frontFocus = state.phase === "intro" ? pose.target : null;
}

// The results of the run. Claim points count toward the medal only: the
// score and the score goal keep the banked score (GDD, Claim points).
function runResults() {
  const base = computeResults(goalsJson(goals, goalDef), goalDef);
  return landmarkTracker ? withClaimMedal(base, goalDef.medals, medalScore(base.score, landmarkTracker.state) - base.score) : base;
}

let stepper = createStepper();
let ticks = 0;
let last = performance.now();
let frames = 0;
let loaderUp = true;

// Screen-space recorder for the camera test: samples the skater's
// normalized device coordinates every `every` frames.
const recorder = { active: false, every: 10, samples: [] };

// Frame-time sampler for the playtest harness: milliseconds per frame.
const fps = { active: false, frameMs: [] };
const projected = new THREE.Vector3();

// The skater height on the screen, as a fraction of the screen height
// (feet to 1.7 m), for the phone layout test (#73).
function skaterScreenHeight() {
  const feet = new THREE.Vector3(skater.position[0], skater.position[1], skater.position[2]).project(camera);
  const head = new THREE.Vector3(skater.position[0], skater.position[1] + 1.7, skater.position[2]).project(camera);
  return Math.abs(head.y - feet.y) / 2;
}

function projectSkater() {
  projected.set(skater.position[0], skater.position[1] + 0.8, skater.position[2]).project(camera);
  return { x: projected.x, y: projected.y, z: projected.z };
}

// The beat alignment test pauses rendering: the software renderer in
// headless Chromium takes a frame's worth of time and delays timers.
let renderPaused = false;
// The mixer of __atl.skaterModel.filmClip (#451).
let filmMixer = null;

// The governor can drop post-processing and switch to canvas shaders.
let npcWarmForPost = null;

let captureWaiters = [];

function frame(now) {
  let heldSeconds = null;
  // A paused render keeps the held frame pending: it draws after the pause.
  if (renderPaused && captureClock) {
    requestAnimationFrame(frame);
    return;
  }
  if (captureClock) {
    const tick = tickCapture(captureClock);
    if (!tick) {
      requestAnimationFrame(frame);
      return;
    }
    captureClock = tick.clock;
    now = tick.now;
    last = tick.last;
    heldSeconds = tick.seconds;
  }
  // The frame time of requestAnimationFrame can be before `last` (set with
  // performance.now() at the start or by the pause hook). A negative step
  // sends the follow camera smoothing far away and plays the clips backward
  // (#231), so the step is never below 0.
  const elapsed = heldSeconds ?? Math.max(0, (now - last) / 1000);
  last = now;
  if (fps.active) fps.frameMs.push(elapsed * 1000);
  if (frameReadout) {
    readoutPush(frameReadout, elapsed * 1000);
    if (readoutDue(frameReadout)) {
      // The load lines (#469): the first frame and the bytes before it.
      const load = loadStats([...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")], performance.getEntriesByName("atl:first-frame")[0]?.startTime ?? null);
      frameReadoutEl.textContent = [...readoutText(readoutStats(frameReadout), { look, lite: pbrLite, quality, pixelRatio: renderer.getPixelRatio(), rung: governor ? governor.rung : null }), ...loadText(load)].join("\n");
    }
  }
  artTrial?.update(elapsed);
  if (renderPaused) {
    requestAnimationFrame(frame);
    return;
  }
  // Photo mode and the full map stop the game.
  const paused = photo.isOpen || Boolean(fullmap?.isOpen) || settingsMenu.isOpen || trickList.isOpen;
  // Photo mode pauses the governor: the blur is slow and the game is stopped.
  if (governor && !paused) {
    governor = governorStep(governor, elapsed * 1000);
    if (governor.changed) applyRung(currentRung(governor));
  }

  // The landing result lasts one sim tick. At 30 fps the second tick
  // can clear a stumble before the skater view sees it.
  let touchdown = null;
  if (paused) {
    // Photo mode and the full map stop the simulation and the skater animation.
    stepper = { ...stepper, leftover: 0 };
  } else {
    // The PERFECT hit stop (#338): the sim gets only the wall time after
    // the hit stop. A hit stop that starts in this frame ends the frame's steps.
    const hs = stepHitStop(hitStopLeft, elapsed * 1000);
    hitStopLeft = hs.left;
    if (hitStopLeft <= 0 && hitStopDebt > 0) {
      stepper = { ...stepper, leftover: stepper.leftover + hitStopDebt };
      hitStopDebt = 0;
    }
    const stepped = advance(stepper, hs.simMs / 1000);
    stepper = stepped.stepper;
    let ran = 0;
    for (let i = 0; i < stepped.steps; i += 1) {
      simulate(stepper.dt);
      if (skater.justLanded) touchdown = skater.landing;
      else if (trickPreview && skater.manualEnd?.result === "stumble") touchdown = skater.manualEnd;
      ran += 1;
      if (hitStopLeft > 0) {
        // The steps of this frame after the PERFECT run after the hit stop,
        // so the sim loses exactly perfectHitStopMs.
        hitStopDebt += (stepped.steps - ran) * stepper.dt;
        break;
      }
    }
    perf.steps(ran);
    ticks += ran;
  }

  perf.begin("views");
  // The pose also holds for the cosmetic hit stop (#502). The sim and the camera go on.
  const pose = touchdown && !skater.landing && skater.state === "rolling" ? { ...skater, landing: touchdown } : skater;
  skaterView.sync(pose, paused || hitStopLeft > 0 || effects.hitStopLeft > 0 ? 0 : Math.min(elapsed, 0.1), beatTime());
  if (photo.isOpen) {
    photo.update(Math.min(elapsed, 0.1));
  } else if (controls) {
    controls.target.set(skater.position[0], skater.position[1] + 1, skater.position[2]);
    controls.update();
  }
  const frontHold = frontWait();
  if (front?.active && !paused) {
    front.update(frontHold ? 0 : elapsed, { moving: !effects.reducedMotion });
    if (front.active) frontCamera(front.state);
  }
  if (follow && !paused && !front?.active) {
    const dt = Math.min(elapsed, 0.1);
    const fresh = events.slice(camFxEvent);
    camFxEvent = events.length;
    follow.update(skater, dt, lookInput ? mapLook(lookInput.sample(), dt) : null, fresh, { reduced: camFxReduced() });
    if (intro && !intro.done) applyIntro();
  }
  if (intro && !intro.cutOff) updateSightCut();
  if (screenFlash) screenFlash.set(paused || !follow ? 0 : follow.fx.flash);
  // Landmark discovery (#219): the goal line, the banner, the rings and the
  // chimes read the landmark state. While the game is paused nothing moves.
  // The view is made again only when the landmark state changes.
  if (landmarkTracker && landmarkTracker.state !== landmarkViewOf) {
    landmarkViewOf = landmarkTracker.state;
    landmarkViewNow = landmarkTracker.view();
  }
  const landmarkNow = landmarkViewNow;
  // The guide line (#260): the claim line, the pointer to the next spot, and
  // the reach warning of a timed round. No warning in the overtime.
  const phase = roundPhase(goals, { endedFor: roundEndedFor });
  landmarkGuide = landmarkNow ? guideLine(landmarkNow, skater.position, skater.yaw, { claims: landmarkTimed, timeLeft: phase === "play" ? goals.timeLeft : null }) : null;
  // Leave the claim countdown and active trick feedback in charge.
  if (mission && !mission.dismissed && !run.combo.active && !landmarkNow.spots.some(s => s.active || s.attempt)) {
    landmarkGuide = { kind: "mission", text: mission.guide(skater.position, skater.yaw, Boolean(tourHud)) };
  }
  const hint = level.rink ? "Rink · 2× dance points" : landmarkGuide?.text;
  hud.update(run, now, beat.running ? beat.phase() : null, goals, phase === "play" || phase === "none" ? (hint ?? null) : null);
  // The trick HUD (#330): the manual bar follows the skater hip (1 m up).
  {
    const compactHud = isCompact(window.innerWidth, window.innerHeight);
    let anchor = null;
    if (skater.manual) {
      hipProbe.set(skater.position[0], skater.position[1] + 1, skater.position[2]).project(camera);
      if (hipProbe.z < 1) anchor = { x: ((hipProbe.x + 1) / 2) * window.innerWidth, y: ((1 - hipProbe.y) / 2) * window.innerHeight };
    }
    manualBar.update({ manual: skater.manual ?? null, balanceOut: manualOut, anchor, dt: paused ? 0 : Math.min(elapsed, 0.1), nowMs: now, compact: compactHud, labels: barLabels(touch && input.source === "touch" ? "touch" : input.source, input.bindings) });
    document.body.classList.toggle("reduced-motion", Boolean(effects.reducedMotion));
    if (touch) touch.oneButton = Boolean(input.mode?.oneButton);
    if (flickCardView) flickCardView.update({ flicks: touch.flicks, skater, skaterId: skaterEnv.skater, oneButton: Boolean(input.mode?.oneButton), ob: oneButton, buttons: touchButtonsRect() });
    trickList.pollPad(firstPad());
  }
  // The soft round end (#260): the HUD says why the input stops.
  const status = roundStatus(phase, goals, goalDef ?? {});
  if (status !== roundStatusText) {
    roundStatusText = status;
    hud.status(status);
  }
  teach.update({ nowMs: now, camera, source: input.source, bindings: input.bindings, position: skater.position, hidden: paused || Boolean(results?.shown) || phase === "stopping" || Boolean(front?.active) });
  if (landmarkNow) {
    // The banner hides while the fact pop-up shows, while the game is paused
    // (its time stops too), and under the results screen.
    if (tourHud) {
      tourHud.classList.toggle("tour-focus", mission.active);
      const parent = mission.active && landmarkNow.banner?.type === "found" ? tourHud : document.body;
      if (landmarkBanner.element.parentNode !== parent) parent.append(landmarkBanner.element);
    }
    landmarkBanner.update(landmarkNow.banner, { held: Boolean(factPopup?.state.visible) || paused || Boolean(results?.shown) || Boolean(front?.active), accent: () => districtAccent(skater.position[0], skater.position[2], landmarkAnchors) });
    landmarkRings?.update(landmarkNow.spots, { dt: paused ? 0 : Math.min(elapsed, 0.1), timed: landmarkTimed, night: weatherView?.state.night ?? 0 });
    claimTargets?.update(landmarkNow.spots, skaterEnv.grindables, skater.position, { dt: paused ? 0 : Math.min(elapsed, 0.1), timed: landmarkTimed });
    landmarkRim?.update(rimBuildings(landmarkNow), weatherView ? weatherView.info().elevation : null);
  }
  if (paused) chimes.clear();
  else chimes.update();
  // ROUND OVER and the medal start when the input stops; the results card
  // follows after the hold (#260) and waits under the callout.
  if (results && phase === "stopping" && !roundEndCalled) {
    roundEndCalled = true;
    callouts?.end(runResults());
  }
  if (results && phase === "results" && !results.shown) {
    const end = runResults();
    results.show(end, landmarkTracker ? resultsCards(landmarkTracker.view(), storyParts) : []);
    if (!roundEndCalled) callouts?.end(end);
    roundEndCalled = true;
  }
  // Real time, not the 0.1 s step cap of the views: the music does not slow
  // down in a slow frame. Each card finds the beat again (callout-math.js).
  callouts?.update(paused ? 0 : Math.min(elapsed, 1), { held: paused });
  if (minimap) minimap.update(skater);
  if (fullmap) fullmap.update(skater);
  if (factCardsView) factCardsView.update(run.cards.collected, now / 1000);
  if (factPopup) factPopup.update(now);
  // A fixed camera (a screenshot or the lab) gets the shadow box at the place
  // it looks at; the skater can be far away.
  if (geoLights && isoFocus) geoLights.follow(isoFocus.x, isoFocus.z, isoFocus.y);
  else if (geoLights && shadowFocus) geoLights.follow(shadowFocus[0], shadowFocus[2], shadowFocus[1]);
  else if (geoLights && front?.active && frontFocus) geoLights.follow(frontFocus[0], frontFocus[2], frontFocus[1]);
  else if (geoLights) geoLights.follow(skater.position[0], skater.position[2], skater.position[1]);
  if (blob) {
    // With the skater height, as the controller samples: under a bridge the
    // blob stays on the road, not on the deck.
    const g = env.sampleGround(skater.position[0], skater.position[2], skater.position[1]);
    blob.position.set(skater.position[0], (g ? g.height : 0) + 0.02, skater.position[2]);
  }
  if (buildIn && !buildIn.finished) {
    // The clock starts when the load screen goes away.
    if (buildIn.start === null && !loaderUp) buildIn.start = now;
    const t = buildIn.fixed ?? (buildIn.start === null ? 0 : (now - buildIn.start) / 1000);
    levelView.buildIn.set(t);
    buildIn.counter.update(landedCount(levelView.buildIn.lands, t), t);
    if (buildIn.counter.done && levelView.buildIn.done && (!intro || intro.cutOff)) {
      buildIn.finished = true;
      setTimeout(() => buildIn.counter.remove(), 1000);
    }
  }
  levelView.updateRink?.(effects.reducedMotion ? 0 : run.time);
  if (levelView.update) {
    const replacedBuildings = artTrial?.baseBuildingVisible
      ? (artTrial.detailVisible ? trialBuildingIds : selectedTrial.baseBuildingIds)
      : (artTrial?.detailVisible ? selectedTrial.buildingIds : undefined);
    const viewPosition = isoFocus ?? camera.position;
    if (eastsideArtCanLoad) {
      eastsideZone1?.update(viewPosition, prepareTrailArt);
      zone7Art?.update(viewPosition);
      eastsideZone3?.update(skater.position[0], skater.position[2], prepareTrailArt);
      zone2Art?.update(viewPosition);
      zone4Art?.update(viewPosition, quality === "high" ? prepareTrailArt : null);
      zone5Art?.update(viewPosition, prepareTrailArt);
      zone6Art?.update(viewPosition, prepareTrailArt);
    }
    const overlaidBridges = artTrial?.bridgeVisible ?? [
      ...(eastsideZone3?.bridgeVisible ? ZONE3_BRIDGE_IDS : []), ...(zone4Art?.replacedBridges ?? []),
    ];
    const overlaidBuildings = artTrial ? replacedBuildings : [
      ...(zone7Art?.replacedBuildings ?? []), ...(zone5Art?.replacedBuildings ?? []),
      ...(zone6Art?.replacedBuildings ?? []),
    ];
    // A held take passes its own clock, so the tree wind sways 1/fps a frame.
    levelView.update(viewPosition, heldSeconds === null ? undefined : now / 1000, artTrial?.landscapeVisible ?? eastsideZone1?.landscapeVisible, overlaidBridges, overlaidBuildings);
  }
  if (sky) sky.update(camera, now / 1000);
  if (weatherView) weatherView.update(elapsed, camera);
  // The pbr light pass (#160): grade, fog tint, env map, rim. After the weather.
  if (pbrLook) pbrLook.update(camera.position, weatherView?.state ?? null, elapsed);
  if (rain) rain.update(camera, now / 1000, weatherView?.state, renderer.domElement.height);
  if (streetSigns) streetSigns.update(isoFocus ?? camera.position);
  if (meshyProps) meshyProps.update(camera.position);
  // Starts the landmark template loads in range of the camera (#431).
  if (landmarks) landmarks.update(camera.position);
  phoneResidency?.update(camera.position);
  perf.end("views");
  // The view test for the people and NPC skater syncs (#189), from the
  // camera of this frame.
  viewCull.update(camera);
  // The box view test of the ground meshes (#490). ?groundcull=0 leaves it out.
  if (groundCullOn) groundCull.update(viewCull);
  perf.begin("crowdView");
  trailModels?.update(crowd, camera.position, paused ? 0 : Math.min(elapsed, 0.1), viewCull);
  if (npcView) npcView.sync(crowd, camera.position, trailModels?.drawn);
  perf.end("crowdView");
  perf.begin("walkersView");
  if (pedModels) pedModels.update(peds, camera.position, paused ? 0 : Math.min(elapsed, 0.1), viewCull);
  if (pedsView) pedsView.sync(peds, pedModels?.figureSkip);
  perf.end("walkersView");
  perf.begin("trafficView");
  if (carView) carView.update(camera.position, traffic?.cars, { lit: weatherView?.state.windowLit ?? 0, time: now / 1000 });
  perf.end("trafficView");
  perf.begin("npcSkatersView");
  if (npcSkatersView && npcSkatersView.loaded + npcSkatersView.failed === npcSkaters.npcs.length) {
    if (npcWarmForPost !== Boolean(post)) {
      npcWarmForPost = Boolean(post);
      npcSkatersView.warm(renderer, camera, scene, post?.sceneTarget).catch(() => {});
    }
    npcSkatersView.warmTexture(renderer);
  }
  if (npcSkatersView) npcSkatersView.sync(npcSkaters, photo.isOpen ? 0 : Math.min(elapsed, 0.1), beatTime(), camera.position, viewCull);
  perf.end("npcSkatersView");
  effects.update(Math.min(elapsed, 0.1), { skater, active: !paused });
  perf.begin("render");
  draw();
  perf.end("render");
  perf.frame();
  frames += 1;
  if (frames === 1) {
    performance.mark("atl:first-frame");
    firstFrameDone();
  }
  // The load screen hides after the first frame, or when the front screen
  // has the skater model (frontWait).
  if (loaderUp && !frontHold) {
    loaderUp = false;
    loader.hide();
  }
  if (captureClock && captureClock.pending === 0 && captureWaiters.length) {
    const done = captureWaiters;
    captureWaiters = [];
    for (const resolve of done) resolve(captureClock.frames);
  }
  if (recorder.active && frames % recorder.every === 0) {
    recorder.samples.push({ frame: frames, tick: ticks, ...projectSkater(), wallHit: follow ? follow.lastHit : null, canopyHit: follow ? follow.lastCanopyHit : null, camera: [camera.position.x, camera.position.y, camera.position.z], skater: [...skater.position] });
  }
  requestAnimationFrame(frame);
}

// ?buildinhold=<seconds> holds the build-in clock from the first frame (a
// test that must not depend on the load speed); __atl.holdBuildIn(null) lets it run.
const buildInHold = params.has("buildinhold") && Number.isFinite(Number(params.get("buildinhold"))) ? Number(params.get("buildinhold")) : null;
const buildIn = levelView.buildIn
  ? { start: null, finished: false, fixed: buildInHold, counter: createBuildInCounter({ name: shortLevelName(level.title ?? level.name), total: levelView.buildIn.total }) }
  : null;

// The opening camera of the build-in (src/render/intro-camera.js): it flies
// down from high over the city to the follow camera in one smooth move. The
// props on its line to the skater dissolve (src/render/sight-cut.js). It
// reads the build-in clock. The intro and the title screen (#301) have
// their own camera, so it runs only when the page starts in the game. With
// reduced motion there is no flight.
const intro = buildIn && view === "follow" && frontPlan.start === "play" && !effects.reducedMotion ? { done: false, doneAt: null, skipAt: null, cutOff: false, start: null, followQ: new THREE.Quaternion() } : null;
function applyIntro() {
  const t = levelView.buildIn.time.value;
  // Reduced motion turned on during the flight: the follow camera at once.
  const w = effects.reducedMotion ? 1 : introWeight(t, intro.skipAt);
  if (w >= 1) {
    intro.done = true;
    intro.doneAt = t;
    return;
  }
  const followPos = camera.position.toArray();
  intro.followQ.copy(camera.quaternion);
  if (!intro.start) intro.start = introStart(skater.position, followPos);
  const pose = introAt(intro.start, followPos, skater.position, w);
  camera.position.fromArray(pose.position);
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  if (pose.settle > 0) camera.quaternion.slerp(intro.followQ, pose.settle);
}
function updateSightCut() {
  const cut = levelView.sightCut;
  const strength = effects.reducedMotion ? 0 : introCutStrength(levelView.buildIn.time.value, intro.doneAt);
  if (cut) {
    cut.uCutStrength.value = strength;
    cut.uCutTarget.value = [skater.position[0], skater.position[1] + 1, skater.position[2]];
  }
  if (strength <= 0) intro.cutOff = true;
}
if (intro) {
  // A key, a click, or a touch makes the camera fly down fast.
  const skip = () => {
    if (intro.skipAt === null && !intro.done) intro.skipAt = levelView.buildIn.time.value;
  };
  for (const type of ["keydown", "pointerdown", "touchstart"]) window.addEventListener(type, skip, { once: true, passive: true });
}

requestAnimationFrame(frame);

// Read by the Playwright tests.
window.__atl = {
  // The trick HUD (#330) and the PERFECT hit stop (#338).
  trickHud: {
    get manualBar() {
      return manualBar.state;
    },
    get flickCard() {
      return flickCardView ? flickCardView.state : null;
    },
    trickList: {
      get isOpen() {
        return trickList.isOpen;
      },
      get skater() {
        return trickList.skater;
      },
      open: () => trickList.open(),
      close: () => trickList.close(),
      pollPad: (pad) => trickList.pollPad(pad),
    },
  },
  hitStop: {
    get left() {
      return hitStopLeft;
    },
    get count() {
      return hitStops;
    },
    get ms() {
      return hitStopK.perfectHitStopMs;
    },
  },
  // The intro and the title screen (#301): the phase ("intro", "title" or
  // "play"), the plan, press() (the same as a key), and restart() (the
  // first frame of the intro or the title screen again).
  front: {
    get phase() {
      return front ? front.phase : "play";
    },
    get state() {
      return front ? front.state : { phase: "play" };
    },
    plan: frontPlan,
    // True while the front screen waits for the skater model.
    get held() {
      return frontWaiting;
    },
    press: () => (front ? front.press() : "play"),
    restart: () => (front ? front.restart() : "play"),
  },
  // The text callouts (#305), or null with ?callouts=0. state: what shows now.
  callouts: callouts
    ? {
        get state() {
          return callouts.state;
        },
        start: () => callouts.start(),
        claim: (points) => callouts.claim(points),
        combo: (points, links, multiplier) => callouts.combo(points, { links: { length: links }, multiplier }),
        end: (results) => callouts.end(results),
        // Stops the callout clock when the card `text` holds still (null: run again).
        stopOn: (text) => callouts.stopOn(text),
        // Steps of at most `s` seconds (null: real time), for a slow test browser.
        maxStep: (s) => callouts.setMaxStep(s),
      }
    : null,
  // The late downloads (#190): the plan, and when each group started and
  // finished, in ms from the navigation.
  get lateLoads() {
    return lateLoads.info();
  },
  // The far tree impostors (tree-impostors.js): atlas bytes, bake time, kinds.
  get trees() {
    return geo && levelView.treeCost ? { ...levelView.treeCost } : null;
  },
  shell: "skate-atl",
  ready: true,
  // The build-in: null when it is off.
  get buildIn() {
    if (!buildIn) return null;
    const t = levelView.buildIn.time.value;
    return { total: levelView.buildIn.total, landed: landedCount(levelView.buildIn.lands, t), seconds: t, end: levelView.buildIn.end, meshes: levelView.buildIn.meshes, finished: buildIn.finished, intro: intro ? { weight: introWeight(t, intro.skipAt), done: intro.done, skipped: intro.skipAt !== null, cut: levelView.sightCut ? levelView.sightCut.uCutStrength.value : null } : null };
  },
  // Holds the build-in clock at `seconds` (a test or a screenshot); null lets it run.
  holdBuildIn(seconds) {
    if (buildIn) buildIn.fixed = seconds;
  },
  quality,
  look,
  // The lab building (?lab=building), for the lab spec and the judge.
  lab: labBuilding ? { id: labBuilding.id, name: labBuilding.name ?? null, height: labBuilding.height } : null,
  // Tune the light from the console or a test, for example
  // __atl.tuneLook({ toneMapping: "Neutral", exposure: 1.2, sun: 3 }).
  tuneLook(t = {}) {
    if (t.toneMapping) renderer.toneMapping = THREE[`${t.toneMapping}ToneMapping`];
    if (t.exposure !== undefined) renderer.toneMappingExposure = t.exposure;
    if (t.environment !== undefined) scene.environmentIntensity = t.environment;
    if (geoLights && t.sun !== undefined) geoLights.sun.intensity = t.sun;
    if (geoLights && t.hemisphere !== undefined) geoLights.group.children.find((c) => c.isHemisphereLight).intensity = t.hemisphere;
    return { toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure, environment: scene.environmentIntensity, sun: geoLights?.sun.intensity };
  },
  gpu: gpuName,
  // The post chain, to tune the effects from the console.
  get post() {
    return post;
  },
  // Debug handles for the sky dome and the scene (weather tuning).
  get scene() {
    return scene;
  },
  get sky() {
    return sky;
  },
  // The render settings now, after any governor step.
  get render() {
    return { quality, look, lite: pbrLite, pixelRatio: renderer.getPixelRatio(), post: post ? post.kind : null, rung: governor ? governor.rung : null, ladder: governor ? governor.ladder : null, lastMedianMs: governor ? governor.last : null, lookDown: lookDownDone };
  },
  // Pbr lite (#246): the pbr look on the phone tier, and what it cuts.
  pbrLite: pbrLite ? { ...PBR_LITE } : null,
  // The frame-time readout (?fps=1), or null.
  get frameReadout() {
    return frameReadout ? readoutStats(frameReadout) : null;
  },
  ...(import.meta.env.DEV ? {
    // Draw the held frame twice without advancing the rider or crowd.
    redrawTriangles(enabled) {
      if (!captureClock) throw Error("Hold the capture clock before comparing triangles");
      draw(enabled && phoneDraw?.info.trimming);
      return phoneDraw?.info.crowd ?? null;
    },
  } : {}),
  get leanPhone() { return surfaceIndex ? { triangles: surfaceIndex.count } : null; },
  get phoneDraw() { return phoneDraw?.info ?? null; },
  get residency() { return phoneResidency?.info ?? null; },
  // An estimate of the GPU memory of the scene's textures (src/perf/texture-memory.js).
  get textureMemory() {
    return sceneTextureMemory(scene, [], renderer);
  },
  // The day/season weather (src/render/weather-view.js): the kind, the
  // clock, the sun elevation, and the window/wet/rain factors. Null on the
  // greybox level or with ?weather=0.
  get weather() {
    return weatherView ? weatherView.info() : null;
  },
  // The settings menu (#94): open, close, the menu choice, the keys that
  // wait for a reload, and what this page runs.
  settings: {
    get isOpen() {
      return settingsMenu.isOpen;
    },
    get choice() {
      return settingsMenu.state;
    },
    get pending() {
      return settingsMenu.pending;
    },
    running: runningSettings,
    autoQuality,
    open: () => settingsMenu.open(),
    close: () => settingsMenu.close(),
    get whatsNew() {
      return settingsMenu.whatsNew;
    },
  },
  // Capture mode (src/ui/capture.js). hold(fps): each frame waits for
  // step(n) and advances the game by 1/fps s; step(n) resolves after n
  // frames are drawn; release() goes back to real time.
  capture: {
    on: captureMode,
    get held() {
      return captureClock ? { fps: captureClock.fps, frames: captureClock.frames, pending: captureClock.pending } : null;
    },
    hold(fps = 30) {
      const next = createCaptureClock(fps, performance.now());
      // A new hold drops the frames of the old one: their waiters get null.
      for (const resolve of captureWaiters.splice(0)) resolve(null);
      captureClock = next;
      return { fps: captureClock.fps };
    },
    step(n = 1) {
      if (!captureClock) return Promise.reject(new Error("capture.step needs capture.hold() first"));
      try {
        captureClock = requestFrames(captureClock, n);
      } catch (err) {
        return Promise.reject(err);
      }
      if (captureClock.pending === 0) return Promise.resolve(captureClock.frames);
      return new Promise((resolve) => captureWaiters.push(resolve));
    },
    release() {
      captureClock = null;
      last = performance.now();
      for (const resolve of captureWaiters.splice(0)) resolve(null);
    },
  },
  // Photo mode (#90): open, close, toggle, set({ center, strength }), save().
  photo: {
    get isOpen() {
      return photo.isOpen;
    },
    get state() {
      return photo.state;
    },
    // The blur pass state, or null on the low tier (no blur).
    get blur() {
      return tiltShift ? { enabled: tiltShift.enabled, ...tiltShift.params } : null;
    },
    open: () => photo.open(),
    close: () => photo.close(),
    toggle: () => photo.toggle(),
    set: (params) => photo.set(params),
    save: () => photo.save()
  },
  level: {
    rink: levelView.rink ?? null,
    name: level.name,
    format: level.format ?? "greybox",
    objectCount: level.objects.length,
    // Every id that has colliders: the level objects, and for a geodata
    // level, the merged meshes.
    ids: [...level.objects.map((o) => o.id), ...(geoMeshes ? geoMeshes.filter((m) => m.material !== "mural").map((m) => `${m.material}-${m.tile}`) : [])],
    stats: level.stats ?? null,
    bounds: level.bounds,
    spawn,
    // The terrain height at (x, z), with no buildings or bridges.
    terrainHeight: (x, z) => terrainY(x, z),
    // The edge fence (#229): its rectangle and its panel count, or null.
    fence: env.fence ? { ...env.fence, panels: edgeFence ? edgeFence.panels : 0 } : null,
    get meshCount() {
      return geo ? levelView.meshCount : level.objects.length;
    },
    get props() {
      return geo ? { ...levelView.props } : null;
    },
    // The street props near (x, z), within r m (#286): kind, place, scale, species.
    propsNear(x, z, r) {
      return env.props.filter((p) => !p.roof && Math.hypot(p.x - x, p.z - z) <= r).map((p) => ({ kind: p.kind, x: p.x, y: p.y, z: p.z, scale: p.scale ?? 1, species: p.species ?? null }));
    },
    // The timed LOD fade of the props (#279): { fading, copiesUsed, ... }.
    get propFade() {
      const info = geo ? levelView.byId.get("props")?.userData.lodFade : null;
      return info ? { ...info } : null;
    },
    signs: streetSigns ? { count: streetSigns.count, names: streetSigns.names } : null,
    kit: geo ? levelView.kit : null,
    get terrainLod() {
      return geo && levelView.terrainLod ? { ...levelView.terrainLod } : null;
    },
    get facadeDepth() {
      return geo && levelView.facadeDepth ? { ...levelView.facadeDepth } : null;
    },
    // The Blender facade kit of the pbr look (?kitglb=0 leaves it out).
    get facadeGlb() {
      return geo && levelView.facadeGlb ? { ...levelView.facadeGlb } : null;
    },
    get landmarks() {
      return landmarks ? { ...landmarks.info, glb: landmarkModels ? { ...landmarkModels.info } : null, loaded: landmarksLoaded(), failed: landmarksFailed() } : null;
    },
    // The ground meshes with a box view test (#490), and how many it hides now.
    get groundCull() {
      return { on: groundCullOn, ...groundCull.info };
    },
    // Turns the box view test on or off, for a matched draw count.
    setGroundCull(on) {
      groundCullOn = Boolean(on);
      if (!groundCullOn) groundCull.reset();
    },
    get zone1() {
      return eastsideZone1?.status ?? null;
    },
    get zone2() {
      return zone2Art?.status ?? null;
    },
    get zone3() {
      return eastsideZone3?.status ?? null;
    },
    get zone4() {
      return zone4Art?.status ?? null;
    },
    get zone5() {
      return zone5Art?.status ?? null;
    },
    get zone6() {
      return zone6Art?.status ?? null;
    },
    get zone7() {
      return zone7Art?.status ?? null;
    },
    // The skatepark (#222): the pad, the placements and the model stats.
    get skatepark() {
      const sp = level.skatepark;
      return sp ? { id: sp.id, name: sp.name, center: sp.center, yaw: sp.yaw, size: sp.size, top: sp.top, placements: sp.placements.map((p) => ({ id: p.id, name: p.name, position: p.position, yaw: p.yaw })), view: skateparkView ? { ...skateparkView.stats } : null } : null;
    },
    // The ground under (x, z), from the pure sampler. With `y`, a bridge
    // high over y is left out (the skater is under it).
    sample: (x, z, y) => env.sampleGround(x, z, y),
    // The skate objects on mapped features (#14) and the model stats.
    get skateObjects() {
      const so = level.skateObjects;
      return so ? { placements: so.placements.map((p) => ({ id: p.id, name: p.name, rule: p.rule, kind: p.kind, source: p.source, position: p.position, yaw: p.yaw })), view: skateObjectsView ? { ...skateObjectsView.stats } : null } : null;
    },
    // The grindables by kind (#136: the OSM benches and the curbs are ledges).
    grindables: skaterEnv.grindables.reduce((acc, g) => ({ ...acc, [g.id.split(":").slice(0, 2).join(":")]: (acc[g.id.split(":").slice(0, 2).join(":")] ?? 0) + 1 }), {}),
  },
  physics: {
    colliderCount: physics.colliderCount,
    // The colliders in the Rapier world now (#475). colliderCount is the count
    // at the start; a test reads this one to see a change.
    get liveColliderCount() {
      return physics.world.colliders.len();
    },
    collidersById: Object.fromEntries([...physics.colliders].map(([id, list]) => [id, list.length])),
  },
  debug: {
    get visible() {
      return debug.visible;
    },
    set visible(v) {
      debug.visible = v;
    },
    get vertexCount() {
      return debug.vertexCount;
    },
  },
  get skater() {
    return skater;
  },
  // The story card view of the results screen (#220).
  storyView: storyView
    ? {
        get state() {
          return storyView.state;
        },
        close: () => storyView.close(),
      }
    : null,
  // The landmark test hook (#217): the spot states, and find / claim / reset.
  // In the dev server or a debug build (`vite build --mode debug`) only; a
  // release build has no way to set a spot.
  landmarks: landmarkTracker ? landmarkTestHook(landmarkTracker, { dev: import.meta.env.DEV || import.meta.env.MODE === "debug" }) : null,
  // The minimap (#86), or null on the greybox and with ?minimap=0.
  minimap: minimap
    ? {
        get state() {
          return { ...minimap.state };
        },
        get icons() {
          return minimap.icons;
        },
        iconsOnScreen: () => minimap.iconsOnScreen(),
        setMode: minimap.setMode,
        setHidden: minimap.setHidden,
      }
    : null,
  // The isometric bake (view=iso), or null.
  iso: iso
    ? {
        grid: iso.grid,
        shot: (col, row) => iso.shot(col, row),
      }
    : null,
  // The full map, or null on the greybox and with ?fullmap=0.
  fullmap: fullmap
    ? {
        get isOpen() {
          return fullmap.isOpen;
        },
        get state() {
          return { ...fullmap.state };
        },
        open: () => fullmap.open(),
        close: () => fullmap.close(),
        setView: (v) => fullmap.setView(v),
        setLayer: (l) => fullmap.setLayer(l),
        select: (icon, target) => fullmap.select(icon, target),
        travel: () => fullmap.travel(),
        setTab: (tab) => fullmap.setTab(tab),
        openSpot: (id) => fullmap.openSpot(id),
        closeCard: () => fullmap.closeCard(),
        iconsOnScreen: () => fullmap.iconsOnScreen(),
      }
    : null,
  // The crowd (M1-09), or null on the greybox and with ?npcs=0.
  npcs: crowd
    ? {
        get count() {
          return crowd.npcs.length;
        },
        get onTrail() {
          return crowd.npcs.filter((n) => crowd.lines[n.line].kind === "trail").length;
        },
        get bumps() {
          return crowd.bumps;
        },
        get minGap() {
          return minGap(crowd.npcs);
        },
        get drawCalls() {
          return npcView.drawCalls;
        },
        get drawn() {
          return npcView.drawn;
        },
        get list() {
          return crowd.npcs.map((n) => ({ id: n.id, type: n.type, kind: crowd.lines[n.line].kind, x: n.x, y: n.y, z: n.z, lean: n.lean }));
        },
        // The NPCs on screen: in front of the camera, inside the view, and
        // nearer than the fog end.
        inView() {
          const v = new THREE.Vector3();
          return crowd.npcs.filter((n) => {
            v.set(n.x, n.y + 1, n.z);
            if (v.distanceTo(camera.position) > camera.far * 0.9) return false;
            v.project(camera);
            return v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
          }).map((n) => n.id);
        },
      }
    : null,
  // The Meshy people and props (ped-models.js, people-props-view.js), or null.
  pedModels: pedModels ? pedModels.stats : null,
  meshyProps: meshyProps ? meshyProps.stats : null,
  // The walkers (src/sim/peds.js), or null on the greybox and with ?peds=0.
  peds: pedsView
    ? {
        get count() {
          return peds.peds.filter((p) => p.live).length;
        },
        get minGap() {
          return pedMinGap(peds);
        },
        drawCalls: pedsView.drawCalls,
        get triangles() {
          return pedsView.triangles;
        },
        get list() {
          return peds.peds.filter((p) => p.live).map((p) => ({ id: p.id, kind: peds.routes[p.route].kind, x: p.x, y: p.y, z: p.z, speed: p.speed, phase: p.phase, pose: p.pose, role: p.role, goal: p.goal?.kind ?? null, leg: p.leg, fx: p.fx, fz: p.fz }));
        },
        // What the walkers do (#133): counts by activity, the cheers so far,
        // and the places (bench seats, bus stop and shop door slots).
        get activities() {
          return pedActivities(peds);
        },
        get cheers() {
          return peds.cheers;
        },
        // A banked combo of `points` for the walker cheer, as if Nia banked it.
        cheer(points) {
          pedCheer = points;
        },
        get places() {
          return peds.places.list.map((p) => ({ id: p.id, kind: p.kind, x: p.x, z: p.z, user: p.user }));
        },
      }
    : null,
  // Every person on screen (the crowd, the walkers, the GLB people), for
  // the variety check: { src, id, key, d }. `key` names the look; two
  // people with the same key look the same.
  people: {
    inView() {
      const v = new THREE.Vector3();
      const out = [];
      const seen = (x, y, z) => {
        v.set(x, y + 1, z);
        const d = v.distanceTo(camera.position);
        if (d > camera.far * 0.9) return -1;
        v.project(camera);
        return v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 ? d : -1;
      };
      if (crowd) for (const n of crowd.npcs) {
        const d = seen(n.x, n.y, n.z);
        if (d >= 0 && d < NPC_DRAW_DISTANCE) out.push({ src: "crowd", id: n.id, d, key: npcView.lookKey(n) });
      }
      if (peds) for (const w of peds.peds) {
        if (!w.live) continue;
        const d = seen(w.x, w.y, w.z);
        if (d < 0) continue;
        const glb = pedModels?.figureSkip.has(w.id) ? pedModels.kindOf(w.id) : null;
        out.push({ src: glb ? "glb" : "ped", id: w.id, d, key: glb ?? pedsView.lookKey(w.look), height: glb ? null : pedsView.heightOf(w.look) });
      }
      return out.sort((a, b) => a.d - b.d);
    },
  },
  // The cars (#132), or null on the greybox and with ?cars=0.
  cars: carView
    ? {
        parked: parked.length,
        get moving() {
          return traffic ? traffic.cars.length : 0;
        },
        get lanes() {
          return traffic ? traffic.lanes.length : 0;
        },
        get drawCalls() {
          return carView.drawCalls;
        },
        // The draw calls of the lamp layer (lamp quads and headlight pools,
        // 0 to 2) and of the GLB cars: drawCalls minus both is the kit body.
        get lampCalls() {
          return carView.lamps ? carView.lamps.drawCalls : 0;
        },
        get modelCalls() {
          return carView.models ? carView.models.drawCalls : 0;
        },
        get drawn() {
          return carView.info.drawn;
        },
        // The near cars drawn as rigged GLBs (pbr look), and the load error.
        get models() {
          return carView.models ? { kinds: carView.models.drawCalls, drawn: carView.info.models } : { error: carView.info.modelError ?? null };
        },
        get lod0() {
          return carView.info.lod0;
        },
        get triangles() {
          return carView.info.triangles;
        },
        // The timed LOD fade of the cars (#279).
        get fade() {
          return { ...carView.fade };
        },
        // The smallest distance from a car body to the skater in the last
        // step (m), and the count of yields to the skater.
        get minSkaterGap() {
          return traffic ? traffic.minSkaterGap : Infinity;
        },
        // The smallest gap since the last reset (m).
        get closest() {
          return traffic ? traffic.closest : Infinity;
        },
        get yields() {
          return traffic ? traffic.yields : 0;
        },
        get list() {
          return traffic ? traffic.cars.map((c) => ({ id: c.id, kind: c.kind, lane: c.lane, x: c.x, y: c.y, z: c.z, yaw: c.yaw, speed: c.speed, yielding: c.yielding, crossing: c.crossing, brake: c.brake, signal: c.signal })) : [];
        },
        // Yields at crosswalks, and the lamps drawn ({ lamps, beams, lit }).
        get crossingYields() {
          return traffic ? traffic.crossingYields : 0;
        },
        get lamps() {
          return carView.lamps ? { ...carView.lamps.info } : null;
        },
        parkedList: parked.map((c) => ({ kind: c.kind, x: c.x, y: c.y, z: c.z, yaw: c.yaw })),
        // The ground sample at (x, z) with the cars, for the tests.
        sample: (x, z, y) => env.sampleGround(x, z, y),
      }
    : null,
  // The NPC skaters (#134), or null with ?skaters=0 and on the greybox.
  skaters: npcSkaters
    ? {
        get count() {
          return npcSkaters.npcs.length;
        },
        get loaded() {
          return npcSkatersView.loaded;
        },
        get failed() {
          return npcSkatersView.failed;
        },
        // True when each NPC skater model has loaded or failed. The perf
        // scripts wait for this, so the NPCs do not change a sample.
        get settled() {
          return npcSkatersView.loaded + npcSkatersView.failed === npcSkaters.npcs.length;
        },
        get drawn() {
          return npcSkatersView.drawn;
        },
        get drawCalls() {
          return npcSkatersView.drawCalls;
        },
        // #280: the drawn NPCs on the LOD1 model, and the skinned vertices of the drawn NPCs.
        get lod1Drawn() {
          return npcSkatersView.lod1Drawn;
        },
        get skinnedVertices() {
          return npcSkatersView.skinnedVertices;
        },
        draw: npcDraw,
        get list() {
          return npcSkaters.npcs.map((n) => ({ id: n.id, model: n.spec.model, outfit: n.spec.outfit, position: [...n.skater.position], state: n.skater.state, speed: n.skater.speed, style: n.skater.style ? n.skater.style.name : null, groundId: n.skater.groundId, clip: npcSkatersView.clipOf(n.id), visible: npcSkatersView.visible(n.id), lod: npcSkatersView.lodOf(n.id), stats: { ...n.stats } }));
        },
      }
    : null,
  get events() {
    return events;
  },
  // Fact cards (M1-07). `collected` is the count in this run (the same as
  // run.cards.count), for the goal list (#15) and the tests.
  facts: {
    mode: facts.mode,
    get collected() {
      return run.cards.count;
    },
    get total() {
      return run.cards.total;
    },
    get cards() {
      return facts.cards.map((c) => ({ id: c.id, text: c.text, dataset: c.dataset, sourceUrl: c.sourceUrl, origin: c.origin, position: [...c.position], collected: run.cards.collected.includes(c.id) }));
    },
    get popup() {
      return factPopup ? factPopup.state : null;
    },
    get visibleCards() {
      return factCardsView ? factCardsView.visibleCount : 0;
    },
  },
  get combo() {
    return run.combo;
  },
  // Goals and the run timer (M1-05), or null with ?run=free.
  goals: goalDef
    ? {
        def: goalDef,
        get state() {
          return goals;
        },
        // The run JSON, and the results computed from it.
        get json() {
          return goalsJson(goals, goalDef);
        },
        get results() {
          return runResults();
        },
        get shown() {
          return results.shown;
        },
        // The ids of the landmark row (#220).
        get spots() {
          return results.spots;
        },
        // The soft round end (#260): "play", "overtime", "stopping" or "results".
        get phase() {
          return roundPhase(goals, { endedFor: roundEndedFor });
        },
        collectCard: collectFactCard,
        // Sets the time left (for tests): setTimeLeft(0) ends the run when
        // no combo is open.
        setTimeLeft(seconds) {
          goals = { ...goals, time: Math.max(0, goalDef.time - seconds) };
        },
        replay: replayRun,
      }
    : null,
  beat,
  // What #219 draws and plays, read only: the rings, the banner, the HUD
  // goal line and the chimes. ringCost() draws 1 frame with no ring and 1
  // with the rings and counts only the ring meshes in each (GDD P-1).
  landmarkFx: landmarkTracker
    ? {
        get rings() {
          return landmarkRings ? { ...landmarkRings.info, list: landmarkRings.rings } : null;
        },
        get banner() {
          return landmarkBanner.state;
        },
        // The claim effects (#221): the claims and particles so far, the
        // shapes of the last claim, and the policy rows. claimEffect(age)
        // spawns the effect at the skater's feet now and ages it `age` s
        // (for a screenshot; hold it with __atl.effects.hold(true)).
        get claimFx() {
          return { ...claimFxInfo, last: [...claimFxInfo.last], policy: { claim: effects.policy.claim ?? null, petals: effects.policy.petals ?? null } };
        },
        claimEffect(age = 0) {
          const n = spawnClaimFx(skater.position, 1);
          if (age > 0) effects.advance(age);
          return n;
        },
        // The golden-hour rim (#221): { visible, alpha, buildings, draws, vertices } or null.
        get rim() {
          return landmarkRim ? landmarkRim.info : null;
        },
        // The grind claim target (#264): { shown, active, gain, length, points, feature, visible }.
        get target() {
          return claimTargets ? claimTargets.info : null;
        },
        get goalLine() {
          return hud.elements.goal.hidden ? null : hud.elements.goal.textContent;
        },
        get chimes() {
          return chimes.info;
        },
        timed: landmarkTimed,
        // The run mode (#260): "timed", "tour" or "free".
        mode: runRules.mode,
        // The guide line: { id, kind, text, warn } or null.
        get guide() {
          return landmarkGuide;
        },
        get saved() {
          return landmarkTracker.saved;
        },
        // Count actual calls during each band or cone mesh render (#768).
        // Full-frame totals include changing scenery and shadow passes.
        drawRings(hidden, { cones = true } = {}) {
          if (!landmarkRings) return null;
          const meshes = [...landmarkRings.group.children];
          const hooks = meshes.map(({ onBeforeRender, onAfterRender }) => ({ onBeforeRender, onAfterRender }));
          let calls = 0;
          meshes.forEach((mesh, i) => {
            let before;
            mesh.onBeforeRender = (...args) => {
              hooks[i].onBeforeRender.apply(mesh, args);
              before = renderer.info.render.calls;
            };
            mesh.onAfterRender = (...args) => {
              calls += renderer.info.render.calls - before;
              hooks[i].onAfterRender.apply(mesh, args);
            };
          });
          try {
            landmarkRings.setHidden(hidden, { cones });
            draw();
            return calls;
          } finally {
            meshes.forEach((mesh, i) => Object.assign(mesh, hooks[i]));
            landmarkRings.setHidden(false);
          }
        },
        // Draws 1 frame now with the grind target (#264) hidden or shown.
        drawTarget(hidden) {
          if (!claimTargets) return null;
          claimTargets.setHidden(hidden);
          draw();
          claimTargets.setHidden(false);
          return renderer.info.render.calls;
        },
        ringCost() {
          if (!landmarkRings) return null;
          const without = this.drawRings(true);
          return { without, with: this.drawRings(false), rings: landmarkRings.info.rings };
        },
      }
    : null,
  teach: teach.hook,
  input: {
    get source() {
      return input.source;
    },
    get gamepadId() {
      return input.gamepadId;
    },
    get bindings() {
      return input.bindings;
    },
    // The last input frame with the trick direction fields (#341).
    get frame() {
      return input.frame;
    },
    // The trick modes and the Controls screen (#328).
    get mode() {
      return input.mode;
    },
    // The trick switch of the sim (skaterEnv.tricks) and the one-button state.
    get tricks() {
      return skaterEnv.tricks;
    },
    get oneButton() {
      return oneButton;
    },
    get controls() {
      return { open: remapScreen.isOpen, state: remapScreen.state };
    },
    openControls: () => remapScreen.open(),
    // The input frame log for the tests: log(true) starts it.
    log: (on) => input.log(on),
    get frames() {
      return input.frames;
    },
    get touch() {
      return Boolean(touch);
    },
  },
  get renderPaused() {
    return renderPaused;
  },
  set renderPaused(v) {
    renderPaused = Boolean(v);
    last = performance.now();
  },
  skaterModel: {
    get name() {
      return skaterModel.name;
    },
    // True when the 1024 px phone variant loaded.
    small: smallSkater,
    get loaded() {
      return skaterModel.loaded;
    },
    get error() {
      return skaterModel.error;
    },
    // The skater that loads for a switch, or null; the count of switches.
    get pending() {
      return skaterSwitch.pending;
    },
    get swaps() {
      return skaterModel.swaps;
    },
    // The skate constants that run now (they follow the skater).
    get skate() {
      return skaterEnv.skate;
    },
    get clip() {
      return skaterView.clip;
    },
    get weights() {
      return skaterView.weights;
    },
    // The carve lean (rad) and the foot IK state { on, weight, ms } (#107).
    get lean() {
      return skaterView.lean;
    },
    get footIk() {
      return skaterView.footIk;
    },
    // The face decal state: { eyes, mouth }.
    get face() {
      return skaterView.face;
    },
    // Holds the face in one state: holdFace("closed", "smile"). holdFace()
    // gives the face back to the animation.
    holdFace(eyes, mouth) {
      skaterView.holdFace(eyes ? { eyes, mouth } : null);
    },
    // Stops the clips (true) or plays them again (false).
    freezePose(frozen) {
      skaterView.freezePose(frozen);
    },
    // The shader program key of the skater material ("skater-face",
    // "skater-toon-rim", or both): the head material when the skater has
    // face decals.
    get materialKey() {
      const m = skaterView.model;
      return m ? (m.face?.meshes[0] ?? m.skinnedMesh).material.customProgramCacheKey() : null;
    },
    // The model yaw offset: PI when the skater rides backward.
    get facing() {
      return skaterView.facing;
    },
    // The clip film (#451, scripts/skater-clip-frames.mjs --views game):
    // draws 1 frame now with the skater in clip `name` at time `t` (s),
    // with the game camera, light and look. Pause the render first
    // (renderPaused = true): the next view sync gives the pose back to the
    // view. The foot IK and the secondary motion layer do not run here.
    filmClip(name, t) {
      const m = skaterView.model;
      if (!m) return null;
      const clip = m.animations.find((c) => c.name === name);
      if (!clip) throw new Error(`Unknown clip: ${name}`);
      if (!filmMixer || filmMixer.getRoot() !== m.root) filmMixer = new THREE.AnimationMixer(m.root);
      filmMixer.stopAllAction();
      const action = filmMixer.clipAction(clip);
      action.reset().play();
      action.time = t;
      filmMixer.update(0);
      m.root.updateMatrixWorld(true);
      draw();
      return { name, duration: clip.duration };
    },
    // The skinned mesh vertices in world space, each `step`-th one (#286).
    bodyPoints(step = 1) {
      const m = skaterView.model;
      if (!m) return null;
      m.root.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      const out = [];
      for (const mesh of m.skinnedMeshes) {
        const n = mesh.geometry.attributes.position.count;
        for (let i = 0; i < n; i += step) {
          mesh.getVertexPosition(i, v);
          v.applyMatrix4(mesh.matrixWorld);
          out.push([v.x, v.y, v.z]);
        }
      }
      return out;
    },
    // The skater mask from a camera in front of it (for the T-pose check).
    silhouette() {
      const m = skaterView.model;
      return m ? Array.from(silhouette(skaterView.group, m.skinnedMeshes)) : null;
    },
    // The model height (m) in the bind pose, from the wheels to the top of
    // the head: the dossier height plus the skate (src/sim/skate/body.js).
    restHeight() {
      const m = skaterView.model;
      if (!m) return null;
      m.skinnedMesh.skeleton.pose();
      m.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(m.root, true);
      skaterView.sync(skater, 0);
      return box.max.y - box.min.y;
    },
    // The skate constants of this skater's body.
    get skate() {
      const k = skaterEnv.skate;
      return { maxSpeed: k.maxSpeed, pushAccel: k.pushAccel, coastDrag: k.coastDrag, carveRate: k.carveRate, brakeDecel: k.brakeDecel, jumpSpeed: k.jumpSpeed, bodyRadius: k.bodyRadius };
    },
    // The same mask with the skeleton in the bind pose (the T-pose).
    tposeSilhouette() {
      const m = skaterView.model;
      if (!m) return null;
      m.skinnedMesh.skeleton.pose();
      const mask = Array.from(silhouette(skaterView.group, m.skinnedMeshes));
      skaterView.sync(skater, 0);
      return mask;
    },
  },
  get skaterRotation() {
    const r = skaterView.group.rotation;
    return { x: r.x, y: r.y, z: r.z };
  },
  get run() {
    return run;
  },
  resetSkater,
  fastTravel: (x, z) => fastTravel(x, z),
  runScript,
  // The seeds of the world, and the record of the last seeded replay or
  // null (#485, src/sim/replay.js).
  seeds: { ...seeds },
  get replay() {
    return lastReplay;
  },
  view,
  projectSkater,
  get cameraState() {
    return follow ? follow.state : null;
  },
  // The next skate feature of the follow camera and its lead (#474).
  get cameraFeature() {
    return follow ? follow.feature : null;
  },
  get cameraLook() {
    return follow ? { ...follow.look } : null;
  },
  // The tree canopy volumes of the follow camera (#230): their count, and
  // whether a point is inside one. ?canopycam=0 turns the canopy test off.
  canopy: {
    get count() {
      return follow ? follow.canopy.count : 0;
    },
    inside(x, y, z) {
      return follow ? follow.canopy.inside([x, y, z]) : false;
    },
    near(x, z, r) {
      return follow ? follow.canopy.near(x - r, z - r, x + r, z + r) : [];
    },
  },
  // Moves the fixed camera (view=fixed only), for screenshots of things
  // that move, such as the crowd.
  // The shadow box goes to the look point (the card art of #220 moves the
  // camera from one landmark to the next).
  setFixedCamera(x, y, z, lookX, lookY, lookZ) {
    if (view !== "fixed") return false;
    camera.position.set(x, y, z);
    camera.lookAt(lookX, lookY, lookZ);
    shadowFocus = [lookX, lookY, lookZ];
    return true;
  },
  get cameraPosition() {
    return [camera.position.x, camera.position.y, camera.position.z];
  },
  fps: {
    start() {
      fps.active = true;
      fps.frameMs = [];
    },
    stop() {
      fps.active = false;
      return fps.frameMs;
    },
  },
  recorder: {
    start(every = 10) {
      recorder.active = true;
      recorder.every = every;
      recorder.samples = [];
    },
    stop() {
      recorder.active = false;
      return recorder.samples;
    },
    // The samples so far, while it records.
    get samples() {
      return recorder.samples;
    },
  },
  get ticks() {
    return ticks;
  },
  get frames() {
    return frames;
  },
  skaterScreenHeight,
  get fov() {
    return camera.fov;
  },
  // Camera effects (#253): the offsets of the last frame and the gate.
  get cameraFx() {
    // `speedFov` is the #105 speed boost (the #257 merge keeps it in place of
    // the #253 speed FOV); `fov` is the #253 zoom punch.
    return follow ? { ...follow.fx, reduced: camFxReduced(), baseFov: camera.userData.baseFov ?? camera.fov, speedFov: follow.feel.fovBoost, flashShown: screenFlash ? screenFlash.amount : 0 } : null;
  },
  // The material types in the scene and any toon material left (#157).
  get materials() {
    return materialAudit(scene);
  },
  // The pbr light pass state: the district, the grade, the env bakes.
  get pbrLook() {
    return pbrLook ? JSON.parse(JSON.stringify(pbrLook.info)) : null;
  },
  // The per-system frame cost (?perf=1): reset(), then report() gives the
  // mean and p95 ms per frame for each system. Null without ?perf=1.
  perf: perf.enabled ? { reset: () => perf.reset(), report: () => perf.report() } : null,
  // ?perf=1: the last frame's draw calls by pass and object kind.
  get drawSplit() {
    return drawSplit ? drawSplit.report() : null;
  },
  // The shadow pass: the casters, the culled ones, the stand-ins shown.
  get shadowPass() {
    return shadowPass ? { ...shadowPass.info } : null;
  },
  // The comic effects (#113): the state, and the screenshot hooks.
  // trigger("speed" | "impact") or trigger("grind" | "beat", [x, y, z]);
  // hold(true) stops the effect clock, so a picture catches the effect.
  effects: {
    get info() {
      return effects.info;
    },
    trigger: (kind, position, opts) => effects.trigger(kind, position ?? [...skater.position], { skater, ...opts }),
    overdraw: () => effects.measureOverdraw(),
    hold: (on) => effects.hold(on),
    clear: () => effects.clear(),
    // #495: only(["dust"] | null) draws only those effect rows; trim(on)
    // sets the quad trim; cap(["dust"] | null) sets the candidate caps;
    // fill() is the fill estimate of the effect quads now (no GPU).
    only: (list) => effects.setOnly(list),
    trim: (on) => effects.setTrim(on),
    cap: (list) => effects.setCap(list),
    fill: () => {
      const e = effects.estimateFill();
      return { ...e, byShape: { ...e.byShape } };
    },
    // #495: play the busy sequence (busy-sequence.js) to tick `to`, one
    // frame for each tick, and hold the effects there. The skater of the
    // sequence is at the real skater on tick `to`, and the camera moves with
    // her during the replay, so the picture after it shows the effects of
    // that tick around the real skater. `measure`: "gpu" counts the
    // fragments of each frame (measureOverdraw()); the fill estimate is
    // always in the rows. Returns one row for each tick.
    replay({ to = 240, measure = null } = {}) {
      effects.clear();
      effects.hold(true);
      const seq = busySequence({ ticks: to, anchor: { tick: to, position: [...skater.position], yaw: skater.yaw } });
      const rows = [];
      replaySequence(effects, seq, {
        camera,
        cameraTick: to,
        each: (t) => {
          const e = effects.estimateFill();
          const row = { tick: t, fill: e.fill, screen: e.screen, byShape: { ...e.byShape } };
          if (measure === "gpu") {
            const o = effects.measureOverdraw();
            row.gpu = { fill: o.fill, fragments: o.fragments, covered: o.covered, maxLayers: o.maxLayers, instances: o.instances.screen + o.instances.bursts };
          }
          rows.push(row);
        },
      });
      return rows;
    },
  },
  // Game feel (#105): the camera and sound state, and the screenshot hooks.
  // trigger("shake" | "dust" | "sparks", { strength, hold }); holdFov(deg | null).
  // accent("grind" | "trick" | "beatTrick" | "dust") plays a beat accent (#503).
  feel: {
    accent: (kind) => accents.play(kind),
    get accentsLoaded() {
      return accents.loaded.then(() => accents.info);
    },
    get info() {
      return { camera: follow ? follow.feel : null, sfx: sfx.info, accents: accents.info, effects: effects.info.triggers };
    },
    trigger(kind, { strength = 1, hold = null } = {}) {
      if (kind === "shake") follow?.bump(strength, hold);
      else effects.trigger(kind, [...skater.position], { strength, skater });
    },
    holdFov: (deg) => follow?.holdFov(deg),
  },
  get rendererInfo() {
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries };
  },
};

// Autopilot (an automated playtest agent) connects only in a dev build
// (npm run dev) with ?autopilot=1. A production build has no bridge: Vite
// removes this branch, so a link cannot connect a player's page to a port.
if (import.meta.env.DEV && params.get("autopilot") === "1") {
  import("./autopilot/connect.js").then(({ connectAutopilot }) =>
    connectAutopilot({ params, scene, camera, canvas, renderer, atl: window.__atl, level, skaterObject: skaterView.group, threeRevision: THREE.REVISION }),
  );
}
