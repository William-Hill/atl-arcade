import * as THREE from "three";
// The sight cut: the props (the tree leaves, the trunks, the lamps) near
// the line from the camera to the skater dissolve, so the skater stays in
// view. The opening camera of the build-in (intro-camera.js) uses it while
// it flies down through the tree tops. With a strength of 0 it does
// nothing.
//
// The dissolve is a dither (interleaved gradient noise on the screen pixel):
// a part of the pixels is discarded, more near the line. It needs no
// transparency, so the draw order and the depth stay as they are.

// near, far: the radius in meters of the dissolve at the camera and at the
// skater (a cone: the leaves near the camera fill the most of the view).
// edge: the part of the radius over which it fades. end: the part of the
// line next to the skater that stays (the ground and the skater's place).
export const SIGHT_CUT = { near: 14, far: 2.5, edge: 0.2, end: 0.92 };

function smoothstep(e0, e1, x) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

// The part of the pixels discarded at `point` ([x, y, z]), for the line from
// `camera` to `target`. The shader does the same math (SIGHT_CUT_GLSL).
export function sightCutFade(point, camera, target, strength, { near = SIGHT_CUT.near, far = SIGHT_CUT.far, edge = SIGHT_CUT.edge, end = SIGHT_CUT.end } = {}) {
  if (strength <= 0) return 0;
  const ab = [target[0] - camera[0], target[1] - camera[1], target[2] - camera[2]];
  const ap = [point[0] - camera[0], point[1] - camera[1], point[2] - camera[2]];
  const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const h = len2 > 0 ? Math.min(Math.max((ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2, 0), 1) : 0;
  if (h > end) return 0;
  const d = Math.hypot(ap[0] - ab[0] * h, ap[1] - ab[1] * h, ap[2] - ab[2] * h);
  const radius = near + (far - near) * h;
  return (1 - smoothstep(radius * (1 - edge), radius, d)) * strength;
}

const VERTEX = [
  "vec4 cutWorld = vec4(transformed, 1.0);",
  "#ifdef USE_BATCHING",
  "cutWorld = batchingMatrix * cutWorld;",
  "#endif",
  "#ifdef USE_INSTANCING",
  "cutWorld = instanceMatrix * cutWorld;",
  "#endif",
  "vCutWorld = (modelMatrix * cutWorld).xyz;",
].join("\n");

export const SIGHT_CUT_GLSL = [
  "float cutStrength = uCutStrength * SC_ON;",
  "if (cutStrength > 0.0) {",
  "  vec3 cutAB = uCutTarget - cameraPosition;",
  "  vec3 cutAP = vCutWorld - cameraPosition;",
  "  float cutH = clamp(dot(cutAP, cutAB) / max(dot(cutAB, cutAB), 1e-6), 0.0, 1.0);",
  "  if (cutH <= SC_END) {",
  "    float cutD = length(cutAP - cutAB * cutH);",
  "    float cutR = mix(SC_NEAR, SC_FAR, cutH);",
  "    float cutFade = (1.0 - smoothstep(cutR * (1.0 - SC_EDGE), cutR, cutD)) * cutStrength;",
  "    float cutNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));",
  "    if (cutNoise < cutFade) discard;",
  "  }",
  "}",
].join("\n");

function glslFloat(x) {
  return Number.isInteger(x) ? `${x}.0` : String(x);
}

// The uniforms: the target (the skater) and the strength (0 to 1).
export function createSightCut() {
  return { uCutTarget: { value: [0, 0, 0] }, uCutStrength: { value: 0 } };
}

// Adds the sight cut to a material. It keeps the material's own
// onBeforeCompile and program key. The post chain normal pass (GTAO) needs
// it too, or the dissolved leaves still cast their AO and their ink. That
// pass draws every mesh with one material, so `gate` limits the cut to the
// vertices with the attribute sightCutOn = 1 (markSightCut()); give the
// material the default sightCutOn = 0 (defaultAttributeValues).
export function patchSightCut(material, uniforms, opts = SIGHT_CUT, { gate = false } = {}) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = function onSightCut(shader, renderer) {
    if (before) before.call(this, shader, renderer);
    shader.uniforms.uCutTarget = uniforms.uCutTarget;
    shader.uniforms.uCutStrength = uniforms.uCutStrength;
    const gateVertex = gate ? "\nattribute float sightCutOn;\nvarying float vCutOn;" : "";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vCutWorld;${gateVertex}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX}${gate ? "\nvCutOn = sightCutOn;" : ""}`);
    const defines = [gate ? "varying float vCutOn;\n#define SC_ON vCutOn" : "#define SC_ON 1.0", `#define SC_NEAR ${glslFloat(opts.near)}`, `#define SC_FAR ${glslFloat(opts.far)}`, `#define SC_EDGE ${glslFloat(opts.edge)}`, `#define SC_END ${glslFloat(opts.end)}`].join("\n");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying vec3 vCutWorld;\nuniform vec3 uCutTarget;\nuniform float uCutStrength;\n${defines}\nvoid main() {`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${SIGHT_CUT_GLSL}`);
  };
  material.customProgramCacheKey = function sightCutKey() {
    return `${key ? key.call(this) : ""}-sightcut${gate ? "-gated" : ""}`;
  };
  return material;
}

// Marks every vertex of `geometry` for a gated sight cut (patchSightCut).
export function markSightCut(geometry) {
  const count = geometry.attributes.position.count;
  geometry.setAttribute("sightCutOn", new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  return geometry;
}
