// The named replay cases (#485): one ride at Ponce and one ride at the
// Ralph McGill bridge, on the Eastside Trail of the BeltLine level. Pure.
// Each case is a start and an input script, so a replay record of a case
// (src/sim/replay.js) can be compared with a later one.
//
// planRide() makes the script once, in the skate controller with the level
// env and no cars: it steers to the trail line as followLineScript()
// (trail-script.js) and adds a jump each `jumpEach` ticks. The script is a
// fixed list of inputs: the replay does not plan again.

import { SKATE } from "../sim/skate/constants.js";
import { createSkateState, stepSkate, yawFromHeading } from "../sim/skate/controller.js";
import { chainStrips, pointAt, projectOnLine } from "./trail-script.js";

export const REPLAY_LEVEL = "beltline-eastside";

// `at` is a point [x, z] near the trail, `back` the start distance (m)
// before it, `dir` the ride direction along the trail (+1: north), and
// `frames` the length in ticks.
export const REPLAY_CASES = {
  // South from Ponce City Market, the first block with skate objects (#14).
  ponce: { name: "Ponce City Market to North Avenue", at: [-111, -894], back: 0, dir: -1, frames: 900, cruise: 8, jumpEach: 240 },
  // North over the Ralph McGill Boulevard bridge (way w83291376).
  "ralph-mcgill": { name: "Ralph McGill Boulevard bridge", at: [225.35, -302.66], back: 120, dir: 1, frames: 1200, cruise: 8, jumpEach: 360 },
};

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Rides `frames` ticks from `start` along `line` in direction `dir`, with a
// jump each `jumpEach` ticks. Returns the script: [{ frames, input }].
function planRide(line, start, env, { dir, frames, cruise, jumpEach, k = SKATE, dt = 1 / 60, lookAhead = 8, gain = 2.5 }) {
  let s = createSkateState({ position: start.position, yaw: start.yaw });
  const script = [];
  for (let tick = 0; tick < frames; tick += 1) {
    const here = projectOnLine(line, s.position[0], s.position[2]);
    const target = pointAt(line, here.s + dir * lookAhead);
    const err = wrap(yawFromHeading(target[0] - s.position[0], target[1] - s.position[2]) - s.yaw);
    // "+ 0": a steer of -0 becomes 0, so the script goes through JSON with no change.
    const input = { steer: Math.round(Math.max(-1, Math.min(1, err * gain)) * 100) / 100 + 0, push: s.speed < cruise };
    if (tick > 0 && tick % jumpEach === 0) input.jump = true;
    const last = script[script.length - 1];
    if (last && last.input.steer === input.steer && last.input.push === input.push && !last.input.jump && !input.jump) last.frames += 1;
    else script.push({ frames: 1, input });
    s = stepSkate(s, input, dt, env, k);
  }
  return script;
}

// The case `id` on `level`: { id, level, name, start, script, frames }.
// `env` is createLevelEnv(level); `k` the skate constants of the skater.
export function replayCase(level, env, id, { k } = {}) {
  const c = REPLAY_CASES[id];
  if (!c) throw new Error(`replay-cases: no case "${id}"`);
  const [trail] = chainStrips(level.strips, "trail");
  const s0 = projectOnLine(trail, c.at[0], c.at[1]).s - c.dir * c.back;
  const [x, z] = pointAt(trail, s0);
  const [ax, az] = pointAt(trail, s0 + c.dir);
  const yaw = Math.round(yawFromHeading(ax - x, az - z) * 1000) / 1000;
  const ground = env.sampleGround(x, z);
  const start = { position: [Math.round(x * 100) / 100, Math.round((ground?.height ?? 0) * 100) / 100, Math.round(z * 100) / 100], yaw };
  const script = planRide(trail, start, env, { dir: c.dir, frames: c.frames, cruise: c.cruise, jumpEach: c.jumpEach, ...(k ? { k } : {}) });
  return { id, level: REPLAY_LEVEL, name: c.name, start, script, frames: c.frames };
}
