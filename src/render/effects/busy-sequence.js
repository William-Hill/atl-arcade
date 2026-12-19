// The busy effect sequence (#495): the pure part. No Three.js here.
//
// One sequence of controller states that starts each effect of the layer,
// with some of them together, so each run gives the same particles. The
// stress run of #492 (scripts/fx-stress.mjs, scenario "mixed") is its
// source; this sequence adds a hard carve, so the carve sparks are in it.
//
// One cycle is 120 ticks of 1/60 s at 11 m/s:
// - ticks 0 to 39: a grind (a start burst on tick 0, grind sparks, trails,
//   speed lines);
// - tick 40: a fall off the rail (the skid of a bail), then a wall slide to
//   tick 99 (wall sparks on each tick);
// - tick 60: a landmark claim (a ring and petals);
// - tick 100: in the air; tick 101: a hard landing (dust, a ground ring, an
//   impact frame);
// - ticks 102 to 119: a hard carve to the left (carve sparks);
// - an on-beat move on ticks 5, 35, 65 and 95 (a ring).
//
// replaySequence() plays the sequence through an effects layer
// (effects-view.js), one rendered frame for each tick, and gives the fill of
// each frame. Node uses it (scripts/fx-fill.mjs) and the game page uses it
// (the `__atl.effects.replay` hook), with the same code.

import { claimSpecs } from "../../landmarks/claim-fx.js";

export const BUSY = {
  tick: 1 / 60,
  cycle: 120,
  speed: 11,
  // The yaw rate of the carve (rad/s). At 11 m/s the bank angle is
  // atan(11 × 1.5 / 9.81) = 1.03 rad, over the 0.9 rad of a carve spark.
  carveRate: 1.5,
  // The default length: 2 cycles.
  ticks: 240,
};

// The part of the cycle at tick `t`.
function phase(t, k) {
  const u = ((t % k.cycle) + k.cycle) % k.cycle;
  if (u < 40) return "grind";
  if (u < 100) return "slide";
  if (u === 100) return "air";
  return "carve";
}

// Pure: the sequence of `ticks` ticks. Returns { ticks, states, moves,
// claims }: states[t] is the controller state after tick t, moves[t] the
// scored moves of tick t, claims[t] true for a landmark claim on tick t.
// `anchor` is { tick, position, yaw }: the skater is at that position with
// that yaw on that tick, so a picture of that tick has the real skater in
// the middle of the effects. The default starts at the origin along +x.
export function busySequence({ ticks = BUSY.ticks, anchor = null } = {}, k = BUSY) {
  // The path in its own frame: the yaw and the position of each tick.
  const yaw = new Float64Array(ticks + 1);
  const px = new Float64Array(ticks + 1);
  const pz = new Float64Array(ticks + 1);
  for (let t = 1; t <= ticks; t += 1) {
    yaw[t] = yaw[t - 1] + (phase(t, k) === "carve" && t % k.cycle > 101 ? k.carveRate * k.tick : 0);
    // The travel direction of a yaw is [cos, -sin] (controller.js heading()).
    px[t] = px[t - 1] + Math.cos(yaw[t]) * k.speed * k.tick;
    pz[t] = pz[t - 1] - Math.sin(yaw[t]) * k.speed * k.tick;
  }
  // The turn and the move that put the anchor tick on the anchor.
  const at = anchor ? Math.min(ticks, Math.max(0, anchor.tick ?? 0)) : 0;
  const turn = anchor ? (anchor.yaw ?? 0) - yaw[at] : 0;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const base = anchor?.position ?? [0, 0, 0];
  const states = [];
  const moves = [];
  const claims = [];
  const none = [];
  const beat = [{ onBeat: true }];
  for (let t = 0; t <= ticks; t += 1) {
    const dx = px[t] - px[at];
    const dz = pz[t] - pz[at];
    // A turn of the yaw by `turn` turns the direction [cos, -sin].
    const x = base[0] + dx * cos + dz * sin;
    const z = base[2] - dx * sin + dz * cos;
    const y = yaw[t] + turn;
    const hx = Math.cos(y);
    const hz = -Math.sin(y);
    const u = t % k.cycle;
    const ph = phase(t, k);
    const s = { state: "rolling", tick: t, position: [x, base[1], z], velocity: [hx * k.speed, 0, hz * k.speed], speed: k.speed, yaw: y, airTime: 0, grind: null };
    if (ph === "grind") {
      s.state = "grind";
      s.grind = { id: "rail" };
      s.justSnapped = u === 0;
    } else if (ph === "slide") {
      s.wallSlide = true;
      s.justFell = u === 40;
    } else if (ph === "air") {
      s.state = "air";
      s.airTime = 1.2;
      s.velocity[1] = -9;
    } else s.justLanded = u === 101;
    states.push(s);
    moves.push(u % 30 === 5 ? beat : none);
    claims.push(u === 60 && t > 0);
  }
  return { ticks, states, moves, claims };
}

// Play ticks `from` + 1 to `to` of a sequence through an effects layer, one
// rendered frame for each tick. The layer must be held (hold(true)), so only
// this function moves its time. `camera` (optional) is a Three.js camera: it
// moves with the skater, at the offset that it has from the state of tick
// `cameraTick`, and goes back to its place at the end. `each(t, state)`
// runs after the frame of tick t (measure the fill there).
export function replaySequence(effects, seq, { from = 0, to = seq.ticks, camera = null, cameraTick = to, each = null } = {}, k = BUSY) {
  const home = camera ? [camera.position.x, camera.position.y, camera.position.z] : null;
  const ref = seq.states[Math.min(seq.ticks, Math.max(0, cameraTick))].position;
  const opts = { skater: null, active: true };
  for (let t = from + 1; t <= to; t += 1) {
    const next = seq.states[t];
    effects.replayStep(seq.states[t - 1], next, seq.moves[t], k.tick);
    if (seq.claims[t]) for (const spec of claimSpecs(next.position, effects.accentAt(next.position[0], next.position[2]).color, effects.policy, t)) effects.burst(spec);
    if (camera) {
      camera.position.set(home[0] + next.position[0] - ref[0], home[1] + next.position[1] - ref[1], home[2] + next.position[2] - ref[2]);
      camera.updateMatrixWorld(true);
    }
    opts.skater = next;
    effects.update(0, opts);
    each?.(t, next);
  }
  if (camera) {
    camera.position.set(home[0], home[1], home[2]);
    camera.updateMatrixWorld(true);
  }
}
