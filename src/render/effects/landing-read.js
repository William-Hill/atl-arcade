// Landing reads (#481): the pure part. No Three.js and no Web Audio here.
//
// A clean landing, a hard landing and a bail must read as three different
// events. This module reads the flags of the pure skate controller and
// gives one of three kinds. It never changes the controller, the movement or
// the score: it is feedback only.
//
// - "clean": a touchdown from a hop or a small drop.
// - "hard":  a touchdown after a long air or a fast fall (the same limits as
//            the impact frame, fx.js FX.impact), or a stumble (R10).
// - "bail":  a fall off a grind or a respawn (phase "fall"), and the
//            touchdown that ends that fall (phase "touchdown").
//
// The sound (src/audio/sfx-math.js landingCue()) and the particles
// (landingSpecs() here) each give the three kinds a different shape, not
// only a different size. There is no blood and no injury: a bail is a skid
// of dust and a soft falling tone.
//
// Real skaters must review all of this tuning (AGENTS.md).

import { FX } from "./fx.js";
import { DUST_COLOR, landFall } from "./feel.js";

export const LANDING = {
  // A hard landing: this air time (s) or this fall speed (m/s) at the
  // touchdown. The values are those of the impact frame.
  hardAirTime: FX.impact.hardAirTime,
  hardFallSpeed: FX.impact.hardFallSpeed,
  // The ground ring of a hard landing: one flat decal in the dust color.
  ring: { size: 1.5, life: 0.4, opacity: 0.7 },
  // The skid of a bail: puffs in a line along the travel, `step` m apart.
  // They stay low and go out to the sides.
  skid: { step: 0.38, size: [0.4, 0.65], life: 0.7, side: 0.9, opacity: 0.85 },
};

// Pure: the landing event of one simulation tick, from the skater before
// and after the tick. Returns null (no event), or
// { kind, phase, speed, height, stumble }:
// - kind: "clean" | "hard" | "bail";
// - phase: "touchdown" or, for the start of a bail, "fall";
// - speed, height: the fall speed (m/s) and the free-fall height (m) of a
//   touchdown, 0 for the start of a bail;
// - stumble: the sim reported a stumble on this touchdown.
export function landingRead(prev, next, k = LANDING) {
  if (!prev || !next) return null;
  if (next.justFell || next.respawned) return { kind: "bail", phase: "fall", speed: 0, height: 0, stumble: false };
  if (!next.justLanded) return null;
  const f = landFall(prev);
  const stumble = next.landing?.result === "stumble";
  let kind = "clean";
  if (prev.airFrom === "fall") kind = "bail";
  else if (stumble || (prev.airTime ?? 0) >= k.hardAirTime || f.speed >= k.hardFallSpeed) kind = "hard";
  return { kind, phase: "touchdown", speed: f.speed, height: f.height, stumble };
}

// A small hash to [0, 1), so the particles are the same for the same tick.
function rand(a, b) {
  let h = Math.imul((a | 0) ^ 0x51ed270b, 0x9e3779b1) ^ Math.imul((b | 0) + 0x2f6b1c35, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// Pure: the particles that only one kind has, as specs for fx.js
// addBurst(). `policy` is the effects policy (the `landRing` and `skid` rows of fx.js
// EFFECT_TIERS);
// `heading` is the travel direction [x, z] (unit).
// - clean: none. The small dust of feel.js is its picture.
// - hard: a flat ring on the ground, with the dust and the impact frame
//   that exist.
// - bail (the fall): a skid, a line of low puffs behind the skater.
// A bail touchdown adds nothing: its dust comes from feel.js.
export function landingSpecs(read, position, heading, policy, seed = 0, k = LANDING) {
  if (!read || !policy) return [];
  const out = [];
  if (read.kind === "hard" && policy.landRing) {
    out.push({ position: [position[0], position[1] + 0.05, position[2]], color: DUST_COLOR, shape: "ring", size: k.ring.size, life: k.ring.life, opacity: k.ring.opacity, flat: true, core: false });
  }
  if (read.kind === "bail" && read.phase === "fall" && policy.skid) {
    const S = k.skid;
    const [hx, hz] = heading;
    for (let i = 0; i < policy.skid; i += 1) {
      const side = i % 2 === 0 ? 1 : -1;
      const back = (i + 0.5) * S.step;
      const u = policy.skid > 1 ? i / (policy.skid - 1) : 0;
      out.push({
        position: [position[0] - hx * back, position[1] + 0.1, position[2] - hz * back],
        velocity: [-hz * side * S.side * (0.6 + 0.4 * rand(seed, i)), 0.25, hx * side * S.side * (0.6 + 0.4 * rand(seed, i + 40))],
        gravity: 0.6,
        shape: "puff",
        color: DUST_COLOR,
        size: S.size[1] + (S.size[0] - S.size[1]) * u,
        life: S.life * (0.8 + 0.4 * rand(seed, i + 80)),
        opacity: S.opacity,
        rotation: rand(seed, i + 9) * Math.PI,
      });
    }
  }
  return out;
}
