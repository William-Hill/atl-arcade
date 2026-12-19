// The burst pool (#492): the pure part. No Three.js here.
//
// The burst particles of the effect layer live here: the star and the ring
// of a grind start and an on-beat move (#113), the dust of a landing and the
// sparks of a wall slide (#105), the ground ring and the skid of a landing
// read (#481), and the star, the ring and the petals of a landmark claim
// (#221).
//
// Before #492 these particles were a list of objects, and each rendered
// frame made a new list with a new object and 2 new arrays for each live
// particle. A wall slide that did not stop made 28.7 kB of garbage on each
// tick on the high tier (docs/decisions.md, 2026-12-19).
//
// Now each particle is one slot in typed arrays that createBurstPool() makes
// once. A spawn writes each field of its slot, so a slot keeps nothing of
// the particle that used it before. A step changes the arrays in place. No
// function here makes an object or an array after createBurstPool().
//
// The cap is `max` live particles (FX.burst.max). A spawn takes a free slot.
// When no slot is free, the oldest particle goes.

import { FX, burstAlpha, burstScale } from "./fx.js";

// The shape codes of the burst shader (effects-view.js). The codes 5 and 6
// are the streak and the ribbon of skate-fx.js.
export const BURST_SHAPES = { star: 0, ring: 1, petal: 2, spark: 3, puff: 4 };

const WHITE = [1, 1, 1];

// The pool: every array the burst particles use. Made once.
export function createBurstPool(max = FX.burst.max) {
  return {
    max,
    pos: new Float32Array(max * 3),
    vel: new Float32Array(max * 3),
    color: new Float32Array(max * 3),
    t: new Float32Array(max),
    // 0: a free slot.
    life: new Float32Array(max),
    gravity: new Float32Array(max),
    size: new Float32Array(max),
    spin: new Float32Array(max),
    rotation: new Float32Array(max),
    opacity: new Float32Array(max),
    shape: new Uint8Array(max),
    core: new Uint8Array(max),
    flat: new Uint8Array(max),
    // The spawn number of the particle in the slot: the oldest has the least.
    born: new Float64Array(max),
    // Where the search for a free slot starts.
    head: 0,
    live: 0,
    seq: 0,
    // Counts for the stress run: all spawns, the spawns that took the slot
    // of a live particle (the cap), and the most live particles so far.
    spawned: 0,
    recycled: 0,
    peak: 0,
  };
}

// Empty the pool in place (a reset, effects off). The counts stay.
export function resetBurstPool(pool) {
  pool.life.fill(0);
  pool.head = 0;
  pool.live = 0;
  return pool;
}

// The slot for a new particle: the first free slot from `head`, or the slot
// of the oldest particle when the pool is full.
function takeSlot(pool) {
  const n = pool.max;
  if (pool.live < n) {
    for (let k = 0; k < n; k += 1) {
      const i = (pool.head + k) % n;
      if (pool.life[i] <= 0) return i;
    }
  }
  let oldest = 0;
  for (let i = 1; i < n; i += 1) if (pool.born[i] < pool.born[oldest]) oldest = i;
  return oldest;
}

// Add one particle. `spec` is { position, color, shape: "star" | "ring" |
// "petal" | "spark" | "puff", size, life, core, velocity, gravity, spin,
// rotation, flat, opacity }. A flat particle lies on the ground (a decal);
// the others face the camera. `fallback` is the color of a spec with no
// color. Every field of the slot gets a value: the value of the spec, or
// its default. Returns the slot, or -1 for a spec with no life.
export function spawnBurst(pool, spec, fallback = WHITE, k = FX) {
  const life = spec.life ?? k.burst.life;
  if (!(life > 0) || pool.max <= 0) return -1;
  const i = takeSlot(pool);
  if (pool.life[i] > 0) pool.recycled += 1;
  else pool.live += 1;
  const i3 = i * 3;
  const p = spec.position;
  pool.pos[i3] = p[0];
  pool.pos[i3 + 1] = p[1];
  pool.pos[i3 + 2] = p[2];
  const v = spec.velocity;
  pool.vel[i3] = v ? v[0] : 0;
  pool.vel[i3 + 1] = v ? v[1] : 0;
  pool.vel[i3 + 2] = v ? v[2] : 0;
  // A particle with no velocity does not move, also with a gravity.
  pool.gravity[i] = v ? spec.gravity ?? 0 : 0;
  const c = spec.color ?? fallback;
  pool.color[i3] = c[0];
  pool.color[i3 + 1] = c[1];
  pool.color[i3 + 2] = c[2];
  pool.t[i] = 0;
  pool.life[i] = life;
  pool.size[i] = spec.size ?? k.burst.size;
  pool.spin[i] = spec.spin ?? 0;
  pool.rotation[i] = spec.rotation ?? 0;
  pool.opacity[i] = spec.opacity ?? 1;
  pool.shape[i] = BURST_SHAPES[spec.shape] ?? BURST_SHAPES.star;
  pool.core[i] = spec.core ? 1 : 0;
  pool.flat[i] = spec.flat ? 1 : 0;
  pool.seq += 1;
  pool.born[i] = pool.seq;
  pool.head = (i + 1) % pool.max;
  pool.spawned += 1;
  if (pool.live > pool.peak) pool.peak = pool.live;
  return i;
}

// Age the pool by dt s, in place. A particle at the end of its life frees
// its slot. The others fall and move.
export function stepBurstPool(pool, dt) {
  if (!(dt > 0) || pool.live === 0) return pool;
  for (let i = 0; i < pool.max; i += 1) {
    if (pool.life[i] <= 0) continue;
    const t = pool.t[i] + dt;
    if (t >= pool.life[i]) {
      pool.life[i] = 0;
      pool.live -= 1;
      continue;
    }
    pool.t[i] = t;
    const i3 = i * 3;
    pool.vel[i3 + 1] -= pool.gravity[i] * dt;
    pool.pos[i3] += pool.vel[i3] * dt;
    pool.pos[i3 + 1] += pool.vel[i3 + 1] * dt;
    pool.pos[i3 + 2] += pool.vel[i3 + 2] * dt;
  }
  return pool;
}

// Write the live particles into the instance arrays of the burst mesh, from
// instance `from`, at most `room` instances. `a` is { center, color, params,
// orient } (Float32Array). params: the size (m), the alpha, the shape and
// the core gain; orient: the rotation, and 1 for a quad flat on the ground.
// Returns the instances written.
export function writeBurstInstances(pool, a, from = 0, room = pool.max, k = FX) {
  let m = from;
  if (pool.live === 0) return 0;
  const end = from + Math.max(0, room);
  for (let i = 0; i < pool.max && m < end; i += 1) {
    if (pool.life[i] <= 0) continue;
    const u = pool.t[i] / pool.life[i];
    const i3 = i * 3;
    const m3 = m * 3;
    a.center[m3] = pool.pos[i3];
    a.center[m3 + 1] = pool.pos[i3 + 1];
    a.center[m3 + 2] = pool.pos[i3 + 2];
    a.color[m3] = pool.color[i3];
    a.color[m3 + 1] = pool.color[i3 + 1];
    a.color[m3 + 2] = pool.color[i3 + 2];
    const m4 = m * 4;
    a.params[m4] = pool.size[i] * burstScale(u);
    a.params[m4 + 1] = burstAlpha(u) * pool.opacity[i];
    a.params[m4 + 2] = pool.shape[i];
    a.params[m4 + 3] = pool.core[i] ? k.emissive.core : 0;
    a.orient[m * 2] = pool.rotation[i] + pool.spin[i] * pool.t[i];
    a.orient[m * 2 + 1] = pool.flat[i];
    m += 1;
  }
  return m - from;
}
