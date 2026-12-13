// The scripted rides of the Ponce chase camera test (e2e/ponce-camera.spec.js,
// #474), planned in the pure simulation with the level, env and skater
// constants of the page (skate-objects-ride.js). The page replays each input
// script tick for tick. Each ride goes to one skate object of the first Ponce
// block: its rail, or its ramp. The planner finds both in the level data
// (the first rail and the first ramp of the block). The rail rides use one
// line to the rail: the longest run-up (15 m down to 8 m), from either end,
// where the approach ride snaps and each rail ride gets its picture, all
// with no bonk. So a new placement gives new rides with no edit here.
//
//   approach   straight at the rail from the run-up, then the grind
//   carve      the same line with an S carve (steer 0.7, a 1.6 s period)
//   ramp       straight over the ramp from 12 m
//   slowTurn   2 m/s, from 6 m at the side of the line, a turn to the rail
//   reverse    the approach line, with a switch to ride backward at tick 30
//   turnBack   away from the rail, a U-turn, and back to the rail
//
// Only the approach ride holds GRIND. The other rides go past the rail, so
// the result does not depend on the balance on a slow or oblique grind.

import { GRIND } from "../src/sim/skate/constants.js";
import { yawFromHeading } from "../src/sim/skate/controller.js";
import { createSkater, stepSkater } from "../src/sim/skate/skater.js";
import { skateFeatures } from "../src/render/follow-camera.js";
import { world } from "./skate-objects-ride.js";

// The first placement of `kind` on the first Ponce block.
function objectOf(kind) {
  const { level } = world();
  const p = level.skateObjects.placements.find((x) => x.block === "ponce" && x.kind === kind);
  if (!p) throw new Error(`ponce-camera: the Ponce block has no ${kind}`);
  return p.id;
}
export const RAIL = objectOf("rail");
export const RAMP = objectOf("ramp");
const BALANCE = GRIND.balanceDrift / GRIND.balanceCorrect;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function compress(inputs) {
  const script = [];
  for (const input of inputs) {
    const key = JSON.stringify(input);
    if (script.length && JSON.stringify(script[script.length - 1].input) === key) script[script.length - 1].frames += 1;
    else script.push({ frames: 1, input });
  }
  return script;
}

// The features of the camera, as the page makes them.
export function features() {
  const { level, skaterEnv } = world();
  return skateFeatures(skaterEnv.grindables, level.skateObjects.placements);
}

// The line of a ride: the entry point of the object and the travel direction.
// `flip` enters a rail at its other end.
function lineOf(object, flip = false) {
  const { level, skaterEnv } = world();
  const p = level.skateObjects.placements.find((x) => x.id === object);
  if (p.kind === "ramp") return { entry: [p.position[0], p.position[2]], dir: [-Math.sin(p.yaw), -Math.cos(p.yaw)], ramp: true };
  const g = skaterEnv.grindables.find((x) => x.feature === object);
  const a = flip ? g.points[g.points.length - 1] : g.points[0];
  const b = flip ? g.points[0] : g.points[g.points.length - 1];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return { entry: [a[0], a[2]], dir: [(b[0] - a[0]) / len, (b[2] - a[2]) / len], ramp: false };
}

const CASES = {
  approach: { object: RAIL, back: 15, grind: true, input: (c) => ({ ...c.push(6), ...c.grind() }) },
  carve: { object: RAIL, back: 15, input: (c) => ({ ...c.push(6), steer: Math.sin((c.t / 60) * ((2 * Math.PI) / 1.6)) > 0 ? 0.7 : -0.7 }) },
  ramp: { object: RAMP, back: 12, input: (c) => c.push(6) },
  slowTurn: { object: RAIL, back: 8, side: 6, turn: Math.PI / 2, input: (c) => ({ ...c.push(2), steer: c.steerTo() }) },
  reverse: { object: RAIL, back: 15, input: (c) => ({ ...c.push(6), ...(c.t === 30 ? { switch: true } : {}) }) },
  turnBack: { object: RAIL, back: 8, turn: Math.PI, input: (c) => (c.t < 40 ? c.push(6) : { ...c.push(4), steer: c.steerTo() }) },
};
export const CASE_NAMES = Object.keys(CASES);

// One ride. Returns { name, object, start, script, ticks, shot, end, stats,
// snapped, air }: `shot` is the tick of the picture, with the object 5 m
// ahead; `end` is the skater at the end.
export function cameraRide(name) {
  const k = CASES[name];
  if (k.object !== RAIL) return planRide(name, k, false, k.back);
  const { flip, back } = railLine();
  const ride = planRide(name, k, flip, Math.min(k.back, back));
  if (ride.shot < 0) throw new Error(`ponce-camera: the ${name} ride gets no picture tick`);
  return ride;
}

const RUN_UPS = [15, 14, 13, 12, 11, 10, 9, 8];
let line = null;
// The line of the rail rides: the longest run-up, from either end, where the
// approach ride snaps and each rail ride gets its picture, all with no bonk.
function railLine() {
  if (line) return line;
  const rail = Object.entries(CASES).filter(([, k]) => k.object === RAIL);
  for (const back of RUN_UPS) {
    for (const flip of [false, true]) {
      const approach = planRide("approach", CASES.approach, flip, back);
      if (!approach.snapped || approach.stats.bonks > 0) continue;
      if (rail.every(([n, k]) => {
        const r = planRide(n, k, flip, Math.min(k.back, back));
        return r.shot > 0 && r.stats.bonks === 0;
      })) {
        line = { flip, back };
        return line;
      }
    }
  }
  throw new Error(`ponce-camera: no clear line to ${RAIL} from ${RUN_UPS[0]} m to ${RUN_UPS[RUN_UPS.length - 1]} m`);
}

function planRide(name, k, flip, back) {
  const { level, env, skaterEnv } = world();
  const { entry, dir, ramp } = lineOf(k.object, flip);
  const side = k.side ?? 0;
  const from = [entry[0] - dir[0] * back - dir[1] * side, entry[1] - dir[1] * back + dir[0] * side];
  const start = { position: [from[0], env.sampleGround(from[0], from[1]).height, from[1]], yaw: yawFromHeading(dir[0], dir[1]) + (k.turn ?? 0) };
  let s = createSkater(level, start);
  const inputs = [];
  let shot = -1;
  let snapped = null;
  let air = 0;
  let after = 0;
  let passed = -1;
  for (let t = 0; t < 600 && after < 45; t += 1) {
    const to = [entry[0] - s.position[0], entry[1] - s.position[2]];
    const gap = Math.hypot(to[0], to[1]);
    const off = wrap(yawFromHeading(to[0], to[1]) - s.yaw);
    const c = {
      t,
      push: (speed) => (Math.abs(s.speed) < speed ? { push: true } : {}),
      steerTo: () => Math.max(-1, Math.min(1, off * 2)),
      grind: () => (gap < 2.5 && Math.abs(off) < 0.5 ? { grind: true } : {}),
    };
    let input;
    if (s.state === "grind") input = { grind: true, steer: BALANCE };
    else if (snapped || air > 0 || passed >= 0) input = {};
    else input = k.input(c);
    if (input.steer === 0) delete input.steer;
    s = stepSkater(s, input, 1 / 60, env, skaterEnv);
    inputs.push(input);
    if (s.justSnapped) snapped = s.grind.id;
    if (ramp && s.state === "air" && gap < 3) air += 1;
    const ahead = Math.abs(off) < 0.4 && !snapped && air === 0;
    if (shot < 0 && ahead && gap <= 5) shot = t + 1;
    if ((snapped && s.state !== "grind") || (air > 0 && s.state !== "air")) after += 1;
    // A ride with no grind and no ramp coasts for 1 s from the entry point
    // of the object, then ends.
    if (passed < 0 && !ramp && !k.grind && gap < 1.5) passed = t;
    if (passed >= 0 && !snapped && t - passed >= 60) break;
  }
  if (name === "reverse" && !s.backward) throw new Error("The reverse ride does not ride backward.");
  return { name, object: k.object, start, script: compress(inputs), ticks: inputs.length, shot, end: { position: s.position, state: s.state, speed: s.speed }, stats: s.stats, snapped, air };
}
