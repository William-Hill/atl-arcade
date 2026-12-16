import * as THREE from "three";
import { streamTurn } from "./stream-budget.js";
import { SURFACE_COLORS } from "../level/geo/geo-mesh.js";
import { MATERIAL_CLASSES } from "./pbr-palette.js";
import { DETAIL_GLSL, DETAIL_NORMAL, ENV_LIGHT, GROUND_ALBEDO, ROUGHNESS, litMaterial } from "./look.js";
import groundSets from "../../assets/ground/pbr/sets.json";
import { LAMP_POOL, bakeGroundLight, stampGardenShade } from "./ground-light.js";
import { WET_MAP_CODE, WHEEL_TRACKS, bakeWetMap } from "./wet-map.js";

// The ground of the pbr look (#158): five PBR sets (asphalt, concrete,
// trail, grass, brick), each an albedo, an OpenGL normal map, and a packed
// ORM map (R ambient occlusion, G roughness, B metalness), from CC0 scans
// (scripts/ground-textures-pbr.py, assets/ground/<set>/provenance.json).
//
// Each map is one WebGL2 texture array with a layer per set, from one WebP
// strip. So the ground is still one material and one draw call per tile, the
// shader needs 3 samplers (not 15), and it reads only the layer of its own
// surface kind.
//
// Tiers: "high" gets 512 px albedo, normal, and ORM layers;
// "small" (phone and low) gets 512 px albedo and ORM and no normal map.

const URLS = {
  "albedo-512.webp": new URL("../../assets/ground/pbr/albedo-512.webp", import.meta.url).href,
  "normal-512.webp": new URL("../../assets/ground/pbr/normal-512.webp", import.meta.url).href,
  "orm-512.webp": new URL("../../assets/ground/pbr/orm-512.webp", import.meta.url).href,
};

export const GROUND_LAYERS = groundSets.layers;
const layer = (id) => GROUND_LAYERS.indexOf(id);
const GRASS = layer("grass");

// Surface kind -> [layer, detail strength]. The same strengths as the toon
// surface (geo-view.js GROUND_OF); a brick path gets the brick pavers.
export const PBR_GROUND_OF = {
  ground: [layer("grass"), 0.6],
  park: [layer("grass"), 0.65],
  street: [layer("asphalt"), 0.8],
  path: [layer("concrete"), 0.8],
  sidewalk: [layer("concrete"), 0.8],
  trail: [layer("trail"), 0.7],
  patchDark: [layer("asphalt"), 0.8],
  patchLight: [layer("asphalt"), 0.8],
  iron: [layer("asphalt"), 0.4],
  bike: [layer("asphalt"), 0.5],
  brick: [layer("brick"), 0.8],
};

// The lowest roughness of each layer: the low end of its material class
// (pbr-palette.js). A smoother ground reflects the bright sky at a low angle
// and gives a white haze.
const CLASS_OF = { asphalt: "asphalt", concrete: "concrete", trail: "concrete", grass: "grass", brick: "brick" };
export const GROUND_ROUGHNESS_FLOOR = GROUND_LAYERS.map((id) => MATERIAL_CLASSES[CLASS_OF[id]].roughness[0]);

// The albedo factor of the surface material (a darker ground, toward real
// asphalt and soil; see createSurfaceMaterial in geo-view.js).
export const GROUND_COLOR_SCALE = 0.72;

// The lawn in the pbr look (#197). The grass scan in full sun read as one
// lime green (screen mean #69ad40). So the grass layer gets:
// - `saturation`: the part of its chroma that stays (linear, about the luma),
//   and `value`: an albedo factor, so a sunlit lawn reads mid green;
// - a low-frequency change over tens of meters (`scales`, m): the value
//   +-`valueSwing` and a hue shift +-`hueSwing` (warmer and drier, or cooler
//   and fuller), in the shader, with no extra draw call;
// - mulch and bare soil under each tree (ground-light.js, G channel).
export const LAWN = {
  saturation: 0.85,
  value: 0.8,
  valueSwing: 0.1,
  hueSwing: 0.07,
  scales: [41, 13],
  // Linear albedo of the bark mulch and of the bare soil.
  mulch: [0.075, 0.05, 0.032],
  soil: [0.13, 0.095, 0.062],
};

// The lamp pools at night (#196): the light of a pool center on the ground
// (an irradiance factor) at uLit 1. The pool color is LAMP_POOL.color.
export const LAMP_POOL_LIGHT = 3.2;

const LUMA = [0.2126, 0.7152, 0.0722];
const glslVec3 = (v) => `vec3(${v.map((x) => x.toFixed(4)).join(", ")})`;

// Pure: the lawn albedo factor of a mean linear color `c`: less chroma and
// a lower value (LAWN.saturation, LAWN.value). The shader does the same.
export function lawnTone(c) {
  const l = c.reduce((s, v, i) => s + v * LUMA[i], 0);
  return c.map((v) => (l + (v - l) * LAWN.saturation) * LAWN.value);
}

// Pure: the tier of the pbr ground: "high", "small", or null (no maps).
export function pbrGroundTier(quality, enabled = true) {
  if (!enabled) return null;
  return quality === "high" ? "high" : "small";
}

// Pure: the files of a tier, from sets.json.
export function groundFiles(tier) {
  return groundSets.tiers[tier].files;
}

// Pure: the download (bytes) and GPU memory (RGBA8 with mips) of a tier.
export function groundBudget(tier) {
  const t = groundSets.tiers[tier];
  return { bytes: t.totalBytes, gpuBytes: t.totalGpuBytes, files: { ...t.files } };
}

// Pure: the mean linear albedo of a surface kind in the pbr look (art color
// x 0.72 x GROUND_ALBEDO of its layer). The scan detail is divided by its
// own mean, so this is the mean of the pixels too.
// The grass layer gets the lawn tone (LAWN) on top.
export function groundAlbedo(kind) {
  const [l] = PBR_GROUND_OF[kind];
  const c = SURFACE_COLORS[kind].map((v, i) => v * GROUND_COLOR_SCALE * GROUND_ALBEDO[l][i]);
  return l === GRASS ? lawnTone(c) : c;
}

// A texture array that starts as 1x1 layers of `fill` (RGBA 0..255 per
// layer), so the shader compiles and draws at once, and swaps in the strip
// when it has loaded. Each layer is stored upside down in the strip, so
// with flipY off it reads as a 2D map with flipY on.
// The anisotropic filtering of the ground arrays by tier. Software and
// phone GPUs pay for each extra sample on most of the screen: on SwiftShader
// the phone ground took 1048 ms at 8x and 668 ms at 2x, with no visible
// change at skating height (#191).
export const GROUND_ANISOTROPY = { high: 8, small: 2 };

// Cuts of the ground shader for pbr lite (#246), each a shader define:
// - "oneAlbedo": no second, larger albedo sample against the tile repeat.
//   On the phone tier that sample was about 16 % of the frame in the play
//   view (docs/perf/246/README.md), and the frames with and without it
//   look the same at skating height.
// Tried and not kept (each under 3 %, inside the noise): the mean roughness
// and AO in place of the ORM sample, and a lawn with no slow value and hue
// change.
// - "noPuddles": the uniform wetness of the small tier on the high tier
//   too (a before and after check of #450 in one build).
export const GROUND_CUTS = { oneAlbedo: "GROUND_ONE_ALBEDO", noPuddles: "GROUND_NO_PUDDLES" };

// The wet ground in rain (#450), on the high tier only. The small tier
// (phone and low) keeps one wetness for the whole ground: darker by
// WET.dark and smoother by WET.smooth at uWet 1.
// On the high tier the water collects:
// - in the gutters: `gutter` m from the street edge, from min to max along
//   the street (world noise), from the street depth map (wet-map.js);
// - in the wheel tracks (wet-map.js WHEEL_TRACKS), `track` m wide, in
//   stretches, at `trackFill` of a puddle;
// - in the low spots: world noise over `lowScales` m, over a level that
//   rises with the wetness (`low`: the noise level at uWet 0 and at 1).
//   `lowShift` lowers the water level of a layer: a sidewalk drains better
//   than a street, and grass gets no standing water.
// The raised aggregate (the scan AO over its mean) stays above the water
// and stays rougher (`raisedRough`). Standing water has the roughness
// `water` and the albedo factor `waterDark`, and a flat normal. A puddle
// forms only over `puddleWet` (the wetness ramp).
export const WET = {
  dark: 0.72,
  smooth: 0.3,
  raisedRough: 0.6,
  water: 0.06,
  waterDark: 0.7,
  puddleWet: [0.25, 0.7],
  gutter: [0.35, 1.1],
  track: 0.14,
  trackFill: 0.75,
  low: [0.8, 0.62],
  lowScales: [5.3, 1.9],
  // Asphalt, concrete, trail, grass, brick (GROUND_LAYERS order).
  lowShift: { asphalt: 0, concrete: 0.12, trail: 0.03, grass: 1, brick: 0.08 },
};

// Pure: true when the ground material of `tier` and `cuts` draws puddles.
export function groundPuddles(tier, cuts = []) {
  return tier === "high" && !cuts.includes("noPuddles");
}

// Returns the uniform and a function that starts the download (#190: the
// caller decides when).
function loadArray(url, fill, { srgb = false, onLoad, anisotropy = 8 } = {}) {
  const n = GROUND_LAYERS.length;
  const data = new Uint8Array(n * 4);
  fill.forEach((rgba, i) => data.set(rgba, i * 4));
  const holder = { value: arrayTexture({ data, width: 1, height: 1, depth: n }, srgb, false, anisotropy) };
  const done = async (image) => {
    // Charge the full upload to this turn. Just swapping the uniform
    // can leave all three array uploads for the same visible draw.
    if (onLoad) await streamTurn();
    const t = arrayTexture({ data: image, width: image.width, height: image.height / n, depth: n }, srgb, true, anisotropy);
    holder.value.dispose();
    holder.value = t;
    onLoad?.(t);
  };
  const load = () =>
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.blob();
      })
      .then((blob) => createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }))
      .then(done)
      .catch((err) => console.warn(`pbr ground: ${url}: ${err}`));
  return [holder, load];
}

function arrayTexture(image, srgb, mips, anisotropy = 8) {
  const t = new THREE.DataArrayTexture(image.data, image.width, image.height, image.depth);
  t.image = image;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = anisotropy;
  t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// A 1x1 R8 map with the byte 0: the bottom of the depth range, "not a street".
function notStreetMap() {
  const t = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

function blackMap() {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

const srgb8 = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));

// The pbr surface material. One material for every ground tile, as the toon
// surface. `tier` is "high" or "small". `defer(load)` starts the map
// downloads (late-load.js run()); by default they start at once. Until the
// maps load, each layer has the mean color of its scan.
// `anisotropy` overrides the tier's GROUND_ANISOTROPY (an A/B check).
// `cuts` (pbr lite, #246) is a list of GROUND_CUTS names.
export function createPbrSurfaceMaterial({ tier = "high", defer = (load) => load(), prepareTexture, anisotropy: anisotropyOption = null, cuts = [] } = {}) {
  const mat = litMaterial("pbr", { vertexColors: true }, { roughness: ROUGHNESS.ground, envLight: ENV_LIGHT.ground });
  mat.color.setScalar(GROUND_COLOR_SCALE);
  const files = groundFiles(tier);
  const sets = groundSets.sets;
  const normal = Boolean(files.normal);
  mat.defines = normal ? { GROUND_NORMAL: 1 } : {};
  // Own keys only: the names can come from the address (?groundcuts).
  const defines = cuts.filter((c) => Object.hasOwn(GROUND_CUTS, c)).map((c) => GROUND_CUTS[c]);
  for (const d of defines) mat.defines[d] = 1;
  const puddles = groundPuddles(tier, cuts);
  if (puddles) mat.defines.GROUND_PUDDLES = 1;
  const kinds = Object.keys(PBR_GROUND_OF);
  const anisotropy = anisotropyOption ?? GROUND_ANISOTROPY[tier] ?? 8;
  const [albedo, loadAlbedo] = loadArray(URLS[files.albedo], sets.map((s) => [...s.meanLinear.map(srgb8), 255]), { srgb: true, anisotropy, onLoad: prepareTexture });
  const [orm, loadOrm] = loadArray(URLS[files.orm], sets.map((s) => [Math.round(s.aoMean * 255), Math.round(s.roughMean * 255), 0, 255]), { anisotropy, onLoad: prepareTexture });
  const [normalMap, loadNormal] = normal ? loadArray(URLS[files.normal], sets.map(() => [128, 128, 255, 255]), { anisotropy, onLoad: prepareTexture }) : [null, null];
  const uniforms = {
    uGroundAlbedo: albedo,
    uGroundOrm: orm,
    uGroundMean: { value: sets.map((s) => new THREE.Vector3(...s.meanLinear)) },
    uGroundAoMean: { value: sets.map((s) => s.aoMean) },
    uGroundTile: { value: sets.map((s) => s.tileMeters) },
    uGroundTint: { value: GROUND_ALBEDO.map((c) => new THREE.Vector3(...c)) },
    uGroundRoughFloor: { value: GROUND_ROUGHNESS_FLOOR },
    uGroundNormalK: { value: DETAIL_NORMAL.ground },
    uKindColor: { value: kinds.map((k) => new THREE.Vector3(...SURFACE_COLORS[k])) },
    uKindSet: { value: kinds.map((k) => PBR_GROUND_OF[k][0]) },
    uKindStrength: { value: kinds.map((k) => PBR_GROUND_OF[k][1]) },
    // The ground wetness (src/render/weather-view.js): 0 dry, 1 soaked.
    uWet: { value: 0 },
    // The window light of the weather (0 day, 1 night): the lamp pools.
    uLit: { value: 0 },
    // The ground light map (ground-light.js) and its box: x0, z0, 1 / the
    // width and 1 / the depth in m. A black 1x1 map until the props load.
    uGroundLight: { value: blackMap() },
    uGroundLightBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    // The street depth map (wet-map.js) and its box, as uGroundLightBox.
    // A 1x1 map of "not a street" until the first rain.
    uWetMap: { value: notStreetMap() },
    uWetMapBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  if (normal) uniforms.uGroundNormal = normalMap;
  Promise.resolve(defer(() => Promise.all([loadAlbedo(), loadOrm(), loadNormal?.()]))).catch((err) => console.warn(`pbr ground: ${err}`));
  mat.userData.uWet = uniforms.uWet;
  mat.userData.uLit = uniforms.uLit;
  // Bakes the ground light map from the prop placements (the lamps and the
  // trees) and swaps it in. Returns the map info, or null.
  mat.userData.setGroundLight = (placements) => {
    const map = bakeGroundLight(placements);
    if (!map) return null;
    const { x0, z0, texel, width, height } = map.grid;
    const t = new THREE.DataTexture(map.data, width, height, THREE.RGFormat);
    t.unpackAlignment = 2;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    uniforms.uGroundLight.value.dispose();
    uniforms.uGroundLight.value = t;
    uniforms.uGroundLightBox.value.set(x0, z0, 1 / (width * texel), 1 / (height * texel));
    mat.userData.groundLight = { pools: map.pools, patches: map.patches, width, height, texel, gpuBytes: width * height * 2 };
    mat.userData.shadeGardens = (beds) => {
      const counts = stampGardenShade(map, beds);
      if (counts.shrubs || counts.meadow) t.needsUpdate = true;
      Object.assign(mat.userData.groundLight, counts);
    };
    return mat.userData.groundLight;
  };
  // Bakes the street depth map from the level strips and swaps it in
  // (geo-view.js calls it at the first rain, so a dry load does not pay
  // for it). Returns the map info, or null.
  mat.userData.puddles = puddles;
  mat.userData.setWetMap = (strips) => {
    if (!puddles) return null;
    const t0 = globalThis.performance?.now() ?? 0;
    const map = bakeWetMap(strips);
    if (!map) return null;
    const { x0, z0, texel, width, height } = map.grid;
    const t = new THREE.DataTexture(map.data, width, height, THREE.RedFormat);
    t.unpackAlignment = 1;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    uniforms.uWetMap.value.dispose();
    uniforms.uWetMap.value = t;
    uniforms.uWetMapBox.value.set(x0, z0, 1 / (width * texel), 1 / (height * texel));
    mat.userData.wetMap = { width, height, texel, gpuBytes: width * height, bakeMs: Math.round((globalThis.performance?.now() ?? 0) - t0) };
    return mat.userData.wetMap;
  };
  mat.userData.groundTier = tier;
  mat.userData.groundTextures = () => [uniforms.uGroundAlbedo.value, uniforms.uGroundOrm.value, ...(normal ? [uniforms.uGroundNormal.value] : [])];
  const n = GROUND_LAYERS.length;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGroundXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vGroundXZ;
uniform highp sampler2DArray uGroundAlbedo;
uniform highp sampler2DArray uGroundOrm;
#ifdef GROUND_NORMAL
uniform highp sampler2DArray uGroundNormal;
uniform float uGroundNormalK[${n}];
#endif
uniform vec3 uGroundMean[${n}];
uniform float uGroundAoMean[${n}];
uniform float uGroundTile[${n}];
uniform vec3 uGroundTint[${n}];
uniform float uGroundRoughFloor[${n}];
uniform vec3 uKindColor[${kinds.length}];
uniform float uKindSet[${kinds.length}];
uniform float uKindStrength[${kinds.length}];
uniform float uWet;
uniform float uLit;
uniform sampler2D uGroundLight;
uniform vec4 uGroundLightBox;
#ifdef GROUND_PUDDLES
uniform sampler2D uWetMap;
uniform vec4 uWetMapBox;
// The standing water of this pixel (0..1, #450) and its raised aggregate.
float groundWater = 0.0;
float groundRaised = 0.0;
const float groundLowShift[${n}] = float[${n}](${GROUND_LAYERS.map((id) => WET.lowShift[id].toFixed(3)).join(", ")});
#endif
// The lamp light of this pixel (ground-light.js R channel).
float groundLamp = 0.0;
// Value noise in 0..1 over world x and z, for the lawn and the mulch edge.
float groundHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float groundNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), f.x), mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// The ground layer of this pixel, the weight of its detail, its UV and
// UV gradients, and its ORM sample.
int groundSet = -1;
float groundK = 0.0;
vec2 groundUv;
vec2 groundDx;
vec2 groundDy;
vec3 groundOrm = vec3(1.0, 1.0, 0.0);
${DETAIL_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  // The gradients first, in uniform control flow: the layers have their
  // own tile sizes, so the mip level comes from the world position.
  vec2 dx = dFdx(vGroundXZ);
  vec2 dy = dFdy(vGroundXZ);
#ifdef GROUND_PUDDLES
  // The depth into the street (m) and its screen gradient, also in uniform
  // control flow (uWet is a uniform). The gradient fades the thin wheel
  // tracks out where they get smaller than a pixel, so they do not shimmer.
  float streetDepth = -1.0;
  float streetDepthW = 1.0;
  if (uWet > 0.0) {
    streetDepth = texture2D(uWetMap, (vGroundXZ - uWetMapBox.xy) * uWetMapBox.zw).r * ${(255 * WET_MAP_CODE.step).toFixed(3)} - ${WET_MAP_CODE.offset.toFixed(3)};
    streetDepthW = fwidth(streetDepth);
  }
#endif
  // The surface kind from its art color (each kind has its own color).
  float strength = 0.0;
  for (int i = 0; i < ${kinds.length}; i++) {
    if (distance(vColor.rgb, uKindColor[i]) < 0.01) { groundSet = int(uKindSet[i] + 0.5); strength = uKindStrength[i]; }
  }
  if (groundSet >= 0) {
    float tile = uGroundTile[groundSet];
    float L = float(groundSet);
    groundUv = vGroundXZ / tile;
    groundDx = dx / tile;
    groundDy = dy / tile;
    vec3 mean = uGroundMean[groundSet];
    vec3 a = textureGrad(uGroundAlbedo, vec3(groundUv, L), groundDx, groundDy).rgb / mean;
    // A second, rotated, larger sample breaks the tile repeat.
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    float big = 1.0 / 4.7;
#ifdef GROUND_ONE_ALBEDO
    vec3 b = vec3(1.0);
#else
    vec3 b = textureGrad(uGroundAlbedo, vec3(rot * groundUv * big, L), rot * groundDx * big, rot * groundDy * big).rgb / mean;
#endif
    vec3 det = clamp(a * mix(vec3(1.0), b, 0.45), 0.3, 2.5);
    float fade = 1.0 - smoothstep(90.0, 280.0, length(vViewPosition));
    // The scans are sampled in world x and z, so a vertical face (a curb
    // side) gets streaks. Only a face that points up gets the detail.
    fade *= smoothstep(0.5, 0.85, dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
    groundK = strength * fade;
    diffuseColor.rgb *= mix(vec3(1.0), det, groundK) * uGroundTint[groundSet];
    groundOrm = textureGrad(uGroundOrm, vec3(groundUv, L), groundDx, groundDy).rgb;
#ifdef GROUND_PUDDLES
    if (uWet > 0.0 && groundSet != ${GRASS}) {
      // The water level of the low spots rises with the wetness. All in
      // world x and z, so the puddles stay in place when the camera moves.
      float lowAt = mix(${WET.low[0].toFixed(3)}, ${WET.low[1].toFixed(3)}, uWet) + groundLowShift[groundSet];
      float n = groundNoise(vGroundXZ / ${WET.lowScales[0].toFixed(2)} + 3.1) * 0.65 + groundNoise(vGroundXZ / ${WET.lowScales[1].toFixed(2)} + 11.7) * 0.35;
      float fill = smoothstep(lowAt, lowAt + 0.12, n);
      if (groundSet == ${layer("asphalt")} && streetDepth > -0.5) {
        // The gutter: a band of water along the street edge, wider in some
        // stretches.
        float gw = mix(${WET.gutter[0].toFixed(2)}, ${WET.gutter[1].toFixed(2)}, groundNoise(vGroundXZ / 3.7 + 23.0)) * (0.6 + 0.4 * uWet);
        fill = max(fill, 1.0 - smoothstep(gw * 0.5, gw, streetDepth));
        // The wheel tracks, in stretches.
        float lane = abs(mod(streetDepth, ${(WHEEL_TRACKS.lane / 2).toFixed(3)}) - ${WHEEL_TRACKS.track.toFixed(3)});
        float track = (1.0 - smoothstep(${WET.track.toFixed(3)}, ${(WET.track * 2.2).toFixed(3)}, lane)) * smoothstep(0.6, 1.0, streetDepth);
        track *= 1.0 - smoothstep(0.08, 0.25, streetDepthW);
        track *= smoothstep(0.4, 0.7, groundNoise(vGroundXZ / 2.6 + 41.0));
        fill = max(fill, track * ${WET.trackFill.toFixed(3)});
      }
      // The raised aggregate (the scan AO over its mean) stays out of the
      // water. Only a face that points up holds water.
      float relief = (groundOrm.r / uGroundAoMean[groundSet] - 1.0) * groundK;
      float upFace = smoothstep(0.5, 0.85, dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
      groundWater = smoothstep(0.4, 0.7, fill - relief * 1.2) * upFace * smoothstep(${WET.puddleWet[0].toFixed(3)}, ${WET.puddleWet[1].toFixed(3)}, uWet);
      groundRaised = smoothstep(0.0, 0.25, relief) * (1.0 - groundWater);
    }
#endif
  }
  vec2 lightUv = (vGroundXZ - uGroundLightBox.xy) * uGroundLightBox.zw;
  vec2 groundLightMap = texture2D(uGroundLight, lightUv).rg;
  groundLamp = groundLightMap.r;
  if (groundSet == ${GRASS}) {
    // The lawn (#197): less chroma and value, then a slow change in value
    // and hue over tens of meters.
    float lum = dot(diffuseColor.rgb, vec3(${LUMA.join(", ")}));
    diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, ${LAWN.saturation.toFixed(3)}) * ${LAWN.value.toFixed(3)};
    float nv = groundNoise(vGroundXZ / ${LAWN.scales[0].toFixed(1)}) * 0.65 + groundNoise(vGroundXZ / ${LAWN.scales[1].toFixed(1)} + 17.0) * 0.35;
    float nh = groundNoise(vGroundXZ / ${(LAWN.scales[0] * 1.3).toFixed(1)} + 41.0);
    float hue = (nh * 2.0 - 1.0) * ${LAWN.hueSwing.toFixed(3)};
    diffuseColor.rgb *= (1.0 + (nv * 2.0 - 1.0) * ${LAWN.valueSwing.toFixed(3)}) * vec3(1.0 + hue, 1.0, 1.0 - hue * 1.4);
    // Keep a grassy fringe. The weaker shrub stamps mostly shade the
    // grass, while a trunk sits in a deeper pocket of exposed earth.
    if (groundLightMap.g > 0.0) {
      float weight = groundLightMap.g * (1.0 - smoothstep(120.0, 300.0, length(vViewPosition)));
      float edge = groundNoise(vGroundXZ * 1.7) - 0.5;
      float m = smoothstep(0.18, 0.91, weight + edge * 0.31);
      float grain = 0.8 + 0.4 * groundNoise(vGroundXZ * 5.3);
      vec3 bed = mix(${glslVec3(LAWN.mulch)}, ${glslVec3(LAWN.soil)}, smoothstep(0.35, 0.65, groundNoise(vGroundXZ / 9.0 + 5.0))) * grain;
      diffuseColor.rgb = mix(diffuseColor.rgb, bed, m) * (1.0 - 0.38 * weight);
    }
  }
  // A soaked street is darker. Standing water is darker again (#450).
  diffuseColor.rgb *= mix(1.0, ${WET.dark.toFixed(2)}, uWet);
#ifdef GROUND_PUDDLES
  diffuseColor.rgb *= mix(1.0, ${WET.waterDark.toFixed(2)}, groundWater);
#endif
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
if (groundSet >= 0) roughnessFactor = mix(roughnessFactor, max(groundOrm.g, uGroundRoughFloor[groundSet]), groundK);
#ifdef GROUND_PUDDLES
// A wet ground: the raised aggregate stays rougher, and standing water is
// almost a mirror (#450).
roughnessFactor *= mix(1.0, mix(${WET.smooth.toFixed(2)}, ${WET.raisedRough.toFixed(2)}, groundRaised), uWet);
roughnessFactor = mix(roughnessFactor, ${WET.water.toFixed(3)}, groundWater);
#else
roughnessFactor *= mix(1.0, ${WET.smooth.toFixed(2)}, uWet);
#endif`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
if (groundSet >= 0) metalnessFactor = mix(metalnessFactor, groundOrm.b, groundK);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
#ifdef GROUND_NORMAL
if (groundSet >= 0 && groundK > 0.0) {
  vec3 sn = textureGrad(uGroundNormal, vec3(groundUv, float(groundSet)), groundDx, groundDy).rgb;
  vec3 d = (sn - vec3(0.5, 0.5, 1.0)) * groundK;
  d.xy *= uGroundNormalK[groundSet];
#ifdef GROUND_PUDDLES
  // Standing water has a flat top.
  d *= 1.0 - groundWater;
#endif
  // The map u grows along world x and v along world z (vGroundXZ).
  vec3 tu = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
  vec3 tv = (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
  normal = detailNormal(normal, tu, tv, vec3(0.5, 0.5, 1.0) + d, 1.0);
}
#endif`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
// The lamp pools at night (#196): the lamp light on the ground albedo,
// with no real light. Dark between the pools.
totalEmissiveRadiance += diffuseColor.rgb * ${glslVec3(LAMP_POOL.color)} * (groundLamp * uLit * ${LAMP_POOL_LIGHT.toFixed(2)});`,
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
// The scan AO on the sky light only (the sun is direct light), over its
// mean, so the mean shade of the ground stays where the palette put it.
if (groundSet >= 0) {
  float ao = mix(1.0, clamp(groundOrm.r / uGroundAoMean[groundSet], 0.0, 1.4), groundK);
  reflectedLight.indirectDiffuse *= ao;
  reflectedLight.indirectSpecular *= ao;
}`,
      );
  };
  mat.customProgramCacheKey = () => `surface-pbr-ground-v2-${tier}-${defines.join("+")}${puddles ? "-puddles" : ""}`;
  return mat;
}
