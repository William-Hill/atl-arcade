// The PERFECT hit stop (#338, docs/ux/trick-hud.md 6.4). Pure.
//
// At a PERFECT link the sim and the skater stop for `perfectHitStopMs` of
// wall time. The HUD keeps its frame rate and its wall clock times, so a tag
// does not show longer or shorter. A stumble has no beat tag (F6), so it
// never starts a hit stop. 0 turns the hit stop off.

import { COMBO } from "./constants.js";

// The ms of hit stop that the moves of one tick start: perfectHitStopMs when
// one of them is a PERFECT link, else 0.
export function hitStopFor(moves, k = COMBO) {
  const ms = Math.max(0, k.perfectHitStopMs ?? 0);
  if (!ms || !moves) return 0;
  return moves.some((m) => m.beatTag === "PERFECT" && m.landing !== "stumble") ? ms : 0;
}

// One frame of wall time `elapsedMs` with `leftMs` of hit stop to go.
// Returns { left, simMs }: the hit stop that is left, and the wall time that
// the sim may step on this frame (the part after the hit stop ends).
export function stepHitStop(leftMs, elapsedMs) {
  const left = Math.max(0, leftMs || 0);
  const e = Math.max(0, elapsedMs || 0);
  if (left <= 0) return { left: 0, simMs: e };
  if (e <= left) return { left: left - e, simMs: 0 };
  return { left: 0, simMs: e - left };
}

// A new hit stop does not add to one that runs: the longer one wins.
export const startHitStop = (leftMs, ms) => Math.max(Math.max(0, leftMs || 0), Math.max(0, ms || 0));

// The cosmetic hit stop (#502). It does not stop the sim, the input or the
// camera: only the effect time and the pose of the skater hold
// (src/render/effects/effect-clock.js). Two peaks start it: a grind start
// and a hard landing. A hard landing has the limits of the impact frame
// (src/render/effects/fx.js FX.impact). A fall off a rail is a bail, not a
// landing peak, so its touchdown starts none.
export const COSMETIC_HIT_STOP = {
  grindMs: 50, // ms on a grind start. min 0 / typical 50 / max 80.
  hardLandMs: 80, // ms on a hard landing. min 0 / typical 80 / max 120.
  hardAirTime: 0.9, // s in the air from which a landing is hard.
  hardFallSpeed: 7, // m/s fall speed from which a landing is hard.
};

// The ms of cosmetic hit stop that one tick starts, from the skater before
// and after the tick. 0 for no peak.
export function cosmeticHitStopFor(prev, next, k = COSMETIC_HIT_STOP) {
  if (!prev || !next) return 0;
  if (next.justSnapped) return Math.max(0, k.grindMs ?? 0);
  if (!next.justLanded || prev.airFrom === "fall") return 0;
  const fall = -(prev.velocity?.[1] ?? 0);
  return (prev.airTime ?? 0) >= k.hardAirTime || fall >= k.hardFallSpeed ? Math.max(0, k.hardLandMs ?? 0) : 0;
}
