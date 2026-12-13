// The build-in: when a level loads, its buildings land one by one, the
// nearest to the skater first. Each building drops from above and grows
// from a small size to its full size. The method comes from MANIFEST
// (docs/research/2026-12-12-manifest-build-films.md): every building has a
// landing second, and one clock moves all of them.
//
// The geometry does not change. Each vertex gets one attribute, `buildIn`
// (x, y, z: the base of its building, w: the landing second), and the
// vertex shader moves the vertex from one time uniform. A vertex with no
// building is always landed. After the last landing the shader does
// nothing, so the final frame is exactly the scene without the build-in.
//
// The pure parts (the mode, the schedule, the attribute, the motion) have
// tests in build-in.test.js. patchBuildIn() puts the motion into a material.

// start: the first landing second; the first flight starts at start -
// flight, after the first frames show the ground. span: the seconds from the first to the
// last landing. flight: the seconds of each drop. drop: the start height of
// a drop, in meters. grow: the start size (a fraction). growPart: the part
// of the flight in which a building grows to its full size.
export const BUILD_IN = { start: 0.9, span: 3.2, flight: 0.7, drop: 18, grow: 0.15, growPart: 0.25 };

// The landing second of a vertex with no building: always landed.
export const LANDED = -1e4;

// "on" or "off". ?buildin=1 turns it on and ?buildin=0 turns it off. With no
// parameter it is on, but off in an automated browser, so the screenshot
// tests see the full level on the first frame.
export function buildInMode(param, { webdriver = false } = {}) {
  if (param === "0" || param === "off") return "off";
  if (param === "1" || param === "on") return "on";
  return webdriver ? "off" : "on";
}

// The center of a footprint: the middle of its bounding box.
function footprintCenter(outer) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of outer) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return [(minX + maxX) / 2, (minZ + maxZ) / 2];
}

// The landing second of each building: the nearest to `origin` ([x, z])
// lands first. The order sets the time, not the distance, so the counter
// goes up at a steady rate. Returns { landAt: Map id -> second, lands: the
// sorted seconds, total, end: the second the last drop stops }.
export function buildInSchedule(buildings, origin, { start = BUILD_IN.start, span = BUILD_IN.span, flight = BUILD_IN.flight } = {}) {
  const ranked = buildings
    .filter((b) => b.outer?.length >= 3)
    .map((b) => {
      const [x, z] = footprintCenter(b.outer);
      return { id: b.id, d: Math.hypot(x - origin[0], z - origin[1]) };
    })
    .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const landAt = new Map();
  const lands = [];
  const last = Math.max(ranked.length - 1, 1);
  ranked.forEach(({ id }, i) => {
    const t = start + (span * i) / last;
    landAt.set(id, t);
    lands.push(t);
  });
  const end = ranked.length ? lands[lands.length - 1] : 0;
  return { landAt, lands, total: ranked.length, end };
}

// The number of buildings landed at second `t` (a binary search).
export function landedCount(lands, t) {
  let lo = 0;
  let hi = lands.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lands[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// The base of each building over all its parts (the body, the facade kit,
// the depth parts, the mural): the middle of the bounding box in x and z,
// and the lowest y. All parts of one building grow about the same point,
// so they stay together in the drop. `meshes` have `positions` and
// `owners` ([id, first vertex, end vertex]).
export function ownerBases(meshes) {
  const box = new Map();
  for (const { positions, owners } of meshes) {
    for (const [id, a, b] of owners ?? []) {
      let r = box.get(id);
      if (!r) box.set(id, (r = [Infinity, Infinity, Infinity, -Infinity, -Infinity]));
      for (let v = a; v < b; v += 1) {
        const x = positions[v * 3];
        const y = positions[v * 3 + 1];
        const z = positions[v * 3 + 2];
        if (x < r[0]) r[0] = x;
        if (y < r[1]) r[1] = y;
        if (z < r[2]) r[2] = z;
        if (x > r[3]) r[3] = x;
        if (z > r[4]) r[4] = z;
      }
    }
  }
  const out = new Map();
  for (const [id, r] of box) out.set(id, [(r[0] + r[3]) / 2, r[1], (r[2] + r[4]) / 2]);
  return out;
}

// The buildIn attribute of one mesh: four floats a vertex. A vertex out of
// every owner range, or of a building with no landing second, is landed.
export function buildInAttribute(mesh, bases, landAt) {
  const count = mesh.positions.length / 3;
  const out = new Float32Array(count * 4);
  for (let v = 0; v < count; v += 1) out[v * 4 + 3] = LANDED;
  for (const [id, a, b] of mesh.owners ?? []) {
    const t = landAt.get(id);
    const base = bases.get(id);
    if (t === undefined || !base) continue;
    for (let v = a; v < b; v += 1) {
      out[v * 4] = base[0];
      out[v * 4 + 1] = base[1];
      out[v * 4 + 2] = base[2];
      out[v * 4 + 3] = t;
    }
  }
  return out;
}

function smoothstep(e0, e1, x) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

// The motion of a building at second `t`, with its landing second `landT`:
// { progress, scale, lift }. The shader does the same math (BUILD_IN_GLSL).
// Before its flight a building has scale 0 (it does not show). The drop
// speeds up like a fall: lift = drop * (1 - p^2).
export function buildInMotion(t, landT, { flight = BUILD_IN.flight, drop = BUILD_IN.drop, grow = BUILD_IN.grow, growPart = BUILD_IN.growPart } = {}) {
  const p = Math.min(Math.max((t - (landT - flight)) / flight, 0), 1);
  const scale = p <= 0 ? 0 : grow + (1 - grow) * smoothstep(0, growPart, p);
  return { progress: p, scale, lift: drop * (1 - p * p) };
}

// The vertex code. It goes before <project_vertex>, after every other edit
// of `transformed`, so the facade and the wind keep their own math.
export const BUILD_IN_GLSL = [
  "{",
  "  float biP = clamp((uBuildTime - (buildIn.w - BI_FLIGHT)) / BI_FLIGHT, 0.0, 1.0);",
  "  if (biP < 1.0) {",
  "    float biS = biP <= 0.0 ? 0.0 : BI_GROW + (1.0 - BI_GROW) * smoothstep(0.0, BI_GROW_PART, biP);",
  "    transformed = buildIn.xyz + (transformed - buildIn.xyz) * biS + vec3(0.0, BI_DROP * (1.0 - biP * biP), 0.0);",
  "  }",
  "}",
  "#include <project_vertex>",
].join("\n");

function glslFloat(x) {
  return Number.isInteger(x) ? `${x}.0` : String(x);
}

// Adds the build-in to a material. It keeps the material's own
// onBeforeCompile and program key. `time` is the shared uniform
// ({ value: seconds }).
export function patchBuildIn(material, time, opts = BUILD_IN) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = function onBuildIn(shader, renderer) {
    if (before) before.call(this, shader, renderer);
    shader.uniforms.uBuildTime = time;
    const defines = [
      `#define BI_FLIGHT ${glslFloat(opts.flight)}`,
      `#define BI_DROP ${glslFloat(opts.drop)}`,
      `#define BI_GROW ${glslFloat(opts.grow)}`,
      `#define BI_GROW_PART ${glslFloat(opts.growPart)}`,
    ].join("\n");
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 buildIn;\nuniform float uBuildTime;\n${defines}`)
      .replace("#include <project_vertex>", BUILD_IN_GLSL);
  };
  material.customProgramCacheKey = function buildInKey() {
    return `${key ? key.call(this) : ""}-buildin`;
  };
  return material;
}
