// #725: a skater who holds BRAKE on a grade stays in position, and the steer
// input turns her in place. Before, gravity gave a stopped skater a speed
// below 0 on each tick that her heading pointed up a grade steeper than the
// roll friction, and the roll-back branch added 180 degrees to the yaw.

import { describe, expect, it } from "vitest";
import { bodyFor, skateFor } from "./body.js";
import { createSkateState, stepSkate } from "./controller.js";
import { SKATE } from "./constants.js";
import { planEnv, SKATER } from "../../../scripts/zones/ponce-krog-plans.mjs";

const DT = 1 / 60;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A plane that rises toward +x (the heading of yaw 0) with the given grade.
function gradeEnv(grade) {
  const len = Math.hypot(1, grade);
  return { sampleGround: (x) => ({ height: grade * x, normal: [-grade / len, 1 / len, 0], id: "grade" }) };
}

// A skater at the origin of the grade. The first tick reads the ground normal.
function onGrade(env, yaw, speed = 0) {
  const s = createSkateState({ position: [0, 0, 0], yaw });
  s.groundNormal = [...env.sampleGround(0, 0).normal];
  s.speed = speed;
  return s;
}

function run(s, input, frames, env, k) {
  const yaws = [];
  for (let i = 0; i < frames; i += 1) {
    s = stepSkate(s, input, DT, env, k);
    yaws.push(s.yaw);
  }
  return { s, yaws };
}

const maxYawStep = (yaws, from) => yaws.reduce((m, y, i) => Math.max(m, Math.abs(wrap(y - (i ? yaws[i - 1] : from)))), 0);
const halfTurnFrames = (k) => Math.round((Math.PI * 60) / (k.carveRate * k.carveMinFactor));

describe("BRAKE on a grade (#725)", () => {
  it("turns round in place on the grade south of the Ralph McGill bridge", () => {
    const env = planEnv();
    const k = skateFor(bodyFor(SKATER));
    const [x, z] = [253.28, -268.16];
    const yaw = -0.894;
    let s = createSkateState({ position: [x, env.sampleGround(x, z).height, z], yaw });
    s = run(s, { brake: true }, 30, env, k).s;
    const { s: end, yaws } = run(s, { brake: true, steer: 1 }, halfTurnFrames(k), env, k);
    expect(Math.abs(wrap(end.yaw - (yaw + Math.PI)))).toBeLessThan(0.3);
    expect(Math.hypot(end.position[0] - x, end.position[2] - z)).toBeLessThan(0.5);
    // No tick reverses the heading.
    expect(maxYawStep(yaws, s.yaw)).toBeLessThan(0.1);
  });

  it.each([0.1, 0.3])("holds a stopped skater who points up or down a grade of %s", (grade) => {
    const env = gradeEnv(grade);
    for (const yaw of [0, Math.PI]) {
      const { s } = run(onGrade(env, yaw), { brake: true }, 120, env, SKATE);
      expect(s.speed).toBe(0);
      expect(wrap(s.yaw - yaw)).toBeCloseTo(0, 9);
      expect(Math.hypot(s.position[0], s.position[2])).toBeLessThan(0.01);
    }
  });

  it("stops a skater who brakes on the way up the grade, with no roll back", () => {
    const env = gradeEnv(0.3);
    const { s, yaws } = run(onGrade(env, 0, 4), { brake: true }, 120, env, SKATE);
    expect(s.speed).toBe(0);
    expect(maxYawStep(yaws, 0)).toBe(0);
    expect(s.position[0]).toBeGreaterThan(0.5);
  });

  it("rolls a skater back who does not brake on the same grade, as before", () => {
    const env = gradeEnv(0.3);
    const { s } = run(onGrade(env, 0), {}, 60, env, SKATE);
    expect(Math.abs(wrap(s.yaw - Math.PI))).toBeLessThan(1e-9);
    expect(s.speed).toBeGreaterThan(0.5);
    expect(s.position[0]).toBeLessThan(-0.2);
  });

  it("lets a skater roll on when she releases the brake on the grade", () => {
    const env = gradeEnv(0.3);
    const held = run(onGrade(env, Math.PI), { brake: true }, 60, env, SKATE).s;
    const { s } = run(held, {}, 60, env, SKATE);
    expect(s.speed).toBeGreaterThan(0.5);
  });
});
