// The fill of the effect quads (#495): the pure part. No Three.js here.
//
// The effect layer draws transparent quads. A phone GPU pays for each
// pixel of each quad, also for the pixels that the fragment shader throws
// away. This module calculates that pixel work from the instance arrays of
// the 2 effect meshes and the camera matrices, with no GPU:
// - `fill`: the area of the quads on the screen, as a part of the screen
//   (1 = each pixel one time). Quads that overlap count again, so this is
//   the transparent pixel work, not the covered area;
// - the same number for each shape (star, ring, petal, spark, puff, streak,
//   ribbon) and for the screen mesh (speed lines and impact spikes).
//
// The number is the upper limit: the depth test of the burst mesh hides the
// quads behind a wall, and this module does not know the walls.
// measureOverdraw() of effects-view.js counts the same fragments on the GPU,
// and the Playwright spec of #495 compares the 2 numbers.
//
// The module also holds the quad trim. A burst shape does not fill its
// quad: a wall spark is a streak in the middle fifth of it. QUAD_EXTENT is
// the part of the quad that can have a visible pixel. The vertex shader
// makes the quad that size, so the picture does not change and the GPU
// rasterizes fewer pixels.

// The shape codes of the burst mesh (burst-pool.js BURST_SHAPES and
// skate-fx.js SKATE_SHAPES), by code.
export const SHAPE_NAMES = ["star", "ring", "petal", "spark", "puff", "streak", "ribbon"];

// The half extent [x, y] of the visible part of each billboard shape, as a
// part of the full quad. Each value comes from the fragment shader of the
// burst mesh (effects-view.js): outside this box the alpha is 0.
// - star: the tips end at r = 0.36 + 0.6 = 0.96. One tip is on the y axis;
//   the 2 tips at the sides end at x = 0.96 × cos(18°) = 0.913;
// - ring: the band ends at r = 0.82 + 0.07 + 0.06 = 0.95;
// - petal: an ellipse, length(uv × (1, 1.8)) < 0.9;
// - spark: a streak, length(uv × (1, 5)) < 1;
// - puff: a soft disc. Its alpha is under 0.003 (the limit of the shader)
//   from r = 0.974.
// The streak and the ribbon of skate-fx.js have their own geometry and no
// trim.
export const QUAD_EXTENT = [
  [0.92, 0.96],
  [0.95, 0.95],
  [0.9, 0.5],
  [1, 0.2],
  [0.975, 0.975],
];

// Pure: the half extent of the quad of a shape code. `trim` false gives the
// full quad (the state before #495).
export function quadExtent(shape, trim = true) {
  const e = trim ? QUAD_EXTENT[shape] : null;
  return e ?? [1, 1];
}

// Pure: the GLSL lines that set `ext` (a vec2) from `shape` (a float), from
// QUAD_EXTENT, so the shader and this module use the same numbers.
export function quadExtentGlsl(shapeVar = "shape", outVar = "ext") {
  const f = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
  return QUAD_EXTENT.map(([x, y], code) => `${code ? "else " : ""}if (${shapeVar} < ${code}.5) ${outVar} = vec2(${f(x)}, ${f(y)});`).join("\n      ");
}

const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];
// The 4 corners of the screen quads: x from 0 to 1 along the segment.
const SCREEN_CORNERS = [0, -1, 1, -1, 1, 1, 0, 1];
// Work arrays: a polygon of up to 12 points [x, y, w] in clip space.
const polyA = new Float64Array(36);
const polyB = new Float64Array(36);
const W_MIN = 1e-5;

// One side of the clip volume. `side` 0: w > W_MIN; 1: x > -w; 2: x < w;
// 3: y > -w; 4: y < w. Returns the signed distance of a point.
function inside(side, x, y, w) {
  if (side === 0) return w - W_MIN;
  if (side === 1) return x + w;
  if (side === 2) return w - x;
  if (side === 3) return y + w;
  return w - y;
}

// Clip the polygon in `src` (n points) to one side, into `dst`. Returns the
// number of points.
function clipSide(src, n, dst, side) {
  let m = 0;
  for (let i = 0; i < n; i += 1) {
    const a = i * 3;
    const b = ((i + 1) % n) * 3;
    const da = inside(side, src[a], src[a + 1], src[a + 2]);
    const db = inside(side, src[b], src[b + 1], src[b + 2]);
    if (da >= 0) {
      dst[m * 3] = src[a];
      dst[m * 3 + 1] = src[a + 1];
      dst[m * 3 + 2] = src[a + 2];
      m += 1;
    }
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      dst[m * 3] = src[a] + (src[b] - src[a]) * t;
      dst[m * 3 + 1] = src[a + 1] + (src[b + 1] - src[a + 1]) * t;
      dst[m * 3 + 2] = src[a + 2] + (src[b + 2] - src[a + 2]) * t;
      m += 1;
    }
  }
  return m;
}

// Pure: the part of the screen that a polygon covers. `clip` holds `n`
// points [x, y, w] in clip space, in order around the polygon. The polygon
// is cut to the screen and to the front of the camera. 1 = the full screen.
export function clipArea(clip, n = clip.length / 3) {
  let src = polyA;
  let dst = polyB;
  for (let i = 0; i < n * 3; i += 1) src[i] = clip[i];
  let count = n;
  for (let side = 0; side < 5 && count > 0; side += 1) {
    count = clipSide(src, count, dst, side);
    const swap = src;
    src = dst;
    dst = swap;
  }
  if (count < 3) return 0;
  // The shoelace sum in NDC. The screen is 2 × 2 there.
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    const a = i * 3;
    const b = ((i + 1) % count) * 3;
    sum += (src[a] / src[a + 2]) * (src[b + 1] / src[b + 2]) - (src[b] / src[b + 2]) * (src[a + 1] / src[a + 2]);
  }
  return Math.abs(sum) / 8;
}

const quad = new Float64Array(12);

// A world point through the view matrix `v` and the projection matrix `p`
// (16 numbers each, in columns, as Matrix4.elements) into corner `i` of
// `quad`. `ox`, `oy` are an offset in view space (a billboard).
function project(i, x, y, z, v, p, ox = 0, oy = 0) {
  const vx = v[0] * x + v[4] * y + v[8] * z + v[12] + ox;
  const vy = v[1] * x + v[5] * y + v[9] * z + v[13] + oy;
  const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
  const vw = v[3] * x + v[7] * y + v[11] * z + v[15];
  quad[i * 3] = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
  quad[i * 3 + 1] = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
  quad[i * 3 + 2] = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
}

// An empty result of burstFill(). Give it again as `out`, so a run makes no
// object for each frame.
export function createFill() {
  return { fill: 0, instances: 0, byShape: new Float64Array(SHAPE_NAMES.length), countByShape: new Uint16Array(SHAPE_NAMES.length) };
}

// Pure: the fill of the first `count` instances of the burst mesh. `a` is
// { center, params, orient, axis } (the instance arrays of effects-view.js),
// `cam` is { view, projection, position }: the 2 matrices as 16 numbers in
// columns and the camera position [x, y, z]. The function does the work of
// the vertex shader of the burst mesh for each corner. `trim` false gives
// the full quads. Returns `out`: { fill, instances, byShape, countByShape }.
export function burstFill(a, count, cam, { trim = true, out = createFill() } = {}) {
  out.fill = 0;
  out.instances = count;
  out.byShape.fill(0);
  out.countByShape.fill(0);
  const v = cam.view;
  const p = cam.projection;
  for (let i = 0; i < count; i += 1) {
    const cx = a.center[i * 3];
    const cy = a.center[i * 3 + 1];
    const cz = a.center[i * 3 + 2];
    const size = a.params[i * 4];
    const shape = Math.round(a.params[i * 4 + 2]);
    const o0 = a.orient[i * 2];
    const o1 = a.orient[i * 2 + 1];
    if (shape >= 5) {
      // A streak or a ribbon: a quad along `axis`.
      const ax = a.axis[i * 3];
      const ay = a.axis[i * 3 + 1];
      const az = a.axis[i * 3 + 2];
      let sx;
      let sy;
      let sz;
      if (shape >= 6) {
        // cross(up, axis): flat on the ground.
        sx = az;
        sy = 0;
        sz = -ax;
      } else {
        // cross(axis, camera - center): the width faces the camera.
        const tx = cam.position[0] - cx;
        const ty = cam.position[1] - cy;
        const tz = cam.position[2] - cz;
        sx = ay * tz - az * ty;
        sy = az * tx - ax * tz;
        sz = ax * ty - ay * tx;
      }
      const len = Math.hypot(sx, sy, sz);
      if (len > 1e-6) {
        sx /= len;
        sy /= len;
        sz /= len;
      } else {
        sx = 1;
        sy = 0;
        sz = 0;
      }
      for (let c = 0; c < 4; c += 1) {
        const kx = CORNERS[c * 2];
        const ky = CORNERS[c * 2 + 1];
        const fade = o0 + (o1 - o0) * (kx * 0.5 + 0.5);
        const w = (shape >= 6 ? size * fade : size) * ky;
        project(c, cx + ax * kx + sx * w, cy + ay * kx + sy * w, cz + az * kx + sz * w, v, p);
      }
    } else {
      const e = quadExtent(shape, trim);
      const cos = Math.cos(o0);
      const sin = Math.sin(o0);
      for (let c = 0; c < 4; c += 1) {
        const kx = CORNERS[c * 2] * e[0];
        const ky = CORNERS[c * 2 + 1] * e[1];
        const qx = (cos * kx - sin * ky) * size;
        const qy = (sin * kx + cos * ky) * size;
        // orient.y 1: flat on the ground; 0: a billboard.
        if (o1 > 0.5) project(c, cx + qx, cy, cz + qy, v, p);
        else project(c, cx, cy, cz, v, p, qx, qy);
      }
    }
    const area = clipArea(quad, 4);
    out.fill += area;
    if (shape < out.byShape.length) {
      out.byShape[shape] += area;
      out.countByShape[shape] += 1;
    }
  }
  return out;
}

// Pure: the fill of the first `count` quads of the screen mesh (the speed
// lines and the impact spikes). `a` is { seg, width }: a segment in NDC
// (ax, ay, bx, by) and the widths in px at each end. `width` and `height`
// are the drawing buffer size in px.
export function screenFill(a, count, width, height) {
  let fill = 0;
  const hx = width / 2;
  const hy = height / 2;
  for (let i = 0; i < count; i += 1) {
    const x0 = a.seg[i * 4] * hx;
    const y0 = a.seg[i * 4 + 1] * hy;
    const x1 = a.seg[i * 4 + 2] * hx;
    const y1 = a.seg[i * 4 + 3] * hy;
    let dx = x1 - x0 + 1e-6;
    let dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    dx /= len;
    dy /= len;
    for (let c = 0; c < 4; c += 1) {
      const kx = SCREEN_CORNERS[c * 2];
      const ky = SCREEN_CORNERS[c * 2 + 1];
      const w = a.width[i * 3] + (a.width[i * 3 + 1] - a.width[i * 3]) * kx;
      quad[c * 3] = (x0 + (x1 - x0) * kx + -dy * ky * w * 0.5) / hx;
      quad[c * 3 + 1] = (y0 + (y1 - y0) * kx + dx * ky * w * 0.5) / hy;
      quad[c * 3 + 2] = 1;
    }
    fill += clipArea(quad, 4);
  }
  return fill;
}

// The budget of the phone tier (#495): limits for the busy sequence of
// busy-sequence.js with the camera of scripts/fx-fill.mjs (16:9, the follow
// camera at 11 m/s). The numbers are parts of the screen.
// - `peak`: the most fill of one frame;
// - `mean`: the mean fill of the frames.
// The Vitest test of the sequence fails over these limits. They are 1.25
// times the values of 2026-12-19 with the quad trim (25.1 % and 7.35 %), so
// a new effect or a larger particle shows in a test. They do not come from
// a phone: the phone profile (#476) can change them.
export const FILL_BUDGET = { phone: { peak: 0.315, mean: 0.092 } };
