// The contact responses of the skater (#107). Pure: no Three.js.
//
// The sim reports a wall slide, a bonk, a glance (#692), a hard landing and
// a missed GRIND press (#694) as flags. This module reads the flags and
// gives the response for the clip choice (skater-anim.js stepAnim). Each
// response uses a clip or a blend that the rigs already have. No response
// changes the sim, the movement or the score.
//
// - Wall slide and glance: the carve clip that leans away from the wall.
// - Bonk on the ground: the landing clip (a slow hit) or its stumble
//   variant (a fast hit).
// - Hard landing: the land clip, played slower and held longer.
// - Missed GRIND press: the focus face of a trick input.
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
  missTime: 0.24, // s of the focus face after a missed GRIND press. The value of FACE.focusTime.
};

export function createResponseState() {
  return {
    side: 0, // +1: lean left (the wall is on the right). -1: lean right. 0: no lean.
    hold: 0, // s that the lean stays.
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

// One frame. `yawRate` is the yaw rate of this frame (rad/s) and `speed`
// the speed of the frame before (m/s). Returns { response, lean, bonk }:
// - response: the next response state;
// - lean: null, "carve_left" or "carve_right" for a slide or a glance;
// - bonk: null, "land" or "land_stumble" for a bonk on the ground.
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
  } else if (ev.slide) {
    if (Math.abs(yawRate) > k.slideYaw) next.side = Math.sign(yawRate);
    next.hold = Math.max(ev.glance ? k.glanceHold : k.slideHold, prev.hold);
  } else {
    next.hold = Math.max(0, prev.hold - dt);
    if (next.hold === 0) next.side = 0;
  }
  const lean = next.side > 0 ? "carve_left" : next.side < 0 ? "carve_right" : null;

  let bonk = null;
  const before = Math.abs(speed ?? 0);
  if (ev.bonk && rolling && before >= k.bonkMinSpeed) bonk = before >= k.bonkHardSpeed ? "land_stumble" : "land";

  next.miss = ev.missed ? k.missTime : Math.max(0, prev.miss - dt);
  return { response: next, lean, bonk };
}
