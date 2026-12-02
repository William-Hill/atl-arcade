// Capture mode (?capture=1): clean, repeatable frames for trailer and
// social video capture. Pure. src/main.js applies the defaults and runs the
// held clock; scripts/capture-clip.mjs drives it.
//
// - The DOM game UI hides (body.capture): only the canvas, the ODbL credit
//   and the intro logo stay. Photo mode, the map and the menus stay usable.
// - Defaults that a URL flag does not set: no intro (?intro=1 or
//   ?intro=title plays it), no teach prompts, no sound, a fixed date (the
//   sun and the shadows do not change with the calendar), no frame-time
//   governor (it would change the look in the middle of a take), and the
//   high tier (the PBR look, shadows, full post), even on a software GPU
//   that would get the low tier, 24 rigged walkers (?pedrigs; 8 on the
//   high tier), and 16 baked walk poses for the other walkers
//   (?crowdframes; 8 in the game, about 7 a second, which films as stop
//   motion).
// - The held clock (__atl.capture.hold(fps)): each frame waits for
//   __atl.capture.step(n) and advances the game by exactly 1/fps s, so a
//   slow software GPU films the same frames as a fast one.

export const CAPTURE_DEFAULTS = Object.freeze({ intro: "0", teach: "0", mute: "1", date: "10-15", governor: "0", quality: "high", pedrigs: "24", crowdframes: "16" });

// Pure: is capture mode on for a ?capture= value.
export function captureOn(param) {
  const p = String(param ?? "").trim().toLowerCase();
  return p === "1" || p === "on" || p === "true";
}

// Sets each capture default that the URL does not set. Returns the keys it set.
export function applyCaptureDefaults(params, defaults = CAPTURE_DEFAULTS) {
  const set = [];
  for (const [key, value] of Object.entries(defaults)) {
    if (!params.has(key)) {
      params.set(key, value);
      set.push(key);
    }
  }
  return set;
}

// The lowest held rate: below it a frame needs more than the stepper's
// 5-step catch-up cap (src/sim/fixed-step.js), and sim time would drop.
export const MIN_CAPTURE_FPS = 12;

// Pure: a held clock at `fps` frames per second, starting at `startMs`.
export function createCaptureClock(fps = 30, startMs = 0) {
  const f = Number(fps);
  if (!Number.isFinite(f) || f < MIN_CAPTURE_FPS || f > 240) throw new Error(`capture fps must be in [${MIN_CAPTURE_FPS}, 240], got ${fps}`);
  return { fps: f, ms: startMs, pending: 0, frames: 0 };
}

// Pure: n more frames to run. A negative n asks for none.
export function requestFrames(clock, n = 1) {
  if (!Number.isFinite(Number(n))) throw new Error(`capture frames must be a finite number, got ${n}`);
  return { ...clock, pending: clock.pending + Math.max(0, Math.floor(n)) };
}

// Pure: one frame of the held clock. Null when no frame is pending (the
// frame loop draws nothing); else the next clock, the frame time `now`, the
// previous frame time `last`, and the frame step `seconds`, exactly 1 / fps.
// The game steps by `seconds`, not by now - last: that difference rounds
// (12345.6 + 33.3 - 12345.6 is not 33.3), and at 30 fps the 60 Hz sim then
// runs 1 or 3 steps in a frame instead of 2, and the skater stutters.
export function tickCapture(clock) {
  if (clock.pending <= 0) return null;
  const stepMs = 1000 / clock.fps;
  const last = clock.ms;
  const now = last + stepMs;
  return { clock: { ...clock, ms: now, pending: clock.pending - 1, frames: clock.frames + 1 }, now, last, seconds: 1 / clock.fps };
}
