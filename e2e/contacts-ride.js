// The rides of the contact test (e2e/contacts.spec.js, #471), planned in the
// pure simulation with the level, env and skater constants of the page. The
// page replays each input script tick for tick.
//
// The planner reads the grind edges and the ramp from the level, so a new
// placement of the skate objects gives new rides with no edit here.
//
// Rides: a top speed approach on one grind edge in each direction, to the
// end of the edge and on (grind to air to roll); a pass across a bar; a
// parallel line outside the snap radius; a jump off an edge with GRIND down
// (the snap again after the cooldown); and the kicker at top speed from 4
// start points 5 cm apart (4 places of the tick samples on the face).

import { simTricks } from "../src/input/trick-constants.js";
import { GRIND } from "../src/sim/skate/constants.js";
import { yawFromHeading } from "../src/sim/skate/controller.js";
import { findSnap } from "../src/sim/skate/grind.js";
import { createSkater, stepSkater } from "../src/sim/skate/skater.js";
import { world as baseWorld } from "./skate-objects-ride.js";

const BALANCE = GRIND.balanceDrift / GRIND.balanceCorrect;
const DT = 1 / 60;
export const FAST = 11; // m/s: a ride is "at top speed" at or over this speed

let made = null;
export function world() {
  if (!made) {
    const w = baseWorld();
    made = { ...w, skaterEnv: { ...w.skaterEnv, tricks: simTricks({}) } };
  }
  return made;
}

function compress(inputs) {
  const script = [];
  for (const input of inputs) {
    const key = JSON.stringify(input);
    if (script.length && JSON.stringify(script[script.length - 1].input) === key) script[script.length - 1].frames += 1;
    else script.push({ frames: 1, input });
  }
  return script;
}

// The skater events of a tick, as the page event list has them.
function eventsOf(s) {
  const out = [];
  if (s.respawned) out.push({ tick: s.tick, type: "respawn" });
  if (s.justSnapped) out.push({ tick: s.tick, type: "snap", id: s.grind.id });
  if (s.justExited) out.push({ tick: s.tick, type: "exit", reason: s.exitReason });
  if (s.justFell) out.push({ tick: s.tick, type: "fall" });
  if (s.justLanded) out.push({ tick: s.tick, type: "land" });
  if (s.justJumped) out.push({ tick: s.tick, type: "jump" });
  return out;
}
export const TYPES = ["respawn", "snap", "exit", "fall", "land", "jump"];
export const kinds = (events) => events.map((e) => (e.type === "exit" ? `exit:${e.reason}` : e.type)).join(" ");

// Plays decide(s, t) from `start` until `ticks`, or `after` ticks past the first tick that done(s) is true.
function plan(start, decide, { ticks = 900, done = () => false, after = 45 } = {}) {
  const { level, env, skaterEnv } = world();
  let s = createSkater(level, start);
  const inputs = [];
  const events = [];
  const states = [];
  let left = null;
  for (let t = 0; t < ticks && left !== 0; t += 1) {
    const input = decide(s, t) ?? {};
    inputs.push(input);
    s = stepSkater(s, input, DT, env, skaterEnv);
    events.push(...eventsOf(s));
    states.push({ tick: s.tick, state: s.state, position: [...s.position], velocity: [...s.velocity], speed: s.speed, airFrom: s.airFrom, bonked: s.bonked });
    if (left === null && done(s)) left = after;
    else if (left !== null) left -= 1;
  }
  return { start, script: compress(inputs), ticks: inputs.length, events, states, end: s };
}

const startAt = (x, z, dir) => {
  const ground = world().env.sampleGround(x, z);
  return ground ? { position: [x, ground.height, z], yaw: yawFromHeading(dir[0], dir[1]) } : null;
};

// The grind edges of the skate objects, each in both directions: { g, a, dir, back }.
function edges(minLength = 2.9) {
  const out = [];
  for (const g of world().skaterEnv.grindables) {
    if (!g.id.includes(":object:") || g.total < minLength) continue;
    for (const [a, b] of [[g.points[0], g.points[g.points.length - 1]], [g.points[g.points.length - 1], g.points[0]]]) {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      out.push({ g, a: [a[0], a[2]], b: [b[0], b[2]], dir: [(b[0] - a[0]) / len, (b[2] - a[2]) / len] });
    }
  }
  return out;
}

const clean = (ride) => ride.end.stats.bonks === 0 && ride.end.stats.respawns === 0;
const speedAt = (ride, type) => {
  const e = ride.events.find((x) => x.type === type);
  return e ? Math.abs(ride.states[e.tick - 2]?.speed ?? 0) : 0;
};

// Push in line with the edge from `back` m, hold GRIND from snap range, ride
// to the end of the edge, land, roll on.
function fastOn(edge) {
  const { skaterEnv } = world();
  for (const back of [40, 30, 22]) {
    const start = startAt(edge.a[0] - edge.dir[0] * back, edge.a[1] - edge.dir[1] * back, edge.dir);
    if (!start) continue;
    let exited = false;
    const ride = plan(start, (s) => {
      if (s.justExited) exited = true;
      if (s.state === "grind") return { grind: true, steer: BALANCE };
      if (exited) return {};
      return { push: true, ...(findSnap(skaterEnv.grindables, s) ? { grind: true } : {}) };
    }, { done: (s) => exited && s.justLanded });
    if (kinds(ride.events) === "snap exit:end land" && ride.events[0].id === edge.g.id && clean(ride) && speedAt(ride, "snap") >= FAST) return { ...ride, edge: edge.g.id, snapSpeed: speedAt(ride, "snap") };
  }
  return null;
}

// A pass across the middle of a bar (an edge with no solid under it), GRIND down near it.
function crossOn(edge) {
  const mid = [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2];
  for (const side of [1, -1]) {
    const dir = [-edge.dir[1] * side, edge.dir[0] * side];
    const start = startAt(mid[0] - dir[0] * 9, mid[1] - dir[1] * 9, dir);
    if (!start) continue;
    const far = (s) => (s.position[0] - mid[0]) * dir[0] + (s.position[2] - mid[1]) * dir[1];
    const ride = plan(start, (s) => ({ ...(Math.abs(s.speed) < 8 ? { push: true } : {}), ...(Math.abs(far(s)) < 2.5 ? { grind: true } : {}) }), { done: (s) => far(s) > 4, after: 10 });
    const near = ride.states.filter((s) => Math.hypot(s.position[0] - mid[0], s.position[2] - mid[1]) < GRIND.snapRadius).length;
    if (kinds(ride.events) === "" && clean(ride) && near >= 6 && far(ride.end) > 4) return { ...ride, edge: edge.g.id, ticksInRadius: near };
  }
  return null;
}

// A line parallel to the edge, `offset` m to its side, GRIND down beside it.
function parallelOn(edge, offset) {
  for (const side of [1, -1]) {
    const n = [-edge.dir[1] * side * offset, edge.dir[0] * side * offset];
    const start = startAt(edge.a[0] - edge.dir[0] * 9 + n[0], edge.a[1] - edge.dir[1] * 9 + n[1], edge.dir);
    if (!start) continue;
    const along = (s) => (s.position[0] - edge.a[0]) * edge.dir[0] + (s.position[2] - edge.a[1]) * edge.dir[1];
    const ride = plan(start, (s) => ({ ...(Math.abs(s.speed) < 8 ? { push: true } : {}), ...(along(s) > -2 && along(s) < edge.g.total + 2 ? { grind: true } : {}) }), { done: (s) => along(s) > edge.g.total + 3, after: 10 });
    const others = world().skaterEnv.grindables.filter((g) => g.id !== edge.g.id);
    // Free of the other edges too, so the ride is about this edge only.
    const free = ride.states.every((s) => !findSnap(others, { position: s.position, yaw: start.yaw }));
    if (kinds(ride.events) === "" && clean(ride) && free && along(ride.end) > edge.g.total + 3) return { ...ride, edge: edge.g.id, offset };
  }
  return null;
}

// Snap, jump off after 1 m with GRIND down all the time: the edge takes the
// skater again after the cooldown.
function resnapOn(edge) {
  const start = startAt(edge.a[0] - edge.dir[0] * 7, edge.a[1] - edge.dir[1] * 7, edge.dir);
  if (!start) return null;
  const { skaterEnv } = world();
  let jumped = false;
  let snaps = 0;
  const ride = plan(start, (s) => {
    if (s.justSnapped) snaps += 1;
    if (s.state === "grind" && !jumped && s.grind.distance >= 1) {
      jumped = true;
      return { grind: true, steer: BALANCE, jump: true };
    }
    if (s.state === "grind") return { grind: true, steer: BALANCE };
    if (snaps === 0) return { ...(Math.abs(s.speed) < 5 ? { push: true } : {}), ...(findSnap(skaterEnv.grindables, s) ? { grind: true } : {}) };
    return snaps < 2 ? { grind: true } : {};
  }, { done: (s) => snaps >= 2 && s.justLanded });
  const k = kinds(ride.events);
  if (!k.startsWith("snap exit:jump snap exit:end land") || !clean(ride)) return null;
  const [first, exit, second] = ride.events;
  if (first.id !== edge.g.id || second.id !== edge.g.id) return null;
  return { ...ride, edge: edge.g.id, resnapSeconds: (second.tick - exit.tick) * DT };
}

// The kicker at top speed. `shift` moves the start back, so the tick samples are at other places on the face.
function rampFrom(shift) {
  const { level } = world();
  const p = level.skateObjects.placements.find((x) => x.kind === "ramp");
  if (!p) return null;
  const dir = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
  for (const back of [40, 30, 22, 15]) {
    const start = startAt(p.position[0] - dir[0] * (back + shift), p.position[2] - dir[1] * (back + shift), dir);
    if (!start) continue;
    let up = false;
    const far = (s) => (s.position[0] - p.position[0]) * dir[0] + (s.position[2] - p.position[2]) * dir[1];
    const ride = plan(start, (s) => {
      if (s.state === "air" && far(s) > -1) up = true;
      return up ? {} : { push: true };
    }, { done: (s) => up && s.justLanded });
    const launch = ride.states.find((s, i) => s.state === "air" && ride.states[i - 1]?.state === "rolling" && far(s) > -1);
    if (kinds(ride.events) !== "land" || !clean(ride) || !launch || launch.airFrom !== "launch") continue;
    const speed = Math.hypot(...launch.velocity);
    if (speed < FAST - 1.5) continue;
    return { ...ride, ramp: p.id, back, shift, launchTick: launch.tick, launch: { speed, up: launch.velocity[1], degrees: (Math.atan2(launch.velocity[1], Math.hypot(launch.velocity[0], launch.velocity[2])) * 180) / Math.PI }, airSeconds: (ride.events[0].tick - launch.tick) * DT };
  }
  return null;
}

function first(list, make, what) {
  for (const item of list) {
    const ride = make(item);
    if (ride) return ride;
  }
  throw new Error(`contacts-ride: no ${what} on this block`);
}

let rides = null;
export function contactRides() {
  if (rides) return rides;
  const all = edges();
  // One edge with a top speed approach in both directions.
  let pair = null;
  for (const e of all.filter((x, i) => i % 2 === 0)) {
    const back = all[all.indexOf(e) + 1];
    const there = fastOn(e);
    const here = there && fastOn(back);
    if (there && here) {
      pair = [there, here];
      break;
    }
  }
  if (!pair) throw new Error("contacts-ride: no edge with a top speed approach in both directions");
  const bars = edges(2).filter((e) => e.g.kind === "rail");
  const edge = all.find((e) => e.g.id === pair[0].edge);
  rides = {
    fastForward: pair[0],
    fastBack: pair[1],
    cross: first(bars, crossOn, "bar with a clear pass across it"),
    parallelOutside: first([edge, ...all], (e) => parallelOn(e, GRIND.snapRadius + 0.4), "edge with a clear parallel line"),
    resnap: first([...all].sort((u, v) => v.g.total - u.g.total), resnapOn, "edge for the snap after a jump"),
    ramps: [0, 0.05, 0.1, 0.15].map((shift) => rampFrom(shift)).filter(Boolean),
  };
  if (rides.ramps.length < 4) throw new Error("contacts-ride: no top speed line to the ramp");
  return rides;
}
