import { readFileSync } from "node:fs";
import { crosswalksOf } from "../../src/level/geo/lanes.js";
import { slicePolyline } from "../../src/level/geo/bridges.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { withEastsideZone3, zone3Ways } from "../../src/level/geo/zone3/park.js";
import { terrainOf } from "../../src/level/geo/terrain.js";
import { parkEast, parkWest, skateBank, skateLedge } from "../../src/level/geo/zone3/placements.js";
import { pointAt, projectOnLine } from "../../src/playtest/trail-script.js";
import { yawFromHeading } from "../../src/sim/skate/controller.js";
import { createSkater, createSkaterEnv, stepSkater } from "../../src/sim/skate/skater.js";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
export const level = withEastsideZone3(read("../../levels/beltline-eastside/level.json"));
const base = read("../../reports/eastside-baseline/replay.json");
const env = createLevelEnv(level);
const terrain = terrainOf(level);
const skaterEnv = createSkaterEnv(level, env.grindables);
const dt = 1 / 60;
const { trail, willoughby, fieldWalk, westConnector, eastConnector } = zone3Ways(level);
const southLine = base.trail;
const [spawnX, , spawnZ] = level.spawn.position;
const spawnS = projectOnLine(southLine, spawnX, spawnZ).s;

const span = (line) => projectOnLine(line, ...line.at(-1)).s;
const join = (...lines) => lines.flatMap((line, index) => index ? line.slice(1) : line);
const angle = (from, to) => yawFromHeading(to[0] - from[0], to[1] - from[1]);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function startOf(line, deck) {
  const [x, z] = line[0];
  const height = env.sampleGround(x, z, deck ? Infinity : terrain.height(x, z) + 1).height;
  return { position: [x, height, z], yaw: angle(line[0], line[1]) };
}

function plan(name, line, { cruise = 7.1, look = 5, finish = span(line) - 0.08, grind = false, deck = false } = {}) {
  const start = startOf(line, deck);
  const script = [];
  const surfaces = {};
  const triggered = [];
  let state = createSkater(level, start);
  let offPath = 0;
  let maxHeight = state.position[1];
  for (let tick = 0; tick < 12000; tick += 1) {
    const [x, , z] = state.position;
    const here = projectOnLine(line, x, z);
    if (here.s >= finish && (!grind || state.state === "rolling")) {
      return {
        name, start, script, finish, line, ticks: tick, end: state.position, s: here.s,
        offPath, surfaces, maxHeight, events: triggered,
      };
    }
    offPath = Math.max(offPath, here.d);
    const direction = angle([x, z], pointAt(line, here.s + look));
    const steer = Math.round(Math.max(-1, Math.min(1, wrap(direction - state.yaw) * 3.3)) * 100) / 100;
    const last = script.at(-1);
    const finishStroke = last?.input.push && state.pushCooldown > dt + 1e-8;
    const input = { steer, push: Boolean(finishStroke) || state.speed < cruise };
    if (state.state === "grind") input.steer = 0;
    if (grind && !state.stats.snaps) input.grind = true;
    if (last && Object.keys(input).length === Object.keys(last.input).length &&
        Object.entries(input).every(([key, value]) => last.input[key] === value)) last.frames += 1;
    else script.push({ frames: 1, input });
    state = stepSkater(state, input, dt, env, skaterEnv);
    if (state.justSnapped) triggered.push(["snap", state.grind.id, tick + 1]);
    if (state.justExited) triggered.push(["exit", state.exitReason, tick + 1]);
    if (state.justLanded) triggered.push(["land", state.groundId, tick + 1]);
    const surface = state.groundId ?? state.state;
    surfaces[surface] = (surfaces[surface] ?? 0) + 1;
    maxHeight = Math.max(maxHeight, state.position[1]);
    if (state.stats.falls || state.respawned) throw new Error(`${name} fell at tick ${tick}, ${state.position}`);
  }
  throw new Error(`${name} missed its finish from ${state.position}, projected ${JSON.stringify(projectOnLine(line, state.position[0], state.position[2]))}`);
}

const wlS = projectOnLine(southLine, ...willoughby.points[0]).s;
const parkWestS = projectOnLine(fieldWalk.points, ...parkWest.points[0]).s;
const fieldSide = slicePolyline(fieldWalk.points, 0, parkWestS);
const parkEntryLine = join(
  slicePolyline(southLine, wlS - 14, wlS), willoughby.points, fieldSide,
  [[...fieldSide.at(-1)], ...parkWest.points.slice(1)],
).concat([[232.8, 0.15], [243.5, -0.45], [257.5, -1.2], [269.5, -4.25], [276.2, -7.5]]);
const returnLine = join(
  [[274.2, -6.5], [279, -7.31], [286, -7.2], [292, -7.18], [296, -9.5], parkEast.points[0]],
  parkEast.points,
  westConnector.points.slice(2),
).concat([[338.25, -9.9], [337.6, -6.4], [337.07, -1.3], [336.8, 5.5]]);
const [accessNear, accessBridge, accessToTrail] = eastConnector;
const eastS = projectOnLine(trail.points, ...accessNear.points.at(-1)).s;
const eastJoinLine = join(
  slicePolyline(trail.points, eastS - 15, eastS),
  [...accessNear.points].reverse(),
  accessBridge.points,
  level.strips.find(({ id }) => id === "w186814444").points.slice(0, 7),
);

const parkPadLine = [[300.4, skateLedge.z + 0.72], [290.2, skateLedge.z + 0.37], [286.8, skateLedge.z + 0.39], [279.0, skateLedge.z + 0.39]];
const parkBankLine = [[skateBank.x, -9.3], [skateBank.x, skateBank.z], [skateBank.x, -0.18]];
const eastAvenueCrossing = [[225.74, 170.56], [226.23, 172.36], [227.36, 177.01],
  [228.31, 181.03], [228.61, 182.53], [229.20, 184.07], [232.50, 183.35], [238.1, 181.89]];
const willoughbyStreet = level.strips.find(({ id }) => id === "w9260029");
const parkDrive = level.strips.find(({ id }) => id === "w182470307");
const streetToPark = join(willoughbyStreet.points.slice(-2), parkDrive.points.slice(0, 3), westConnector.points.slice(0, 2));

export function rides() {
  return [
    plan("comparison-75m", slicePolyline(southLine, 650, 726), { finish: 75 }),
    plan("ralph-northbound", slicePolyline(southLine, 652, 774).reverse()),
    plan("corridor-to-spawn", slicePolyline(southLine, 701, spawnS), { cruise: 8.0, deck: true }),
    plan("willoughby-to-skatepark", parkEntryLine, { cruise: 4.75, look: 2.35 }),
    plan("park-pad", parkPadLine, { grind: true, cruise: 5.5, look: 2.5 }),
    plan("park-bank", parkBankLine, { cruise: 5.0, look: 2.5 }),
    plan("park-return-to-trail", returnLine, { cruise: 4.4, look: 2.35 }),
    plan("freedom-east-path", eastJoinLine, { cruise: 4.75, look: 2.4 }),
    plan("freedom-east-return", eastJoinLine.slice().reverse(), { cruise: 4.75, look: 2.4 }),
    plan("freedom-to-south-seam", slicePolyline(southLine, spawnS + 17, spawnS + 203), { cruise: 8 }),
    plan("east-avenue-curb-ramps", eastAvenueCrossing, { cruise: 3.2, look: 1.15 }),
    plan("willoughby-street-to-field", streetToPark, { cruise: 5.0, look: 2.2 }),
  ];
}

if (process.argv.includes("--check")) {
  for (const { name, s, ticks, end, offPath, surfaces, maxHeight, events } of rides()) {
    console.log(JSON.stringify({ name, s, ticks, end, offPath, surfaces, maxHeight, events }));
  }
  for (const crossing of crosswalksOf(level)) {
    if (crossing.z > -275 && crossing.z < 195 && crossing.x > -40 && crossing.x < 450) console.log(crossing);
  }
}
