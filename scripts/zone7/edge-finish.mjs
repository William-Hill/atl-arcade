// Separate #825 round trips. Leave the #477 targets and replay checks intact.
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { edgeFinishes } from "../../src/level/geo/edge-finish.js";
import { pointAt, projectOnLine } from "../../src/playtest/trail-script.js";
import { skateFor, bodyFor } from "../../src/sim/skate/body.js";
import { createSkateState, stepSkate, yawFromHeading } from "../../src/sim/skate/controller.js";
import { level } from "../zones/eastside-zone-6/geometry.mjs";

export function edgeFinishPlans(rides, env, skater, params) {
  const k = skateFor(bodyFor(skater));
  return edgeFinishes(level, env, params).map(({ name, id, goal }) => {
    const r = rides.find(ride => ride.name === name);
    const line = [...r.line.slice(0, -1), [goal[0], goal[2]]];
    let s = createSkateState(r.start);
    s.speed = r.speed;
    const script = [];
    const add = input => {
      const last = script.at(-1);
      if (last && last.input.steer === input.steer && last.input.push === input.push && last.input.brake === input.brake) last.frames++;
      else script.push({ frames: 1, input });
      s = stepSkate(s, input, 1 / 60, env, k);
    };
    // Carry the push clock through the turn. Predict the stop on the actual
    // grade, including the east boundary behind the Euclid return goal.
    const leg = path => {
      const at = state => projectOnLine(path, state.position[0], state.position[2]).s;
      const end = projectOnLine(path, ...path.at(-1)).s;
      for (let i = 0; i < 6000; i++) {
        const here = at(s);
        if (end - here < 5) {
          let stop = s;
          for (let j = 0; j < 90 && stop.speed; j++) stop = stepSkate(stop, { brake: true }, 1 / 60, env, k);
          if (at(stop) >= end - 0.05) {
            for (let j = 0; j < 90; j++) add({ brake: true });
            return s.position;
          }
        }
        const [x, z] = pointAt(path, here + 2);
        const error = yawFromHeading(x - s.position[0], z - s.position[2]) - s.yaw;
        const steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(error), Math.cos(error)) * 3.3));
        add({ steer: Math.round(steer * 100) / 100, push: s.speed < 4 });
      }
      throw Error("Missed finish on " + name);
    };
    const expectedGoal = leg(line);
    const goalTick = s.tick;
    const frames = Math.round(Math.PI * 60 / (k.carveRate * k.carveMinFactor));
    for (let i = 0; i < frames; i++) add({ brake: true, steer: 1 });
    const expected = leg(line.toReversed());
    return {
      name: name + "-edge-finish", id, start: r.start, speed: r.speed, line,
      reference: r.expected, goal, goalTick, expectedGoal, script, target: r.start.position, expected,
    };
  });
}

// node scripts/zone7/edge-finish.mjs nia edgefinish=1
const mainModule = import.meta.main ?? (process.argv[1] && existsSync(process.argv[1])
  && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)));
if (mainModule) {
  const { planEnv } = await import("../zones/ponce-krog-plans.mjs");
  const { sideRides } = await import("../zones/continuity-routes.mjs");
  const [, , skater, query] = process.argv;
  if (!["nia", "marcus"].includes(skater)) throw Error("Choose nia or marcus");
  console.log(JSON.stringify(edgeFinishPlans(sideRides(), planEnv(), skater, new URLSearchParams(query))));
}
