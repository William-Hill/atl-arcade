// The contact responses of the skater (#107). Pure: no Three.js.
//
// The sim reports a wall slide, a bonk, a glance (#692), a hard landing and
// a missed GRIND press (#694) as flags. This module reads the flags and
// gives the response for the clip choice (skater-anim.js stepAnim). No
// response changes the sim, the movement or the score.
//
// Each response has a clip of its own (scripts/assets/response-clips.mjs)
// and a fallback for a model that does not have the clip (RESPONSE_CLIPS):
//
// - Wall slide: `wall_slide_left` or `wall_slide_right`, a hand to the wall.
//   Fallback: the carve clip that leans away from the wall.
// - Glance: `glance_left` or `glance_right`, a quick step round the prop.
//   Fallback: the carve clip of the side of the turn.
// - Bonk on the ground: `bonk`, the hands up and a push back. Fallback: the
//   landing clip (a slow hit) or its stumble variant (a fast hit).
// - Hard landing: `land_hard`. Fallback: the land clip, played slower and
//   held longer.
// - Missed GRIND press: the focus face of a trick input, and
//   `rail_miss_left` or `rail_miss_right`, a look and a reach to the rail.
//   Fallback: the face only.
//
// Real skaters must review this tuning (AGENTS.md). The audit table and the
// responses that still need a new clip are in docs/decisions.md.

import { COSMETIC_HIT_STOP } from "../sim/skate/hit-stop.js";

export const RESPONSE = {
  slideYaw: 0.6, // rad/s of yaw change on a slide tick that shows the side of the wall. The value of ANIM.carveRate.
  slideHold: 0.25, // s that the lean stays after the last slide tick, so a graze of one tick shows.
  glanceHold: 0.4, // s that the lean stays after a glance off a prop. A glance lasts few ticks.
  bonkMinSpeed: 1.5, // m/s before the hit. A slower bonk has no response. The value of FEEL.shake.minSpeed.
  bonkHardSpeed: 3, // m/s before the hit. From this speed the bonk plays the stumble. The value of FX.impact.bonkSpeed.
  hardAirTime: COSMETIC_HIT_STOP.hardAirTime, // s in the air from which a landing is hard.
  hardFallSpeed: COSMETIC_HIT_STOP.hardFallSpeed, // m/s into the surface from which a landing is hard.
  hardStretch: 1.4, // A hard landing plays the land clip this much slower and holds it this much longer.
  hardSpan: 0.6, // s of the land_hard clip that play during its hold: the drop, the hand at the ground, and the start of the extension.
  missTime: 0.24, // s of the focus face after a missed GRIND press. The value of FACE.focusTime.
  missHold: 0.4, // s that the look to the rail stays after a missed GRIND press.
  wallMinRise: 1.2, // m from the wheels to the top of a wall. A lower wall (a ledge, a planter) gets no hand: the hand of the clip is at shoulder height.
  wallProbe: 0.55, // m from the center of the skater to the side, where the wall height is read. The body stops at SKATE.bodyRadius (0.3 m).
};

// The response clips, each with the clip that plays when the model does not
// have it. `null`: no clip of its own (the bonk falls back on the speed of
// the hit, and a missed GRIND press on the face alone).
export const RESPONSE_CLIPS = {
  wall_slide_left: "carve_right", // The wall is on the left: the lean is to the right.
  wall_slide_right: "carve_left",
  glance_left: "carve_left", // A turn to the left round a prop on the right.
  glance_right: "carve_right",
  bonk: null,
  land_hard: "land",
  rail_miss_left: null,
  rail_miss_right: null,
};

export function createResponseState() {
  return {
    side: 0, // +1: lean left (the wall is on the right). -1: lean right. 0: no lean.
    hold: 0, // s that the lean stays.
    kind: null, // "slide" or "glance": the contact that started the lean.
    missSide: 0, // +1: the missed rail is on the left. -1: on the right. 0: not known.
    missHold: 0, // s that the look to the missed rail stays.
    miss: 0, // s that the focus face of a missed GRIND press stays.
    missRef: null, // the grindMissed value of the last frame.
    bonks: null, // the stats counters of the last frame.
    slides: null,
    glances: null,
  };
}

// A counter of the skater stats that went up since the last frame. A render
// frame can hold two sim ticks, and then the flag of the first tick is gone.
// The counter still shows the event. A counter that went down is a new run.
const rose = (now, before) => Number.isFinite(now) && Number.isFinite(before) && now > before;

// The side of the wall of a wall slide clip: +1 for the left, -1 for the
// right, 0 for each other clip.
export const wallSideOf = (clip) => (clip === "wall_slide_left" ? 1 : clip === "wall_slide_right" ? -1 : 0);

// True when the wall on the side `side` (+1: left) of the skater is tall
// enough for the hand of the wall slide clip. `sample(x, z, y)` is the level
// ground sampler: inside a wall it gives the top of the wall. With no
// sampler the wall is taken as tall. The heading is [cos(yaw), -sin(yaw)]
// in (x, z), so the left is [-sin(yaw), -cos(yaw)].
export function wallIsTall(state, side, sample, k = RESPONSE) {
  if (!sample) return true;
  const [x, y, z] = state.position ?? [0, 0, 0];
  const yaw = state.yaw ?? 0;
  const g = sample(x - Math.sin(yaw) * side * k.wallProbe, z - Math.cos(yaw) * side * k.wallProbe, y);
  return Boolean(g) && Number.isFinite(g.height) && g.height - y >= k.wallMinRise;
}

// The contact events of one frame: { bonk, slide, glance, missed }.
export function contactEvents(prev, state) {
  const st = state.stats ?? {};
  const bonk = Boolean(state.bonked) || rose(st.bonks, prev.bonks);
  const glance = Boolean(state.glanced) || rose(st.glances, prev.glances);
  const slide = glance || Boolean(state.wallSlide) || rose(st.slides, prev.slides);
  const missed = Boolean(state.grindMissed) && state.grindMissed !== prev.missRef;
  return { bonk, slide, glance, missed };
}

// True for a touchdown after a long air or a fast fall: the rule of the
// cosmetic hit stop (#502) and of the landing reads (#481). `state.landing`
// is the touchdown of the sim, and `state.landFall` the fall speed into the
// surface.
export function isHardLanding(state, k = RESPONSE) {
  const l = state.landing;
  const airTime = l && typeof l === "object" ? (l.airTime ?? 0) : 0;
  return airTime >= k.hardAirTime || (state.landFall ?? 0) >= k.hardFallSpeed;
}

// The hold of a landing clip in seconds (#749). `base` is the lock of the
// clip, `scaled` is that lock after the impact scale of the rig (Marcus,
// rail-motion.js touchdown; a rig with no impact scale gives `base`), and
// `stretch` is the stretch of the clip choice (1, or `hardStretch` for a
// hard landing). The two rules make the same landing longer, so they do not
// multiply: a hard landing holds for the longer of the two. The renderer
// plays the clip at the rate `base / hold`.
export function landingHold(base, scaled, stretch = 1) {
  return stretch > 1 ? Math.max(scaled, base * stretch) : scaled;
}

// The hold and the clip rate of the land_hard clip (#107, #749). The hold is
// that of a hard landing with the land clip: `landingHold` with the lock of
// `land`, so a hard landing has the same length with the two clips and stays
// shorter than a stumble. `extra` is the time that the impact scale of the
// rig adds to a lock (Marcus; 0 for a rig with no impact scale). The clip
// plays `hardSpan` seconds in the hold, thus faster than its keys.
export function hardClipHold(landLock, extra = 0, k = RESPONSE) {
  const hold = landingHold(landLock, landLock + extra, k.hardStretch);
  return { hold, rate: k.hardSpan / hold };
}

// One frame. `yawRate` is the yaw rate of this frame (rad/s) and `speed`
// the speed of the frame before (m/s). Returns
// { response, lean, contact, bonk, miss, slid }:
// - response: the next response state;
// - lean: null, "carve_left" or "carve_right" for a slide or a glance (the
//   fallback of `contact`);
// - contact: null, or the clip of the slide or the glance: "wall_slide_left",
//   "wall_slide_right", "glance_left" or "glance_right";
// - bonk: null, "land" or "land_stumble" for a bonk on the ground (the
//   fallback of the `bonk` clip);
// - miss: null, "rail_miss_left" or "rail_miss_right" for a missed GRIND
//   press with a rail on a known side;
// - slid: true on a frame with a slide or a glance event.
export function stepResponse(prev, state, { yawRate = 0, speed = 0, dt = 0 } = {}, k = RESPONSE) {
  const ev = contactEvents(prev, state);
  const st = state.stats ?? {};
  const next = { ...prev, bonks: st.bonks ?? null, slides: st.slides ?? null, glances: st.glances ?? null, missRef: state.grindMissed ?? null };
  const rolling = state.state === "rolling";

  // The slide turns the skater along the wall on its first tick, so the
  // sign of that turn is the side away from the wall. On the next ticks the
  // heading stays along the wall, and the side holds.
  if (!rolling || ev.bonk) {
    next.side = 0;
    next.hold = 0;
    next.kind = null;
  } else if (ev.slide) {
    if (Math.abs(yawRate) > k.slideYaw) next.side = Math.sign(yawRate);
    next.hold = Math.max(ev.glance ? k.glanceHold : k.slideHold, prev.hold);
    // A glance holds through the slide ticks that follow it.
    next.kind = ev.glance || (prev.kind === "glance" && prev.hold > 0) ? "glance" : "slide";
  } else {
    next.hold = Math.max(0, prev.hold - dt);
    if (next.hold === 0) {
      next.side = 0;
      next.kind = null;
    }
  }
  const left = next.side > 0;
  const lean = next.side === 0 ? null : left ? "carve_left" : "carve_right";
  // The lean to the left is a turn to the left, away from a wall on the right.
  let contact = null;
  if (next.side !== 0) contact = next.kind === "glance" ? (left ? "glance_left" : "glance_right") : left ? "wall_slide_right" : "wall_slide_left";

  let bonk = null;
  const before = Math.abs(speed ?? 0);
  if (ev.bonk && rolling && before >= k.bonkMinSpeed) bonk = before >= k.bonkHardSpeed ? "land_stumble" : "land";

  next.miss = ev.missed ? k.missTime : Math.max(0, prev.miss - dt);
  // The side of the missed rail comes from the sim (`grindMissed.side`).
  if (ev.missed) {
    next.missSide = Math.sign(state.grindMissed.side ?? 0);
    next.missHold = next.missSide !== 0 ? k.missHold : 0;
  } else next.missHold = rolling && !ev.bonk ? Math.max(0, (prev.missHold ?? 0) - dt) : 0;
  if (next.missHold === 0) next.missSide = 0;
  const miss = next.missHold > 0 && rolling ? (next.missSide > 0 ? "rail_miss_left" : "rail_miss_right") : null;
  return { response: next, lean, contact, bonk, miss, slid: ev.slide && rolling };
}
