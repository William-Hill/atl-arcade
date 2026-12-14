// The give-way rule of the crowd (#483). Pure: no Three.js here.
//
// An NPC reads Nia's motion, not only her distance. It gives way when her
// line will come within `need` m of it in the next seconds (the closest
// approach of the two motions), so a fast Nia finds the line clear before
// she arrives. The NPC steps to the side of its own line away from the line
// that Nia will take, and it keeps that side until she has passed, so it
// does not swerve back and forth. It crosses her line only when it can get
// to the far side before she arrives. When Nia moves more across the NPC
// line than along it (she crosses the line at a junction), the NPC holds its
// place and slows down, so she goes by in front of it or behind it. An NPC
// that Nia has passed, or that she rides away from, does not slow down.

export const GIVE_WAY = {
  // s ahead that the NPC reads Nia's motion.
  horizon: 3,
  // m: a slow closing speed still counts inside this distance (the old
  // give-way distance), so a walker steps aside for a Nia who waits.
  reach: 9,
  // The longest time (s) that the NPC reads ahead for a slow closing speed.
  maxLook: 8,
  // m kept between the circles of Nia and the NPC on her line.
  margin: 0.4,
  // m added to `need` when the NPC picks its spot, so the spot has slack.
  slack: 0.25,
  // m added to `need` for an NPC that gives way already: it keeps giving
  // way at its spot (need + slack) and does not step back into her line.
  hold: 0.4,
  // m/s: a faster change of Nia's position is a respawn, not a motion.
  maxNiaSpeed: 30,
  // s before the closest approach at which the NPC slows down.
  slowTime: 1.5,
  // Cruise fraction while the NPC gives way with room at the side.
  slow: 0.8,
  // Cruise fraction when the line has no room: the NPC waits at the edge.
  wait: 0.3,
  // m: an NPC this close to Nia's line has no side yet, so it takes the
  // keep-right side.
  onLine: 0.3,
  // m/s: Nia moves at least this fast. A slower Nia stands still.
  niaMoving: 0.1,
};

// Nia's motion { x, z, vx, vz } from her position this tick and last tick.
// `prev` is { x, z } or null. Returns null when `nia` is null.
export function niaMotion(prev, nia, dt, k = GIVE_WAY) {
  if (!nia) return null;
  const x = nia[0];
  const z = nia[2];
  if (!prev || !(dt > 0)) return { x, z, vx: 0, vz: 0 };
  let vx = (x - prev.x) / dt;
  let vz = (z - prev.z) / dt;
  if (Math.hypot(vx, vz) > k.maxNiaSpeed) {
    vx = 0;
    vz = 0;
  }
  return { x, z, vx, vz };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// The closest approach of Nia to the NPC: { t, gap, cx, cz } where t is the
// time (s, 0 = now), gap is the distance of the centers (m) at that time,
// and (cx, cz) is Nia's position from the NPC at that time. `npc` has x, z,
// fx, fz (its heading) and speed.
export function closestApproach(npc, nia, k = GIVE_WAY) {
  const rx = nia.x - npc.x;
  const rz = nia.z - npc.z;
  const wx = nia.vx - npc.fx * npc.speed;
  const wz = nia.vz - npc.fz * npc.speed;
  const w2 = wx * wx + wz * wz;
  const w = Math.sqrt(w2);
  const look = Math.min(k.maxLook, Math.max(k.horizon, k.reach / Math.max(w, 1e-3)));
  const t = w2 > 1e-9 ? clamp(-(rx * wx + rz * wz) / w2, 0, look) : 0;
  return { t, gap: Math.hypot(rx + wx * t, rz + wz * t), cx: rx + wx * t, cz: rz + wz * t };
}

// The give-way plan of one NPC, or null when Nia's line stays clear of it.
// `npc` has x, z, fx, fz, speed, dir, offset, radius, cruise and yieldSide
// (the side it took on the last tick: -1, 1 or 0). `nia` is from
// niaMotion(). `maxOff` is the largest offset on the NPC line, `niaRadius`
// is Nia's contact radius, and `lateralSpeed` (m/s) is how fast the NPC
// changes its offset. Returns { target, want, side, room, t }: the line
// offset to go to, the speed cap, the side (+1 is the + side of the line),
// whether the spot clears Nia's line, and the time to the closest approach.
export function giveWay(npc, nia, { maxOff, niaRadius, lateralSpeed }, k = GIVE_WAY) {
  if (!nia) return null;
  const need = npc.radius + niaRadius + k.margin;
  if (Math.hypot(nia.x - npc.x, nia.z - npc.z) > k.reach + k.maxLook * (Math.hypot(nia.vx, nia.vz) + npc.speed) + need) return null;
  const { t, gap, cx, cz } = closestApproach(npc, nia, k);
  if (gap >= need + (npc.yieldSide ? k.hold : 0)) return null;
  // A moving Nia who goes away from the NPC has passed it: the NPC does not
  // slow down. An NPC that gives way keeps its spot at the side until the
  // gap is open, so it does not step back into her line beside her. A Nia
  // who stands still stays an obstacle at her place.
  const sep = (nia.x - npc.x) * (nia.vx - npc.fx * npc.speed) + (nia.z - npc.z) * (nia.vz - npc.fz * npc.speed);
  if (t === 0 && sep > 0 && Math.hypot(nia.vx, nia.vz) > k.niaMoving) {
    return npc.yieldSide ? { target: npc.offset, want: npc.cruise, side: npc.yieldSide, room: true, t } : null;
  }
  // Nia's offset on the NPC line at the closest approach. The right of the
  // NPC heading is (-fz, fx), and dir turns it into the line frame.
  const niaOff = npc.offset + npc.dir * (cx * -npc.fz + cz * npc.fx);
  const spot = (side) => {
    const want = niaOff + side * (need + k.slack);
    // Never step toward Nia: a spot already past `want` stays.
    const far = side > 0 ? Math.max(want, npc.offset) : Math.min(want, npc.offset);
    return clamp(far, -maxOff, maxOff);
  };
  const clears = (side) => side * (spot(side) - niaOff) >= need - 1e-6;
  const keepRight = npc.dir >= 0 ? 1 : -1;
  let want = npc.cruise;
  // Nia moves more across the NPC line than along it: hold and let her by.
  const along = Math.abs(nia.vx * npc.fx + nia.vz * npc.fz);
  const across = Math.abs(nia.vx * -npc.fz + nia.vz * npc.fx);
  if (across > along) {
    if (t < k.slowTime) want = npc.cruise * k.wait;
    const side = npc.yieldSide || Math.sign(npc.offset) || keepRight;
    return { target: npc.offset, want, side, room: false, t };
  }
  // The side of Nia's line that the NPC is on now. Near her line, the
  // keep-right side comes first, but only as a preference: the crossing
  // check and the fallback use the side that the NPC is on.
  const away = npc.offset - niaOff;
  const here = Math.sign(away) || keepRight;
  const prefer = Math.abs(away) > k.onLine ? here : keepRight;
  // A side across her line is a choice only when the NPC gets there first.
  const reaches = (side) => side === here || Math.abs(spot(side) - npc.offset) < lateralSpeed * t;
  // Keep the side of the last tick, then the preferred side, then the side
  // the NPC is on, then the other side. With no side that clears, stay on
  // this side and wait.
  let side = here;
  for (const c of [npc.yieldSide, prefer, here, -here]) {
    if (c && clears(c) && reaches(c)) {
      side = c;
      break;
    }
  }
  const target = spot(side);
  const room = clears(side);
  if (t < k.slowTime) want = npc.cruise * (room ? k.slow : k.wait);
  return { target, want, side, room, t };
}
