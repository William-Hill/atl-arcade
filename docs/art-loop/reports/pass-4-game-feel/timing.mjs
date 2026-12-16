// Run from the worktree root with Node 24. All times are 60 Hz simulation ticks.
import { createHash } from "node:crypto";
import { cameraRide } from "../../../../e2e/ponce-camera-rides.js";
import { world } from "../../../../e2e/skate-objects-ride.js";
import { judge } from "../../../../src/audio/beat-math.js";
import { bodyFor, skateFor } from "../../../../src/sim/skate/body.js";
import { createRun, stepRun } from "../../../../src/sim/skate/run.js";

const { level, env, skaterEnv } = world();
const { start, script } = cameraRide("approach");
const line = script.flatMap(({ frames, input }) => Array(frames).fill(input));
const beat = { bpm: 100, judge: t => judge(t, 100) };
const result = {};
for (const skater of ["nia", "marcus"]) {
  const body = { ...skaterEnv, tricks: true, skater, skate: skateFor(bodyFor(skater)) };
  const hash = createHash("sha256");
  function ride(count, input, flat = false) {
    let run = createRun(flat ? null : level, flat ? {} : start);
    const rows = [];
    for (let t = 1; t <= count; t++) {
      run = stepRun(run, input(t), 1 / 60, flat ? undefined : env, flat ? { ...body, grindables: [] } : body, beat);
      const s = run.skater;
      hash.update(JSON.stringify([s.position, s.velocity, s.state, s.speed, run.moves, run.banked, run.combo.score]));
      rows.push(run);
    }
    return rows;
  }
  // Flat controls isolate acceleration, steering and brake distance from slopes.
  const flat = ride(210, t => ({ push: t <= 90, steer: t > 90 && t <= 120 ? 0.7 : 0, brake: t > 120 }), true);
  const speed = i => flat[i - 1].skater.speed;
  const stop = flat.find(r => r.tick > 120 && r.skater.speed === 0);
  const movement = {
    speedAt1s: speed(60), speedAt1_5s: speed(90), first6: flat.find(r => r.skater.speed >= 6).tick,
    carveRadians: flat[119].skater.yaw - flat[89].skater.yaw, brakeFrom: speed(120), brakeTicks: stop.tick - 120,
    brakeMeters: Math.hypot(...stop.skater.position.map((p, i) => p - flat[119].skater.position[i])),
  };
  // Delay GRIND to avoid the approach planner's manual. Jump from the rail.
  function link(tap, ticks = 345) {
    return ride(ticks, t => t < 165 ? { ...line[t - 1], grind: t >= 148 } : { jump: t === 165, ...tap(t) });
  }
  const route = link(t => ({ style1: t === 214 }));
  const landing = route.find(r => r.skater.justLanded).tick;
  const scored = {
    snap: route.find(r => r.skater.justSnapped).tick, landing,
    moves: route.flatMap(r => r.moves), bank: route.find(r => r.banked).tick,
    score: route.at(-1).combo.score, stats: route.at(-1).skater.stats,
  };
  const recovery = [false, true].map(hold => {
    const trace = link(t => ({ style1: t >= 178 && t <= (hold ? landing : landing - 1), push: t > landing }), landing + 60);
    const s = trace[landing - 1].skater;
    return { result: s.landing.result, speed: s.speed, backTo6: trace.find(r => r.tick > landing && r.skater.speed >= 6)?.tick - landing,
      air: trace[landing - 1].moves[0] };
  });
  const taps = [];
  for (const button of ["style1", "style2"]) {
    for (const flick of [false, true]) {
      for (let offset = -12; offset <= 6; offset++) {
        const trace = link(t => t === landing + offset ? { [button]: true, flick: flick ? { [button]: "l" } : null } : {}, landing + 16);
        const s = trace[landing - 1].skater;
        const dance = trace.find(r => r.skater.style);
        const outcome = dance ? "dance" : s.landing.grab ? "grab" : s.landing.voided ? "void" :
          trace.some(r => r.skater.trickPend?.ctx === "air") ? "pending at contact" : "air refusal";
        taps.push({ button, flick, offset, outcome, danceAfter: dance && dance.tick - landing - offset });
      }
    }
  }
  result[skater] = { movement, scored, recovery, taps, digest: hash.digest("hex") };
}
console.log(JSON.stringify(result, (key, v) => typeof v === "number" ? +v.toFixed(5) : v, 2));
