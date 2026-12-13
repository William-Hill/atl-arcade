import { fileURLToPath } from "node:url";
import { createLevelEnv } from "../../../src/level/ground.js";
import { createGeoGroundSampler } from "../../../src/level/geo/geo-ground.js";
import { INMAN_CURVE_START } from "../../../src/level/geo/inman-curve-route.js";
import { terrainOf } from "../../../src/level/geo/terrain.js";
import { bodyFor, skateFor } from "../../../src/sim/skate/body.js";
import { parkedCars } from "../../../src/sim/traffic/parking.js";
import { carGroundSampler, streetHeightSampler, streetsOnly } from "../../../src/sim/traffic/traffic.js";
import { followLineScript, pointAt, projectOnLine } from "../../../src/playtest/trail-script.js";
import { yawFromHeading } from "../../../src/sim/skate/controller.js";
import { checks, level, strip, trail } from "./geometry.mjs";

const env = createLevelEnv(level);
const streetHeight = streetHeightSampler(createGeoGroundSampler(streetsOnly(level)), terrainOf(level).height);
const parked = parkedCars(level, env.sampleGround, { heightAt: (x, z) => streetHeight(x, z, -Infinity) });
env.sampleGround = carGroundSampler(env.sampleGround, parked);
const k = skateFor(bodyFor("nia"));
const at = (line, [x, z]) => projectOnLine(line, x, z).s;
function plan(line, options) {
  const { cruise, lookAhead, speed = 2.6 } = options;
  const [x, z] = line[0];
  const spawn = options.spawn ?? {
    position: [x, env.sampleGround(x, z).height, z],
    yaw: yawFromHeading(line[1][0] - x, line[1][1] - z),
  };
  const start = at(line, [spawn.position[0], spawn.position[2]]);
  const meters = options.meters ?? at(line, line.at(-1)) - start - 0.8;
  const { script, state, offTrack } = followLineScript(line, spawn, env, {
    cruise, lookAhead, meters, frames: Math.ceil((meters / cruise + 16) * 60),
    startSpeed: speed, finishPushStrokes: true, k,
  });
  const distance = at(line, [state.position[0], state.position[2]]) - start;
  if (distance < meters - 0.25) throw new Error(`Route covered ${distance.toFixed(2)} m of ${meters.toFixed(2)} m. ${JSON.stringify(state)}`);
  return { line, spawn, speed, script, offTrack, expected: state.position, distance,
    frames: script.reduce((sum, entry) => sum + entry.frames, 0) };
}

const points = id => strip(id).points;
// The mapped walk has a 2 m hairpin at the junction corner. A skater turns
// across the corner slab, so the route line omits the tip of the hairpin.
const curveWalk = points("inman-curve-sidewalk").filter((_, i) => i !== 4);
const houseWalk = points("inman-townhome-sidewalk");
const montagWalk = points("w1384938389");
const lake = points("w742982443");
const ashland = points("w1384940340");

// The main trail between the Zone 4 line and the Zone 5 line.
const station = ([x, , z]) => at(trail.points, [x, z]);
const north = station(checks.trail.zone4Line), west = station(checks.trail.zone5Line);
const mainTrail = (from, to) => [
  pointAt(trail.points, from),
  ...trail.points.filter(p => at(trail.points, p) > from && at(trail.points, p) < to),
  pointAt(trail.points, to),
];
const curveStart = station(INMAN_CURVE_START.position);

export const routes = {
  // The full Zone 6 trail, in each direction.
  trailSouth: () => plan(mainTrail(north + 1, west - 1), { cruise: 8, lookAhead: 7 }),
  trailNorth: () => plan(mainTrail(north + 1, west - 1).toReversed(), { cruise: 8, lookAhead: 7 }),
  // The two sidewalks of the Inman Village Curve, end to end.
  curveWalk: () => plan(curveWalk, { cruise: 4.2, lookAhead: 1.6 }),
  curveWalkBack: () => plan(curveWalk.toReversed(), { cruise: 4.2, lookAhead: 1.6 }),
  houseWalk: () => plan(houseWalk, { cruise: 4.2, lookAhead: 1.6 }),
  // From the Montag Circle east block to the trail: the Montag sidewalk,
  // the townhome walk, the Inman Way crossing and the north trail landing.
  eastToTrail: () => plan([
    [137.66, 586.56], ...points("w1384938388").slice(1), ...montagWalk.slice(0, 2), [45.2, 481.6], ...houseWalk.slice(0, 3),
    ...points("inman-trail-north-landing").toReversed(), pointAt(trail.points, curveStart + 14),
    pointAt(trail.points, curveStart + 30),
  ], { cruise: 4.4, lookAhead: 1.7 }),
  // From the trail to the east block: the south landing, the curve walk,
  // the mapped footpath and the Montag sidewalk.
  trailToEast: () => plan([
    pointAt(trail.points, curveStart + 4), pointAt(trail.points, curveStart + 15),
    ...points("inman-trail-south-landing"), ...points("inman-curve-sidewalk").slice(4),
    // The footpath ends at the second node of the Montag sidewalk: that node is in the line one time.
    ...points("w334597491").toReversed().slice(1, -1), montagWalk[0],
  ], { cruise: 4.4, lookAhead: 1.7 }),
  // The Lake Avenue sidewalk along the east residential frontage.
  lakeAvenue: () => plan(lake.slice(5, -3).toReversed(), { cruise: 5.2, lookAhead: 2.2 }),
  // North on the Hale Street sidewalk, across Lake Avenue on the mapped
  // crossing w1384831587, then northeast on the far sidewalk.
  lakeCross: () => plan([
    [354.75, 592.0], points("w1384831585")[0], ...points("w282324125").slice(6, 9),
  ], { cruise: 3.6, lookAhead: 1.4 }),
  // West Ashland Avenue to the Zone 5 line, toward Krog Street.
  ashlandWest: () => plan(ashland.toReversed().slice(0, -4), { cruise: 5, lookAhead: 2.1 }),
  // The matched 75 m cut: the Inman Village Curve on the main trail.
  comparison: () => plan(mainTrail(curveStart - 2, curveStart + 87), { cruise: 8, lookAhead: 7, meters: 75, spawn: INMAN_CURVE_START }),
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const [name, build] of Object.entries(routes)) {
    try {
      const { distance, offTrack, frames, expected } = build();
      console.log(name, { distance, offTrack, frames, expected });
    } catch (error) {
      console.error(name, error.message);
      process.exitCode = 1;
    }
  }
}
