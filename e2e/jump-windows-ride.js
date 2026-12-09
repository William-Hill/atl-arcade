// The rides of the jump window test (e2e/jump-windows.spec.js, #472),
// planned in the pure simulation with the level, env and skater constants of
// the page.
//
// The place is the walk curb of the first Ponce block (a concrete ledge, 3 m
// long, 0.5 m wide, 0.4 m high). The planner reads its two grind edges from
// the level, so a new placement gives new rides with no edit here.
//
// Coyote ride: the skater starts on the top of the curb, pushes down its
// length and rolls off the low end (an "edge" air). The jump press comes n
// ticks after the leave tick.
// Buffer ride: the skater starts on the walk beside the curb, pushes, and
// jumps. The second jump press comes n ticks before the landing tick.
//
// A ride has two parts. The page replays `script` (one entry for each tick)
// and then reads the real keyboard. `press` is the tick of the first sample
// with the key down, and `release` the tick of the first sample with the key
// up again.

import { simTricks } from "../src/input/trick-constants.js";
import { yawFromHeading } from "../src/sim/skate/controller.js";
import { createSkater, stepSkater } from "../src/sim/skate/skater.js";
import { world as baseWorld } from "./skate-objects-ride.js";

const DT = 1 / 60;
const PUSH = 40; // ticks of push at the start of each ride
const HOP = 46; // the tick of the scripted jump in the buffer ride
const TAIL = 50; // ticks after the last event of interest

let made = null;
export function world() {
  if (!made) {
    const w = baseWorld();
    made = { ...w, skaterEnv: { ...w.skaterEnv, tricks: simTricks({}) } };
  }
  return made;
}

// The curb: its id, its center line from the high end to the low end, and the side normal.
export function curb() {
  const { level, env, skaterEnv } = world();
  const p = level.skateObjects.placements.find((x) => x.rule === "walk-curb" && x.block === "ponce");
  const edges = skaterEnv.grindables.filter((g) => g.feature === p.id);
  const mid = (i) => [(edges[0].points[i][0] + edges[1].points[i][0]) / 2, (edges[0].points[i][2] + edges[1].points[i][2]) / 2];
  let a = mid(0);
  let b = mid(1);
  // The ride goes to the end with the larger drop.
  const drop = (end, sign, dir) => edges[0].points[0][1] - env.sampleGround(end[0] + dir[0] * 0.3 * sign, end[1] + dir[1] * 0.3 * sign).height;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  if (drop(a, -1, dir) > drop(b, 1, dir)) {
    [a, b] = [b, a];
    dir = [-dir[0], -dir[1]];
  }
  return { id: p.id, a, b, dir, side: [-dir[1], dir[0]], len, top: edges[0].points[0][1], drop: drop(b, 1, dir) };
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

// Plays inputAt(tick) from `start`. Returns the events (tick numbers from 1,
// as skater.tick on the page) and the state of each tick.
function play(start, inputAt, ticks) {
  const { level, env, skaterEnv } = world();
  let s = createSkater(level, start);
  const out = { leave: -1, airFrom: null, jumps: [], lands: [], other: [], states: [] };
  for (let t = 1; t <= ticks; t += 1) {
    const prev = s;
    s = stepSkater(s, inputAt(t), DT, env, skaterEnv);
    if (out.leave < 0 && prev.state === "rolling" && s.state === "air" && !s.justJumped) {
      out.leave = t;
      out.airFrom = s.airFrom;
    }
    if (s.justJumped) out.jumps.push(t);
    if (s.justLanded) out.lands.push(t);
    if (s.justSnapped || s.justFell || s.respawned || s.bonked) out.other.push(t);
    out.states.push([t, s.state, s.position[0], s.position[1], s.position[2]]);
  }
  return out;
}

const startOn = (x, z, dir) => {
  const { env } = world();
  return { position: [x, env.sampleGround(x, z).height, z], yaw: yawFromHeading(dir[0], dir[1]) };
};

// The coyote ride. `after` is the ticks from the leave tick to the press
// (null: no press). `hold` is the ticks with the key down.
export function coyoteRide(after, hold = 2) {
  const c = curb();
  const start = startOn(c.a[0] + c.dir[0] * 0.3, c.a[1] + c.dir[1] * 0.3, c.dir);
  const base = play(start, (t) => ({ push: t <= PUSH }), 200);
  const press = after == null ? -1 : base.leave + after;
  const release = press + hold;
  const ticks = Math.max(base.lands[0], press) + TAIL + 30;
  const inputAt = (t) => ({ ...(t <= PUSH ? { push: true } : {}), ...(press > 0 && t >= press && t < release ? { jump: true } : {}) });
  const want = play(start, inputAt, ticks);
  // The script ends 6 ticks before the leave tick. The keyboard has the rest.
  const lead = base.leave - 6;
  return { kind: "coyote", after, start, lead, script: compress(Array.from({ length: lead }, (_, i) => inputAt(i + 1))), press, release, ticks, leave: base.leave, fall: base.lands[0] - base.leave, want };
}

// The buffer ride. `before` is the ticks from the press to the landing tick
// (null: no press). `hold` is the ticks with the key down.
export function bufferRide(before, hold = 2) {
  const c = curb();
  // The walk, 1.5 m to the side of the curb where the ground has no step.
  const side = [-1, 1].map((sign) => [c.a[0] + c.side[0] * 1.5 * sign, c.a[1] + c.side[1] * 1.5 * sign]);
  const scripted = (t) => ({ ...(t <= PUSH ? { push: true } : {}), ...(t === HOP || t === HOP + 1 ? { jump: true } : {}) });
  let start = null;
  let base = null;
  for (const p of side) {
    const at = startOn(p[0], p[1], c.dir);
    const got = play(at, scripted, 200);
    if (got.jumps.length === 1 && got.jumps[0] === HOP && got.lands.length === 1 && got.other.length === 0 && got.leave < 0) {
      start = at;
      base = got;
      break;
    }
  }
  if (!base) throw new Error("jump-windows: no clear hop lane beside the curb");
  const land = base.lands[0];
  const press = before == null ? -1 : land - before;
  const release = press + hold;
  const ticks = land + TAIL + 40;
  const inputAt = (t) => ({ ...scripted(t), ...(press > 0 && t >= press && t < release ? { jump: true } : {}) });
  const want = play(start, inputAt, ticks);
  const lead = HOP + 3;
  return { kind: "buffer", before, start, lead, script: compress(Array.from({ length: lead }, (_, i) => scripted(i + 1))), press, release, ticks, land, want };
}

// The pure result of `ride` with the key samples the page reported: `press`
// is the first tick with the key down and `release` the first tick with the
// key up again (0: no press).
export function replan(ride, press, release) {
  const scripted = (t) => ({ ...(t <= PUSH ? { push: true } : {}), ...(ride.kind === "buffer" && (t === HOP || t === HOP + 1) ? { jump: true } : {}) });
  return play(ride.start, (t) => ({ ...scripted(t), ...(press > 0 && t >= press && t < release ? { jump: true } : {}) }), ride.ticks);
}
