// The effect clock (#502): the pure part. No Three.js here.
//
// Stylized games hold each effect frame for some rendered frames ("on
// twos") and stop time for some milliseconds on an impact. This clock gives
// the effects layer its time:
// - smooth: the effect time is the frame time (the default);
// - stepped: the effect time is floor(t * 12) / 12, so the particles, the
//   trails and the speed lines hold each picture for 1/12 s. A new spark
//   comes from the simulation tick. A skate trail takes its samples on the
//   tick, but the ribbon that draws changes only when the effect time
//   moves (latchTrails() in skate-fx.js);
// - a cosmetic hit stop (src/sim/skate/hit-stop.js) holds the effect time
//   for some milliseconds on a grind start and on a hard landing.
//
// The clock is cosmetic. The fixed simulation, the skate input and the
// camera do not read it, so they stay continuous. With reduced motion the
// time is smooth and there is no hit stop.

import { startHitStop, stepHitStop } from "../../sim/skate/hit-stop.js";

export const EFFECT_CLOCK = {
  fps: 12, // the pictures a second of the stepped time. min 8 / typical 12 / max 24.
};

export const EFFECT_TIME_MODES = ["smooth", "stepped"];

// Pure: the time t (s) on the steps of `fps`. The small term keeps a sum of
// frame times that is a hair under a step on that step.
export function steppedTime(t, fps = EFFECT_CLOCK.fps) {
  return Math.floor(t * fps + 1e-9) / fps;
}

// Pure: the mode for a choice (the ?fxtime= parameter, or the saved
// setting `fxTime`).
// An unknown choice is smooth. Reduced motion is always smooth.
export function effectTimeMode(choice, { reducedMotion = false } = {}) {
  return !reducedMotion && choice === "stepped" ? "stepped" : "smooth";
}

// Pure: a new clock. `time` is the continuous effect time, `shown` the time
// that the effects draw, `stopLeft` the ms of hit stop to go.
export function createEffectClock(mode = "smooth") {
  return { mode: mode === "stepped" ? "stepped" : "smooth", time: 0, shown: 0, stopLeft: 0, stops: 0 };
}

// Pure: set the mode. The shown time never goes back.
export function setEffectClockMode(clock, mode) {
  const next = mode === "stepped" ? "stepped" : "smooth";
  return next === clock.mode ? clock : { ...clock, mode: next };
}

// Pure: start a hit stop of `ms`. A new one does not add to one that runs.
export function stopEffectClock(clock, ms) {
  if (!(ms > 0)) return clock;
  return { ...clock, stopLeft: startHitStop(clock.stopLeft, ms), stops: clock.stops + 1 };
}

// Pure: one rendered frame of `dt` s. Returns { clock, dt }: the new clock,
// and the time (s) that the effects age on this frame. In the stepped mode
// that is 0 on most frames and a whole number of steps on the others, so no
// time is lost.
export function stepEffectClock(clock, dt, k = EFFECT_CLOCK) {
  const hs = stepHitStop(clock.stopLeft, Math.max(0, dt || 0) * 1000);
  const time = clock.time + hs.simMs / 1000;
  const shown = Math.max(clock.shown, clock.mode === "stepped" ? steppedTime(time, k.fps) : time);
  return { clock: { ...clock, time, shown, stopLeft: hs.left }, dt: shown - clock.shown };
}
