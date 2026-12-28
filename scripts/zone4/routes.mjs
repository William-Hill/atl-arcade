import base from "../../levels/beltline-eastside/level.json" with { type: "json" };
import canopy from "../../levels/beltline-eastside/canopy.json" with { type: "json" };
import { bridgeLayout, cumulative, slicePolyline } from "../../src/level/geo/bridges.js";
import { crosswalksOf } from "../../src/level/geo/lanes.js";
import { bridgeDeck, terrainOf } from "../../src/level/geo/terrain.js";
import { HIGHLAND_BRIDGE_IDS } from "../../src/level/geo/highland-bridge-route.js";
import { withEastsideZone4, ZONE4_CROSSINGS, ZONE4_NORTH, ZONE4_SOUTH } from "../../src/level/geo/zone4/streets.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { pointAt, projectOnLine } from "../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { yawFromHeading } from "../../src/sim/skate/controller.js";
import { createSkater, createSkaterEnv, stepSkater } from "../../src/sim/skate/skater.js";

const level = withEastsideZone4({ ...base, canopy });
const env = createLevelEnv(level);
const skaterEnv = createSkaterEnv(level, env.grindables);
skaterEnv.skater = "nia";
skaterEnv.skate = skateFor(bodyFor(skaterEnv.skater));
const terrain = terrainOf(level);
const way = (id) => level.strips.find((s) => s.id === id);
const mappedCrossing = (id) => level.crossings.find((s) => s.id === id).points;
const trail = way("w83291377").points;
const stone = way("w44851091").points;
const dt = 1 / 60;
const total = (points) => cumulative(points).at(-1);
function sub(points, a, b) {
  const start = projectOnLine(points, ...a).s;
  const end = projectOnLine(points, ...b).s;
  return start < end ? slicePolyline(points, start, end) : slicePolyline(points, end, start).reverse();
}
const angle = (a, b) => yawFromHeading(b[0] - a[0], b[1] - a[1]);

function plan(name, line, { cruise = 5.7, look = 3.1, finish = total(line) - 0.08, deck = false } = {}) {
  const [x, z] = line[0];
  const start = { position: [x, env.sampleGround(x, z, deck ? Infinity : terrain.height(x, z) + 1).height, z], yaw: angle(line[0], line[1]) };
  let state = createSkater(level, start);
  const script = [];
  let offPath = 0;
  const grounds = {};
  for (let tick = 0; tick < 7800; tick++) {
    const [x, , z] = state.position;
    const here = projectOnLine(line, x, z);
    offPath = Math.max(offPath, here.d);
    if (here.s >= finish) return { name, start, line, script, distance: here.s, ticks: tick, end: state.position, offPath, grounds };
    const desired = angle([x, z], pointAt(line, here.s + look));
    const turn = Math.atan2(Math.sin(desired - state.yaw), Math.cos(desired - state.yaw));
    const steer = Math.round(Math.max(-1, Math.min(1, turn * 3.25)) * 100) / 100;
    const last = script.at(-1);
    const finishStroke = last?.input.push && state.pushCooldown > dt + 1e-8;
    const push = Boolean(finishStroke) || state.speed < cruise;
    if (last && last.input.steer === steer && last.input.push === push) last.frames++;
    else script.push({ frames: 1, input: { steer, push } });
    state = stepSkater(state, { steer, push }, dt, env, skaterEnv);
    const ground = state.groundId ?? state.state;
    grounds[ground] = (grounds[ground] ?? 0) + 1;
    if (state.stats.falls || state.respawned) throw Error(`${name} fell at ${state.position}`);
  }
  throw Error(`${name} missed the finish at ${state.position}`);
}

function pair(name, line, props = {}) {
  return [plan(name, line, props), plan(`${name}-return`, line.slice().reverse(), props)];
}

const highway = way("w44062166").points;
const eastLine = [[136, 377.61], ...sub(highway, highway[0], [289.95, 326.48]), [292.41, 332.32], [292.82, 333.94], [299.9, 362]];
const westWalk = way("w1510444346").points;
// Leave room for the mapped street sign at (115, 369.75) in both directions.
const westLine = [[148, 369.53], [118, 369.17], [114, 369.12], ...westWalk, [47.1, 371.32], [45.45, 368.6], [45.3, 362], [45.5, 349]];
const alaskaPath = [[54.56, 385.5], ...mappedCrossing("w638316221").slice().reverse()];
const northRight = way("w1043074286").points;
const berninaTrail = way("w1431135523").points;
const berninaLine = [[310.01, 160.99], ...sub(trail, [308, 167], berninaTrail[0]).slice(1), ...berninaTrail.slice(1), ...northRight.slice(1, 7)];
const steelAccess = way("w1431140283").points;
const steelRoad = way("w208783340").points;
const steelLine = [...sub(trail, [257, 263.5], steelAccess[0]), ...steelAccess.slice(1), ...sub(steelRoad, steelAccess[1], [289.95, 326.48]).slice(1), [296.5, 322.2], [304.8, 316.6]];
const freedomRet = way("w30977521").points;
const freedomStart = projectOnLine(stone, -140, 311).s;
const freedomEnd = projectOnLine(stone, ...freedomRet[0]).s;
const freedomLine = [...slicePolyline(stone, freedomStart, freedomEnd), ...freedomRet.slice(1, 4)];
const montag = way("w1431135522").points;
const montagLine = [...sub(trail, [144, 387], montag[0]), ...montag.slice(1, 2), [144.6, 404.7], [148.58, 403.07], [155.3, 401.75]];
const comparisonStart = projectOnLine(trail, 197.91, 335.64).s;

export function rides() {
  return [
    plan("comparison", slicePolyline(trail, comparisonStart, comparisonStart + 76), { cruise: 7.1, look: 5, finish: 75 }),
    ...pair("bridge-to-inman-village", eastLine, { deck: true, cruise: 6.1, look: 3.2 }),
    ...pair("bridge-to-alaska", westLine, { deck: true, cruise: 4.45, look: 2.1 }),
    ...pair("alaska-crosswalk", alaskaPath, { cruise: 3.0, look: 1.0 }),
    ...pair("bernina-neighborhood", berninaLine, { cruise: 4.45, look: 2 }),
    ...pair("steel-at-grade-access", steelLine, { cruise: 4.25, look: 1.8 }),
    ...pair("freedom-park-to-sampson", freedomLine, { cruise: 4.9, look: 2.1 }),
    ...pair("montag-access", montagLine, { cruise: 4.3, look: 1.7 }),
    plan("through-zone", sub(trail, [304, 178], [34, 478]), { cruise: 8.1, look: 5.2 }),
  ];
}

const round = (n) => Number(n.toFixed(5));
const locate = ([x, z], y) => [x, y ?? env.sampleGround(x, z, terrain.height(x, z) + 1).height, z].map(round);

function seam(z) {
  const lines = level.strips.flatMap((strip) => strip.points.slice(1).flatMap((b, i) => {
    const a = strip.points[i];
    if ((a[1] - z) * (b[1] - z) >= 0) return [];
    const x = a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]);
    return [{ id: strip.id, name: strip.name, kind: strip.kind, width: strip.width, point: locate([x, z]) }];
  }));
  const buildings = level.buildings.filter(({ outer }) => outer.some(([, n]) => n < z) && outer.some(([, n]) => n > z)).map(({ id }) => id);
  return { z, lines, buildings };
}

export function geometryReport() {
  const bridges = HIGHLAND_BRIDGE_IDS.map(way).map((strip) => {
    const { ends, points } = bridgeLayout(level, strip);
    const deck = bridgeDeck(level, strip);
    const l = total(points);
    const sections = Array.from({ length: Math.ceil(l * 4) + 1 }, (_, i) => pointAt(points, Math.min(l, i / 4)));
    const ys = sections.map(([x, z]) => deck(x, z) + level.surfaces[strip.kind]);
    return { id: strip.id, width: strip.width, maxDeckGradePercent: round(Math.max(...ys.slice(1, -1).map((y, i) => 400 * Math.abs(y - ys[i])))),
      ends: ends.map(({ J, approach }) => ({ point: locate(J, deck(...J) + level.surfaces[strip.kind]), approach })) };
  });
  return {
    coordinateFrame: "meters, +x east, +z south, y is playing-surface elevation",
    north: seam(ZONE4_NORTH), south: seam(ZONE4_SOUTH), bridges,
    crossings: ZONE4_CROSSINGS.map(({ id, road }) => ({ id, road, roadWidth: way(road).width, ends: mappedCrossing(id).map((p) => locate(p)) })),
    inmanVillageZebras: crosswalksOf(level).filter(({ x, z }) => x === 289.95 && z === 326.48),
  };
}

if (process.argv.includes("--check")) {
  for (const { name, distance, ticks, end, offPath, grounds } of rides()) {
    console.log(JSON.stringify({ name, distance, ticks, end, offPath, grounds }));
  }
}
