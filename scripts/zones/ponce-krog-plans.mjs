// The ride plans of the Ponce City Market to Krog Street continuity check
// (#477): the 2 main legs, the turn-backs at the package boundaries, and the
// side paths of each zone. Each plan is one open-loop input script for
// `window.__atl.runScript(script, start)`.
//
// The side paths and the turn-backs come from continuity-routes.mjs (#615).
// The main legs use the same rule as continuity.mjs, which cannot be
// imported (it starts a browser).
//
// Run as a program, it writes the plans as JSON:
//   node scripts/zones/ponce-krog-plans.mjs <file> [nia|marcus]
import { writeFileSync, existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import baseline from "../../reports/eastside-baseline/replay.json" with { type: "json" };
import { createLevelEnv } from "../../src/level/ground.js";
import { createGeoGroundSampler } from "../../src/level/geo/geo-ground.js";
import { terrainOf } from "../../src/level/geo/terrain.js";
import { slicePolyline } from "../../src/level/geo/bridges.js";
import { followLineScript, pointAt, projectOnLine } from "../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { stepSkate, yawFromHeading } from "../../src/sim/skate/controller.js";
import { parkedCars } from "../../src/sim/traffic/parking.js";
import { carGroundSampler, streetHeightSampler, streetsOnly } from "../../src/sim/traffic/traffic.js";
import { sideRides, turns } from "./continuity-routes.mjs";
import { level } from "./eastside-zone-6/geometry.mjs";

export const SKATER = "nia";
export const TRAIL = baseline.trail;
export const TRAIL_METERS = baseline.markers.at(-1).distance;
export const MARKERS = baseline.markers;
// The z positions of the package boundaries where a ride turns back.
export const BOUNDARIES = [-670, -275, 195, 470, 760];

// The pure ground of the plans: the level, and the level with the parked cars.
export function planEnv({ cars = true } = {}) {
  const env = createLevelEnv(level);
  if (!cars) return env;
  const street = streetHeightSampler(createGeoGroundSampler(streetsOnly(level)), terrainOf(level).height);
  const parked = parkedCars(level, env.sampleGround, { heightAt: (x, z) => street(x, z, -Infinity) });
  env.sampleGround = carGroundSampler(env.sampleGround, parked);
  return env;
}

function mainRide(name, env, skater) {
  const { position: [x, , z], yaw } = baseline.rides[name].start;
  const start = { position: [x, env.sampleGround(x, z).height, z], yaw };
  const line = name === "south" ? TRAIL : TRAIL.toReversed();
  const { script, state } = followLineScript(line, start, env, {
    meters: TRAIL_METERS - 0.1, frames: 18000, finishPushStrokes: true, k: skateFor(bodyFor(skater)),
  });
  return { name, start, script, line, expected: state.position };
}

// A turn back with a carve: ride south across the boundary, brake to a stop,
// then push and steer round to the trail line and ride north across the
// boundary again. The turn-backs of continuity-routes.mjs turn in place with
// the brake held. Before #725, on a grade the controller rolled a stopped
// skater back and reversed her heading, so that turn did not always end
// toward the north. The held brake now holds her; this plan stays as the
// test of a turn with no brake.
// This plan steers by the real heading of each tick while it is made, and
// the browser gets one open-loop input list.
function carveTurn(boundary, env, k) {
  const end = TRAIL.findIndex((p) => p[1] >= boundary);
  const [a, b] = TRAIL.slice(end - 1, end + 1);
  const x = a[0] + ((b[0] - a[0]) * (boundary - a[1])) / (b[1] - a[1]);
  const at = projectOnLine(TRAIL, x, boundary).s;
  const line = slicePolyline(TRAIL, at - 30, at + 30);
  const [sx, sz] = line[0];
  const start = { position: [sx, env.sampleGround(sx, sz).height, sz], yaw: yawFromHeading(line[1][0] - sx, line[1][1] - sz) };
  const { script, state } = followLineScript(line, start, env, { k, cruise: 4, lookAhead: 3, finishPushStrokes: true, meters: 37 });
  let s = state;
  const add = (input) => {
    const last = script[script.length - 1];
    if (last && last.input.steer === input.steer && last.input.push === input.push && last.input.brake === input.brake) last.frames += 1;
    else script.push({ frames: 1, input });
    s = stepSkate(s, input, 1 / 60, env, k);
  };
  for (let i = 0; i < 90; i += 1) add({ brake: true });
  const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
  for (let i = 0; i < 1800; i += 1) {
    const here = projectOnLine(line, s.position[0], s.position[2]);
    if (here.s <= 1) break;
    const target = pointAt(line, Math.max(0, here.s - 3));
    const err = wrap(yawFromHeading(target[0] - s.position[0], target[1] - s.position[2]) - s.yaw);
    add({ steer: Math.round(Math.max(-1, Math.min(1, err * 2.5)) * 100) / 100, push: s.speed < 4 });
  }
  return { name: `turn-${boundary}-carve`, start, script, line, expected: s.position, target: [sx, start.position[1], sz], boundary };
}

const ticksOf = (script) => script.reduce((sum, e) => sum + e.frames, 0);
const round = (v) => Math.round(v * 1000) / 1000;

// Use the same line, spawn, initial speed and endpoint for the second
// rider. Never substitute the simulated finish for the target: that
// would make a replay that gets stuck look like a success.
export function planSide(r, env, skater, { guide = true } = {}) {
  const signs = r.name.startsWith("4-bridge-to-alaska");
  const nia = skater === SKATER;
  if (nia && !(guide && signs)) return r;
  const at = ([x, , z]) => projectOnLine(r.line, x, z).s;
  const meters = Math.abs(at(nia ? r.target : r.expected) - at(r.start.position));
  // Give Marcus time to line up the underpass and the east approach.
  // Use the shorter sightline between the signs along the Alaska walk.
  const early = ["1-approach", "1-return", "6-trailToEast"].includes(r.name);
  const cruise = nia ? r.cruise : early || signs ? 4.5 : Math.max(3, meters * 60 / ticksOf(r.script) - 0.3);
  const lookAhead = nia ? r.lookAhead : early ? 3.6 : signs ? 1.7 : cruise * 0.45;
  // Hold the deck center past the west tip of w638316217's parapet
  // (x 119.67), then line up north of the sign at (115, 369.64).
  // Only steer by this line. Measure progress on the original route.
  const steeringLine = signs && guide ? r.line.flatMap(([x, z]) => {
    if (x !== 118) return [[x, z]];
    const bend = [[119, 369.65], [116, 369.12]];
    return r.name.endsWith("-return") ? bend.reverse() : bend;
  }) : r.line;
  const { script, state } = followLineScript(r.line, r.start, env, {
    steeringLine,
    k: skateFor(bodyFor(skater)), meters, cruise, startSpeed: r.speed ?? 0,
    lookAhead, gain: 3.3, finishPushStrokes: true,
    frames: Math.ceil((meters / cruise + 15) * 60),
  });
  // The replay prediction belongs to this input sequence. Keep the mapped
  // destination in r.target for the independent route completion check.
  return { ...r, script, expected: state.position };
}

// The plans: { name, group, zone, start, speed, script, ticks, expected, target, line, boundary }.
//   group: "main", "turn" or "side". zone: 1 to 7 for a side path.
//   expected: the end of the script in the pure controller.
//   target: the mapped end of the path, when the plan has one.
export function plans(skater = SKATER) {
  if (!["nia", "marcus"].includes(skater)) throw Error("Unknown skater: " + skater);
  const env = planEnv({ cars: false });
  const parked = planEnv();
  const tidy = (group, r) => ({
    name: r.name,
    group,
    zone: group === "side" ? Number(r.name[0]) : null,
    start: { position: r.start.position.map(round), yaw: r.start.yaw },
    speed: r.speed ?? 0,
    script: r.script,
    ticks: ticksOf(r.script),
    expected: [...r.expected].map(round),
    target: r.target ? [...r.target].map(round) : null,
    line: r.line.map(([x, z]) => [round(x), round(z)]),
    boundary: r.boundary ?? null,
  });
  return [
    ...["south", "north"].map((name) => tidy("main", mainRide(name, env, skater))),
    ...turns(skater).map((r) => tidy("turn", r)),
    ...BOUNDARIES.map((z) => tidy("turn", carveTurn(z, parked, skateFor(bodyFor(skater))))),
    ...sideRides().map((r) => tidy("side", planSide(r, parked, skater))),
  ];
}

// The distance from Ponce City Market along the trail line, in meters.
export const stationOf = ([x, , z]) => projectOnLine(TRAIL, x, z);

// Early Node 24 releases need a fallback when a linked CLI is invoked.
const mainModule = import.meta.main ?? (process.argv[1] && existsSync(process.argv[1])
  && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)));
if (mainModule) {
  const file = process.argv[2];
  if (!file) throw new Error("usage: node scripts/zones/ponce-krog-plans.mjs <file> [nia|marcus]");
  const skater = process.argv[3] ?? SKATER;
  writeFileSync(file, JSON.stringify({ skater, trail: TRAIL, trailMeters: TRAIL_METERS, markers: MARKERS, boundaries: BOUNDARIES, plans: plans(skater) }));
}
