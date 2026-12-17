import { fileURLToPath } from "node:url";
import { fenceDistance } from "../../src/level/edge-fence.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { yawFromHeading } from "../../src/sim/skate/controller.js";
import { ZONE7_START } from "../../src/level/geo/zone7.js";
import { followLineScript, pointAt, projectOnLine } from "../../src/playtest/trail-script.js";
import { level, trail } from "./geometry.mjs";

const env = createLevelEnv(level);
const k = skateFor(bodyFor("nia"));
const [x, , z] = ZONE7_START.position;
const startStation = projectOnLine(trail, x, z).s;
const strip = id => level.strips.find(way => way.id === id);

export function plan(line, { cruise = 6, lookAhead = 6, position, heading, meters, speed = 2.6 } = {}) {
  const [ax, az] = position ? [position[0], position[2]] : line[0];
  const yaw = heading ?? yawFromHeading(line[1][0] - line[0][0], line[1][1] - line[0][1]);
  const spawn = { position: position ?? [ax, env.sampleGround(ax, az).height, az], yaw };
  const start = projectOnLine(line, ax, az).s;
  const target = meters ?? projectOnLine(line, ...line.at(-1)).s - start - 1.2;
  // The mapped line can continue to the level boundary. Check the requested
  // finish before a diagonal approach can slide along the fence and count as progress.
  const finish = pointAt(line, start + target);
  if (fenceDistance(env.fence, ...finish) <= 0) throw new Error(`Route target ${finish} is on or past the edge fence`);
  const frames = Math.ceil((target / cruise + 8) * 60);
  const result = followLineScript(line, spawn, env, { k, frames, cruise, lookAhead,
    finishPushStrokes: true, startSpeed: speed, meters: target });
  const station = projectOnLine(line, result.state.position[0], result.state.position[2]).s - start;
  if (station < target - 0.35) throw new Error("Route got to " + station + " m of " + target + " m. " + JSON.stringify(result.state));
  return { spawn, speed, script: result.script, frames: result.script.reduce((sum, entry) => sum + entry.frames, 0),
    station, offTrack: result.offTrack, expected: result.state.position, line };

}

const trailFrom = offset => [pointAt(trail, startStation + offset), ...trail.filter(p => projectOnLine(trail, ...p).s > startStation + offset)];
const marketWalk = [
  [-150.0, 787.9], [-150.89, 793.48], [-151.81, 799.3], [-152.55, 803.3],
  [-150.0, 804.15], [-142.8, 804.53], [-112.42, 805.81], [-101.4, 806.24],
  [-98.4, 807.49], [-93.01, 807.10], [-88.5, 807.58],
];
export const plans = {
  seamToKrog: () => plan(trailFrom(0), { position: ZONE7_START.position, heading: ZONE7_START.yaw, meters: 119.92, cruise: 8, lookAhead: 7 }),
  comparison: () => plan(trailFrom(45), { meters: 75, cruise: 8, lookAhead: 7 }),
  // The route stops before the edge fence: its inner face is 3 m inside the
  // level bound at z 972.96 (src/level/edge-fence.js).
  crossingMarketSouth: () => plan([
    ...marketWalk, [-89.15, 814.7], [-92.3, 842.0], [-95.43, 870.54], [-97.24, 872.8],
    [-98.72, 899.82], [-98.24, 930.65], [-95.66, 968.06], [-95.54, 969.2],
  ], { cruise: 4.4, lookAhead: 1.9 }),
  marketCanopy: () => plan([
    ...marketWalk, [-85.52, 807.62], [-73.3, 808.67], [-69.2, 809.15], [-67.4, 813.3], [-66.33, 819.97],
    [-61.5, 823], [-53.2, 827.5], [-44, 832.4], [-38.0, 835.2], [-36.8, 839.5],
    [-37.0, 846.4], [-38.25, 855.6], [-42.2, 858.7], [-44.5, 865.0],
  ], { cruise: 4.0, lookAhead: 1.9 }),
  krogToSouthTrail: () => plan(trailFrom(118), { cruise: 7.4, meters: 124.5 }),
  studioplex: () => plan([
    [-163.3, 866.0], [-168.8, 898.5], [-170.7, 909.4], [-172.2, 912.8],
    ...strip("w1396654868").points.toReversed().slice(1),
  ], { cruise: 4.1, lookAhead: 2.1 }),
  // Stop on the final mapped sidewalk segments, about 1–2 m inside the south fence.
  auburn: () => plan([
    ...strip("w1390892437").points.slice(1), [-346.45, 924.84], ...strip("w1390892439").points.toReversed().slice(-4),
  ], { cruise: 5.2, lookAhead: 2.65, meters: 261 }),
  euclid: () => plan([
    [480, 853.3], ...strip("w1384906428").points.toReversed().slice(1),
    [390.4, 925.4], [384.2, 930.2], ...strip("w1384906432").points.toReversed(),
  ], { cruise: 4.6, lookAhead: 2.3, meters: 188 }),
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const [name, build] of Object.entries(plans)) {
    try {
      const { frames, station, offTrack, expected } = build();
      console.log(name, { frames, station, offTrack, expected });
    } catch (error) {
      console.log(name, error.message);
      process.exitCode = 1;
    }
  }
}
