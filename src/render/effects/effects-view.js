import * as THREE from "three";
import { DISTRICT_LOOKS, districtWeights, hexToLinear } from "../pbr-palette.js";
import {
  FX,
  LINE_COLOR,
  SEGMENT_STRIDE,
  accentEmissive,
  burstSpecs,
  capScale,
  createFx,
  createSegmentBuffer,
  effectTriggers,
  effectsPolicy,
  impactFrameDone,
  impactSpikes,
  screenAnchor,
  speedLineSegments,
  startImpact,
  stepFx,
} from "./fx.js";
import { BURST_SHAPES, createBurstPool, resetBurstPool, spawnBurst, stepBurstPool, writeBurstInstances } from "./burst-pool.js";
import { dustSpecs, feelTriggers, sparkSpecs } from "./feel.js";
import { SHAPE_NAMES, burstFill, createFill, quadExtentGlsl, screenFill } from "./fx-fill.js";
import { createEffectClock, effectTimeMode, setEffectClockMode, stepEffectClock, stopEffectClock } from "./effect-clock.js";
import { cosmeticHitStopFor } from "../../sim/skate/hit-stop.js";
import { landingRead, landingSpecs } from "./landing-read.js";
import { SKATE_FX, SPARK_CENTER, ageSpark, createSkatePool, emitCarveSparks, emitGrindSparks, latchTrails, observeSkate, resetSkatePool, sampleTrails, skateBudget, skateInstanceCount, stepSkatePool, trailStrips, writeSkateInstances } from "./skate-fx.js";

// Comic effects (#113): the render layer. The pure logic is in fx.js.
//
// Two meshes, each one draw call, and each hidden when it has nothing to
// draw, so the layer costs 0 draw calls when no effect runs:
// - the screen mesh: speed lines and impact spikes as quads in clip space
//   (one instanced quad per streak or spike);
// - the burst mesh: star, ring and petal billboards in the world (one
//   instanced quad per particle).
//
// Both are emissive overlays in the scene: they draw after the scene, read
// no light, write no depth, and do not change any material or the grade.
// They go through the bloom pass, so only a value over the bloom threshold
// glows: the star core (FX.emissive.core). userData.overlay keeps them out
// of the GTAO depth and normals (src/render/post.js), so the toon ink and
// the AO do not see them.
//
// Other systems spawn their own particles with burst() (the landmark
// claim, #221) and read `policy` for the tier and reduced-motion gates.
//
// Game feel (#105, feel.js) adds two particle kinds to the burst mesh, so
// they cost no draw call more: a dust puff on a landing and sparks while the
// skater slides along a wall.
//
// Skate effects (#501, skate-fx.js) add two shapes to the burst mesh, also
// at no draw call more: a streak (a spark quad stretched along its travel)
// and a ribbon quad (a part of a skate trail, flat on the ground). They live
// in a pool of typed arrays; the older bursts draw first, and the skate
// instances take the rest of FX.burst.max.
//
// The older bursts live in a pool of typed arrays too (#492,
// burst-pool.js): at most FX.burst.max live particles, and a rendered frame
// makes no object for them.
//
// The quad trim (#495, fx-fill.js): the quad of a star, a ring, a petal, a
// spark or a puff is only as large as the part of it that can have a
// visible pixel. The picture does not change. `uTrim` 0 (?fxtrim=0) gives
// the full quads, for a comparison.

const SCREEN_MAX = 40;
const SHAPES = { ...BURST_SHAPES, streak: 5, ribbon: 6 };

// Clip-space quads: corner.x (position.x) goes 0..1 along the segment, corner.y -1..1
// across it. `seg` is the segment in NDC, `width` the widths in px at each
// end and the style (0 a streak that fades at both ends, 1 a spike).
const screenVertex = /* glsl */ `
  attribute vec4 seg;
  attribute vec3 width;
  attribute vec4 tint;
  uniform vec2 uRes;
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vStyle;
  void main() {
    vec2 corner = position.xy;
    vec2 hres = uRes * 0.5;
    vec2 a = seg.xy * hres;
    vec2 b = seg.zw * hres;
    vec2 d = normalize(b - a + vec2(1e-6, 0.0));
    vec2 n = vec2(-d.y, d.x);
    float w = mix(width.x, width.y, corner.x);
    vec2 p = mix(a, b, corner.x) + n * corner.y * w * 0.5;
    gl_Position = vec4(p / hres, 0.0, 1.0);
    vUv = corner;
    vTint = tint;
    vStyle = width.z;
  }`;

const screenFragment = /* glsl */ `
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vStyle;
  void main() {
    float across = 1.0 - smoothstep(0.55, 1.0, abs(vUv.y));
    // A streak fades in at the inner end and out at the outer end; a spike
    // is solid with a soft tip.
    float along = vStyle < 0.5 ? smoothstep(0.0, 0.35, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x)) : 1.0 - smoothstep(0.85, 1.0, vUv.x);
    float a = vTint.a * across * along;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vTint.rgb, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// World quads. params: size (m), alpha, shape, core gain; orient: the
// rotation and 1 for a quad flat on the ground.
// A streak or a ribbon (#501): `axis` is the half vector along the quad,
// params.x the half width, orient the fade at the tail and at the head.
const burstVertex = /* glsl */ `
  attribute vec3 center;
  attribute vec3 color;
  attribute vec4 params;
  attribute vec2 orient;
  attribute vec3 axis;
  uniform float uTrim;
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec4 vParams;
  varying float vFade;
  void main() {
    vec2 corner = position.xy;
    if (uTrim > 0.5) {
      // The visible part of the quad of each billboard shape (fx-fill.js).
      float shape = params.z;
      vec2 ext = vec2(1.0);
      ${quadExtentGlsl()}
      corner *= ext;
    }
    float c = cos(orient.x);
    float s = sin(orient.x);
    vec2 q = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y) * params.x;
    vec4 mv;
    vFade = 1.0;
    if (params.z > 4.5) {
      // The mesh has no transform, so the center and the axis are world values.
      // A streak turns its width to the camera; a ribbon lies flat.
      vec3 across = params.z > 5.5 ? cross(vec3(0.0, 1.0, 0.0), axis) : cross(axis, cameraPosition - center);
      float len = length(across);
      across = len > 1e-6 ? across / len : vec3(1.0, 0.0, 0.0);
      vFade = mix(orient.x, orient.y, corner.x * 0.5 + 0.5);
      // A ribbon tapers with its fade, so it ends in a point.
      float w = params.z > 5.5 ? params.x * vFade : params.x;
      mv = modelViewMatrix * vec4(center + axis * corner.x + across * corner.y * w, 1.0);
    }
    // orient.y 1: flat on the ground (a decal); 0: a billboard.
    else if (orient.y > 0.5) mv = modelViewMatrix * vec4(center + vec3(q.x, 0.0, q.y), 1.0);
    else {
      mv = modelViewMatrix * vec4(center, 1.0);
      mv.xy += q;
    }
    gl_Position = projectionMatrix * mv;
    vUv = corner;
    vColor = color;
    vParams = params;
  }`;

const burstFragment = /* glsl */ `
  uniform vec3 uCore;
  uniform vec3 uSparkCenter;
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec4 vParams;
  varying float vFade;
  void main() {
    float r = length(vUv);
    float shape = vParams.z;
    float aa = 0.06;
    float m;
    if (shape < 0.5) {
      // A 5-point star.
      float th = atan(vUv.y, vUv.x) + 1.5707963;
      float t = 0.5 + 0.5 * cos(5.0 * th);
      float rs = 0.36 + 0.6 * t * t * t;
      m = 1.0 - smoothstep(rs - aa, rs, r);
    } else if (shape < 1.5) {
      // A ring.
      m = 1.0 - smoothstep(0.07, 0.07 + aa, abs(r - 0.82));
    } else if (shape < 2.5) {
      // A petal: an ellipse.
      vec2 p = vUv * vec2(1.0, 1.8);
      m = 1.0 - smoothstep(0.9 - aa, 0.9, length(p));
    } else if (shape < 3.5) {
      // A spark: a thin streak with a pale center.
      vec2 p = vUv * vec2(1.0, 5.0);
      m = 1.0 - smoothstep(0.6, 1.0, length(p));
    } else if (shape < 4.5) {
      // A dust puff: a soft disc.
      m = 0.85 * (1.0 - smoothstep(0.25, 1.0, r));
    } else if (shape < 5.5) {
      // A streak (#501): a hard-edged wedge, wide at the head (x = 1) and a
      // point at the tail.
      float hw = 0.12 + 0.88 * (vUv.x * 0.5 + 0.5);
      m = (1.0 - smoothstep(hw - 0.12, hw, abs(vUv.y))) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
    } else {
      // A ribbon quad (#501): a flat color with a hard edge. The vertex
      // stage tapers it; the alpha goes out only near the tail.
      m = (1.0 - smoothstep(0.8, 1.0, abs(vUv.y))) * smoothstep(0.0, 0.3, vFade);
    }
    float a = m * vParams.y;
    if (a < 0.003) discard;
    // The hot core: only it goes over the bloom threshold.
    float hot = vParams.w > 0.0 ? 1.0 - smoothstep(0.1, 0.24, r) : 0.0;
    vec3 col = mix(vColor, uCore * vParams.w, hot);
    if (shape > 2.5 && shape < 3.5) col = mix(col, vec3(0.9, 0.82, 0.62), 1.0 - smoothstep(0.0, 0.45, length(vUv * vec2(1.0, 5.0))));
    // The pale center of a streak, in the head half. Flat, with a hard edge.
    if (shape > 4.5 && shape < 5.5) col = mix(col, uSparkCenter, step(abs(vUv.y), 0.38) * step(0.1, vUv.x));
    // The pale center line of a ribbon, so it reads on a ground of its color.
    if (shape > 5.5) col = mix(col, uSparkCenter, step(abs(vUv.y), 0.3));
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function instanced(count, attrs) {
  const geo = new THREE.InstancedBufferGeometry();
  // Two triangles; the corner (x, y) is the position attribute, so Three.js
  // counts the vertices.
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(attrs.corners), 2));
  const out = { geo, arrays: {} };
  for (const [name, size] of Object.entries(attrs.instance)) {
    const array = new Float32Array(count * size);
    const attr = new THREE.InstancedBufferAttribute(array, size);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, attr);
    out.arrays[name] = attr;
  }
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return out;
}

function overlayMaterial(vertexShader, fragmentShader, uniforms, depthTest = false) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest,
    // A flat ring faces down by its winding; draw both sides.
    side: THREE.DoubleSide,
    fog: false,
    lights: false,
  });
}

// Watch prefers-reduced-motion. Calls onChange(reduced) when it changes.
// Returns the current value and a stop function.
export function watchReducedMotion(win = globalThis.window, onChange = () => {}) {
  const mq = win?.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (!mq) return { reduced: false, stop() {} };
  const handler = (e) => onChange(Boolean(e.matches));
  mq.addEventListener?.("change", handler);
  return { reduced: Boolean(mq.matches), stop: () => mq.removeEventListener?.("change", handler) };
}

// The effects layer. `tier` is the quality tier, `anchors` the district
// anchors (styles.js districtAnchors()) for the accent color, `off` is
// ?fx=0. `win` is the window for the reduced-motion query. `time` is the
// effect time setting (#502): "smooth" or "stepped" (effect-clock.js).
// `only` (#495, ?fxonly=) is a list of policy rows: the other rows are off.
// `trim` false (?fxtrim=0) draws the full quads. `cap` (?fxcap=) is a list
// of the candidate caps of fx.js EFFECT_CAPS to apply; none by default.
export function createEffects({ scene, camera, renderer, tier, anchors = [], off = false, time = null, only = null, trim = true, cap = null, win = globalThis.window } = {}) {
  // `device` is the media query; `override` is the player's choice in the
  // settings menu (#97), or null to follow the device.
  let device = false;
  let override = null;
  let reduced = false;
  const watch = watchReducedMotion(win, (r) => {
    device = r;
    reduced = override ?? device;
    applyPolicy();
  });
  device = watch.reduced;
  reduced = device;

  let policy = effectsPolicy(tier, { reducedMotion: reduced, off, only });
  // The effect clock (#502). `timeChoice` is the setting; reduced motion
  // makes the time smooth and turns the cosmetic hit stop off.
  let timeChoice = time;
  let clock = createEffectClock(effectTimeMode(timeChoice, { reducedMotion: reduced }));
  let fx = createFx();
  // The burst particles (#492): the pool, made once.
  const pool = createBurstPool();
  let hold = false;
  let forceSpeed = null;
  const info = { lines: 0, spikes: 0, bursts: 0, live: 0, impacts: 0, triggers: { bonk: 0, land: 0, grind: 0, beat: 0, dust: 0, sparks: 0, grindSparks: 0, carveSparks: 0, trails: 0, landRing: 0, skid: 0 }, landings: { clean: 0, hard: 0, bail: 0 }, skate: 0 };
  // The draw calls of the effect meshes in the last frame (all passes).
  let draws = 0;
  let lastDraws = 0;
  const countDraw = () => {
    draws += 1;
  };

  // The screen mesh.
  const screen = instanced(SCREEN_MAX, { corners: [0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1], instance: { seg: 4, width: 3, tint: 4 } });
  const screenMat = overlayMaterial(screenVertex, screenFragment, { uRes: { value: new THREE.Vector2(1280, 720) } });
  const screenMesh = new THREE.Mesh(screen.geo, screenMat);
  screenMesh.name = "fx-screen";
  screenMesh.frustumCulled = false;
  screenMesh.renderOrder = 1001;
  screenMesh.visible = false;
  screenMesh.userData.overlay = true;

  // The burst mesh.
  const bursts = instanced(FX.burst.max, { corners: [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], instance: { center: 3, color: 3, params: 4, orient: 2, axis: 3 } });
  const core = hexToLinear("#fff6e0");
  // The bursts test the depth: a building or the skater in front hides them.
  const burstMat = overlayMaterial(burstVertex, burstFragment, { uCore: { value: new THREE.Vector3(...core) }, uSparkCenter: { value: new THREE.Vector3(...SPARK_CENTER) }, uTrim: { value: trim ? 1 : 0 } }, true);
  const burstMesh = new THREE.Mesh(bursts.geo, burstMat);
  burstMesh.name = "fx-bursts";
  burstMesh.frustumCulled = false;
  burstMesh.renderOrder = 1000;
  burstMesh.visible = false;
  burstMesh.userData.overlay = true;

  const screenAttrs = Object.values(screen.arrays);
  const burstAttrs = Object.values(bursts.arrays);
  screenMesh.onAfterRender = countDraw;
  burstMesh.onAfterRender = countDraw;
  if (scene) {
    scene.add(burstMesh);
    scene.add(screenMesh);
  }

  const line = hexToLinear(LINE_COLOR).map((v) => v * FX.emissive.line);
  const accents = new Map();
  function accentAt(x, z) {
    const w = districtWeights(x, z, anchors);
    const id = Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];
    if (!accents.has(id)) accents.set(id, accentEmissive((DISTRICT_LOOKS[id] ?? DISTRICT_LOOKS.trail).accent.map(hexToLinear)));
    return { id, color: accents.get(id) };
  }

  // Skate effects (#501): the pool, made once. `trailColor` is the district
  // accent at the skater; the lookup makes objects, so it runs again only
  // when the skater is `TRAIL_COLOR_STEP` m from the last lookup.
  const skate = createSkatePool();
  const skateArrays = { center: bursts.arrays.center.array, color: bursts.arrays.color.array, params: bursts.arrays.params.array, orient: bursts.arrays.orient.array, axis: bursts.arrays.axis.array };
  const TRAIL_COLOR_STEP = 12;
  let trailColor = line;
  let trailColorAt = null;
  function trailColorFor(skater) {
    const x = skater.position[0];
    const z = skater.position[2];
    if (trailColorAt && Math.abs(x - trailColorAt[0]) < TRAIL_COLOR_STEP && Math.abs(z - trailColorAt[1]) < TRAIL_COLOR_STEP) return;
    trailColorAt ??= [0, 0];
    trailColorAt[0] = x;
    trailColorAt[1] = z;
    trailColor = accentAt(x, z).color;
  }
  const skateOn = () => Boolean(policy.grindSparks || policy.carveSparks || policy.trails);

  function applyClock() {
    clock = setEffectClockMode(clock, effectTimeMode(timeChoice, { reducedMotion: reduced }));
    if (reduced) clock = { ...clock, stopLeft: 0 };
  }
  function applyPolicy() {
    policy = effectsPolicy(tier, { reducedMotion: reduced, off, only });
    applyClock();
    resetSkatePool(skate);
    if (!policy.enabled) {
      fx = createFx();
      resetBurstPool(pool);
      screenMesh.visible = false;
      burstMesh.visible = false;
      // update() returns early with no policy: the counts go to 0 here.
      info.lines = info.spikes = info.bursts = info.live = info.skate = 0;
      screen.geo.instanceCount = 0;
      bursts.geo.instanceCount = 0;
    }
  }

  // The fill estimate (#495): made once.
  const fillOut = createFill();
  const fillCam = { view: null, projection: null, position: [0, 0, 0] };
  // The target and the 2 materials of measureOverdraw(), made on the first
  // call.
  let counter = null;
  const estimate = { fill: 0, screen: 0, bursts: 0, byShape: Object.fromEntries(SHAPE_NAMES.map((n) => [n, 0])) };

  const v = new THREE.Vector3();
  // Kept, so a frame makes no new vector (review of #236).
  const size = new THREE.Vector2(1280, 720);
  const anchor = { x: 0, y: 0, r: 0 };
  const lineWidths = [0, 0];
  const spikeWidths = [0, 0];
  // The segments of the speed lines and of the impact spikes, made one time:
  // a frame makes no object for them.
  const lineBuffer = createSegmentBuffer(SCREEN_MAX);
  const spikeBuffer = createSegmentBuffer(SCREEN_MAX);
  function anchorOf(skater) {
    const [x, y, z] = skater.position;
    // A point behind the camera projects mirrored (screenAnchor()). The
    // camera-space z tells which side of the camera the skater is on.
    v.set(x, y + 0.9, z).applyMatrix4(camera.matrixWorldInverse);
    const behind = v.z > 0;
    v.applyMatrix4(camera.projectionMatrix);
    const a = screenAnchor(v.x, v.y, behind);
    anchor.x = a.x;
    anchor.y = a.y;
    anchor.r = 0;
    if (!behind) {
      v.set(x, y + 1.75, z).project(camera);
      const hy = v.y;
      v.set(x, y, z).project(camera);
      anchor.r = Math.abs(hy - v.y) / 2;
    }
    return anchor;
  }

  // Write the attribute values by index: no temporary arrays each frame.
  // `buffer` is a segment buffer of fx.js (made one time).
  function writeSegments(buffer, color, widths, style, from) {
    const seg = screen.arrays.seg.array;
    const width = screen.arrays.width.array;
    const tint = screen.arrays.tint.array;
    const src = buffer.data;
    let i = from;
    for (let j = 0; j < buffer.count; j += 1) {
      if (i >= SCREEN_MAX) break;
      const s = j * SEGMENT_STRIDE;
      const a = i * 4;
      seg[a] = src[s];
      seg[a + 1] = src[s + 1];
      seg[a + 2] = src[s + 2];
      seg[a + 3] = src[s + 3];
      tint[a] = color[0];
      tint[a + 1] = color[1];
      tint[a + 2] = color[2];
      tint[a + 3] = src[s + 4];
      const b = i * 3;
      width[b] = widths[0];
      width[b + 1] = widths[1];
      width[b + 2] = style;
      i += 1;
    }
    return i;
  }

  // Game feel (#105): the dust of a landing and the sparks of a wall slide.
  function spawnDust(position, strength, seed) {
    const scale = capScale("dust", tier, cap);
    for (const spec of dustSpecs(position, strength, policy.dust, seed)) {
      spec.size *= scale;
      spawnBurst(pool, spec, line);
    }
  }
  // The travel direction [x, z] of a skater. With no horizontal velocity,
  // the yaw (controller.js heading()).
  function headingOf(skater) {
    const [vx, , vz] = skater.velocity ?? [0, 0, 0];
    const n = Math.hypot(vx, vz);
    const yaw = skater.yaw ?? 0;
    return n > 1e-6 ? [vx / n, vz / n] : [Math.cos(yaw), -Math.sin(yaw)];
  }
  function spawnSparks(skater, strength, tick) {
    for (const spec of sparkSpecs(skater.position, headingOf(skater), strength, policy.sparks, tick)) spawnBurst(pool, spec, line);
  }
  // Landing reads (#481): the ring of a hard landing and the skid of a
  // bail. `from` is the skater that gives the travel direction.
  function spawnLanding(read, position, from, seed) {
    const specs = landingSpecs(read, position, headingOf(from), policy, seed);
    if (specs.length) info.triggers[read.kind === "hard" ? "landRing" : "skid"] += 1;
    for (const spec of specs) spawnBurst(pool, spec, line);
  }

  // Age the effect state and the burst particles by `dt` s (the hooks).
  function age(dt) {
    fx = stepFx(fx, dt, { speed: forceSpeed ?? 0 });
    stepBurstPool(pool, dt);
  }

  function spawn(reason, position) {
    const { color } = accentAt(position[0], position[2]);
    // The ring lies on the ground around the feet; the star stands beside
    // the skater, on the camera's right, so the skater does not hide it.
    camera.getWorldDirection(v);
    const side = [-v.z, 0, v.x];
    const n = Math.hypot(side[0], side[2]) || 1;
    for (const spec of burstSpecs(reason, position, color, policy)) {
      const flat = spec.shape === "ring";
      spec.position = flat ? [position[0], position[1] + 0.06, position[2]] : [position[0] + (side[0] / n) * 0.7, position[1] + 0.9, position[2] + (side[2] / n) * 0.7];
      spec.flat = flat;
      spawnBurst(pool, spec, line);
    }
  }

  // A simulation tick: the skater before and after and the run's moves.
  // `dt` is the tick (s), for the carve angle and the spark rates (#501).
  function observeTick(prev, next, moves = [], dt = SKATE_FX.tick) {
    // The cosmetic hit stop (#502) of a grind start or a hard landing.
    // It has no render cost, so the low tier keeps it.
    if (!reduced && !off) clock = stopEffectClock(clock, cosmeticHitStopFor(prev, next));
    if (!policy.enabled) return;
    if (skateOn() && prev && next) {
      const was = skate.trailOn;
      const t = observeSkate(skate, prev, next, policy, dt);
      if (t.grind > 0 && policy.grindSparks) info.triggers.grindSparks += 1;
      if (t.carve > 0 && policy.carveSparks) info.triggers.carveSparks += 1;
      if (skate.trailOn && !was) info.triggers.trails += 1;
    }
    for (const t of effectTriggers(prev, next, moves)) {
      info.triggers[t.reason] += 1;
      if (t.kind === "impact") {
        const before = fx.impact.seq;
        fx = startImpact(fx, t.reason, policy);
        if (fx.impact.seq !== before) info.impacts += 1;
      } else spawn(t.reason, next.position);
    }
    const read = landingRead(prev, next);
    if (read) {
      if (read.phase === "fall" || read.kind !== "bail") info.landings[read.kind] += 1;
      // A fall off a rail keeps its travel; a respawn has none to show.
      if (!next.respawned) spawnLanding(read, read.phase === "fall" ? prev.position : next.position, read.phase === "fall" ? prev : next, next.tick ?? 0);
    }
    if (!policy.dust && !policy.sparks) return;
    const feel = feelTriggers(prev, next);
    if (feel.land && feel.land.strength > 0 && policy.dust) {
      info.triggers.dust += 1;
      spawnDust(next.position, feel.land.strength, next.tick ?? 0);
    }
    if (feel.slide && feel.slide.strength > 0 && policy.sparks) {
      info.triggers.sparks += 1;
      spawnSparks(next, feel.slide.strength, next.tick ?? 0);
    }
  }

  return {
    get policy() {
      return policy;
    },
    get reducedMotion() {
      return reduced;
    },
    // The prefers-reduced-motion media query now.
    get deviceReducedMotion() {
      return device;
    },
    // The player's choice (#97): true or false, or null to follow the device.
    setReducedMotion(value) {
      override = typeof value === "boolean" ? value : null;
      reduced = override ?? device;
      applyPolicy();
    },
    // The effect time setting (#502): "smooth" or "stepped".
    setTime(choice) {
      timeChoice = choice;
      applyClock();
    },
    // The ms of cosmetic hit stop to go (#502). The skater pose holds too.
    get hitStopLeft() {
      return clock.stopLeft;
    },
    // The district accent at (x, z), linear and scaled to the body emissive.
    accentAt,
    // A simulation tick: the skater before and after and the run's moves.
    // `dt` is the tick (s), for the carve angle and the spark rates (#501).
    // A held layer (hold(true)) does not take the ticks of the game: a tick
    // of a skater at rest stops the trails, and the held picture must not
    // change (#495). replayStep() gives a held layer its ticks.
    observe(prev, next, moves, dt) {
      if (!hold) observeTick(prev, next, moves, dt);
    },
    // The isolated toggles (#495): a list of policy rows, or null for all.
    // The pools go empty, as with each policy change.
    setOnly(list) {
      only = Array.isArray(list) && list.length ? [...list] : null;
      resetBurstPool(pool);
      applyPolicy();
    },
    // The quad trim (#495) on or off.
    setTrim(on) {
      trim = Boolean(on);
      burstMat.uniforms.uTrim.value = trim ? 1 : 0;
    },
    // The candidate caps to apply (#495): a list of names of fx.js
    // EFFECT_CAPS, or null for none.
    setCap(list) {
      cap = Array.isArray(list) && list.length ? [...list] : null;
    },
    // One tick of a replay (#495, busy-sequence.js), for a held layer
    // (hold(true)): a rendered frame of the impact goes by, the tick is
    // observed, and the effects age by `dt` s at the speed of `next`. Call
    // update(0, { skater: next }) after it, to write the frame.
    replayStep(prev, next, moves = [], dt = SKATE_FX.tick) {
      fx = impactFrameDone(fx);
      observeTick(prev, next, moves, dt);
      if (!policy.enabled) return;
      fx = stepFx(fx, dt, { speed: next?.speed ?? 0 });
      stepBurstPool(pool, dt);
      stepSkatePool(skate, dt);
    },
    // Add one particle (see burst-pool.js spawnBurst()). The caller gates
    // it with its own policy row.
    burst(spec) {
      spawnBurst(pool, spec, line);
    },
    // Each rendered frame, before the draw. `active` false (photo mode, a
    // pause) fades the speed lines and hides the layer.
    update(dt, { skater, active = true } = {}) {
      lastDraws = draws;
      draws = 0;
      // The effect time of this frame (#502): 0 while a hit stop runs and
      // between two steps of the stepped time.
      const step = stepEffectClock(clock, hold ? 0 : dt);
      clock = step.clock;
      if (!policy.enabled) return;
      fx = stepFx(fx, step.dt, { speed: forceSpeed ?? skater?.speed ?? 0, active });
      stepBurstPool(pool, step.dt);
      if (!hold) stepSkatePool(skate, step.dt);
      // The skate trails take the ribbons of the simulation only when the
      // effect time moves (#502), so they hold with the particles. A
      // screenshot hold shows the ribbons of trigger().
      if (step.dt > 0 || hold) latchTrails(skate);
      if (renderer) renderer.getDrawingBufferSize(size);
      screenMat.uniforms.uRes.value.copy(size);
      const aspect = size.x / Math.max(1, size.y);
      const pr = renderer ? Math.max(1, renderer.getPixelRatio()) : 1;
      if (skater) anchorOf(skater);
      else anchor.x = anchor.y = anchor.r = 0;

      let n = 0;
      if (active) speedLineSegments(policy.lines, fx.time, anchor, aspect, fx.speed, FX, lineBuffer);
      else lineBuffer.count = 0;
      lineWidths[0] = 1.5 * pr;
      lineWidths[1] = 3.5 * pr;
      n = writeSegments(lineBuffer, line, lineWidths, 0, n);
      info.lines = lineBuffer.count;
      spikeBuffer.count = 0;
      if (active && fx.impact.frames > 0) {
        const frame = policy.impact - fx.impact.frames;
        impactSpikes(policy.spikes, fx.impact.seq, frame, anchor, aspect, FX, spikeBuffer);
        const { color } = skater ? accentAt(skater.position[0], skater.position[2]) : { color: line };
        spikeWidths[0] = 14 * pr;
        spikeWidths[1] = 1.5 * pr;
        n = writeSegments(spikeBuffer, color, spikeWidths, 1, n);
        if (!hold) fx = impactFrameDone(fx);
      }
      info.spikes = spikeBuffer.count;
      screen.geo.instanceCount = n;
      // No upload when nothing draws.
      if (n > 0) for (const a of screenAttrs) a.needsUpdate = true;
      screenMesh.visible = n > 0;

      // The burst particles draw first, then the skate effects.
      let m = active ? writeBurstInstances(pool, skateArrays, 0, FX.burst.max) : 0;
      info.live = m;
      info.skate = 0;
      const ribbons = trailStrips(skate);
      if (active && (skate.live > 0 || ribbons[0].count > 0 || ribbons[1].count > 0)) {
        if (skater) trailColorFor(skater);
        info.skate = writeSkateInstances(skate, skateArrays, m, FX.burst.max - m, trailColor);
        m += info.skate;
      }
      bursts.geo.instanceCount = m;
      if (m > 0) for (const a of burstAttrs) a.needsUpdate = true;
      burstMesh.visible = m > 0;
      info.bursts = m;
    },
    // The screenshot hooks: show an effect and hold it still.
    // Game feel (#105): trigger("dust", position, { strength }) and
    // trigger("sparks", position, { skater, strength }); `skater` gives the
    // heading of the sparks.
    // Skate effects (#501): trigger("grindSparks" | "carveSparks" | "trails",
    // position, { skater, strength, side }) plays `ticks` ticks of the effect
    // for a skater that moves along its heading at `speed` m/s to
    // `position`. Each new spark gets the age of its tick; the other
    // particles do not age, so a picture can hold some effects together.
    trigger(kind, position, opts = {}) {
      if (!policy.enabled) return;
      if (kind === "grindSparks" || kind === "carveSparks" || kind === "trails") {
        const base = opts.skater ?? {};
        const yaw = base.yaw ?? 0;
        const speed = opts.speed ?? 10;
        const ticks = opts.ticks ?? 24;
        const dt = SKATE_FX.tick;
        const h = [Math.cos(yaw), -Math.sin(yaw)];
        // The skater `ticks` ticks before `position`, so the effect ends there.
        const s = { ...base, state: kind === "grindSparks" ? "grind" : "rolling", yaw, speed, velocity: [h[0] * speed, 0, h[1] * speed], position: [0, position[1], 0] };
        for (let t = ticks - 1; t >= 0; t -= 1) {
          s.position[0] = position[0] - h[0] * speed * dt * t;
          s.position[2] = position[2] - h[1] * speed * dt * t;
          let made = 0;
          if (kind === "grindSparks") made = emitGrindSparks(skate, s, opts.strength ?? 1, policy.grindSparks ?? 0, dt);
          else if (kind === "carveSparks") made = emitCarveSparks(skate, s, opts.strength ?? 1, opts.side ?? 1, policy.carveSparks ?? 0, dt);
          else sampleTrails(skate, s, true, policy.trails ?? 0);
          for (let i = 1; i <= made; i += 1) ageSpark(skate, (skate.head - i + skate.max) % skate.max, t * dt);
        }
        info.triggers[kind] += 1;
        return;
      }
      // Landing reads (#481): trigger("landRing" | "skid", position,
      // { skater }), aged a little, so a held picture shows it.
      if (kind === "landRing" || kind === "skid") {
        spawnLanding(kind === "landRing" ? { kind: "hard", phase: "touchdown" } : { kind: "bail", phase: "fall" }, position, opts.skater ?? {}, 1);
        age(0.12);
        return;
      }
      if (kind === "dust" || kind === "sparks") {
        if (kind === "dust") spawnDust(position, opts.strength ?? 1, 1);
        // Sparks of several ticks, aged, so a held picture shows a spray.
        else for (let t = 0; t < 10; t += 1) {
          spawnSparks({ ...opts.skater, position }, opts.strength ?? 1, t);
          age(1 / 60);
        }
        if (kind === "dust") age(0.16);
        return;
      }
      if (kind === "speed") {
        forceSpeed = 99;
        fx = { ...fx, speed: 1 };
      } else if (kind === "impact") fx = startImpact({ ...fx, cooldown: 0 }, "bonk", policy);
      else if (position) {
        spawn(kind, position);
        // Age the new burst a little, so a held picture shows it grown.
        age(FX.burst.life * 0.3);
        if (forceSpeed) fx = { ...fx, speed: 1 };
      }
    },
    // Age the particles by `dt` s now (a screenshot of an effect at a
    // given age, #221).
    advance(dt) {
      age(dt);
      stepSkatePool(skate, dt);
    },
    hold(on) {
      hold = Boolean(on);
      if (!on) forceSpeed = null;
    },
    clear() {
      resetSkatePool(skate);
      resetBurstPool(pool);
      fx = createFx();
      forceSpeed = null;
    },
    get info() {
      const skatePool = { sparks: skate.live, instances: skateInstanceCount(skate), spawned: { ...skate.spawned }, recycled: skate.recycled, clipped: skate.clipped, budget: skateBudget(policy), max: FX.burst.max };
      // `burstPool` (#492): the live burst particles, the cap, all spawns, the
      // spawns that took the slot of a live particle, and the most live.
      return { ...info, pool: skatePool, burstPool: { live: pool.live, max: pool.max, spawned: pool.spawned, recycled: pool.recycled, peak: pool.peak }, clock: { mode: clock.mode, time: clock.time, shown: clock.shown, stopLeft: clock.stopLeft, stops: clock.stops }, triggers: { ...info.triggers }, landings: { ...info.landings }, draws: lastDraws, enabled: policy.enabled, only: only ? [...only] : null, trim, cap: cap ? [...cap] : null, reducedMotion: reduced, policy: { ...policy }, speed: fx.speed, impactFrames: fx.impact.frames, visible: { screen: screenMesh.visible, bursts: burstMesh.visible } };
    },
    // The fill of the effect meshes now (#495): each rasterized fragment of
    // each effect quad adds 1 to a pixel of an offscreen target, with no
    // depth test and no discard, so the result is the upper limit of the
    // transparent pixel work. Returns the drawing buffer size, `fragments`
    // (the sum), `covered` (pixels with 1 quad or more), `maxLayers`, and
    // `fill` (fragments / pixels). A test hook: it makes a target and reads
    // it back, so the frame loop does not call it.
    measureOverdraw() {
      if (!renderer || !camera) return null;
      renderer.getDrawingBufferSize(size);
      const w = Math.max(1, Math.floor(size.x));
      const h = Math.max(1, Math.floor(size.y));
      if (!counter) {
        const count = (vertexShader, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: "void main() { gl_FragColor = vec4(1.0 / 255.0); }", transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, fog: false, lights: false });
        counter = { target: new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }), mats: [count(screenVertex, screenMat.uniforms), count(burstVertex, burstMat.uniforms)], pixels: new Uint8Array(w * h * 4) };
      }
      if (counter.target.width !== w || counter.target.height !== h) {
        counter.target.setSize(w, h);
        counter.pixels = new Uint8Array(w * h * 4);
      }
      const { target, mats, pixels } = counter;
      const prevTarget = renderer.getRenderTarget();
      const prevAuto = renderer.autoClear;
      const prevColor = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();
      const drawsBefore = draws;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = false;
      renderer.clear();
      [screenMesh, burstMesh].forEach((mesh, i) => {
        if (!mesh.visible) return;
        const mat = mesh.material;
        mesh.material = mats[i];
        renderer.render(mesh, camera);
        mesh.material = mat;
      });
      renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevColor, prevAlpha);
      renderer.autoClear = prevAuto;
      draws = drawsBefore;
      let fragments = 0;
      let covered = 0;
      let maxLayers = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const n = pixels[i];
        if (n === 0) continue;
        fragments += n;
        covered += 1;
        if (n > maxLayers) maxLayers = n;
      }
      return { width: w, height: h, fragments, covered, maxLayers, fill: fragments / (w * h), instances: { screen: screenMesh.visible ? screen.geo.instanceCount : 0, bursts: burstMesh.visible ? bursts.geo.instanceCount : 0 } };
    },
    // The fill of the effect quads now, with no GPU (#495, fx-fill.js): the
    // same number as `fill` of measureOverdraw(), from the instance arrays
    // and the camera matrices. Returns { fill, screen, bursts, byShape }:
    // parts of the screen. The object and its `byShape` are the same on each
    // call. A test and script hook: the frame loop does not call it.
    estimateFill() {
      if (renderer) renderer.getDrawingBufferSize(size);
      fillCam.view = camera.matrixWorldInverse.elements;
      fillCam.projection = camera.projectionMatrix.elements;
      camera.getWorldPosition(v);
      fillCam.position[0] = v.x;
      fillCam.position[1] = v.y;
      fillCam.position[2] = v.z;
      const b = burstMesh.visible ? burstFill(skateArrays, bursts.geo.instanceCount, fillCam, { trim, out: fillOut }) : burstFill(skateArrays, 0, fillCam, { trim, out: fillOut });
      const lines = screenMesh.visible ? screenFill({ seg: screen.arrays.seg.array, width: screen.arrays.width.array }, screen.geo.instanceCount, size.x, size.y) : 0;
      estimate.fill = b.fill + lines;
      estimate.screen = lines;
      estimate.bursts = b.fill;
      for (let i = 0; i < SHAPE_NAMES.length; i += 1) estimate.byShape[SHAPE_NAMES[i]] = b.byShape[i];
      return estimate;
    },
    meshes: [screenMesh, burstMesh],
    dispose() {
      counter?.target.dispose();
      for (const m of counter?.mats ?? []) m.dispose();
      watch.stop();
      scene?.remove(screenMesh);
      scene?.remove(burstMesh);
      screen.geo.dispose();
      bursts.geo.dispose();
      screenMat.dispose();
      burstMat.dispose();
    },
  };
}
