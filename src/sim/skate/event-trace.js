// The event trace of a run (#479). Pure: no Three.js, no DOM.
//
// tickEvents() gives the events of one tick in the order of the event list
// of the page (`events` in src/main.js simulate()): the scored moves, the
// bank, the bail, the respawn, then the snap, the exit, the fall, the
// landing and the jump. A test compares this list with `__atl.events` of
// the page, so the pure simulation and the browser show the same order.
//
// orderFaults() checks one tick against the order rules: each one-tick flag
// agrees with the state change of its tick, a move has its event, and a bail
// leaves the combo and the skater reset.
//
// replayAtCadence() plays an input script through the fixed step of the
// frame loop (src/sim/fixed-step.js) with a list of frame times, one script
// entry for each simulation tick, as the page does.

import { advance, createStepper } from "../fixed-step.js";
import { stepRun } from "./run.js";

// The event types of tickEvents(), for a filter on the page list.
export const TRACE_TYPES = ["move", "bank", "bail", "respawn", "snap", "exit", "fall", "land", "jump"];

export function tickEvents(run) {
  const s = run.skater;
  const out = [];
  for (const m of run.moves) out.push({ tick: run.tick, type: "move", move: m.move, name: m.name, points: m.points, earned: m.earned, landing: m.landing });
  if (run.banked) out.push({ tick: run.tick, type: "bank", points: run.banked });
  if (s.justFell || s.respawned) out.push({ tick: run.tick, type: "bail" });
  if (s.respawned) out.push({ tick: run.tick, type: "respawn" });
  if (s.justSnapped) out.push({ tick: s.tick, type: "snap", id: s.grind.id, s: s.grind.s });
  if (s.justExited) out.push({ tick: s.tick, type: "exit", reason: s.exitReason });
  if (s.justFell) out.push({ tick: s.tick, type: "fall" });
  if (s.justLanded) out.push({ tick: s.tick, type: "land", speed: s.speed });
  if (s.justJumped) out.push({ tick: s.tick, type: "jump" });
  return out;
}

// The state change of a tick, or null: { tick, from, to, by }. `by` is the
// cause: "snap", the exit reason of a grind ("jump", "end", "fall"), the air
// source ("jump", "edge", "launch", "ramp"), "land" or "respawn".
export function transitionOf(prev, next) {
  const p = prev.skater;
  const s = next.skater;
  if (p.state === s.state && !s.respawned) return null;
  let by = "land";
  if (s.respawned) by = "respawn";
  else if (s.state === "grind") by = "snap";
  else if (p.state === "grind") by = s.exitReason;
  else if (s.state === "air") by = s.airFrom;
  return { tick: next.tick, from: p.state, to: s.state, by };
}

// The order faults of one tick, as a list of short texts (empty: no fault).
// A touchdown and a snap can be on one tick (the skater comes down in snap
// range with GRIND held): the landing is first, and its air link is before
// the grind link. That tick is not a fault.
export function orderFaults(prev, next) {
  const p = prev.skater;
  const s = next.skater;
  const faults = [];
  const kinds = (move) => next.moves.filter((m) => m.move === move).length;
  if (Boolean(s.justSnapped) !== (p.state !== "grind" && s.state === "grind")) faults.push("the snap flag does not agree with the state change");
  if (Boolean(s.justExited || s.justFell) !== (p.state === "grind" && s.state !== "grind")) faults.push("the exit flag does not agree with the state change");
  if (s.justExited && s.justFell) faults.push("an exit and a fall on one tick");
  if (s.justLanded && p.state !== "air") faults.push("a landing with no air before it");
  if (s.justLanded && s.state === "air") faults.push("a landing that stays in the air");
  if (p.state === "air" && s.state === "rolling" && !s.justLanded && !s.respawned) faults.push("the air ends with no landing");
  if (s.justJumped && s.state !== "air") faults.push("a jump with no air");
  if (s.justJumped && s.justLanded) faults.push("a jump and a landing on one tick");
  if (p.justLanded && s.justLanded) faults.push("a landing on two ticks in a row");
  if (kinds("air") > 1 || kinds("grind") > 1 || kinds("style") > 1) faults.push("two moves of one kind on one tick");
  if (kinds("air") && !s.justLanded) faults.push("an air move with no landing");
  if (kinds("air") && p.airFrom === "fall") faults.push("an air move from the air of a bail");
  if (kinds("grind") !== (s.justExited ? 1 : 0)) faults.push("the grind move does not agree with the exit");
  if (kinds("style") !== (s.justStyled ? 1 : 0)) faults.push("the style move does not agree with the end of the dance");
  if (s.state === "air" && s.airFrom === "fall" && s.grab) faults.push("a grab in the air of a bail");
  if (Boolean(s.grind) !== (s.state === "grind")) faults.push("the grind record does not agree with the state");
  if (s.style && s.state !== "rolling") faults.push("a dance off the ground");
  if (s.justFell || s.respawned) {
    const c = next.combo;
    if (c.active || c.links.length || c.pending || c.multiplier !== 1 || c.window) faults.push("the combo is not reset after a bail");
    if (next.moves.length) faults.push("a move on the tick of a bail");
    if (s.backward || s.style || s.manual) faults.push("the skater is not reset after a bail");
    if (s.respawned && (s.state !== "rolling" || s.speed !== 0 || s.grab || s.trickPend)) faults.push("the skater is not reset after a respawn");
  }
  return faults;
}

const flat = (script) => script.flatMap((e) => Array.from({ length: e.frames }, () => e.input ?? {}));

const emptyTrace = () => ({ events: [], transitions: [], faults: [], states: [] });

// Adds the tick from `prev` to `next` to the trace.
function record(trace, prev, next) {
  trace.events.push(...tickEvents(next));
  const change = transitionOf(prev, next);
  if (change) trace.transitions.push(change);
  for (const fault of orderFaults(prev, next)) trace.faults.push({ tick: next.tick, fault });
  trace.states.push([next.tick, next.skater.state, ...next.skater.position]);
}

// Plays `script` from `run`, one entry for each tick. Returns the events,
// the state changes, the order faults ({ tick, fault }), the state of each
// tick ([tick, state, x, y, z]) and the last run.
export function traceRun(run, script, { dt = 1 / 60, env, skaterEnv, beat = null } = {}) {
  let r = run;
  const trace = emptyTrace();
  for (const input of flat(script)) {
    const prev = r;
    r = stepRun(r, input, dt, env, skaterEnv, beat);
    record(trace, prev, r);
  }
  return { ...trace, run: r };
}

// The same replay through the frame loop: `frameSeconds` is the time of each
// render frame (the last value repeats until the script ends). A frame runs
// the fixed steps that advance() gives; a stall past the catch-up cap drops
// simulation time, not script entries. Returns the trace of traceRun() and
// `frames`: [{ steps, dropped }] for each frame.
export function replayAtCadence(run, script, frameSeconds, { env, skaterEnv, beat = null, stepper = createStepper() } = {}) {
  const inputs = flat(script);
  let r = run;
  let st = stepper;
  const trace = emptyTrace();
  const frames = [];
  for (let f = 0, i = 0; i < inputs.length; f += 1) {
    const stepped = advance(st, frameSeconds[Math.min(f, frameSeconds.length - 1)]);
    st = stepped.stepper;
    let ran = 0;
    for (; ran < stepped.steps && i < inputs.length; ran += 1, i += 1) {
      const prev = r;
      r = stepRun(r, inputs[i], st.dt, env, skaterEnv, beat);
      record(trace, prev, r);
    }
    frames.push({ steps: ran, dropped: stepped.dropped });
  }
  return { ...trace, frames, run: r };
}

// Are two event lists the same: the same ticks, types and texts in the same
// order, and each number within `tol`. Returns null, or the first difference.
export function eventDiff(a, b, tol = 1e-6) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) return { index: i, a: x ?? null, b: y ?? null };
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const same = typeof x[key] === "number" && typeof y[key] === "number" ? Math.abs(x[key] - y[key]) <= tol : x[key] === y[key];
      if (!same) return { index: i, key, a: x, b: y };
    }
  }
  return null;
}
