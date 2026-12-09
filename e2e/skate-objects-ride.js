// The scripted rides of the skate object test (e2e/skate-objects.spec.js,
// #14), in the pure simulation: the same level, env and skater constants as
// the page. The page replays each input script tick for tick.

import { readFileSync } from "node:fs";
import { createLevelEnv } from "../src/level/ground.js";
import { withSkateObjects } from "../src/level/skate-objects.js";
import { planSkateLap, simulateLap } from "../src/playtest/skate-lap.js";
import { bodyFor, skateFor } from "../src/sim/skate/body.js";
import { GRIND } from "../src/sim/skate/constants.js";
import { yawFromHeading } from "../src/sim/skate/controller.js";
import { createSkater, createSkaterEnv, stepSkater } from "../src/sim/skate/skater.js";
import { BLOCKS, baseLevel } from "../scripts/place-skate-objects.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BALANCE = GRIND.balanceDrift / GRIND.balanceCorrect;

let made = null;
// The level as the page loads it, its env, and Nia's skater env.
export function world() {
  if (!made) {
    const level = withSkateObjects(baseLevel(), read("../levels/beltline-eastside/skate-objects.json"), read("../assets/skate-features/features.json"));
    const env = createLevelEnv(level);
    const skaterEnv = { ...createSkaterEnv(level, env.grindables), skater: "nia", skate: skateFor(bodyFor("nia")) };
    made = { level, env, skaterEnv };
  }
  return made;
}

// The lap of the first Ponce block and its result in the pure simulation.
export function lap() {
  const w = world();
  const plan = planSkateLap({ ...w, block: BLOCKS[0] });
  return { ...plan, want: simulateLap({ ...w, script: plan.script, start: plan.start }) };
}

function compress(inputs) {
  const script = [];
  for (const input of inputs) {
    const key = JSON.stringify(input);
    if (script.length && JSON.stringify(script[script.length - 1].input) === key) script[script.length - 1].frames += 1;
    else script.push({ frames: 1, input });
  }
  return script;
}

// A short ride to one object, from the start of its run-up lane. A grind
// object: push in line with its first edge and hold GRIND. The ramp: push
// over it. `approach` is the tick of the picture with the object in view,
// 4 m before it. `stop` is the tick of the second picture: on the object,
// or in the air after the ramp.
export function objectRide(id) {
  const { level, env, skaterEnv } = world();
  const p = level.skateObjects.placements.find((x) => x.id === id);
  const ramp = p.kind === "ramp";
  let from;
  let dir;
  if (ramp) {
    dir = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    from = [p.position[0] - dir[0] * 7, p.position[2] - dir[1] * 7];
  } else {
    const g = skaterEnv.grindables.find((x) => x.feature === id);
    const a = g.points[0];
    const b = g.points[g.points.length - 1];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    dir = [(b[0] - a[0]) / len, (b[2] - a[2]) / len];
    from = [a[0] - dir[0] * 7, a[2] - dir[1] * 7];
  }
  const start = { position: [from[0], env.sampleGround(from[0], from[1]).height, from[1]], yaw: yawFromHeading(dir[0], dir[1]) };
  let s = createSkater(level, start);
  const inputs = [];
  let stop = -1;
  let approach = -1;
  let snapped = null;
  let air = 0;
  let after = 0;
  for (let t = 0; t < 420 && after < 45; t += 1) {
    const gone = Math.hypot(s.position[0] - from[0], s.position[2] - from[1]);
    const input = s.state === "grind" ? { grind: true, steer: BALANCE } : snapped || air > 0 ? {} : { ...(Math.abs(s.speed) < 6 ? { push: true } : {}), ...(!ramp && gone > 5 ? { grind: true } : {}) };
    s = stepSkater(s, input, 1 / 60, env, skaterEnv);
    inputs.push(input);
    if (approach < 0 && Math.hypot(s.position[0] - from[0], s.position[2] - from[1]) >= 3) approach = t + 1;
    if (s.justSnapped) snapped = s.grind.id;
    if (ramp && s.state === "air" && gone > 6) air += 1;
    if (stop < 0 && (ramp ? air === 6 : snapped && s.state === "grind" && s.grind.distance > 1)) stop = t + 1;
    if ((snapped && s.state !== "grind") || (air > 0 && s.state !== "air")) after += 1;
  }
  return { id, script: compress(inputs), start, approach, stop, snapped, air, end: s };
}
