// The one seeded generator of the game (#485). Pure: no Three.js, no
// Math.random, no clock. The crowd, the walkers, the traffic, the parked
// cars, the props and the building styles all draw from seededRandom().
// src/level/geo/styles.js and src/sim/npc/crowd.js export the same two
// functions again, so the old import paths stay good.
//
// A replay names its world with one seed. worldSeeds() gives the seed of
// each system from it, and a caller can set one system apart:
//
//   seed     the world seed. 1 is the world that the game ships.
//   crowd    the trail crowd (src/sim/npc/crowd.js). Default: `seed`.
//   peds     the walkers (src/sim/peds.js). Default: `seed`.
//   traffic  the moving cars (src/sim/traffic/traffic.js). Default: `seed`.
//   props    the street props (src/level/geo/props.js). Default: 0, the
//            placement that the skate objects and the art were made for.
//            The world seed does not change it.

// A stable hash of a string (FNV-1a), for seeded choices.
export function hash32(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// A seeded random number generator (mulberry32). Same seed, same numbers.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEFAULT_SEED = 1;
export const DEFAULT_PROP_SEED = 0;

// A seed value from a number or a URL text: a whole number from 0 to
// 2^32 - 1. A value that is not a number gives `fallback`.
export function seedValue(value, fallback = DEFAULT_SEED) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(Math.abs(n)) >>> 0 : fallback;
}

// The seeds of the systems for one world seed. `over` sets a system apart:
// { crowd, peds, traffic, props }.
export function worldSeeds(seed = DEFAULT_SEED, over = {}) {
  // The systems read 0 as "no seed" (?npcseed=0 was seed 1 before #485).
  const world = seedValue(seed) || DEFAULT_SEED;
  const part = (v) => seedValue(v, world) || world;
  return {
    seed: world,
    crowd: part(over.crowd),
    peds: part(over.peds),
    traffic: part(over.traffic),
    props: seedValue(over.props, DEFAULT_PROP_SEED),
  };
}

// The text that a prop seed adds to the hash key of a prop row. Seed 0 adds
// no text, so the shipped placement keeps its draws.
export function seedSalt(seed = DEFAULT_PROP_SEED) {
  return seed ? `:${seed}` : "";
}
