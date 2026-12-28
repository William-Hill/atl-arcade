// Keep the original mapped lines, including the underpass height and the
// park loop. Several older scripts used the generic controller, so re-plan
// those lines with the selected skater's turn rate on today's level.
import zone1 from "../../reports/eastside-zone-1/replay.json" with { type: "json" };
import baseline from "../../reports/eastside-baseline/replay.json" with { type: "json" };
import { createLevelEnv } from "../../src/level/ground.js";
import { createGeoGroundSampler } from "../../src/level/geo/geo-ground.js";
import { terrainOf } from "../../src/level/geo/terrain.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { stepSkate, yawFromHeading } from "../../src/sim/skate/controller.js";
import { slicePolyline } from "../../src/level/geo/bridges.js";
import { parkedCars } from "../../src/sim/traffic/parking.js";
import { carGroundSampler, streetHeightSampler, streetsOnly } from "../../src/sim/traffic/traffic.js";
import { followLineScript, projectOnLine } from "../../src/playtest/trail-script.js";
import { rides as zone2 } from "./eastside-zone-2/replay.mjs";
import { rides as zone3 } from "../zone3/replay.mjs";
import { rides as zone4 } from "../zone4/routes.mjs";
import { routes as zone5 } from "./eastside-zone-5/routes.mjs";
import { routes as zone6 } from "./eastside-zone-6/routes.mjs";
import { plans as zone7 } from "../zone7/routes.mjs";
import { level } from "./eastside-zone-6/geometry.mjs";

const env = createLevelEnv(level);
const street = streetHeightSampler(createGeoGroundSampler(streetsOnly(level)), terrainOf(level).height);
const parked = parkedCars(level, env.sampleGround, { heightAt: (x, z) => street(x, z, -Infinity) });
env.sampleGround = carGroundSampler(env.sampleGround, parked);
const k = skateFor(bodyFor("nia"));
const at = (line, [x, , z]) => projectOnLine(line, x, z).s;

function plan(name, line, start, expected, cruise, lookAhead, speed = 0) {
  const [x, y, z] = start.position;
  start = { ...start, position: [x, env.sampleGround(x, z, y).height, z] };
  const meters = at(line, expected) - at(line, start.position);
  const { script, state } = followLineScript(line, start, env, {
    k, meters, startSpeed: speed, cruise, lookAhead, gain: 3.3, finishPushStrokes: true,
    frames: Math.ceil((meters / cruise + 15) * 60),
  });
  return { name, start, speed, expected: state.position, target: expected, script, line, cruise, lookAhead };
}

// Cross a package line, brake, turn in place and push back across it.
// The browser gets a single input sequence, with no reset at the turn.
function turnback(boundary, skater, northbound = false) {
  const end = baseline.trail.findIndex(p => p[1] >= boundary);
  const [a, b] = baseline.trail.slice(end - 1, end + 1);
  const x = a[0] + (b[0] - a[0]) * (boundary - a[1]) / (b[1] - a[1]);
  const s = projectOnLine(baseline.trail, x, boundary).s;
  const line = slicePolyline(baseline.trail, s - 30, s + 30);
  if (northbound) line.reverse();
  const approach = northbound ? 46 : 37;
  const [sx, sz] = line[0];
  const start = { position: [sx, env.sampleGround(sx, sz).height, sz], yaw: yawFromHeading(line[1][0] - sx, line[1][1] - sz) };
  const body = skateFor(bodyFor(skater));
  const options = { k: body, cruise: 4, lookAhead: 3, finishPushStrokes: true };
  const { script, state } = followLineScript(line, start, env, { ...options, meters: approach });
  let stopped = state;
  for (let i = 0; i < 90; i++) stopped = stepSkate(stopped, { brake: true }, 1 / 60, env, body);
  const frames = Math.round(Math.PI * 60 / (body.carveRate * body.carveMinFactor));
  const back = followLineScript(line.toReversed(), { position: stopped.position, yaw: stopped.yaw + Math.PI }, env, { ...options, meters: approach - 1 });
  script.push({ frames: 90, input: { brake: true } }, { frames, input: { brake: true, steer: 1 } }, ...back.script);
  return { name: "turn-" + boundary, start, script, line, expected: back.state.position, boundary };
}

export const turns = skater => [
  ...[-670, -275, 195, 470, 760].map(z => turnback(z, skater)),
  // Before #725, the brake seven metres beyond the Ralph seam could reverse
  // the heading mid-turn on the grade. Also turn north of the seam on the deck.
  { ...turnback(-275, skater, true), name: "ralph-deck" },
];

export function sideRides() {
  const rides = [];
  for (const [name, r] of Object.entries(zone1.rides)) {
    rides.push(plan("1-" + name, r.line, r.start, r.expectedEnd, r.cruise, name === "ponce" ? 2.7 : 3.6));
  }
  for (const r of zone2()) rides.push({ ...r, name: "2-" + r.name, expected: r.end });
  for (const [zone, routes] of [[3, zone3()], [4, zone4()]]) {
    for (const r of routes) {
      // The mapped west entry line had the planter of the challenge pad
      // on it; the planter is now at the northwest corner of the pad
      // (#726). Ride the mapped line, and the line north of it too.
      if (r.name === "willoughby-to-skatepark") {
        rides.push(plan("3-original-entry", r.line, r.start, r.end, 4.75, 2.35));
        r.line = r.line.toSpliced(-3, 2, [254, -2], [259, -4], [268, -7]);
      }
      const cruise = Math.max(3, (r.distance ?? r.s) / (r.ticks / 60) - 0.3);
      rides.push(plan(zone + "-" + r.name, r.line, r.start, r.end, cruise, cruise * 0.45));
    }
  }
  for (const [zone, routes] of [[5, zone5], [6, zone6]]) {
    for (const [name, make] of Object.entries(routes)) {
      const ride = make();
      rides.push({ ...ride, name: zone + "-" + name, start: ride.spawn });
    }
  }
  for (const [name, make] of Object.entries(zone7)) {
    const r = make();
    const cruise = r.station / (r.frames / 60) - 0.3;
    rides.push(plan("7-" + name, r.line, r.spawn, r.expected, cruise, cruise * 0.44, r.speed));
  }
  return rides;
}
