// A replay that gives the same result each time (#485). Pure: no Three.js,
// no Math.random, no clock. The world (the crowd, the walkers, the cars and
// the props) comes from one seed (src/sim/seed.js), and the skater comes
// from a start and an input script. So a replay is its record:
//
//   { v, build, location, seed, dt, start, initial, trace, events, final, digest }
//
//   build     the game version text (the page gives __GAME_VERSION__)
//   location  { level, case, name }: the level and the named case
//   seed      worldSeeds(): { seed, crowd, peds, traffic, props }
//   start     { position, yaw } of the skater
//   initial   the snapshot before the first step
//   trace     the input script: [{ frames, input }]
//   events    the gameplay events, each with its tick
//   final     the snapshot after the last step
//   digest    one hash for each part of `final` and of `initial`, and `all`
//
// Each thing in a snapshot has a stable id: the crowd index, the car index,
// the walker index, and for a prop its kind and place.
//
// The page steps the same systems (src/main.js simulate()). Two inputs of
// the page do not come from the seed or the script: the camera position
// (the far-step and the walker pool use it) and the audio beat clock (the
// on-beat bonus). A replay uses the skater position for the first and no
// beat for the second. __atl.runScript(script, { seed }) does the same.

import { createGeoGroundSampler } from "../level/geo/geo-ground.js";
import { terrainOf } from "../level/geo/terrain.js";
import { createLevelEnv } from "../level/ground.js";
import { createCrowd, stepCrowd } from "./npc/crowd.js";
import { PED_COUNT, PED_RADIUS, createPedSpawner, stepPeds } from "./peds.js";
import { hash32, worldSeeds } from "./seed.js";
import { createRun, stepRun } from "./skate/run.js";
import { createSkaterEnv } from "./skate/skater.js";
import { parkedCars } from "./traffic/parking.js";
import { carGroundSampler, createTraffic, stepTraffic, streetHeightSampler, streetsOnly, trafficLanes } from "./traffic/traffic.js";

export const REPLAY_VERSION = 1;

// A snapshot value: 1 mm and 0.001 rad. A step that differs by less is the
// same placement.
// "+ 0" makes -0 a plain 0, so a record goes through JSON with no change.
const r3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 + 0 : null);

// The systems of a replay world. `seed` is the world seed and `seeds` sets
// one system apart (worldSeeds()). `env` and `skaterEnv` are the level env
// of a caller that has them; they must have the props of `seeds.props`.
// `parts` turns a system off: { crowd, peds, traffic }.
export function createReplayWorld(level, { seed = 1, seeds: over = {}, env: given = null, skaterEnv: givenSkaterEnv = null, pedCount = PED_COUNT.low, pedRadius = PED_RADIUS.low, parts = {} } = {}) {
  const seeds = worldSeeds(seed, over);
  const base = given ?? createLevelEnv(level, { propSeed: seeds.props });
  const skaterEnv = givenSkaterEnv ?? createSkaterEnv(level, base.grindables);
  const levelSample = base.sampleGround;
  const terrain = terrainOf(level);
  const terrainHeight = (x, z) => (terrain && !terrain.flat ? terrain.height(x, z) : 0);
  // The car and walker heights, as src/main.js makes them.
  const carHeight = streetHeightSampler(createGeoGroundSampler(streetsOnly(level)), terrainHeight);
  const trafficOn = parts.traffic !== false;
  const parked = trafficOn ? parkedCars(level, levelSample, { heightAt: (x, z) => carHeight(x, z, -Infinity) }) : [];
  const network = trafficOn ? trafficLanes(level) : null;
  const makeTraffic = () => (trafficOn ? createTraffic(level, { seed: seeds.traffic, heightAt: carHeight, network }) : null);
  const pedHeight = streetHeightSampler(createGeoGroundSampler({ ...level, buildings: [] }), terrainHeight);
  const pedSpawner = parts.peds !== false && pedCount > 0 ? createPedSpawner(level, { seed: seeds.peds, count: pedCount, radius: pedRadius, heightAt: pedHeight, props: base.props }) : null;
  const makePeds = () => (pedSpawner ? pedSpawner() : null);
  // stepCrowd is pure, so one start serves each run.
  const crowd = parts.crowd !== false ? createCrowd(level, { seed: seeds.crowd, ground: levelSample }) : null;
  return { level, seeds, env: base, skaterEnv, levelSample, parked, makeTraffic, makePeds, crowd };
}

// The stable id of a prop: its kind and its place.
export function propId(p) {
  return `${p.kind}@${p.x},${p.z}`;
}

// The props of a level env as snapshot rows.
export function propRows(props) {
  return props.map((p) => ({ id: propId(p), yaw: r3(p.yaw ?? 0), scale: r3(p.scale ?? 1) }));
}

// The state of the things that a replay compares. Each argument can be null.
export function replaySnapshot({ skater = null, crowd = null, traffic = null, parked = [], peds = null, props = [] } = {}) {
  return {
    skater: skater
      ? { position: skater.position.map(r3), yaw: r3(skater.yaw), speed: r3(skater.speed), state: skater.state, grind: skater.grind?.id ?? null }
      : null,
    crowd: crowd ? crowd.npcs.map((n) => ({ id: n.id, type: n.type, line: n.line, x: r3(n.x), y: r3(n.y), z: r3(n.z) })) : [],
    traffic: [
      ...parked.map((c, i) => ({ id: `parked:${i}`, kind: c.kind, x: r3(c.x), y: r3(c.y), z: r3(c.z), yaw: r3(c.yaw) })),
      ...(traffic ? traffic.cars.map((c) => ({ id: `car:${c.id}`, kind: c.kind, lane: c.lane, x: r3(c.x), y: r3(c.y), z: r3(c.z), speed: r3(c.speed) })) : []),
    ],
    peds: peds ? peds.peds.map((p) => ({ id: p.id, live: p.live, spawns: p.spawns, role: p.role, x: r3(p.x), y: r3(p.y), z: r3(p.z) })) : [],
    props: propRows(props),
  };
}

const PARTS = ["skater", "crowd", "traffic", "peds", "props"];

// One hash for each part of the two snapshots and of the events, and `all`.
export function replayDigest({ initial, final, events }) {
  const hex = (value) => hash32(JSON.stringify(value)).toString(16).padStart(8, "0");
  const out = {};
  for (const part of PARTS) out[part] = hex([initial[part], final[part]]);
  out.events = hex(events);
  out.all = hex(PARTS.map((part) => out[part]).concat(out.events));
  return out;
}

// The gameplay events of one step, as the page records them (src/main.js).
// `run` is the run after the step.
export function replayEvents(run) {
  const s = run.skater;
  const out = [];
  if (run.banked) out.push({ tick: run.tick, type: "bank", points: run.banked, score: run.combo.score });
  if (s.justFell || s.respawned) out.push({ tick: run.tick, type: "bail" });
  if (s.respawned) out.push({ tick: run.tick, type: "respawn" });
  if (s.justSnapped) out.push({ tick: s.tick, type: "snap", id: s.grind.id, s: r3(s.grind.s) });
  if (s.justExited) out.push({ tick: s.tick, type: "exit", reason: s.exitReason, position: s.position.map(r3) });
  if (s.justFell) out.push({ tick: s.tick, type: "fall", position: s.position.map(r3) });
  for (const m of run.moves) out.push({ tick: run.tick, type: "move", move: m.move, name: m.name, points: m.points });
  return out;
}

// The event types of replayEvents(). The page keeps other events too.
export const REPLAY_EVENT_TYPES = new Set(["bank", "bail", "respawn", "snap", "exit", "fall", "move"]);

// A record from its parts. The pure replay and the page use it.
export function replayRecord({ build = null, location = null, seeds, dt, start, initial, trace, events, final }) {
  return { v: REPLAY_VERSION, build, location, seed: seeds, dt, start, initial, trace, events, final, digest: replayDigest({ initial, final, events }) };
}

// Plays `script` from `start` ({ position, yaw }) in `world` and returns
// the record. The world is not changed: a second call gives the same record.
// `probes` is optional: { crowd, peds }, each a createPhaseCost() of
// src/sim/phase-cost.js (#496). A probe gets the time of each phase of its
// system and does not change the record. `far` is optional: { crowd, peds },
// each a list of far-step bands in place of CROWD.far and PEDS.far (an
// empty list: no far-step). `afterStep(tick, { crowd, peds, run })` is
// optional: a test reads the world after each step with it.
export function runReplay(world, { script, start, dt = 1 / 60, build = null, location = null, probes = {}, far = {}, afterStep = null } = {}) {
  const crowdOptions = { probe: probes.crowd ?? null, ...(far.crowd ? { far: far.crowd } : {}) };
  const pedOptions = { probe: probes.peds ?? null, ...(far.peds ? { far: far.peds } : {}) };
  const { level, skaterEnv } = world;
  let traffic = world.makeTraffic();
  const peds = world.makePeds();
  let crowd = world.crowd;
  // The cars are in the ground of the skater: a parked car is a wall and a
  // moving car is a soft wall (#261).
  const env = { ...world.env, sampleGround: carGroundSampler(world.levelSample, world.parked, () => (traffic ? traffic.cars : [])) };
  let run = createRun(level, start);
  const snap = () => replaySnapshot({ skater: run.skater, crowd, traffic, parked: world.parked, peds, props: world.env.props });
  const initial = snap();
  const events = [];
  for (const entry of script) {
    for (let i = 0; i < entry.frames; i += 1) {
      run = stepRun(run, entry.input ?? {}, dt, env, skaterEnv, null);
      events.push(...replayEvents(run));
      const at = run.skater.position;
      // The skater is the one viewer: no camera reaches the simulation.
      const focus = [at[0], at[2]];
      if (crowd) crowd = stepCrowd(crowd, dt, at, [], { focus, ...crowdOptions });
      if (traffic) traffic = stepTraffic(traffic, dt, at, { focus });
      if (peds) stepPeds(peds, dt, { focus, nia: at, others: crowd ? crowd.npcs : [], banked: run.banked, ...pedOptions });
      if (afterStep) afterStep(run.tick, { crowd, peds, run });
    }
  }
  const record = replayRecord({ build, location, seeds: world.seeds, dt, start: { position: [...start.position], yaw: start.yaw }, initial, trace: script, events, final: snap() });
  return { record, run };
}

// The parts of two records that differ: a list of "skater", "crowd",
// "traffic", "peds", "props" and "events". An empty list: the same replay.
export function replayDiff(a, b) {
  return [...PARTS, "events"].filter((part) => a.digest[part] !== b.digest[part]);
}
