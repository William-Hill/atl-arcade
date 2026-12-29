import { gridSet } from "../../src/sim/grid.js";
import { pedStride } from "../../src/render/peds-view.js";
import { pathOffsetPoint, pathTangent } from "../../src/sim/npc/path.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { beforeAll, expect, it } from "vitest";
import { LEVELS } from "../../src/level/levels.js";
import { createLevelEnv } from "../../src/level/ground.js";
import { createPeds, stepPeds, PED_COUNT, PED_RADIUS, PEDS } from "../../src/sim/peds.js";
import { createSkateState, stepSkate } from "../../src/sim/skate/controller.js";
import zone1 from "../../reports/eastside-zone-1/replay.json";

let level, env;
beforeAll(async () => {
  level = await LEVELS["beltline-eastside"]();
  env = createLevelEnv(level);
});

// The Ponce branch puts a group in the middle of the walk on phone and
// talking walkers in the rider's lane on high. Neither is a crowd bump.
it.each(["phone", "high"])("clears Ponce and resumes walking on %s", tier => {
  const { start, script } = zone1.rides.ponce;
  const options = {
    seed: 1, count: PED_COUNT[tier], radius: PED_RADIUS[tier], props: env.props,
    heightAt: (x, z) => env.sampleGround(x, z).height,
  };
  const stock = createPeds(level, options);
  const trial = createPeds(level, { ...options, pathYield: true });
  expect(trial.peds).toEqual(stock.peds);
  const passing = new Map();
  let closest = Infinity, original = Infinity, step = 0;
  let rider = createSkateState(start);
  for (const { frames, input } of script) for (let i = 0; i < frames; i++) {
    rider = stepSkate(rider, input, 1 / 60, env);
    const [x, y, z] = rider.position;
    for (const state of [stock, trial]) {
      stepPeds(state, 1 / 60, { nia: rider.position, focus: [x, z] });
      for (const p of state.peds) {
        if (!p.live || Math.abs(p.y - y) >= 1) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (state === stock) {
          original = Math.min(original, d);
          continue;
        }
        closest = Math.min(closest, d);
        const prev = passing.get(p.id);
        if (prev) step = Math.max(step, Math.hypot(p.x - prev.x, p.z - prev.z));
        if (prev || (p.yieldSide && d < PEDS.giveWay)) {
          passing.set(p.id, { x: p.x, z: p.z, spawn: prev?.spawn ?? p.spawns });
        }
      }
    }
  }
  expect(original).toBeLessThan(PEDS.radius + PEDS.niaRadius);
  expect(closest).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
  expect(step).toBeLessThan(PEDS.radius);
  expect(passing.size).toBeGreaterThan(0);
  // Let the rider leave. A walker at the end can still be yielding.
  for (let i = 0; i < 120; i++) stepPeds(trial, 1 / 60);
  for (const [id, { spawn }] of passing) {
    const p = trial.peds[id];
    expect(p.live).toBe(true);
    expect(p.spawns).toBe(spawn);
    expect(p.yieldSide).toBe(0);
    expect(p.speed).toBeGreaterThan(0);
  }
});

// #477 4-steel-at-grade-access. Replay the opening stick inputs, including
// the push through the carve, then coast until the jogger has walked on.
it("keeps the Highland Steel jogger outside Nia's turn at tick 145", () => {
  const start = { position: [257.07, 26.437, 263.552], yaw: -2.204888715876815 };
  const options = {
    seed: 1, count: PED_COUNT.high, radius: PED_RADIUS.high, props: env.props,
    heightAt: (x, z) => env.sampleGround(x, z).height,
  };
  const stock = createPeds(level, options);
  const trial = createPeds(level, { ...options, pathYield: true });
  const turn = [0.02, 0.17, 0.32, 0.46, 0.6, 0.74, 0.88];
  let rider = createSkateState(start);
  const k = skateFor(bodyFor("nia"));
  let min = Infinity, largest = 0, prev;
  for (let t = 1; t <= 290; t++) {
    const push = t <= 48 || (t > 52 && t <= 76) || (t > 134 && t <= 158);
    const steer = t === 92 || t === 100 ? 0.01 : turn[t - 105] ?? (t >= 112 && t <= 159 ? 1 : 0);
    rider = stepSkate(rider, { push, steer }, 1 / 60, env, k);
    const [x, , z] = rider.position;
    // The initial scatter is centered on the chase camera.
    const focus = t <= 5 ? [260.3877, 259.0406] : [x, z];
    for (const state of [stock, trial]) stepPeds(state, 1 / 60, { nia: rider.position, focus });
    const p = trial.peds[15];
    if (t === 140) expect(p.speed).toBe(0);
    if (t === 145) {
      const q = stock.peds[15];
      expect(Math.hypot(q.x - x, q.z - z)).toBeCloseTo(0.072, 3);
      expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(PEDS.trailClear);
    }
    min = Math.min(min, Math.hypot(p.x - x, p.z - z));
    if (prev) largest = Math.max(largest, Math.hypot(p.x - prev.x, p.z - prev.z));
    prev = { x: p.x, z: p.z };
  }
  expect(min).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
  expect(largest).toBeLessThan(PEDS.radius);
  expect(trial.peds[15].speed).toBeCloseTo(trial.peds[15].cruise);
});

// The slot at the Auburn bus stop faces the curb, across the walking line.
it.each([
  [8, 0, 0], [2, 0, 0], [2, 60, 0],
  [2, 0, 12], [2, 1, 12], [2, 0, 4], [8, 0, 4],
  [2, 0, 0, "retreat"], [2, 0, 0, "park"],
])("keeps the bus queue clear for a %i s wait with %i braking ticks, creeping from %i m, case %#", (stay, stopped, start, action) => {
  const creeping = start > 0;
  const state = createPeds(level, {
    count: 1, radius: 150, focus: [-272, 855], pathYield: true,
    heightAt: (x, z) => env.sampleGround(x, z).height,
  });
  const { path } = state.routes[10], p = state.peds[0];
  const goal = state.places.byRoute.get(10).find(g => g.kind === "bus" && Math.abs(g.s - 359.2) < 0.01);
  const { x, z, s } = goal;
  goal.user = p.id;
  Object.assign(p, { route: 10, s, x, z, dir: -1, offset: -0.45, speed: 0, pause: 0,
    y: env.sampleGround(x, z).height, goal, leg: "stay", stay, home: { s: s - 0.01, offset: -0.45 } });
  const spawn = p.spawns;
  let closest = Infinity, step = 0, outward = 0, inward = 0;
  for (let tick = 0; tick < (creeping ? 1600 : 300 + stopped); tick++) {
    const brake = start === 12 ? 737 : 110; // 2 m before the queue on the long creep
    const i = tick <= brake ? tick : Math.max(brake, tick - stopped);
    // Brake mid-step, creep down the centre, then stop 3 m beyond the queue.
    // Also check abandoning the approach and remaining parked before the stop.
    const along = action && i >= 110 ? -4 - (action === "retreat" ? Math.min(1, (i - 110) * 0.8 / 60) : 0)
      : creeping ? Math.min(3, -start + Math.min(i, 2) / 10 + Math.max(0, i - 2) * 0.8 / 60) : -15 + i / 10;
    const [rx, rz] = pathOffsetPoint(path, s + along, 0);
    const prev = [p.x, p.z];
    stepPeds(state, 1 / 60, { nia: [rx, env.sampleGround(rx, rz).height, rz] });
    const d = Math.hypot(p.x - prev[0], p.z - prev[1]);
    if (stay === 8 && !creeping) {
      expect(p.speed).toBeCloseTo(d * 60, 6);
      if (i < 150) outward += d;
      else inward += d;
    } else if (start === 4 ? i === 110 : Math.abs(along) < 1e-6) {
      expect(p.leg).toBe("stay");
      expect(goal.user).toBe(p.id);
    }
    step = Math.max(step, d);
    closest = Math.min(closest, Math.hypot(rx - p.x, rz - p.z));
  }
  expect(closest).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
  expect(step).toBeLessThanOrEqual(1.8 / 60 + 1e-9);
  if (stay === 8 && !creeping) {
    expect(outward).toBeGreaterThan(0.1);
    expect(inward).toBeGreaterThan(0.1);
    expect([p.x, p.z]).toEqual([x, z]);
    expect(p.goal).toBe(goal);
  } else {
    expect(p.goal).toBeNull();
    expect(goal.user).toBe(-1);
  }
  for (let i = 0; i < 300; i++) stepPeds(state, 1 / 60);
  expect(p.goal).toBeNull();
  expect(p.speed).toBeGreaterThan(0);
  expect(p.spawns).toBe(spawn);
});

// A rider overtaking the walker has time to pass on the curb side.
// Reserve enough time even if the walker stops or the rider accelerates.
it("clears a narrow Auburn lane during an overtake and walks on", () => {
  const state = createPeds(level, {
    count: 1, radius: 150, focus: [-334, 913], pathYield: true,
    heightAt: (x, z) => env.sampleGround(x, z).height,
  });
  const { path } = state.routes[10], p = state.peds[0];
  const s = 442.5;
  const [x, z] = pathOffsetPoint(path, s, 0.45);
  const [fx, fz] = pathTangent(path, s);
  Object.assign(p, { route: 10, s, x, z, fx, fz, dir: 1, offset: 0.45, speed: 1, cruise: 1,
    y: env.sampleGround(x, z).height, goal: null, leg: null, pause: 0 });
  let closest = Infinity;
  for (let i = 0; i < 160; i++) {
    const [rx, rz] = pathOffsetPoint(path, s - 10.9 + i * 0.2, 0);
    stepPeds(state, 1 / 60, { nia: [rx, env.sampleGround(rx, rz).height, rz] });
    closest = Math.min(closest, Math.hypot(rx - p.x, rz - p.z));
  }
  expect(closest).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
  expect(p.yieldSide).toBe(0);
  expect(p.s).toBeGreaterThan(s);
  expect(p.speed).toBeGreaterThan(0);
});

// Auburn has only one usable shoulder where two walkers meet.
it("leaves room for both Auburn walkers to finish the sidestep", () => {
  const state = createPeds(level, { seed: 1, count: 2, radius: 150, focus: [-293, 876], pathYield: true, heightAt: (x, z) => env.sampleGround(x, z).height });
  const { path } = state.routes[10];
  for (const [i, p] of state.peds.entries()) {
    const dir = i ? -1 : 1;
    const s = 388.15 + i * 1.55;
    const offset = dir * 0.45;
    const [x, z] = pathOffsetPoint(path, s, offset);
    const [tx, tz] = pathTangent(path, s);
    Object.assign(p, { route: 10, goal: null, leg: null, s, x, z, y: env.sampleGround(x, z).height, dir, offset, fx: tx * dir, fz: tz * dir, speed: 0, cruise: 1, pause: 0 });
  }
  let closest = Infinity;
  for (let i = 0; i < 300; i++) {
    const [x, z] = pathOffsetPoint(path, 374 + i / 10, 0);
    stepPeds(state, 1 / 60, { nia: [x, env.sampleGround(x, z).height, z] });
    for (const p of state.peds) closest = Math.min(closest, Math.hypot(x - p.x, z - p.z));
  }
  expect(closest).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
  for (const p of state.peds) {
    expect(p.yieldSide).toBe(0);
    expect(p.speed).toBeGreaterThan(0);
  }
});

it.each(["slows", "accelerates", "passes on the same side", "slows after committing"])("keeps space when a rider %s during an Auburn approach", mode => {
  const state = createPeds(level, { seed: 1, count: 1, radius: 150, focus: [-293, 876], pathYield: true });
  const { path } = state.routes[10], p = state.peds[0];
  const s = 388.15, [x, z] = pathOffsetPoint(path, s, 0.5);
  const [tx, tz] = pathTangent(path, s);
  Object.assign(p, { route: 10, goal: null, leg: null, s, x, z, y: 0, dir: 1, offset: 0.5,
    fx: tx, fz: tz, speed: 1.5, cruise: 1.5, pause: 0 });
  // Block only the outer shoulder. The rider is 30 cm off center.
  state.built.walkable = (a, b) => (b - z) * tx - (a - x) * tz < 0.8;
  let closest = Infinity;
  const slows = mode === "slows";
  const same = mode === "passes on the same side", committed = mode === "slows after committing";
  let gap = committed ? 17 + 8.01 / 60 : slows ? 9.7 + 8.01 / 60 : 7.2 + 3 / 60;
  for (let i = 0; i < 155; i++) {
    if (i > 0) {
      const speed = same ? 3 : slows || committed ? (i === 1 ? 8.01 : 7.99) : Math.min(7.9, 3 + (i - 1) * 6 / 60);
      gap -= speed / 60;
    }
    const [rx, rz] = pathOffsetPoint(path, s + gap, same ? 0.3 : -0.3);
    stepPeds(state, 1 / 60, { nia: [rx, 0, rz] });
    if (i === 1 && (same || committed)) expect(p.yieldSide).toBe(-1);
    if (slows && i === 1) expect(Math.hypot(state.player.vx, state.player.vz)).toBeGreaterThan(8);
    if (i === 2) expect(Math.hypot(state.player.vx, state.player.vz)).toBeLessThan(8);
    closest = Math.min(closest, Math.hypot(rx - p.x, rz - p.z));
  }
  expect(closest).toBeGreaterThan(PEDS.radius + PEDS.niaRadius);
});

it("animates a yielding backstep without treating it as forward acceleration", () => {
  const state = createPeds(level, {
    seed: 1, count: 2, radius: 150, focus: [-293, 876], pathYield: true,
    heightAt: (x, z) => env.sampleGround(x, z).height,
  });
  const { path } = state.routes[10];
  const s = 388.15;
  const [tx, tz] = pathTangent(path, s);
  for (const [i, p] of state.peds.entries()) {
    const at = s + i * 0.37, offset = 0.45 - i * 0.48;
    const [x, z] = pathOffsetPoint(path, at, offset);
    Object.assign(p, { route: 10, goal: null, leg: null, s: at, x, z,
      y: env.sampleGround(x, z).height, dir: 1, offset, fx: tx, fz: tz,
      speed: 0, cruise: 1, pause: 0, cheer: i, talk: 0, stuck: 0 });
    gridSet(state.grid, p, x, z);
  }
  const p = state.peds[0];
  function ride(at) {
    const [x, z] = pathOffsetPoint(path, at, 0);
    stepPeds(state, 1 / 60, { nia: [x, env.sampleGround(x, z).height, z] });
  }
  ride(s - 10);
  ride(s - 9.9);
  expect(p.stuck).toBeGreaterThan(0);
  expect(pedStride(p)).toBe(0);
  const prev = [p.x, p.z];
  ride(s - 9.8);
  expect(p.s).toBeLessThan(s);
  expect(p.stepSpeed).toBeCloseTo(60 * Math.hypot(p.x - prev[0], p.z - prev[1]), 6);
  expect(pedStride(p)).toBeGreaterThan(0.5);
  expect(p.speed).toBeLessThan(PEDS.asideSpeed);
  stepPeds(state, 1 / 60);
  expect(p.stepSpeed).toBeNull();
});
