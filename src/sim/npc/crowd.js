// NPCs on the BeltLine: roller skaters, joggers, cyclists, dog walkers,
// families, and walkers. Pure and seeded: the same level and seed give the
// same crowd, step for step. No Three.js here.
//
// Each NPC rides a center line from the level (the trail or a sidewalk) at
// an arc length `s` and a side offset. A positive offset is on the right of
// the +s direction. NPCs keep right, pass slower NPCs in the middle, and
// give way to Nia: they read her motion and clear her line before she
// arrives (src/sim/npc/give-way.js, #483). A move that would overlap another
// NPC does not happen,
// so NPCs never overlap. Nia bumps them softly: they step aside and wobble,
// and they never fall. The crowd does not change Nia's motion.

import { chainStrips, projectOnLine } from "../../playtest/trail-script.js";
import { createPath, pathOffsetPoint, pathPoint, pathTangent, samplePathPose } from "./path.js";
import { farStride, stepsOnTick, viewerDistance } from "../far-step.js";
import { GIVE_WAY, giveWay, niaMotion } from "./give-way.js";
import { BRIDGE_HEADROOM } from "../../level/geo/geo-ground.js";
import { seededRandom } from "../seed.js";

// radius: the circle that must not overlap (m). speed: the cruise speed
// (m/s). lane: the keep-right offset from the center line (m).
export const NPC_TYPES = {
  skater: { radius: 0.4, speed: 4.5 },
  jogger: { radius: 0.4, speed: 3.0 },
  cyclist: { radius: 0.6, speed: 5.5 },
  dogWalker: { radius: 0.6, speed: 1.4 },
  family: { radius: 0.8, speed: 1.1 },
  walker: { radius: 0.35, speed: 1.3 },
};

export const CROWD = {
  // Nia's contact radius (m), the same as the skater capsule.
  niaRadius: 0.35,
  // NPCs give way when Nia is closer than this (m) and her line comes near
  // them. A fast Nia is seen earlier: GIVE_WAY in src/sim/npc/give-way.js.
  giveWayDistance: GIVE_WAY.reach,
  // NPCs look this far ahead for a slower NPC (m).
  lookAhead: 12,
  // An NPC does not step toward an NPC beside it or a faster NPC that comes
  // by: from this far behind (m), and this much wider (m) than the contact
  // distance.
  passBehind: 4,
  passSide: 1,
  accel: 2.5,
  lateralSpeed: 1.2,
  // The bump wobble time (s). The lean in the render stays under maxLean.
  bumpTime: 0.8,
  maxLean: 0.25,
  // An NPC that cannot move for this long turns around (s).
  stuckTime: 2,
  // Far-step (#189): an NPC this far (m) from the camera and Nia steps
  // every `stride` ticks (src/sim/far-step.js). The first band is far past
  // giveWayDistance and lookAhead.
  far: [
    [80, 2],
    [160, 4],
  ],
};

// The default crowd for a geodata level. Trail NPCs: half near the spawn,
// so the player sees them, half along the full trail.
export const DEFAULT_MIX = {
  trail: { skater: 7, jogger: 6, cyclist: 5, dogWalker: 5, family: 5 },
  sidewalk: { lines: 4, perLine: 3, types: ["walker", "jogger"] },
};

// The walk lines (sidewalks and paths): the widest lane room (m) and the
// keep-right lane (m) on the narrowest walk.
export const WALK = { maxWidth: 3.5, minLane: 0.45 };

// The seeded generator lives in src/sim/seed.js (#485).
export { seededRandom };

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

const pointKey = (p) => `${p[0]},${p[1]}`;

// The paved width of a chain of strips (src/playtest/trail-script.js
// chainStrips): the narrowest strip of the kind that forms a part of the
// chain, that is, all its points are a run of the chain points (in either
// order). A strip that only touches the chain at two of its points is not a
// part of it. A chain with no such strip gets `fallback`.
export function chainWidth(strips, kind, points, fallback) {
  const keys = points.map(pointKey);
  const at = new Map();
  keys.forEach((key, i) => at.set(key, [...(at.get(key) ?? []), i]));
  const runAt = (sk, i, step) => sk.every((key, j) => keys[i + j * step] === key);
  let width = Infinity;
  for (const s of strips) {
    if (s.kind !== kind || !s.points.length) continue;
    const sk = s.points.map(pointKey);
    if ((at.get(sk[0]) ?? []).some((i) => runAt(sk, i, 1) || runAt(sk, i, -1))) width = Math.min(width, s.width);
  }
  return Number.isFinite(width) ? width : fallback;
}

// The lines NPCs use: the longest trail chain, and the sidewalk and park
// path chains nearest to the spawn (longer than 80 m). Each walk line gets
// the width of its own strips (#483), so a 3 m connector has room for Nia
// and a walker side by side.
export function crowdLines(level, { sidewalkLines = DEFAULT_MIX.sidewalk.lines, near = 200 } = {}) {
  const lines = [];
  const trailWidth = level.strips.find((s) => s.kind === "trail")?.width ?? 4.3;
  const [trail] = chainStrips(level.strips, "trail");
  if (trail) lines.push({ kind: "trail", path: createPath(trail), halfWidth: trailWidth / 2, lane: 1.1, passLane: 0, height: level.surfaces?.trail ?? 0 });
  const [sx, , sz] = level.spawn.position;
  const walks = [];
  for (const kind of ["sidewalk", "path"]) {
    // The narrowest strip of the kind is the width of a chain with no strip of its own.
    const narrowest = Math.min(...level.strips.filter((s) => s.kind === kind).map((s) => s.width), 2);
    for (const points of chainStrips(level.strips, kind)) {
      const path = createPath(points);
      const d = projectOnLine(points, sx, sz).d;
      if (path.length > 80 && d < near) walks.push({ kind, path, d, width: Math.min(chainWidth(level.strips, kind, points, narrowest), WALK.maxWidth) });
    }
  }
  walks.sort((a, b) => a.d - b.d);
  for (const l of walks.slice(0, sidewalkLines)) {
    // Keep right at a quarter of the width: the other half is free for Nia.
    const lane = Math.max(WALK.minLane, l.width / 4);
    lines.push({ kind: l.kind, path: l.path, halfWidth: l.width / 2, lane, passLane: lane, height: level.surfaces?.[l.kind] ?? 0 });
  }
  return lines;
}

// The ground height along a crowd line, one sample every `step` m (#483).
// `ground` is the level ground sampler (createLevelEnv().sampleGround:
// (x, z, probe) => { height, id }). The sampler gives the highest surface
// at (x, z), but it leaves out a bridge deck more than BRIDGE_HEADROOM over
// `probe`. So each look under a surface probes `drop` m under it, more than
// the headroom.
// - The first sample takes the top surface that is a strip of `ids` (a
//   trail under a road bridge stays on the trail).
// - Each next sample probes 1 m over the last height, so the line follows
//   its own surface onto a deck and off it. A surface that is not a strip of
//   `ids` (a deck over the line) does not set the height when a strip of
//   `ids` is under it, at most `drop` m under the last height.
// Returns { step, heights }.
export function lineHeights(path, ground, ids, fallback = 0, step = 2, drop = BRIDGE_HEADROOM + 0.5) {
  const n = Math.max(1, Math.ceil(path.length / step));
  const heights = [];
  let y = null;
  for (let i = 0; i <= n; i += 1) {
    const [x, z] = pathPoint(path, (path.length * i) / n);
    let g = y === null ? ground(x, z) : ground(x, z, y + 1);
    if (g && !ids.has(g.id)) {
      // Look under it for the surface of the line.
      let h = g;
      for (let k = 0; k < 8 && h && !ids.has(h.id); k += 1) {
        const next = ground(x, z, h.height - drop);
        h = next && next.height < h.height ? next : null;
      }
      if (h && ids.has(h.id) && (y === null || h.height > y - drop)) g = h;
    }
    y = g ? g.height : (y ?? fallback);
    heights.push(y);
  }
  return { step: path.length / n, heights };
}

// The height of a line at arc length s: its profile, or its flat surface
// height when it has no profile.
function heightAt(line, s) {
  const h = line.heights;
  if (!h) return line.height;
  const f = clamp(s / h.step, 0, h.heights.length - 1);
  const i = Math.min(Math.floor(f), h.heights.length - 2);
  if (i < 0) return h.heights[0];
  return h.heights[i] + (h.heights[i + 1] - h.heights[i]) * (f - i);
}

function place(npc, lines) {
  const line = lines[npc.line];
  const [x, z] = pathOffsetPoint(line.path, npc.s, npc.offset);
  const [tx, tz] = pathTangent(line.path, npc.s);
  const y = footHeight(line, npc.s, x, z);
  return { ...npc, x, z, y, fx: tx * npc.dir, fz: tz * npc.dir };
}

function footHeight(line, s, x, z) {
  // The profile picks the correct level at a bridge. Sample at the feet
  // as well: the verge can be considerably steeper than the centre line.
  const profile = heightAt(line, s);
  const ground = line.ground?.(x, z, profile + 0.1);
  return ground && line.ids.has(ground.id) ? ground.height : profile;
}

// True when a step from (fx, fz) to (x, z) goes deeper into one of the
// `others` (the skaters): a crowd NPC does not walk into a skater who waits.
// A step that moves away from an overlap is allowed, so an NPC that a
// skater rolled into is never stuck.
function intoOthers(others, fx, fz, x, z, r) {
  for (const o of others) {
    const rr = r + o.radius;
    const d2 = (o.x - x) ** 2 + (o.z - z) ** 2;
    if (d2 < rr * rr && d2 < (o.x - fx) ** 2 + (o.z - fz) ** 2) return true;
  }
  return false;
}

function overlapsAny(list, i, x, z, r) {
  for (let j = 0; j < list.length; j += 1) {
    if (j === i) continue;
    const o = list[j];
    const rr = r + o.radius;
    const dx = o.x - x;
    const dz = o.z - z;
    if (dx * dx + dz * dz < rr * rr) return true;
  }
  return false;
}

// Spawns a seeded crowd. Returns { lines, npcs, tick, bumps }.
// `ground` is the level ground sampler (see lineHeights). With it, the NPCs
// stand on the ground of their line; without it, at the flat surface height
// of the line (the tests).
export function createCrowd(level, { seed = 1, mix = DEFAULT_MIX, ground = null, freedomYield = false } = {}) {
  const rand = seededRandom(seed);
  const lines = crowdLines(level, { sidewalkLines: mix.sidewalk?.lines ?? 0 });
  if (freedomYield) {
    // The skatepark east entry joins a narrower path beside the Freedom connector.
    const entry = level.strips.find(s => s.id === "zone3:skatepark:east-entry");
    if (entry) for (const line of lines) {
      if (line.kind === "path" && chainWidth([entry], line.kind, line.path.points, 0)) {
        line.corner = projectOnLine(line.path.points, ...entry.points.at(-1)).s;
      }
    }
  }
  if (ground) {
    for (const line of lines) {
      const ids = new Set(level.strips.filter((st) => st.kind === line.kind).map((st) => st.id));
      line.ids = ids;
      line.ground = ground;
      line.heights = lineHeights(line.path, ground, ids, line.height);
    }
  }
  const npcs = [];
  const add = (type, lineIndex, sFor) => {
    const line = lines[lineIndex];
    const t = NPC_TYPES[type];
    for (let tries = 0; tries < 60; tries += 1) {
      const dir = rand() < 0.5 ? 1 : -1;
      const s = clamp(sFor(), 2, line.path.length - 2);
      const npc = place(
        {
          id: npcs.length,
          type,
          line: lineIndex,
          s,
          dir,
          offset: dir * line.lane,
          radius: t.radius,
          cruise: t.speed * (0.85 + 0.3 * rand()),
          speed: 0,
          vx: 0,
          vz: 0,
          bump: 0,
          stuck: 0,
          yieldSide: 0,
          phase: rand() * Math.PI * 2,
        },
        lines,
      );
      npc.speed = npc.cruise;
      if (!overlapsAny(npcs, -1, npc.x, npc.z, npc.radius + 0.5)) {
        npcs.push(npc);
        return;
      }
    }
  };

  const trailIndex = lines.findIndex((l) => l.kind === "trail");
  if (trailIndex >= 0 && mix.trail) {
    const line = lines[trailIndex];
    const spawnS = projectOnLine(line.path.points, level.spawn.position[0], level.spawn.position[2]).s;
    let k = 0;
    for (const [type, count] of Object.entries(mix.trail)) {
      for (let i = 0; i < count; i += 1) {
        // Every second NPC goes within 200 m of the spawn.
        const nearSpawn = k % 2 === 0;
        k += 1;
        add(type, trailIndex, () => (nearSpawn ? spawnS + (rand() * 2 - 1) * 200 : rand() * line.path.length));
      }
    }
  }
  if (mix.sidewalk) {
    lines.forEach((line, li) => {
      if (line.kind === "trail") return;
      for (let i = 0; i < mix.sidewalk.perLine; i += 1) {
        const type = mix.sidewalk.types[Math.floor(rand() * mix.sidewalk.types.length)];
        add(type, li, () => rand() * line.path.length);
      }
    });
  }
  return { lines, npcs, tick: 0, bumps: 0 };
}

// Steps the crowd by dt. `nia` is Nia's position [x, y, z] (or null). The
// crowd keeps her position of the last step (crowd.nia), so it reads her
// motion with no change to the callers.
// The NPCs move in order and each move checks the NPCs that moved before
// it, so no two NPCs overlap after a step. `others` is an optional list of
// { x, z, radius, vx, vz }: the NPC skaters (#134). The crowd sees them in
// the look-ahead, so it slows down behind them and passes them. They are
// not in the overlap test, so a skater never freezes the crowd. `focus` is
// the camera [x, z]: with it, an NPC far from the camera and Nia steps less
// often (CROWD.far); without it (the tests), every NPC steps on every tick.
// `probe` is an optional createPhaseCost() of src/sim/phase-cost.js (#496):
// it gets the time of each phase of the step. It does not change the step.
// `far` is the list of far-step bands; an empty list turns the far-step off
// (the tests and the bench compare the two).
export function stepCrowd(crowd, dt, nia = null, others = [], { focus = null, probe = null, far = CROWD.far, reusePath = false } = {}) {
  const pose = reusePath ? [0, 0, 0, 0] : null;
  probe?.begin();
  const { lines } = crowd;
  const full = dt;
  const viewers = focus ? [focus] : [];
  if (focus && nia) viewers.push([nia[0], nia[2]]);
  const list = reusePath ? crowd.npcs.slice() : crowd.npcs.map((n) => ({ ...n }));
  const seen = others.length ? list.concat(others) : list;
  let bumps = crowd.bumps;
  const nx = nia ? nia[0] : 0;
  const nz = nia ? nia[2] : 0;
  const motion = niaMotion(crowd.nia ?? null, nia, full);

  for (let i = 0; i < list.length; i += 1) {
    let n = list[i];
    const stride = viewers.length ? farStride(viewerDistance(n.x, n.z, viewers), far) : 1;
    if (!stepsOnTick(crowd.tick, n.id, stride)) continue;
    // Share only unmodified far actors. Keep the ordered neighbor view
    // current even when it includes the separate skater obstacles.
    if (reusePath) {
      n = { ...n };
      list[i] = n;
      if (seen !== list) seen[i] = n;
    }
    probe?.mark("other");
    dt = full * stride;
    const line = lines[n.line];
    const maxOff = line.halfWidth - n.radius;
    const rx = -n.fz;
    const rz = n.fx;
    let want = n.cruise;
    let target = n.dir * line.lane;

    // Slower NPCs ahead, and NPCs that come the other way in this lane.
    let blocked = false;
    let oncoming = false;
    // The sides (line frame) where a faster NPC comes by from behind.
    let passedLeft = false;
    let passedRight = false;
    for (let j = 0; j < seen.length; j += 1) {
      if (j === i) continue;
      const o = seen[j];
      const dx = o.x - n.x;
      const dz = o.z - n.z;
      const along = dx * n.fx + dz * n.fz;
      const side = dx * rx + dz * rz;
      const clear = n.radius + o.radius + 0.3;
      // An NPC beside this one, or a faster NPC that comes by from behind,
      // near this NPC's side: this NPC does not step toward it.
      const beside = along < n.radius + o.radius && along > -CROWD.passBehind && Math.abs(side) < clear + CROWD.passSide;
      if (beside && (along > 0 || o.vx * n.fx + o.vz * n.fz > n.speed + 0.3)) {
        if (n.dir * side > 0) passedRight = true;
        else passedLeft = true;
      }
      if (along <= 0) continue;
      if (along > CROWD.lookAhead) continue;
      if (Math.abs(side) >= clear) continue;
      const gap = along - n.radius - o.radius;
      const otherAlong = o.vx * n.fx + o.vz * n.fz;
      if (otherAlong < 0) oncoming = true;
      want = Math.min(want, Math.max(0, Math.max(0, otherAlong) + (gap - 1.5) * 0.8));
      if (otherAlong < n.cruise * 0.85) blocked = true;
    }
    probe?.mark("proximity");
    // Pass in the middle lane, but not when an NPC comes the other way.
    if (blocked && !oncoming) target = n.dir * line.passLane;
    if (oncoming) target = n.dir * maxOff;
    // Do not step toward an NPC beside, or a faster NPC that comes by.
    if ((target > n.offset && passedRight) || (target < n.offset && passedLeft)) target = n.offset;

    // Give way to Nia: when her line comes near, step to the side away from
    // it and slow down. This comes after the pass, so an NPC does not pass
    // into her line.
    const plan = giveWay(n, motion, {
      maxOff,
      niaRadius: CROWD.niaRadius,
      lateralSpeed: CROWD.lateralSpeed,
      path: line.path,
      corner: line.corner,
      passedLeft,
      passedRight,
    });
    n.yieldSide = plan ? plan.side : 0;
    if (plan) {
      target = plan.target;
      want = Math.min(want, plan.want);
    }
    target = clamp(target, -maxOff, maxOff);
    probe?.mark("decide");

    const accel = CROWD.accel * dt;
    n.speed = clamp(want, n.speed - accel, n.speed + accel);
    const step = (plan?.turning ? 1.5 : CROWD.lateralSpeed) * dt;
    const latStep = clamp(target - n.offset, -step, step);
    let s = n.s + n.dir * n.speed * dt;
    let dir = n.dir;
    if (s > line.path.length - 1 || s < 1) {
      s = clamp(s, 1, line.path.length - 1);
      dir = -dir;
    }

    // Try the full move, then the side step only, then the forward step only.
    const ox = n.x;
    const oz = n.z;
    let moved = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const ts = attempt === 1 ? n.s : s;
      const toff = attempt === 2 ? n.offset : n.offset + latStep;
      const c = pose ? null : place({ ...n, s: ts, offset: toff, dir }, lines);
      if (pose) samplePathPose(line.path, ts, toff, pose);
      const x = pose ? pose[0] : c.x;
      const z = pose ? pose[1] : c.z;
      const y = pose ? footHeight(line, ts, x, z) : c.y;
      probe?.mark("move");
      const free = !overlapsAny(list, i, x, z, n.radius) && !intoOthers(others, n.x, n.z, x, z, n.radius);
      probe?.mark("proximity");
      if (free) {
        if (pose) {
          n.s = ts;
          n.offset = toff;
          n.dir = dir;
          n.x = x;
          n.y = y;
          n.z = z;
          n.fx = pose[2] * dir;
          n.fz = pose[3] * dir;
        } else Object.assign(n, c);
        moved = true;
        break;
      }
    }
    if (!moved) n.speed = 0;
    n.vx = (n.x - ox) / dt;
    n.vz = (n.z - oz) / dt;
    // An NPC that waits for Nia is not stuck: it does not turn around.
    const progressed = Math.hypot(n.vx, n.vz) > 0.05;
    n.stuck = progressed || plan ? 0 : n.stuck + dt;
    if (n.stuck > CROWD.stuckTime) {
      Object.assign(n, place({ ...n, dir: -n.dir }, lines));
      n.stuck = 0;
    }
    probe?.mark("move");

    // A soft bump from Nia: the NPC slides aside (if there is room) and
    // wobbles. It never falls.
    n.bump = Math.max(0, n.bump - dt);
    if (nia) {
      const dx = n.x - nx;
      const dz = n.z - nz;
      const d = Math.hypot(dx, dz);
      const reach = n.radius + CROWD.niaRadius;
      if (d < reach) {
        if (n.bump === 0) bumps += 1;
        n.bump = CROWD.bumpTime;
        const away = n.dir * (dx * rx + dz * rz) >= 0 ? 1 : -1;
        const pushed = place({ ...n, offset: clamp(n.offset + away * (reach - d + 0.05), -maxOff, maxOff) }, lines);
        if (!overlapsAny(list, i, pushed.x, pushed.z, n.radius)) Object.assign(n, pushed);
      }
    }
    n.lean = (n.bump / CROWD.bumpTime) * CROWD.maxLean;
    n.phase += dt * (1 + n.speed * 2);
    probe?.mark("proximity");
  }
  probe?.mark("other");
  return { lines, npcs: list, tick: crowd.tick + 1, bumps, nia: motion };
}

// The smallest gap between two NPC circles (m). Negative means an overlap.
export function minGap(npcs) {
  let best = Infinity;
  for (let i = 0; i < npcs.length; i += 1) {
    for (let j = i + 1; j < npcs.length; j += 1) {
      const a = npcs[i];
      const b = npcs[j];
      best = Math.min(best, Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius);
    }
  }
  return best;
}
