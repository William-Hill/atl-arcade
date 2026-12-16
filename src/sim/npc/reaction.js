import { POSE } from "../ped-activity.js";

// Seconds within the existing cheer, including time to turn back before
// the route, partner or place takes over again. No extra random draws.
const TURN = 5.4; // rad/s, at most 5.2 degrees per tick at 60 Hz
const RETURN = 0.68;
const FADE = 0.18;

const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));
const arc = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// One prompt response, then a short ripple. Linked walkers take their
// cue from their leader or conversation partner, even at the same distance.
export function cueCheers(peds, ids, nia) {
  const distance = (p) => Math.hypot(p.x - nia[0], p.z - nia[2]);
  const delay = (p) => 0.035 + distance(p) * 0.009 + (p.look % 101) * 0.0012;
  let first = null;
  for (const id of ids) {
    const p = peds[id];
    // Extend an active or pending gesture without rewinding it. Once
    // the arms have settled, a new bank can cue another lift even if
    // the walker is still turning back toward the original heading.
    const previous = p.reaction;
    if (previous && (previous.seated || previous.elapsed <= 0 || previous.weight > 0)) continue;
    const leader = p.lead >= 0 ? peds[p.lead] : p.with >= 0 && p.with < id ? peds[p.with] : null;
    const follows = leader?.live && leader.spawns === (p.lead >= 0 ? p.leadSpawns : p.withSpawns) && ids.includes(leader.id);
    const wait = follows ? delay(leader) + 0.14 * (p.lead >= 0 ? p.k : 1) : delay(p);
    const seated = p.pose === POSE.sit;
    p.reaction = { home: previous?.home ?? Math.atan2(p.fx, p.fz), seated, elapsed: -wait, weight: 0 };
    if (!follows && !seated && (!first || wait < -first.reaction.elapsed || (wait === -first.reaction.elapsed && id < first.id))) first = p;
  }
  if (first) first.reaction.elapsed = 0;
}

// Use the shortest signed turn even across +/-pi. A bench has no
// standing transition, so keep the seated pose and limit its pivot.
export function stepCheer(p, nia, dt) {
  const r = p.reaction;
  r.elapsed += dt;
  p.cheer -= dt;
  p.speed = 0;
  const returning = p.cheer <= RETURN;
  const yaw = Math.atan2(p.fx, p.fz);
  let target = r.home;
  if (!returning && nia && r.elapsed > 0) {
    const dx = nia[0] - p.x;
    const dz = nia[2] - p.z;
    target = dx * dx + dz * dz < 0.01 ? yaw : Math.atan2(dx, dz);
    if (r.seated) target = r.home + clamp(arc(target - r.home), 0.28);
  }
  const turn = clamp(arc(target - yaw), (r.seated ? 1 : TURN) * dt);
  p.fx = Math.sin(yaw + turn);
  p.fz = Math.cos(yaw + turn);
  p.phase = (p.phase + dt * 7) % (Math.PI * 200);
  const raise = r.elapsed > 0 && !returning && !r.seated;
  r.weight = Math.max(0, Math.min(1, r.weight + (raise ? dt : -dt) / FADE));
  p.pose = r.seated ? POSE.sit : r.weight > 0 ? POSE.cheer : p.talk > 0 ? POSE.talk : POSE.walk;
  if (p.cheer <= 0) p.reaction = null;
}
