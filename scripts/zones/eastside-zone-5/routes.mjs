import { fileURLToPath } from "node:url";
import { createLevelEnv } from "../../../src/level/ground.js";
import { createGeoGroundSampler } from "../../../src/level/geo/geo-ground.js";
import { terrainOf } from "../../../src/level/geo/terrain.js";
import { bodyFor, skateFor } from "../../../src/sim/skate/body.js";
import { parkedCars } from "../../../src/sim/traffic/parking.js";
import { carGroundSampler, streetHeightSampler, streetsOnly } from "../../../src/sim/traffic/traffic.js";
import { DOBBS_START } from "../../../src/level/geo/dobbs-route.js";
import { ZONE7_START, ZONE7_TRAIL } from "../../../src/level/geo/zone7.js";
import { chainStrips, followLineScript, pointAt, projectOnLine } from "../../../src/playtest/trail-script.js";
import { yawFromHeading } from "../../../src/sim/skate/controller.js";
import { level, strip, trail } from "./geometry.mjs";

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

// Use the south sidewalk along the west arm of Dobbs, turn onto Randolph
// for the dogleg, then follow Dobbs past Corley to the Cotton Docks walk.
const dobbs = [
  [-480.0, 613.20], ...strip("w1386528071").points.slice(0, 1),
  [-433.2, 608.8], [-428.0, 607.56], [-427.4, 596.0], [-427.0, 586.7],
  [-422.0, 583.67], ...strip("w9267764").points.slice(2),
  [-210.73, 589], [-180.0, 589.55], [-166.0, 589.80],
  [-158.0, 591.8], [-150.0, 593.63], [-145, 593.78], [-125, 593.70], [-111, 593.55],
  [-101.50, 593.13], [-96.41, 588.96], ...strip("w217602874").points.slice(1),
  [-81.6, 607.86], [-86.85, 617.22],
];
const mcGruder = [
  [-419, 681.39], [-390, 682.13], [-285, 684.9], [-228.0, 686.39], [-223.89, 686.5],
  [-222.9, 687.95], [-218.4, 690.65], [-212.53, 692.75], [-201.61, 692.97],
  [-176, 693.36], [-151, 693.73], [-141.4, 693.88], [-134.4, 696.23],
  [-128.3, 698.28], [-126.95, 701.3], [-129.0, 708.1], [-131.3, 715.79],
];

const from = at(trail.points, [DOBBS_START.position[0], DOBBS_START.position[2]]);
const [linkedTrail] = chainStrips(ZONE7_TRAIL.map(strip), "trail");
const southbound = linkedTrail[0][1] < linkedTrail.at(-1)[1] ? linkedTrail : linkedTrail.toReversed();
const seam = at(southbound, [ZONE7_START.position[0], ZONE7_START.position[2]]);
const mainTrail = (line, station, distance) => [
  pointAt(line, station),
  ...line.filter(p => at(line, p) > station && at(line, p) < station + distance),
  pointAt(line, station + distance),
];

export const routes = {
  dobbsEast: () => plan(dobbs, { cruise: 4.9, lookAhead: 2.1 }),
  dobbsWest: () => plan(dobbs.toReversed(), { cruise: 4.9, lookAhead: 2.1 }),
  mcGruderEast: () => plan(mcGruder, { cruise: 5.1, lookAhead: 2.2 }),
  mcGruderWest: () => plan(mcGruder.toReversed(), { cruise: 5.1, lookAhead: 2.2 }),
  sampsonCross: () => plan([
    [-224, 591.29], [-221.65, 591.50], [-220.5, 593.2], [-220.35, 594.54],
    [-218.8, 594.82], [-216.64, 594.57], [-212.75, 595.55],
    [-211.31, 596.10], [-210.70, 598.0], [-211.07, 609.0],
  ], { cruise: 3.1, lookAhead: 1.25 }),
  krogSeam: () => plan(mainTrail(southbound, seam, 130), { cruise: 8, lookAhead: 7, meters: 119.92, spawn: ZONE7_START }),
  comparison: () => plan(mainTrail(trail.points, from - 2, 87), { cruise: 8, lookAhead: 7, meters: 75, spawn: DOBBS_START }),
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
