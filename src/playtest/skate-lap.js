// The scripted lap of a block with skate objects (#14, M1-04). Pure.
//
// planSkateLap() makes a guide line from the block start through the grind
// edges of the skate objects, in the order of their place along the trail,
// to the block end. A closed loop planner rides the guide line with the pure
// skater (it reads the skater state each tick), and the result is a plain
// input script. The page replays the script tick for tick.
//
// The planner reads the positions of the objects from the level
// (`level.skateObjects`). It has no position of its own, so a new placement
// gives a new lap with no edit here.

import { GRIND } from "../sim/skate/constants.js";
import { yawFromHeading } from "../sim/skate/controller.js";
import { createSkater, stepSkater } from "../sim/skate/skater.js";
import { blockLine, groundKinds, stationOf } from "../level/skate-placement.js";
import { pointAt, projectOnLine } from "./trail-script.js";

export const LAP = {
  cruise: 6, // m/s, the planner pushes under this speed
  straight: 4, // m of straight guide line before a grind edge
  after: 3, // m of straight guide line after a grind edge
  afterMax: 15, // m, the longest straight guide line after a grind edge, when a prop is in the way back to the trail
  reach: 1.2, // m of trail for each m of side move between two guide points
  lookAhead: 3, // m, the pursuit distance on the guide line
  gain: 3, // steer per rad of heading error
  press: 1.5, // m before a grind edge where the planner holds GRIND
  parallel: 0.8, // |cos| between an edge and the trail for an edge of the lap
  finish: 10, // m before the block end where the lap ends
  tail: 90, // ticks of brake after the finish
  body: 0.5, // m of clear ground at each side of a guide segment
  rise: 0.2, // m, the largest ground step on a guide segment
};

// The steer that holds the balance on a rail.
const BALANCE = GRIND.balanceDrift / GRIND.balanceCorrect;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The grind edge of each object for the lap: the edge along the trail that
// is nearest to the trail, in the travel direction. Returns
// [{ object, id, a, b, sa, sb, d }] in the order of the stations.
export function lapEdges(block, grindables) {
  const byObject = new Map();
  for (const g of grindables) {
    if (!g.id.includes(":object:")) continue;
    let a = g.points[0];
    let b = g.points[g.points.length - 1];
    const st = stationOf(block, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2);
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const along = ((b[0] - a[0]) * st.tangent[0] + (b[2] - a[2]) * st.tangent[1]) / len;
    if (Math.abs(along) < LAP.parallel) continue;
    if (along < 0) [a, b] = [b, a];
    const edge = { object: g.feature, source: g.source, id: g.id, a: [a[0], a[2]], b: [b[0], b[2]], sa: stationOf(block, a[0], a[2]).s, sb: stationOf(block, b[0], b[2]).s, d: st.d, side: st.side };
    const best = byObject.get(g.feature);
    if (!best || edge.d < best.d) byObject.set(g.feature, edge);
  }
  return [...byObject.values()].sort((u, v) => u.sa - v.sa);
}

// True when the skater can roll from a to b: no prop, no building, no
// street, and no high step on the segment or `body` m at each side of it.
export function clearSegment(env, kindOf, a, b, k = LAP) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1e-6) return true;
  const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  for (const side of [-k.body, 0, k.body]) {
    let last = null;
    for (let d = 0; d <= len; d += 0.25) {
      const g = env.sampleGround(a[0] + ((b[0] - a[0]) * d) / len + n[0] * side, a[1] + ((b[1] - a[1]) * d) / len + n[1] * side);
      if (!["open", "trail", "path", "sidewalk"].includes(kindOf(g?.id))) return false;
      if (last !== null && Math.abs(g.height - last) > k.rise) return false;
      last = g.height;
    }
  }
  return true;
}

// The guide line of the lap and the edges on it. An edge is on the lap when
// the skater can get to its straight from the guide point before it: the
// trail distance between the two is `reach` times the side move or more,
// the segment between the two is clear, and a clear segment goes from its
// end back to the trail center before the finish. When the direct segment
// is not clear, the guide goes back to the trail center, along the trail,
// and out to the straight (#518).
export function lapGuide(block, edges, { env, kindOf }, k = LAP) {
  const signed = (p) => {
    const st = stationOf(block, p[0], p[1]);
    return { s: st.s, d: st.side === "right" ? st.d : -st.d };
  };
  const finish = block.length - k.finish;
  const origin = pointAt(block.line, 0);
  // The point on the trail center where the skater comes back from `p`.
  // `wide`: the line is also clear 2 and 3 times `body` m at each side. The
  // skater cuts the corner at the start of the line.
  const direct = (p, wide = false) => {
    const at = signed(p);
    for (let back = at.s + k.reach * Math.abs(at.d); back <= finish; back += 1) {
      const on = pointAt(block.line, back);
      if ((wide ? [1, 2, 3] : [1]).every((n) => clearSegment(env, kindOf, p, on, { ...k, body: k.body * n }))) return on;
    }
    return null;
  };
  // The way back to the trail from the end of an edge: from the point
  // `after` m past the end, or from a point farther on the same straight
  // line (to `afterMax` m) when a prop is between that point and the trail
  // (#518). Returns { leave, back } or null.
  const backFrom = (end, u) => {
    for (let after = k.after; after <= k.afterMax + 1e-9; after += 1) {
      const leave = [end[0] + u[0] * after, end[1] + u[1] * after];
      // The first `after` m are on the lane of the object.
      if (after > k.after && !clearSegment(env, kindOf, [end[0] + u[0] * k.after, end[1] + u[1] * k.after], leave, k)) return null;
      const back = direct(leave, after > k.after);
      if (back) return { leave, back };
    }
    return null;
  };
  // Each stop is an edge with its straight (join, a, b, leave).
  const stops = [];
  for (const e of edges) {
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
    const u = [(e.b[0] - e.a[0]) / len, (e.b[1] - e.a[1]) / len];
    const join = [e.a[0] - u[0] * k.straight, e.a[1] - u[1] * k.straight];
    const last = stops[stops.length - 1];
    const from = last ? last.leave : origin;
    const at = signed(from);
    const j = signed(join);
    // The direct line from the guide point before, or the line by the
    // trail (#518): back to the trail center after the edge before, along
    // the trail, then out to the straight of this edge.
    let via = null;
    if (j.s - at.s < k.reach * Math.abs(j.d - at.d) || !clearSegment(env, kindOf, from, join, k)) {
      if (!last) continue;
      const entry = j.s - k.reach * Math.abs(j.d);
      if (entry < signed(last.back).s) continue;
      via = [last.back, pointAt(block.line, entry)];
      if (!clearSegment(env, kindOf, via[1], join, k)) continue;
    }
    const out = backFrom(e.b, u);
    if (!out) continue;
    stops.push({ edge: e, join, ...out, via });
  }
  const guide = [origin];
  const marks = [];
  for (const stop of stops) {
    if (stop.via) guide.push(...stop.via);
    guide.push(stop.join, stop.edge.a);
    marks.push({ ...stop.edge, from: guide.length - 1 });
    guide.push(stop.edge.b, stop.leave);
  }
  if (stops.length) guide.push(stops[stops.length - 1].back);
  guide.push(pointAt(block.line, finish));
  // The arc length of the guide line at the start and the end of each edge.
  const acc = [0];
  for (let i = 1; i < guide.length; i += 1) acc.push(acc[i - 1] + Math.hypot(guide[i][0] - guide[i - 1][0], guide[i][1] - guide[i - 1][1]));
  return { guide, total: acc[acc.length - 1], edges: marks.map((m) => ({ ...m, g0: acc[m.from], g1: acc[m.from + 1] })) };
}

// Plans the lap. `level` has `skateObjects`, `env` is its level env, and
// `skaterEnv` is the skater env (the grindables and the skate constants).
// Returns { script, start, guide, edges, frames }.
export function planSkateLap({ level, env, skaterEnv, block: blockDef, maxFrames = 3600, dt = 1 / 60, k = LAP }) {
  const block = { ...blockDef, ...blockLine(level, blockDef) };
  const { guide, total, edges } = lapGuide(block, lapEdges(block, skaterEnv.grindables), { env, kindOf: groundKinds(level) }, k);
  const [x0, z0] = guide[0];
  const ahead = pointAt(block.line, 1);
  const start = { position: [x0, env.sampleGround(x0, z0).height, z0], yaw: yawFromHeading(ahead[0] - x0, ahead[1] - z0) };
  let s = createSkater(level, start);
  let progress = 0;
  let tail = k.tail;
  const inputs = [];
  for (let t = 0; t < maxFrames && tail > 0; t += 1) {
    let input;
    if (s.state === "grind") {
      input = { grind: true, steer: BALANCE };
      const on = edges.find((e) => e.id === s.grind.id);
      if (on) progress = Math.max(progress, on.g0);
    } else {
      // The place on the guide line: at or after the last place, so a turn
      // of the line does not send the skater back.
      const here = projectOnLine(guide, s.position[0], s.position[2]).s;
      if (here > progress && here < progress + 6) progress = here;
      const target = pointAt(guide, Math.min(total, progress + k.lookAhead));
      const err = wrap(yawFromHeading(target[0] - s.position[0], target[1] - s.position[2]) - s.yaw);
      const steer = Math.round(Math.max(-1, Math.min(1, err * k.gain)) * 100) / 100;
      const edge = edges.find((e) => progress >= e.g0 - k.press && progress < e.g1);
      const done = progress >= total - 0.5;
      input = done ? { brake: true } : { ...(steer ? { steer } : {}), ...(Math.abs(s.speed) < k.cruise ? { push: true } : {}), ...(edge ? { grind: true } : {}) };
      if (done) tail -= 1;
    }
    s = stepSkater(s, input, dt, env, skaterEnv);
    inputs.push(input);
  }
  const script = [];
  for (const input of inputs) {
    const key = JSON.stringify(input);
    if (script.length && JSON.stringify(script[script.length - 1].input) === key) script[script.length - 1].frames += 1;
    else script.push({ frames: 1, input });
  }
  return { script, start, guide, edges, frames: inputs.length };
}

// Replays a script in the pure simulation from `start`. Returns the end
// state, the grinds ({ id, object, source, tick, meters, reason }), and the
// counts of the falls, the bonks, and the respawns.
export function simulateLap({ level, env, skaterEnv, script, start, dt = 1 / 60 }) {
  let s = createSkater(level, start);
  const grinds = [];
  let tick = 0;
  let open = null;
  let top = 0;
  for (const entry of script) {
    for (let i = 0; i < entry.frames; i += 1) {
      s = stepSkater(s, entry.input ?? {}, dt, env, skaterEnv);
      tick += 1;
      top = Math.max(top, Math.abs(s.speed));
      if (s.justSnapped) {
        const g = skaterEnv.grindables.find((x) => x.id === s.grind.id);
        open = { id: g.id, object: g.feature ?? null, source: g.source ?? null, tick };
      }
      if (open && s.state !== "grind") {
        grinds.push({ ...open, meters: s.endedGrind?.distance ?? 0, reason: s.exitReason ?? (s.justFell ? "fall" : null) });
        open = null;
      }
    }
  }
  return { end: s, grinds, ticks: tick, topSpeed: top, falls: s.stats.falls, bonks: s.stats.bonks ?? 0, respawns: s.stats.respawns };
}
