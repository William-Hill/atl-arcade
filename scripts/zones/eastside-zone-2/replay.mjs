import raw from "../../../levels/beltline-eastside/level.json" with { type: "json" };
import canopy from "../../../levels/beltline-eastside/canopy.json" with { type: "json" };
import { GATEWAY_WAYS, withEastsideZone2 } from "../../../src/level/geo/eastside-zone-2.js";
import { withEastsideZone1 } from "../../../src/level/geo/eastside-zone-1.js";
import { cumulative, slicePolyline } from "../../../src/level/geo/bridges.js";
import { createLevelEnv } from "../../../src/level/ground.js";
import { pointAt, projectOnLine } from "../../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../../src/sim/skate/body.js";
import { yawFromHeading } from "../../../src/sim/skate/controller.js";
import { createSkater, createSkaterEnv, stepSkater } from "../../../src/sim/skate/skater.js";

export const level = withEastsideZone2(withEastsideZone1({ ...raw, canopy }));
const env = createLevelEnv(level);
const skaterEnv = { ...createSkaterEnv(level, env.grindables), skater: "nia", skate: skateFor(bodyFor("nia")) };
const dt = 1 / 60;
const points = (id) => level.strips.find((way) => way.id === id).points;
const reverse = (line) => line.slice().reverse();
const join = (...lines) => lines.flat().filter(([x, z], i, input) => {
  const prior = input[i - 1];
  return !prior || Math.hypot(x - prior[0], z - prior[1]) > 0.001;
});
const angle = (a, b) => yawFromHeading(b[0] - a[0], b[1] - a[1]);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const length = (line) => cumulative(line).at(-1);
const trail = points("w83294499");
const turn = projectOnLine(trail, ...points(GATEWAY_WAYS[0])[0]).s;
const crossing = level.crossings.find(({ id }) => id === "w1118174877").points;

// Short tangents round the bends within the mapped pavement width.
function rounded(line) {
  return line.flatMap((p, i) => {
    const a = line[i - 1];
    const b = line[i + 1];
    if (!a || !b) return [p];
    const dist = Math.min(0.85, length([a, p]) * 0.38, length([p, b]) * 0.38);
    const from = pointAt([p, a], dist);
    const to = pointAt([p, b], dist);
    return [from, 0.25, 0.5, 0.75, to].map((t) => Array.isArray(t) ? t :
      p.map((v, axis) => ((1 - t) ** 2 * from[axis]) + 2 * t * (1 - t) * v + (t ** 2 * to[axis])));
  });
}

const outer = points("w182470303");
const goingIn = join(
  slicePolyline(trail, turn - 16, turn),
  ...GATEWAY_WAYS.slice(0, -1).map(points),
  points("w1376878304"),
  points("w1389749877"), crossing, points("w1389749878").slice(1),
  points("w496236682").slice(2),
  outer.slice(1, 16),
);
const shore = join(points("w182470301"), points("w741961715"), points("w182470306"));

function plan(name, from, { cruise = 3.1, look = 0.95, meters, distanceMeters, maxOffPath = 1.95 } = {}) {
  const line = rounded(from);
  const [x, z] = line[0];
  const start = { position: [x, env.sampleGround(x, z).height, z], yaw: angle(line[0], line[1]) };
  const routeLength = length(line);
  const finish = meters ?? routeLength - 0.10;
  const script = [];
  const surfaces = {};
  const unacceptable = [];
  let state = createSkater(level, start);
  let offPath = 0;
  let peak;
  let distance = 0;
  let station = 0;
  for (let tick = 0; tick < 12000; tick++) {
    const [x, , z] = state.position;
    // Scope projection to the travelled segment. The chicane and the park
    // loop both pass within a few meters of their own earlier positions.
    const windowStart = Math.max(0, station - 1.0);
    const windowEnd = Math.min(station + look + 1.25, routeLength);
    const local = slicePolyline(line, windowStart, windowEnd);
    const here = projectOnLine(local, x, z);
    station = windowStart + here.s;
    if (station >= finish || distance >= distanceMeters) {
      if (offPath > maxOffPath || unacceptable.length) {
        throw new Error(`${name} off path ${offPath.toFixed(2)} m at ${peak}; ${JSON.stringify(unacceptable.slice(0, 5))}`);
      }
      return { name, start, script, line, ticks: tick, end: state.position, station, distance, offPath, surfaces };
    }
    if (here.d > offPath) {
      offPath = here.d;
      peak = [x, z];
    }
    const direction = angle([x, z], pointAt(line, station + look));
    const steer = Math.round(Math.max(-1, Math.min(1, wrap(direction - state.yaw) * 3.8)) * 100) / 100;
    const ahead = pointAt(line, station + 2.8);
    const near = pointAt(line, station + 1.25);
    const corner = Math.abs(wrap(angle(near, ahead) - direction)) > 0.48;
    const limit = corner ? Math.min(cruise, 1.8) : cruise;
    const brake = state.speed > limit + (corner ? 0.30 : 1.50);
    const last = script.at(-1);
    const finishStroke = last?.input.push && state.pushCooldown > dt + 1e-8;
    const input = { steer, push: !brake && (Boolean(finishStroke) || state.speed < limit), brake };
    if (last && last.input.steer === input.steer && last.input.push === input.push && last.input.brake === input.brake) last.frames++;
    else script.push({ frames: 1, input });
    const next = stepSkater(state, input, dt, env, skaterEnv);
    distance += Math.hypot(next.position[0] - x, next.position[2] - z);
    state = next;
    surfaces[state.groundId] = (surfaces[state.groundId] ?? 0) + 1;
    if (state.state !== "rolling" || state.respawned || state.stats.falls) {
      throw new Error(`${name} ${state.state} at tick ${tick}, ${state.position}`);
    }
    if (state.bonked || state.groundId === "ground" || state.groundId?.startsWith("prop:")) {
      unacceptable.push({ tick, position: state.position, ground: state.groundId, bonk: Boolean(state.bonked) });
    }
  }
  throw new Error(`${name} stopped at ${state.position}, ${station.toFixed(2)} of ${finish.toFixed(2)} m`);
}

export function rides() {
  const east = join(slicePolyline(trail, turn - 15, turn), points("w184819885"), reverse(points("w502484220")));
  const loop = join(shore.slice(7), shore.slice(1, 8));
  const lakeComparison = join(points("w741961715").slice(-2), points("w182470306"), points("w182470301").slice(1, 9));
  const southTrail = join(trail.slice(-4), points("w83291376"), points("w83291377").slice(0, 4));
  const bridgeJoin = slicePolyline(southTrail, 16, 154);
  // End a short distance before the starting coordinate to keep the first
  // and last path tangents distinct.
  return [
    plan("trail-to-park", goingIn),
    plan("park-to-trail", reverse(goingIn)),
    plan("park-lower-loop", loop, { meters: length(loop) - 2, look: 1.2 }),
    plan("angier-springs", east, { meters: 69, cruise: 4.1 }),
    plan("ralph-bridge-handoff", bridgeJoin, { look: 2.8, cruise: 5.2 }),
    plan("ralph-bridge-northbound", reverse(bridgeJoin), { look: 2.8, cruise: 5.2 }),
    plan("comparison-75m", lakeComparison, { distanceMeters: 75, cruise: 4.35, look: 1.8 }),
  ];
}

if (process.argv.includes("--check")) {
  for (const { script, line, ...ride } of rides()) console.log(JSON.stringify(ride));
}
