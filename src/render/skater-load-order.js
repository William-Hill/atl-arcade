// When the player's skater GLB download starts (#561).
//
// The detailed desktop models (Nia hero 7.7 MB, Marcus 8.6 MB on disk; about
// 4.9 and 5.6 MB with Brotli on Vercel) do not fit in the first-frame caps of
// docs/perf/budget.json next to the level, the JS and the physics WASM. The
// first frame does not wait for the skater: until the model is in the scene,
// the game shows the capsule (src/ui/loader.js). So the detailed download
// starts at the first frame, before the other late loads, with a high fetch
// priority. The model, the clips and the face are the same files as before.
//
// The phone model (skater-1024.glb, about 2 MB) still starts at once: the
// phone first frame is under its cap with it, and a phone link is slower, so
// a later start would show the capsule for longer.

// The plans. "now": the download starts with the level load.
// "first-frame": the download starts at the first game frame.
export const SKATER_FETCH = { now: "now", firstFrame: "first-frame" };

// Pure: the start plan for the player's skater download.
// - `small`: the player gets the phone model (skater-1024.glb).
// - `param`: the ?skaterfetch= value. "now" or "first-frame" wins (to
//   compare the two orders); any other value is ignored.
export function skaterFetchPlan({ small = false, param = null } = {}) {
  const p = (param ?? "").trim().toLowerCase();
  if (p === SKATER_FETCH.now || p === SKATER_FETCH.firstFrame) return p;
  return small ? SKATER_FETCH.now : SKATER_FETCH.firstFrame;
}

// Starts `start()` by the plan. Returns the promise of the download. With
// "first-frame", `firstFrame` is the promise that the first game frame
// resolves. Call this before the other `firstFrame.then()` users, so the
// skater request goes out first.
export function startSkaterFetch(plan, firstFrame, start) {
  return plan === SKATER_FETCH.now ? start() : firstFrame.then(start);
}
