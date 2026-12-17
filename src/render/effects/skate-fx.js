// Skate effects (#501): the pure part. No Three.js here.
//
// Three effects, in the style of Jet Set Radio and Hi-Fi Rush:
// - grind sparks: stretched quads from the contact wheel, along the rail;
// - carve sparks: from the wheels of the outer skate, when the carve angle
//   and the speed are above a limit;
// - skate trails: flat-color ribbons behind the two skates at high speed.
//
// The effects read the pure skate controller (`state`, `position`,
// `velocity`, `speed`, `yaw`, `grind`). They never change it.
//
// Budget (#492, #495). All particles live in one pool of typed arrays, made
// once. A spawn takes the oldest slot; a step changes the arrays in place.
// No function here makes an object or an array after createSkatePool(), so
// the simulation tick and the rendered frame allocate nothing. The pool
// draws in the burst mesh of effects-view.js: its instances and the older
// bursts (fx.js) together stay inside `FX.burst.max`.
//
// Real skaters must review this tuning (AGENTS.md).

import { FX, hash01 } from "./fx.js";
import { SPARK_COLOR } from "./feel.js";

// Speeds in m/s, times in s, lengths in m, angles in rad.
export const SKATE_FX = {
  // The parts of FX.burst.max that the skate effects can use at most:
  // spark slots, and ribbon quads (2 skates, 10 quads each).
  budget: { sparks: 32, trail: 20 },
  // The simulation tick, when observe() gets no dt.
  tick: 1 / 60,
  // Grind sparks. They leave the contact point backward along the rail,
  // with a side part and a strong upward part: the follow camera looks
  // along the rail, so a spark that only goes backward shows as a dot. `stretch` is the time (s) of
  // travel that the quad length shows. The sizes are large for a spark: the
  // follow camera is about 8 m from the skater, and the style is comic.
  grind: { minSpeed: 2, fullSpeed: 9, life: 0.36, back: [1.5, 4], up: [2.5, 6], side: 2.6, gravity: 16, width: 0.06, stretch: 0.09, length: [0.3, 0.8] },
  // Carve sparks. `minAngle` is the physical bank angle of the turn,
  // atan(speed * yawRate / g): 0.9 rad needs a full keyboard carve above
  // 5.2 m/s, or a half stick carve above 10 m/s. `maxTurn` is the largest
  // yaw change of one tick that counts as a carve (a snap or a respawn
  // turns more).
  carve: { minAngle: 0.9, fullAngle: 1.2, minSpeed: 6, maxTurn: 0.2, g: 9.81, life: 0.3, out: [2, 4.6], back: [0.4, 1.8], up: [1, 3], gravity: 12, width: 0.05, stretch: 0.09, length: [0.22, 0.6] },
  // Skate trails. The ribbons start at `on` and stop under `off`. A new
  // sample each `spacing` m; a sample fades in `life` s. `jump` is a move
  // in one tick that breaks the ribbon (a respawn, a fast travel).
  // Clear the raised pavement and the cross-slope between the skates (#604).
  trail: { on: 8.5, off: 7.5, spacing: 0.4, life: 0.45, width: 0.085, lift: 0.06, jump: 3, opacity: 0.85 },
  // Where the skates are, from the controller state: `half` is the half
  // stance width, `wheel` the distance from the skate center to its front
  // and rear wheels, `rail` the half distance of the feet on a rail.
  stance: { half: 0.15, wheel: 0.11, rail: 0.2 },
};

// The carve spark color (linear): an orange gold, under the night bloom
// threshold of 0.92. The grind sparks use SPARK_COLOR (feel.js). The trails
// use the district accent at the body emissive (fx.js accentEmissive()).
export const CARVE_COLOR = [0.91, 0.66, 0.12];
// The pale center of a spark streak (effects-view.js draws it).
export const SPARK_CENTER = [0.9, 0.82, 0.62];

// The particle kinds and the shape codes of the burst shader.
export const KIND = { grind: 0, carve: 1 };
export const SKATE_SHAPES = { streak: 5, ribbon: 6 };

const clamp01 = (t) => Math.min(1, Math.max(0, t));

function strip(m) {
  return { pts: new Float32Array(m * 3), born: new Float32Array(m), link: new Uint8Array(m), tip: new Float32Array(3), head: 0, count: 0, live: false };
}

// The pool: every array the skate effects use. Made once.
export function createSkatePool(k = SKATE_FX) {
  const n = k.budget.sparks;
  const m = Math.floor(k.budget.trail / 2);
  return {
    max: n,
    pos: new Float32Array(n * 3),
    vel: new Float32Array(n * 3),
    age: new Float32Array(n),
    // 0: a free slot.
    life: new Float32Array(n),
    size: new Float32Array(n),
    kind: new Uint8Array(n),
    head: 0,
    live: 0,
    seq: 0,
    time: 0,
    acc: { grind: 0, carve: 0 },
    trailOn: false,
    trailMax: m,
    // The tier's samples per skate, from the last sampleTrails().
    trailSegs: m,
    strips: [strip(m), strip(m)],
    // The ribbons that draw (#502): a copy of `strips` from the last
    // latchTrails(). `latched` false: the ribbons draw from `strips`.
    shown: [strip(m), strip(m)],
    latched: false,
    // The two skate centers: left x, y, z, right x, y, z.
    skates: new Float32Array(6),
    // Counts for the stress run (#492): spawns by kind, slots that a new
    // spark took while the old one was live, and instances that did not
    // draw because the shared pool was full.
    spawned: { grind: 0, carve: 0, trail: 0 },
    recycled: 0,
    clipped: 0,
    trigger: { grind: 0, carve: 0, side: 0, trail: false },
  };
}

// Empty the pool in place (a reset, a new policy).
export function resetSkatePool(pool) {
  pool.life.fill(0);
  pool.age.fill(0);
  pool.head = 0;
  pool.live = 0;
  pool.acc.grind = 0;
  pool.acc.carve = 0;
  pool.trailOn = false;
  pool.latched = false;
  for (let j = 0; j < pool.strips.length; j += 1) {
    const s = pool.strips[j];
    s.head = 0;
    s.count = 0;
    s.live = false;
  }
  return pool;
}

// Copy the ribbons of the simulation into the ribbons that draw, in place
// (#502). The simulation tick moves the tip of a ribbon and adds samples
// (sampleTrails()). The effects layer calls this only on a frame where the
// effect time moves, so the ribbons hold each picture through a step of the
// stepped time and through a cosmetic hit stop. A pool with no latch draws
// the ribbons of the simulation.
export function latchTrails(pool) {
  for (let j = 0; j < pool.strips.length; j += 1) {
    const from = pool.strips[j];
    const to = pool.shown[j];
    to.pts.set(from.pts);
    to.born.set(from.born);
    to.link.set(from.link);
    to.tip.set(from.tip);
    to.head = from.head;
    to.count = from.count;
    to.live = from.live;
  }
  pool.latched = true;
  return pool;
}

// The ribbons that draw: the latched copy, or the ribbons of the simulation.
export function trailStrips(pool) {
  return pool.latched ? pool.shown : pool.strips;
}

// Pure: the physical bank angle (rad) of the turn between two rolling
// ticks: atan(speed * yawRate / g). Positive is a left turn. 0 when the
// skater does not roll, or when the yaw jumps.
export function carveAngle(prev, next, dt = SKATE_FX.tick, k = SKATE_FX) {
  if (!prev || !next || prev.state !== "rolling" || next.state !== "rolling" || !(dt > 0)) return 0;
  let d = (next.yaw ?? 0) - (prev.yaw ?? 0);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d < -Math.PI) d += 2 * Math.PI;
  if (Math.abs(d) > k.carve.maxTurn) return 0;
  return Math.atan((Math.abs(next.speed ?? 0) * (d / dt)) / k.carve.g);
}

// Pure: what one tick asks for, written into `out` (no new object when the
// caller gives one):
// - grind: the strength 0..1 of the grind sparks (0: no grind, or too slow);
// - carve: the strength 0..1 of the carve sparks (0: under a limit);
// - side: the outer side of the carve, +1 the right skate, -1 the left;
// - trail: true when the trails run at this speed (`trailOn` is the state
//   of the tick before; the two limits make a hysteresis).
export function skateTriggers(prev, next, dt = SKATE_FX.tick, trailOn = false, out = { grind: 0, carve: 0, side: 0, trail: false }, k = SKATE_FX) {
  out.grind = 0;
  out.carve = 0;
  out.side = 0;
  out.trail = false;
  if (!prev || !next) return out;
  const v = Math.abs(next.speed ?? 0);
  if (next.state === "grind" && next.grind && v >= k.grind.minSpeed) {
    out.grind = 0.4 + 0.6 * clamp01((v - k.grind.minSpeed) / (k.grind.fullSpeed - k.grind.minSpeed));
  }
  const angle = carveAngle(prev, next, dt, k);
  if (Math.abs(angle) >= k.carve.minAngle && v >= k.carve.minSpeed && !next.manual) {
    out.carve = 0.4 + 0.6 * clamp01((Math.abs(angle) - k.carve.minAngle) / (k.carve.fullAngle - k.carve.minAngle));
    // A left turn (a positive angle): the right skate is the outer skate.
    out.side = angle > 0 ? 1 : -1;
  }
  // No trail in the air: the ribbon lies on the ground (review of #516).
  out.trail = !next.respawned && next.state !== "air" && v >= (trailOn ? k.trail.off : k.trail.on);
  return out;
}

// Pure: the two skate centers for a controller state, written into `out`
// (left x, y, z, right x, y, z). On the ground the skates are side by side;
// on a rail they are in line, the left skate in front.
export function skatePoints(state, out, k = SKATE_FX) {
  const x = state.position[0];
  const y = state.position[1];
  const z = state.position[2];
  const yaw = state.yaw ?? 0;
  // The heading (controller.js heading()) and the skater's right.
  const hx = Math.cos(yaw);
  const hz = -Math.sin(yaw);
  if (state.state === "grind") {
    const d = k.stance.rail;
    out[0] = x + hx * d;
    out[1] = y;
    out[2] = z + hz * d;
    out[3] = x - hx * d;
    out[4] = y;
    out[5] = z - hz * d;
    return out;
  }
  const d = k.stance.half;
  out[0] = x + hz * d;
  out[1] = y;
  out[2] = z - hx * d;
  out[3] = x - hz * d;
  out[4] = y;
  out[5] = z + hx * d;
  return out;
}

// Add one spark to the pool. The oldest slot goes when the pool is full.
export function spawnSpark(pool, x, y, z, vx, vy, vz, life, size, kind) {
  const i = pool.head;
  if (pool.life[i] > 0) pool.recycled += 1;
  else pool.live += 1;
  const i3 = i * 3;
  pool.pos[i3] = x;
  pool.pos[i3 + 1] = y;
  pool.pos[i3 + 2] = z;
  pool.vel[i3] = vx;
  pool.vel[i3 + 1] = vy;
  pool.vel[i3 + 2] = vz;
  pool.age[i] = 0;
  pool.life[i] = life;
  pool.size[i] = size;
  pool.kind[i] = kind;
  pool.head = (i + 1) % pool.max;
  pool.seq += 1;
}

const lerp = (range, t) => range[0] + (range[1] - range[0]) * t;

// The grind sparks of one tick. `rate` is the tier's sparks per second.
// The same pool sequence gives the same sparks (a screenshot is stable).
export function emitGrindSparks(pool, state, strength, rate, dt = SKATE_FX.tick, k = SKATE_FX) {
  if (!(rate > 0) || !(strength > 0)) return 0;
  const G = k.grind;
  const vx = state.velocity ? state.velocity[0] : 0;
  const vz = state.velocity ? state.velocity[2] : 0;
  const n = Math.hypot(vx, vz);
  const yaw = state.yaw ?? 0;
  // The rail direction of travel. With no horizontal velocity, the yaw.
  const dx = n > 1e-6 ? vx / n : Math.cos(yaw);
  const dz = n > 1e-6 ? vz / n : -Math.sin(yaw);
  pool.acc.grind += rate * dt;
  let made = 0;
  while (pool.acc.grind >= 1) {
    pool.acc.grind -= 1;
    const s = pool.seq;
    const side = (hash01(s, 11) * 2 - 1) * G.side;
    const back = lerp(G.back, hash01(s, 23)) * (0.6 + 0.4 * strength);
    // The contact wheel: the front or the rear skate, in turn.
    const at = (s % 2 === 0 ? 1 : -1) * k.stance.rail;
    spawnSpark(
      pool,
      state.position[0] + dx * at,
      state.position[1] + 0.03,
      state.position[2] + dz * at,
      -dx * back - dz * side,
      lerp(G.up, hash01(s, 37)),
      -dz * back + dx * side,
      G.life * (0.7 + 0.6 * hash01(s, 41)),
      0.7 + 0.6 * hash01(s, 53),
      KIND.grind,
    );
    made += 1;
  }
  pool.spawned.grind += made;
  return made;
}

// The carve sparks of one tick, from the front and the rear wheel of the
// outer skate. `side` is +1 for the right skate, -1 for the left. The
// sparks go outward, away from the turn center.
export function emitCarveSparks(pool, state, strength, side, rate, dt = SKATE_FX.tick, k = SKATE_FX) {
  if (!(rate > 0) || !(strength > 0) || !side) return 0;
  const C = k.carve;
  const yaw = state.yaw ?? 0;
  const hx = Math.cos(yaw);
  const hz = -Math.sin(yaw);
  // The skater's right, times the side: outward.
  const ox = -hz * side;
  const oz = hx * side;
  pool.acc.carve += rate * dt;
  let made = 0;
  while (pool.acc.carve >= 1) {
    pool.acc.carve -= 1;
    const s = pool.seq;
    const wheel = (s % 2 === 0 ? 1 : -1) * k.stance.wheel;
    const out = lerp(C.out, hash01(s, 61)) * (0.6 + 0.4 * strength);
    const back = lerp(C.back, hash01(s, 67));
    spawnSpark(
      pool,
      state.position[0] + ox * k.stance.half + hx * wheel,
      state.position[1] + 0.03,
      state.position[2] + oz * k.stance.half + hz * wheel,
      ox * out - hx * back,
      lerp(C.up, hash01(s, 71)),
      oz * out - hz * back,
      C.life * (0.7 + 0.6 * hash01(s, 79)),
      0.7 + 0.6 * hash01(s, 83),
      KIND.carve,
    );
    made += 1;
  }
  pool.spawned.carve += made;
  return made;
}

function pushSample(pool, s, x, y, z, link, segs) {
  const m = pool.trailMax;
  const i = s.head;
  s.pts[i * 3] = x;
  s.pts[i * 3 + 1] = y;
  s.pts[i * 3 + 2] = z;
  s.born[i] = pool.time;
  s.link[i] = link ? 1 : 0;
  s.head = (i + 1) % m;
  s.count = Math.min(s.count + 1, Math.min(m, segs));
  pool.spawned.trail += 1;
}

// Distance to the unsampled tip. Exactly zero on the tick that pushed it.
function tipLength(pool, s) {
  if (!s.live || !s.count) return 0;
  const i = ((s.head - 1 + pool.trailMax) % pool.trailMax) * 3;
  return Math.hypot(s.tip[0] - s.pts[i], s.tip[1] - s.pts[i + 1], s.tip[2] - s.pts[i + 2]);
}

// Keep the last ground contact in the same ring. A restart pushes a
// disconnected sample. Old runs fade in effect time until expiry or reuse.
function endTrail(pool, s) {
  if (tipLength(pool, s) > 0) pushSample(pool, s, s.tip[0], s.tip[1], s.tip[2], true, pool.trailSegs);
  s.live = false;
}

// Sample on the simulation tick. Only latchTrails() moves the picture (#502).
export function sampleTrails(pool, state, on, segs, k = SKATE_FX) {
  const T = k.trail;
  pool.trailOn = Boolean(on) && segs > 0;
  if (segs > 0) pool.trailSegs = Math.min(segs, pool.trailMax);
  if (!pool.trailOn) {
    for (let j = 0; j < pool.strips.length; j += 1) endTrail(pool, pool.strips[j]);
    return;
  }
  skatePoints(state, pool.skates, k);
  for (let j = 0; j < 2; j += 1) {
    const s = pool.strips[j];
    const x = pool.skates[j * 3];
    const y = pool.skates[j * 3 + 1] + T.lift;
    const z = pool.skates[j * 3 + 2];
    const moved = s.live ? Math.hypot(x - s.tip[0], y - s.tip[1], z - s.tip[2]) : 0;
    if (moved > T.jump) endTrail(pool, s);
    if (!s.live || !s.count) pushSample(pool, s, x, y, z, false, segs);
    else {
      const last = ((s.head - 1 + pool.trailMax) % pool.trailMax) * 3;
      if (Math.hypot(x - s.pts[last], y - s.pts[last + 1], z - s.pts[last + 2]) >= T.spacing) pushSample(pool, s, x, y, z, true, segs);
    }
    s.tip[0] = x;
    s.tip[1] = y;
    s.tip[2] = z;
    s.live = true;
  }
}

// One simulation tick: the triggers, the sparks and the trail samples.
// `policy` is effectsPolicy() (fx.js). Changes the pool in place and
// returns its `trigger` record.
export function observeSkate(pool, prev, next, policy, dt = SKATE_FX.tick, k = SKATE_FX) {
  const t = skateTriggers(prev, next, dt, pool.trailOn, pool.trigger, k);
  if (t.grind > 0) emitGrindSparks(pool, next, t.grind, policy.grindSparks ?? 0, dt, k);
  if (t.carve > 0) emitCarveSparks(pool, next, t.carve, t.side, policy.carveSparks ?? 0, dt, k);
  sampleTrails(pool, next, t.trail, policy.trails ?? 0, k);
  return t;
}

// Age the spark in slot `i` by dt s, in place. A spark at the end of its
// life frees the slot.
export function ageSpark(pool, i, dt, k = SKATE_FX) {
  if (pool.life[i] <= 0) return;
  const age = pool.age[i] + dt;
  if (age >= pool.life[i]) {
    pool.life[i] = 0;
    pool.live -= 1;
    return;
  }
  pool.age[i] = age;
  const i3 = i * 3;
  pool.vel[i3 + 1] -= (pool.kind[i] === KIND.carve ? k.carve.gravity : k.grind.gravity) * dt;
  pool.pos[i3] += pool.vel[i3] * dt;
  pool.pos[i3 + 1] += pool.vel[i3 + 1] * dt;
  pool.pos[i3 + 2] += pool.vel[i3 + 2] * dt;
}

// Age the pool by dt s, in place: the sparks move and fall, and the old
// trail samples go.
export function stepSkatePool(pool, dt, k = SKATE_FX) {
  if (!(dt > 0)) return pool;
  pool.time += dt;
  if (pool.live > 0) {
    for (let i = 0; i < pool.max; i += 1) ageSpark(pool, i, dt, k);
  }
  for (let q = 0; q < pool.strips.length; q += 1) {
    const s = pool.strips[q];
    // The oldest samples go first; a strip with no tip and no sample is empty.
    while (s.count > 0) {
      const oldest = (s.head - s.count + pool.trailMax * 2) % pool.trailMax;
      if (pool.time - s.born[oldest] < k.trail.life) break;
      s.count -= 1;
    }
  }
  return pool;
}

// The fade 0..1 of the trail sample `j` back from the newest (0), by its
// age and by its place in the ribbon, so a short ribbon (the phone tier)
// also ends in a point. `frac` is the part 0..1 of a sample spacing from
// the newest sample to the tip, so the taper does not jump at a new sample.
function sampleFade(pool, s, j, frac, k) {
  const i = (s.head - 1 - j + pool.trailMax * 2) % pool.trailMax;
  const byAge = clamp01(1 - (pool.time - s.born[i]) / k.trail.life);
  const byPlace = 1 - (j + frac) / pool.trailSegs;
  return Math.max(0, Math.min(byAge, byPlace));
}

// Pure: the instances that the pool draws now (the ribbon quads, then the
// sparks). For effectsInfo and the budget tests.
export function skateInstanceCount(pool) {
  let n = pool.live;
  const strips = trailStrips(pool);
  for (let q = 0; q < strips.length; q += 1) {
    const s = strips[q];
    if (s.count === 0) continue;
    if (tipLength(pool, s) > 0) n += 1;
    for (let j = 0; j < s.count - 1; j += 1) {
      const i = (s.head - 1 - j + pool.trailMax * 2) % pool.trailMax;
      if (s.link[i]) n += 1;
    }
  }
  return n;
}

function writeQuad(a, m, cx, cy, cz, ax, ay, az, color, width, alpha, shape, f0, f1) {
  const i3 = m * 3;
  a.center[i3] = cx;
  a.center[i3 + 1] = cy;
  a.center[i3 + 2] = cz;
  a.axis[i3] = ax;
  a.axis[i3 + 1] = ay;
  a.axis[i3 + 2] = az;
  a.color[i3] = color[0];
  a.color[i3 + 1] = color[1];
  a.color[i3 + 2] = color[2];
  const i4 = m * 4;
  a.params[i4] = width;
  a.params[i4 + 1] = alpha;
  a.params[i4 + 2] = shape;
  a.params[i4 + 3] = 0;
  a.orient[m * 2] = f0;
  a.orient[m * 2 + 1] = f1;
}

// Walk newest to oldest. A ribbon uses the two exact endpoints in center
// and axis. Reconstructing them from midpoints can round differently on
// opposite sides of a seam, especially far from the world origin.
function writeStrip(pool, s, a, from, end, color, k) {
  const T = k.trail;
  const length = tipLength(pool, s);
  const frac = Math.min(1, length / T.spacing);
  let bx = s.tip[0], by = s.tip[1], bz = s.tip[2];
  let fb = 1;
  let opacity = T.opacity;
  let joined = false;
  let prevX = 0, prevZ = 0;
  let m = from;
  for (let j = 0; j < s.count; j++) {
    const i = (s.head - 1 - j + pool.trailMax) % pool.trailMax;
    const x = s.pts[3 * i], y = s.pts[3 * i + 1], z = s.pts[3 * i + 2];
    const fade = sampleFade(pool, s, j, frac, k);
    const linked = j === 0 ? length > 0 : s.link[(i + 1) % pool.trailMax];
    if (!linked) {
      joined = false;
      // A coincident live tip still starts at full width. A detached run
      // also fades in alpha, from the birth of its last ground contact.
      const live = j === 0 && s.live;
      opacity = T.opacity * (live ? 1 : clamp01(1 - (pool.time - s.born[i]) / T.life));
      fb = live ? 1 : fade;
    } else {
      if (m < end) {
        const len = Math.hypot(bx - x, bz - z);
        const nx = len > 1e-6 ? (bz - z) / len : 1;
        const nz = len > 1e-6 ? (x - bx) / len : 0;
        writeQuad(a, m, x, y, z, bx, by, bz, color, T.width, opacity, SKATE_SHAPES.ribbon, fade, fb);
        const e = 4 * m;
        // Start with square ends. At a shared point intersect the two
        // offset lines, limiting the miter to sqrt(2) widths at 90 degrees.
        // Sharper reversals pinch toward zero instead of growing spikes.
        a.edges[e] = nx * T.width * fade;
        a.edges[e + 1] = nz * T.width * fade;
        if (joined) {
          const scale = T.width * fb / Math.max(1, 1 + nx * prevX + nz * prevZ);
          a.edges[e + 2] = a.edges[e - 4] = (prevX + nx) * scale;
          a.edges[e + 3] = a.edges[e - 3] = (prevZ + nz) * scale;
        } else {
          a.edges[e + 2] = nx * T.width * fb;
          a.edges[e + 3] = nz * T.width * fb;
        }
        prevX = nx;
        prevZ = nz;
        joined = true;
      }
      m += 1;
      fb = fade;
    }
    bx = x;
    by = y;
    bz = z;
  }
  return m - from;
}

// Return instances written, clipping to the room left by older bursts.
// Orient carries the two fades. Only ribbons read the planar edge offsets.
export function writeSkateInstances(pool, a, from, room, trailColor, k = SKATE_FX) {
  let m = from;
  const end = from + Math.max(0, room);
  let want = 0;
  const strips = trailStrips(pool);
  for (let q = 0; q < strips.length; q += 1) {
    if (!strips[q].count) continue;
    const n = writeStrip(pool, strips[q], a, m, end, trailColor, k);
    want += n;
    m = Math.min(end, m + n);
  }
  if (pool.live > 0) {
    for (let i = 0; i < pool.max; i += 1) {
      if (pool.life[i] <= 0) continue;
      want += 1;
      if (m >= end) continue;
      const K = pool.kind[i] === KIND.carve ? k.carve : k.grind;
      const i3 = i * 3;
      const vx = pool.vel[i3];
      const vy = pool.vel[i3 + 1];
      const vz = pool.vel[i3 + 2];
      const v = Math.hypot(vx, vy, vz) || 1;
      // The half length of the streak: the travel of `stretch` s, in limits.
      const half = Math.min(K.length[1], Math.max(K.length[0], v * K.stretch)) * 0.5 * pool.size[i];
      const hx = (vx / v) * half;
      const hy = (vy / v) * half;
      const hz = (vz / v) * half;
      const u = pool.age[i] / pool.life[i];
      // The head of the streak is at the particle; the tail is behind it.
      writeQuad(a, m, pool.pos[i3] - hx, pool.pos[i3 + 1] - hy, pool.pos[i3 + 2] - hz, hx, hy, hz, pool.kind[i] === KIND.carve ? CARVE_COLOR : SPARK_COLOR, K.width * pool.size[i], u < 0.5 ? 1 : 2 * (1 - u), SKATE_SHAPES.streak, 1, 1);
      m += 1;
    }
  }
  pool.clipped += want - (m - from);
  return m - from;
}

// Pure: the most instances the skate effects can draw for a policy. With
// the older bursts, the draw stays inside FX.burst.max (the view clips).
export function skateBudget(policy, k = SKATE_FX) {
  const sparks = (policy.grindSparks ?? 0) > 0 || (policy.carveSparks ?? 0) > 0 ? k.budget.sparks : 0;
  const trail = 2 * Math.min(policy.trails ?? 0, Math.floor(k.budget.trail / 2));
  return { sparks, trail, total: sparks + trail, max: FX.burst.max };
}
