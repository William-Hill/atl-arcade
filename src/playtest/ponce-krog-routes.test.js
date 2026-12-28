// #477: the Ponce City Market to Krog Street ride plans in the pure
// controller. Each plan is replayed tick by tick on the ground of its
// planner, and rideBreaks() looks for a stop, a fall through the ground and
// an end far from the mapped end. The browser spec
// (e2e/ponce-krog-continuity.spec.js) replays the same plans in the game.

import { beforeAll, describe, expect, it } from "vitest";
import { bodyFor, skateFor } from "../sim/skate/body.js";
import { createSkateState, stepSkate } from "../sim/skate/controller.js";
import { rideBreaks } from "./continuity-check.js";
import { BOUNDARIES, planEnv, planSide, plans, SKATER, TRAIL_METERS } from "../../scripts/zones/ponce-krog-plans.mjs";
import { sideRides } from "../../scripts/zones/continuity-routes.mjs";

// The breaks that have an issue. The same list is in the browser spec.
const KNOWN_BREAKS = {
};

let all;
let verdicts;

function replay(plan, env, k) {
  let s = createSkateState({ position: plan.start.position, yaw: plan.start.yaw });
  s.speed = plan.speed;
  let tick = 0;
  let bonks = 0;
  let slides = 0;
  let respawns = 0;
  const samples = [];
  const sample = () => samples.push({ tick, position: [...s.position], yaw: s.yaw, ground: env.sampleGround(s.position[0], s.position[2], s.position[1])?.height ?? null, bonks, slides, respawns });
  sample();
  for (const { frames, input } of plan.script) {
    for (let i = 0; i < frames; i += 1) {
      s = stepSkate(s, input, 1 / 60, env, k);
      tick += 1;
      if (s.wallSlide) slides += 1;
      if (s.bonked) bonks += 1;
      // Each tick is counted, so a respawn between 2 samples is not lost.
      if (s.respawned) respawns += 1;
      if (tick % 5 === 0) sample();
    }
  }
  sample();
  return { ...rideBreaks(samples, { script: plan.script, expected: plan.target ?? plan.expected }), finish: s.position };
}

beforeAll(() => {
  all = plans();
  const k = skateFor(bodyFor(SKATER));
  // The main legs are planned on the level; the other rides also get the parked cars.
  const envs = { main: planEnv({ cars: false }), turn: planEnv(), side: planEnv() };
  verdicts = new Map(all.map((plan) => [plan.name, replay(plan, envs[plan.group], k)]));
}, 240000);

describe("the Ponce City Market to Krog Street ride plans", () => {
  it("has the 2 main legs, 2 turn-backs for each boundary, and side paths in each zone", () => {
    const names = all.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    expect(all.filter((p) => p.group === "main").map((p) => p.name)).toEqual(["south", "north"]);
    for (const z of BOUNDARIES) {
      expect(names).toContain(`turn-${z}`);
      expect(names).toContain(`turn-${z}-carve`);
    }
    for (const zone of [1, 2, 3, 4, 5, 6, 7]) expect(all.filter((p) => p.group === "side" && p.zone === zone).length).toBeGreaterThanOrEqual(6);
    expect(all.filter((p) => p.group === "side").length).toBe(68);
  });

  it("rides the full trail line in each direction with no bonk", () => {
    for (const name of ["south", "north"]) {
      const { breaks, summary } = verdicts.get(name);
      expect(breaks, name).toEqual([]);
      expect(summary.meters, name).toBeGreaterThan(TRAIL_METERS - 10);
      expect(summary.bonks, name).toBe(0);
    }
  });

  it("crosses each package boundary 2 times in a carve turn-back", () => {
    for (const z of BOUNDARIES) {
      const plan = all.find((p) => p.name === `turn-${z}-carve`);
      const { breaks, summary } = verdicts.get(plan.name);
      expect(breaks, plan.name).toEqual([]);
      // The ride starts north of the boundary, crosses it, and ends north of it again.
      expect(plan.start.position[2], plan.name).toBeLessThan(z);
      expect(plan.expected[2], plan.name).toBeLessThan(z - 10);
      expect(summary.meters, plan.name).toBeGreaterThan(70);
    }
  });

  it("has no break other than the known breaks", () => {
    const found = {};
    for (const [name, { breaks }] of verdicts) {
      const kinds = [...new Set(breaks.map((b) => b.kind))].sort();
      if (kinds.length) found[name] = kinds;
    }
    expect(found).toEqual(KNOWN_BREAKS);
  });
});

it("clears the Alaska parapet both ways for both riders on the original #477 route", () => {
  const env = planEnv();
  const rides = sideRides().filter((r) => r.name.startsWith("4-bridge-to-alaska"));
  expect(rides.map((r) => r.name)).toEqual(["4-bridge-to-alaska", "4-bridge-to-alaska-return"]);
  for (const rider of ["nia", "marcus"]) {
    const k = skateFor(bodyFor(rider));
    for (const r of rides) {
      const label = rider + " " + r.name;
      const control = planSide(r, env, rider, { guide: false });
      const guided = planSide(r, env, rider);
      expect(replay(control, env, k).summary.slides, label).toBeGreaterThan(0);
      expect({ ...guided, script: control.script, expected: control.expected }, label).toEqual(control);
      expect(guided.target, label).toEqual(r.target);
      const { summary, breaks, finish } = replay(guided, env, k);
      expect(guided.expected, label).toEqual(finish);
      expect(guided.expected, label).not.toEqual(r.expected);
      expect(breaks, label).toEqual([]);
      expect(summary, label).toMatchObject({ slides: 0, bonks: 0, falls: 0, respawns: 0 });
    }
  }
}, 240000);
