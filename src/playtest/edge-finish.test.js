import { beforeAll, expect, it } from "vitest";
import { sideRides } from "../../scripts/zones/continuity-routes.mjs";
import { level } from "../../scripts/zones/eastside-zone-6/geometry.mjs";
import { planEnv, planSide } from "../../scripts/zones/ponce-krog-plans.mjs";
import { edgeFinishPlans } from "../../scripts/zone7/edge-finish.mjs";
import { edgeFinishes } from "../level/geo/edge-finish.js";
import { EDGE_FENCE_ID } from "../level/edge-fence.js";
import { edgeFinishCues } from "../render/edge-finish.js";
import { bodyFor, skateFor } from "../sim/skate/body.js";
import { createSkaterEnv } from "../sim/skate/skater.js";
import { createRun, stepRun } from "../sim/skate/run.js";
import { projectOnLine } from "./trail-script.js";

const on = new URLSearchParams("edgefinish=1");
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const clean = { bonks: 0, slides: 0, falls: 0, respawns: 0 };
let env, rides;
beforeAll(() => {
  env = planEnv();
  rides = sideRides().filter(r => ["7-auburn", "7-euclid"].includes(r.name));
}, 120000);

it("only marks the two Eastside walks with explicit opt-in", () => {
  for (const query of ["", "edgefinish=0"]) {
    const off = new URLSearchParams(query);
    expect(edgeFinishCues(level, env, off)).toEqual([]);
    expect(edgeFinishPlans(rides, env, "nia", off)).toEqual([]);
  }
  expect(edgeFinishCues({ name: "greybox" }, env, on)).toEqual([]);
  const cues = edgeFinishCues(level, env, on);
  expect(cues.map(m => m.name)).toEqual(["7-auburn-edge-finish", "7-euclid-edge-finish"]);
  for (const [i, mesh] of cues.entries()) {
    const path = rides[i].line.slice(-2);
    const p = mesh.geometry.attributes.position;
    const { goal, dx, dz } = edgeFinishes(level, env, on)[i];
    const signs = new Set();
    expect(p.count).toBeGreaterThan(0);
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j), z = p.getZ(j);
      expect(projectOnLine(path, x, z).d).toBeLessThan(1);
      expect(z).toBeLessThan(env.fence.maxZ);
      const height = p.getY(j) - env.sampleGround(x, z).height;
      expect(height).toBeGreaterThan(0);
      if (height > 0.1) {
        const across = (x - goal[0]) * dz - (z - goal[2]) * dx;
        const along = (x - goal[0]) * dx + (z - goal[2]) * dz;
        expect(along).toBeGreaterThan(1);
        expect(along).toBeLessThan(2);
        expect(Math.abs(across)).toBeGreaterThan(0.14);
        if (height > 1.5) signs.add(Math.sign(across));
      }
    }
    expect(signs).toEqual(new Set([-1, 1]));
  }
});

it.each(["nia", "marcus"])("keeps the reference and rides to each new goal and back with %s", skater => {
  const move = { ...createSkaterEnv(level), skater, skate: skateFor(bodyFor(skater)) };
  function replay(plan) {
    let run = createRun(level, plan.start);
    run.skater.speed = plan.speed;
    let goal;
    for (const { input, frames } of plan.script) for (let i = 0; i < frames; i++) {
      run = stepRun(run, input, 1 / 60, env, move);
      if (run.tick === plan.goalTick) goal = run.skater;
    }
    return { goal, end: run.skater };
  }
  const plans = edgeFinishPlans(rides, env, skater, on);
  expect(plans).toHaveLength(2);
  for (const [i, p] of plans.entries()) {
    const r = rides[i];
    const control = replay(planSide(r, env, skater)).end;
    expect(control.stats.slides).toBeGreaterThan(0);
    expect(distance(control.position, r.expected)).toBeLessThanOrEqual(0.3);
    expect(p.reference).toEqual(r.expected);
    expect(r.line.at(-1)[1]).toBe(972.96);
    expect(p.line.slice(0, -1)).toEqual(r.line.slice(0, -1));
    expect(p.start).toEqual(r.start);
    expect(p.target).toEqual(r.start.position);
    expect(env.fence.maxZ - p.goal[2]).toBeCloseTo(8, 5);
    let ticks = 0;
    const turn = p.script.find(step => (ticks += step.frames) > p.goalTick);
    expect(turn.input).toMatchObject({ brake: true, steer: 1 });
    expect(p.goal[2]).toBeCloseTo(961.96, 5);
    expect(env.sampleGround(p.goal[0], env.fence.maxZ).id).toBe(EDGE_FENCE_ID);
    const { goal, end } = replay(p);
    expect(goal.groundId).toBe(p.id);
    expect(projectOnLine(r.line.slice(-2), goal.position[0], goal.position[2]).d).toBeLessThan(0.3);
    for (const [state, target, prediction] of [[goal, p.goal, p.expectedGoal], [end, p.target, p.expected]]) {
      expect(state.stats).toMatchObject(clean);
      expect(state.speed).toBe(0);
      expect(distance(state.position, target)).toBeLessThanOrEqual(0.3);
      expect(distance(state.position, prediction)).toBeLessThanOrEqual(0.3);
    }
  }
}, 120000);
