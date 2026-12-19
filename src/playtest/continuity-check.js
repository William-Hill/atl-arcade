// The continuity check of a scripted ride (#477). Pure. Test helper, not
// game code.
//
// A ride is a list of samples from the browser or from the pure controller.
// rideBreaks() finds the places where the route has a break:
//   "stop": the script does not brake, but the skater does not move.
//   "fall-through": the skater is under the ground, or the game respawned her.
//   "short": the ride ends far from the planned end.
// packageBreaks() finds the art packages that failed to load.
//
// A sample: { tick, position: [x, y, z], yaw, ground, bonks, falls, respawns }.
//   tick: sim ticks from the first input of the script.
//   ground: the height of the ground under the skater, or null (no ground).

export const CONTINUITY = {
  stopSeconds: 2, // s with no brake input and less than stopMeters of movement.
  stopMeters: 1, // m.
  underGround: 1, // m below the ground surface.
  shortMeters: 2, // m from the planned end, on the ground plane.
  hz: 60, // sim ticks in 1 s.
};

// One boolean for each tick of the script: true when the input brakes.
export function brakeTicks(script) {
  const out = [];
  for (const { frames, input } of script) for (let i = 0; i < frames; i += 1) out.push(Boolean(input?.brake));
  return out;
}

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

// plan: { script, expected: [x, y, z] }. Returns { breaks, summary }.
// A break: { kind, tick, seconds, position, yaw, detail }.
export function rideBreaks(samples, plan, limits = CONTINUITY) {
  const breaks = [];
  if (samples.length === 0) return { breaks: [{ kind: "short", tick: 0, seconds: 0, position: null, yaw: null, detail: "The ride has no samples." }], summary: null };
  const brakes = brakeTicks(plan.script);
  // brakeBefore[i]: the count of brake ticks before tick i.
  const brakeBefore = [0];
  for (const b of brakes) brakeBefore.push(brakeBefore[brakeBefore.length - 1] + (b ? 1 : 0));
  const braked = (from, to) => brakeBefore[Math.min(to, brakes.length)] - brakeBefore[Math.min(from, brakes.length)] > 0;
  const at = (s, kind, detail) => ({ kind, tick: s.tick, seconds: round(s.tick / limits.hz), position: s.position.map((v) => round(v, 2)), yaw: round(s.yaw ?? 0), detail });

  // Stops: a window of stopSeconds with no brake input and almost no movement.
  const window = Math.round(limits.stopSeconds * limits.hz);
  let open = null;
  let longestStall = 0;
  let j = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    while (j < samples.length - 1 && samples[j].tick < a.tick + window) j += 1;
    const b = samples[j];
    const full = b.tick >= a.tick + window && b.tick <= brakes.length;
    const stalled = full && !braked(a.tick, b.tick) && flat(a.position, b.position) < limits.stopMeters;
    if (stalled) {
      if (!open) open = { first: a, last: b };
      else open.last = b;
    } else if (open && a.tick > open.last.tick) {
      breaks.push(at(open.first, "stop", `No movement for ${round((open.last.tick - open.first.tick) / limits.hz, 1)} s with no brake input.`));
      longestStall = Math.max(longestStall, open.last.tick - open.first.tick);
      open = null;
    }
  }
  if (open) {
    breaks.push(at(open.first, "stop", `No movement for ${round((open.last.tick - open.first.tick) / limits.hz, 1)} s with no brake input.`));
    longestStall = Math.max(longestStall, open.last.tick - open.first.tick);
  }

  // Falls through the ground: the first sample of each such part of the ride.
  let under = false;
  let respawns = samples[0].respawns ?? 0;
  for (const s of samples) {
    const bad = !s.position.every(Number.isFinite) || s.ground === null || s.ground === undefined || s.position[1] < s.ground - limits.underGround;
    if (bad && !under) breaks.push(at(s, "fall-through", s.ground === null || s.ground === undefined ? "No ground under the skater." : `The skater is ${round(s.ground - s.position[1], 2)} m under the ground.`));
    under = bad;
    if ((s.respawns ?? 0) > respawns) breaks.push(at(s, "fall-through", "The game respawned the skater."));
    respawns = s.respawns ?? 0;
  }

  const first = samples[0];
  const end = samples[samples.length - 1];
  const finishError = flat(end.position, plan.expected);
  if (finishError > limits.shortMeters) breaks.push(at(end, "short", `The ride ends ${round(finishError, 2)} m from the planned end.`));

  let meters = 0;
  for (let i = 1; i < samples.length; i += 1) meters += flat(samples[i].position, samples[i - 1].position);
  const firstBonk = samples.find((s) => (s.bonks ?? 0) > (first.bonks ?? 0));
  breaks.sort((a, b) => a.tick - b.tick);
  return {
    breaks,
    summary: {
      ticks: end.tick,
      seconds: round(end.tick / limits.hz, 2),
      meters: round(meters, 1),
      finishError: round(finishError, 2),
      bonks: (end.bonks ?? 0) - (first.bonks ?? 0),
      slides: (end.slides ?? 0) - (first.slides ?? 0),
      falls: (end.falls ?? 0) - (first.falls ?? 0),
      respawns: (end.respawns ?? 0) - (first.respawns ?? 0),
      longestStall: round(longestStall / limits.hz, 1),
      firstBonk: firstBonk ? { tick: firstBonk.tick, position: firstBonk.position.map((v) => round(v, 2)) } : null,
    },
  };
}

// log: [{ tick, packages: { "zone3/freedom": "ready", ... } }], in time order.
// Returns { failed, loadingAtEnd, ready }: lists of package names.
//   failed: the package was in the "failed" state at some sample.
//   loadingAtEnd: the load started, but the last sample is not "ready".
export function packageBreaks(log) {
  const failed = new Set();
  const started = new Set();
  for (const { packages } of log) {
    for (const [name, state] of Object.entries(packages)) {
      if (state === "failed") failed.add(name);
      if (state !== "idle" && state !== "disabled") started.add(name);
    }
  }
  const last = log.length ? log[log.length - 1].packages : {};
  const ready = [...started].filter((name) => last[name] === "ready").sort();
  const loadingAtEnd = [...started].filter((name) => last[name] !== "ready").sort();
  return { failed: [...failed].sort(), loadingAtEnd, ready };
}

// The last sample of a ride: the state at the last tick of the script.
//   previous: the last sample before the end of the script.
//   end: { tick, position, ground, bonks, slides, falls, respawns } from the
//        state that the script returns at its end.
// The counters and the ground come from `end` only, so an event after the end
// of the script is not in the ride.
export function endSample(previous, end) {
  const { tick, position, ground, bonks, slides, falls, respawns } = end;
  return { ...previous, tick, position: [...position], ground, bonks, slides, falls, respawns };
}
