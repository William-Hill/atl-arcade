// The crowd line check (#483). Pure: no Three.js here. Nia rides a fixed
// line at a fixed speed, and the crowd and the NPC skaters step as in the
// game (src/main.js). The crowd does not change Nia's motion, so a ride with
// the same line, speed and seed is the same input before and after a change
// to the crowd. The check records each time that the crowd gets in Nia's way.
//
// Events (t is the time in s from the start of the ride):
// - overlap: an NPC circle touches Nia's circle (a soft bump in the game).
// - stop: a crowd NPC near Nia stops at once, because its move was blocked.
// - turn: a crowd NPC near Nia turns around away from a line end (it was stuck).
// - brake: an NPC skater near Nia brakes while it does not turn around.

import { CROWD, createCrowd, stepCrowd } from "./crowd.js";
import { createPath, pathPoint } from "./path.js";
import { createNpcSkaters, skaterObstacles, stepNpcSkaters } from "./skaters.js";
import { FLAT_GROUND } from "../skate/controller.js";

export const LINE_CHECK = {
  speed: 7, // m/s, the cruise of the replays (scripts/zone3/replay.mjs).
  dt: 1 / 60,
  warmup: 3, // s the crowd steps before Nia starts.
  near: 15, // m: a stop, a turn or a brake counts only this close to Nia.
  merge: 0.5, // s: one event of one NPC that starts again within this time goes on.
  skaterRadius: 0.4, // m, the NPC skater circle (skaterObstacles).
};

// The points of a path from arc length `from` to `to` (either order), one
// every `step` m, with both ends.
export function slicePath(path, from, to, step = 1) {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / step));
  const out = [];
  for (let i = 0; i <= n; i += 1) out.push(pathPoint(path, from + ((to - from) * i) / n));
  return out;
}

// Joins polylines end to start. A point that repeats the last point is dropped.
export function joinLines(...lines) {
  const out = [];
  for (const line of lines) {
    for (const p of line) {
      const last = out[out.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) out.push(p);
    }
  }
  return out;
}

// Adds an event, or makes the last event of the same NPC go on.
function addEvent(list, last, key, t, data) {
  const prev = last.get(key);
  if (prev && t - prev.until <= LINE_CHECK.merge + 1e-9) {
    prev.until = t;
    if (data.gap !== undefined) prev.gap = Math.min(prev.gap, data.gap);
    return;
  }
  const e = { t, until: t, ...data };
  last.set(key, e);
  list.push(e);
}


const round = (v, k = 100) => Math.round(v * k) / k;

// One ride. `points` is Nia's line ([x, z] list). Options: `seed` (the crowd
// seed), `speed`, `skaters` (true: add the NPC skaters of the level), `env`
// and `skaterEnv` (the skate env of the NPC skaters). Returns
// { length, duration, overlaps, stops, turns, brakes, closest, skaterPairGap, bumps }.
export function ridePass(level, points, { seed = 1, speed = LINE_CHECK.speed, dt = LINE_CHECK.dt, warmup = LINE_CHECK.warmup, near = LINE_CHECK.near, skaters = false, env = FLAT_GROUND, skaterEnv = { grindables: [] } } = {}) {
  const line = createPath(points);
  let crowd = createCrowd(level, { seed });
  let npcSkaters = skaters ? createNpcSkaters(level, { env, avoid: crowd.npcs }) : null;
  const step = (nia) => {
    const focus = nia ? [nia[0], nia[2]] : null;
    crowd = stepCrowd(crowd, dt, nia, npcSkaters ? skaterObstacles(npcSkaters) : [], { focus });
    if (npcSkaters) npcSkaters = stepNpcSkaters(npcSkaters, dt, env, skaterEnv, { player: nia, crowd: crowd.npcs, focus });
  };
  for (let t = 0; t < warmup; t += dt) step(null);

  const overlaps = [];
  const stops = [];
  const turns = [];
  const brakes = [];
  const open = { overlap: new Map(), stop: new Map(), turn: new Map(), brake: new Map() };
  const bumps0 = crowd.bumps;
  let closest = Infinity;
  let skaterPairGap = Infinity;
  const ticks = Math.ceil(line.length / speed / dt);
  for (let k = 0; k <= ticks; k += 1) {
    const t = k * dt;
    const s = Math.min(line.length, speed * t);
    const [x, z] = pathPoint(line, s);
    const before = crowd.npcs;
    step([x, 0, z]);
    crowd.npcs.forEach((n, i) => {
      const d = Math.hypot(n.x - x, n.z - z);
      const gap = d - n.radius - CROWD.niaRadius;
      closest = Math.min(closest, gap);
      const key = `crowd:${n.id}`;
      // A bump on this step (the crowd pushes the NPC aside, so the gap
      // after the step can be positive) is an overlap too.
      if (gap < 0 || n.bump === CROWD.bumpTime) {
        addEvent(overlaps, open.overlap, key, round(t), { id: key, type: n.type, s: round(s, 10), gap: round(Math.min(gap, 0)) });
      }
      if (d > near) return;
      const b = before[i];
      if (b.speed > 0.5 && n.speed === 0) {
        addEvent(stops, open.stop, key, round(t), { id: key, type: n.type, s: round(s, 10), from: round(b.speed) });
      }
      const lineLength = crowd.lines[n.line].path.length;
      if (b.dir !== n.dir && n.s > 1.5 && n.s < lineLength - 1.5) {
        addEvent(turns, open.turn, key, round(t), { id: key, type: n.type, s: round(s, 10) });
      }
    });
    const pilots = npcSkaters?.npcs ?? [];
    for (const [i, n] of pilots.entries()) {
      const [sx, , sz] = n.skater.position;
      for (let j = 0; j < i; j += 1) {
        const [px, , pz] = pilots[j].skater.position;
        skaterPairGap = Math.min(skaterPairGap, Math.hypot(px - sx, pz - sz) - 2 * LINE_CHECK.skaterRadius);
      }
      const d = Math.hypot(sx - x, sz - z);
      const gap = d - LINE_CHECK.skaterRadius - CROWD.niaRadius;
      closest = Math.min(closest, gap);
      const key = `skater:${n.id}`;
      if (gap < 0) {
        addEvent(overlaps, open.overlap, key, round(t), { id: key, type: "npcSkater", s: round(s, 10), gap: round(gap) });
      }
      if (d <= near && n.input?.brake && !n.turning) {
        addEvent(brakes, open.brake, key, round(t), { id: key, type: "npcSkater", s: round(s, 10) });
      }
    }
  }
  return { length: round(line.length, 10), duration: round(ticks * dt), overlaps, stops, turns, brakes, closest: round(closest), skaterPairGap, bumps: crowd.bumps - bumps0 };
}
