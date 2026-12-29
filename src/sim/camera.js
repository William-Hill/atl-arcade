// Follow camera math. Pure: plain arrays, no Three.js.
//
// `cameraGoal` gives the ideal camera pose for a skater pose: behind the
// skater along its heading, above it, looking at a point ahead of it.
// `stepCamera` chases that goal with exponential smoothing on the orbit yaw,
// the position, and the look-at point. The renderer casts a ray from the
// `cameraPivot` (off the surface, never inside geometry) toward the camera;
// `resolveClip` snaps the camera in front of a blocker and eases it back out,
// and `placeCamera` puts it on that ray.
//
// The player look offset (`look`: yaw and pitch, from `stepLook`) turns the
// camera about the skater. After `lookHold` s with no look input, the offset
// goes back to zero, and the camera goes back behind the skater.
//
// On vert (a steep transition, or the air above one) the orbit yaw holds, so
// the camera stays on the street side while the skater flips at the top.

import { CAMERA, SKATE } from "./skate/constants.js";
import { heading } from "./skate/controller.js";
import { TREE_SPECIES, TREE_TRUNK_RADIUS, isTreeKind, treeKindFor } from "../level/geo/trees.js";
import { CANOPY_FIT } from "./canopy-fit.js";

export const NO_LOOK = Object.freeze({ yaw: 0, pitch: 0 });

export function createLook() {
  return { yaw: 0, pitch: 0, idle: Infinity };
}

// One frame of the look offset. `delta` is { yaw, pitch } in rad for this
// frame (from mapLook). A zero delta starts the hold, then the return.
export function stepLook(look, delta, dt, k = CAMERA) {
  const dy = delta?.yaw ?? 0;
  const dp = delta?.pitch ?? 0;
  if (dy !== 0 || dp !== 0) {
    const pitch = Math.max(k.minPitch, Math.min(k.maxPitch, look.pitch + dp));
    return { yaw: wrap(look.yaw + dy), pitch, idle: 0 };
  }
  const idle = look.idle + dt;
  if (idle < k.lookHold) return { ...look, idle };
  const f = 1 - smoothFactor(k.lookReturn, dt);
  const yaw = Math.abs(look.yaw * f) < 1e-4 ? 0 : look.yaw * f;
  const pitch = Math.abs(look.pitch * f) < 1e-4 ? 0 : look.pitch * f;
  return { yaw, pitch, idle };
}

// Mouse drag pixels and the right stick to a look delta in rad. Drag or push
// right to look right; drag or push down to raise the camera and look down.
export function mapLook({ dx = 0, dy = 0, stick = [0, 0] } = {}, dt = 0, k = CAMERA) {
  const dead = (v) => {
    if (!Number.isFinite(v) || Math.abs(v) < k.stickDeadzone) return 0;
    return Math.sign(v) * ((Math.abs(v) - k.stickDeadzone) / (1 - k.stickDeadzone));
  };
  const yaw = -dx * k.mouseLookRate - dead(stick[0]) * k.stickLookRate * dt;
  const pitch = dy * k.mouseLookRate + dead(stick[1]) * k.stickLookRate * dt;
  return { yaw: yaw || 0, pitch: pitch || 0 };
}

export function createCameraState(skater, k = CAMERA) {
  const goal = cameraGoal(skater, skater.yaw, k);
  return { yaw: skater.yaw, position: [...goal.position], lookAt: [...goal.lookAt] };
}

function wrap(a) {
  let y = a;
  while (y > Math.PI) y -= 2 * Math.PI;
  while (y < -Math.PI) y += 2 * Math.PI;
  return y;
}

function lerp(a, b, f) {
  return a + (b - a) * f;
}

// Exponential smoothing factor for rate `rate` over `dt`.
// m the camera always keeps in front of a ray hit.
const CLIP_EPSILON = 0.05;

export function smoothFactor(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

export function isVert(skater, k = CAMERA) {
  return Boolean(skater.groundNormal) && skater.groundNormal[1] < k.vertNormalY;
}

// The point the wall ray starts from: lookHeight off the surface along the
// ground normal. On a ramp wall that is a meter out from the wall, not inside it.
export function cameraPivot(skater, k = CAMERA) {
  const n = skater.groundNormal ?? [0, 1, 0];
  const p = skater.position;
  return [p[0] + n[0] * k.lookHeight, p[1] + n[1] * k.lookHeight, p[2] + n[2] * k.lookHeight];
}

// Ideal pose for a skater, using orbit yaw `yaw` (normally the skater yaw).
// The look-ahead leads only by the horizontal velocity along the orbit
// heading, so it never leads into a ramp wall or backward toward the camera.
// `look` turns the camera about the skater: yaw about the vertical, pitch up
// or down from the rest angle at the same range. The look-ahead stays on the
// orbit heading.
// The camera tuning for a screen of aspect width / height: on a tall screen
// k.portrait overrides the distance, the height and the look-at height.
// Returns `k` itself on a wide screen. Pure.
const portraitTunings = new WeakMap();
export function framingFor(aspect, k = CAMERA) {
  if (!(aspect < k.portraitAspect) || !k.portrait) return k;
  let tall = portraitTunings.get(k);
  if (!tall) {
    tall = { ...k, ...k.portrait };
    portraitTunings.set(k, tall);
  }
  return tall;
}

export function cameraGoal(skater, yaw, k = CAMERA, look = NO_LOOK) {
  const h = heading(yaw);
  const pullback = Math.min(Math.abs(skater.speed) * k.speedPullback, k.maxPullback);
  const dist = k.distance + pullback;
  const p = skater.position;
  let position;
  if (look.yaw === 0 && look.pitch === 0) {
    position = [p[0] - h[0] * dist, p[1] + k.height, p[2] - h[2] * dist];
  } else {
    const hv = heading(yaw + look.yaw);
    const range = Math.hypot(dist, k.height);
    // Never below the skater's horizon: a full look down keeps the camera
    // at the skater's height, not under the ground.
    const angle = Math.max(0, Math.atan2(k.height, dist) + look.pitch);
    const back = range * Math.cos(angle);
    position = [p[0] - hv[0] * back, p[1] + range * Math.sin(angle), p[2] - hv[2] * back];
  }
  const v = skater.velocity ?? [0, 0, 0];
  const forward = Math.max(0, v[0] * h[0] + v[2] * h[2]);
  const ahead = k.lookAhead * Math.min(forward / SKATE.maxSpeed, 1);
  // The look-ahead leads along the orbit heading (the skater heading plus the
  // look yaw), so a look to the side keeps the skater in the middle.
  const lead = look.yaw === 0 ? h : heading(yaw + look.yaw);
  const lookAt = [p[0] + lead[0] * ahead, p[1] + k.lookHeight, p[2] + lead[2] * ahead];
  return { position, lookAt, distance: dist };
}

export function stepCamera(cam, skater, dt, k = CAMERA, look = NO_LOOK) {
  // Chase the skater yaw by the shortest turn, except on vert, where it holds.
  // The swing is capped at maxYawRate.
  const yawF = isVert(skater, k) ? 0 : smoothFactor(k.yawSmoothing, dt);
  const maxStep = k.maxYawRate * dt;
  const turn = Math.max(-maxStep, Math.min(maxStep, wrap(skater.yaw - cam.yaw) * yawF));
  const yaw = wrap(cam.yaw + turn);
  const goal = cameraGoal(skater, yaw, k, look);
  const pF = smoothFactor(k.positionSmoothing, dt);
  const lF = smoothFactor(k.lookSmoothing, dt);
  return {
    yaw,
    position: [0, 1, 2].map((i) => lerp(cam.position[i], goal.position[i], pF)),
    lookAt: [0, 1, 2].map((i) => lerp(cam.lookAt[i], goal.lookAt[i], lF)),
  };
}

// The allowed camera distance from the pivot this frame. `prevAllowed` is
// last frame's value (Infinity at start), `fullLength` the unclipped pivot
// to camera distance, `hitDistance` the ray hit (Infinity for none). A new
// blocker snaps the camera in at once so it never shows through a wall; a
// cleared blocker lets it ease back out at `clipRelease`.
// The wall always wins over the preferred `minDistance`: the camera never
// goes past the hit point.
export function resolveClip(prevAllowed, fullLength, hitDistance, dt, k = CAMERA) {
  const inFront = Math.max(0, hitDistance - CLIP_EPSILON);
  const target = hitDistance < fullLength ? Math.min(inFront, Math.max(k.minDistance, hitDistance - k.clipMargin)) : fullLength;
  if (!Number.isFinite(prevAllowed) || target <= prevAllowed) return target;
  return prevAllowed + (target - prevAllowed) * smoothFactor(k.clipRelease, dt);
}

// The camera on the ray from `pivot` toward the smoothed position, at most
// `allowed` meters from the pivot.
export function placeCamera(cam, pivot, allowed) {
  const d = [0, 1, 2].map((i) => cam.position[i] - pivot[i]);
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!(allowed < len) || len < 1e-9) return cam;
  const f = allowed / len;
  return { ...cam, position: [0, 1, 2].map((i) => pivot[i] + d[i] * f) };
}

// --- Swing (playtest 2026-11-09) -----------------------------------------
//
// A wall or the edge fence close to the skater blocks the ray to the camera
// goal behind her, and resolveClip pulls the camera in to 1 m or less: her
// back fills the screen. So the follow camera tries orbit offsets around her
// (like the look yaw) and swings to the nearest offset with a clear ray.
// resolveClip still keeps the camera in front of a wall on every frame.

// Pure: the orbit offset (rad) to swing to. `clearAt(offset)` gives the
// distance from the pivot to the first blocker on the ray toward the camera
// goal at that offset (Infinity for none). `range` is the unblocked pivot to
// goal distance, `current` the offset now. Behind the skater (0) wins when it
// is clear; then the smallest clear offset, on the side of `current` first.
// When no offset is clear, the offset with the most room, if it is better
// than `current`.
export function chooseSwing(clearAt, range, current = 0, k = CAMERA) {
  const need = k.swingBelow * range;
  if (clearAt(0) >= need) return 0;
  const side = current < 0 ? -1 : 1;
  let best = current;
  let room = clearAt(current);
  for (let i = 1; i * k.swingStep <= k.swingMax + 1e-9; i += 1) {
    const step = i * k.swingStep;
    for (const offset of [side * step, -side * step]) {
      const d = clearAt(offset);
      if (d >= need) return offset;
      if (d > room + 0.05) {
        best = offset;
        room = d;
      }
    }
  }
  return best;
}

// Pure: move the offset toward the target at no more than swingRate. An
// infinite `dt` gives the target: the first frame after a camera cut (a
// skater reset) has no movement to keep smooth (#746).
export function stepSwing(offset, target, dt, k = CAMERA) {
  const max = k.swingRate * dt;
  return offset + Math.max(-max, Math.min(max, target - offset));
}

// Pure: `point` turned by `angle` rad about the vertical through `center`,
// in the same sense as an orbit (look) yaw offset.
export function orbitAbout(point, center, angle) {
  const x = point[0] - center[0];
  const z = point[2] - center[2];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [center[0] + x * c + z * s, point[1], center[2] + z * c - x * s];
}

// --- Tree canopies (#230) -----------------------------------------------
//
// The wall ray hits the Rapier colliders, and the trees have none (a skater
// rides under a crown). So the camera also casts its ray against a simple
// volume for each tree: an ellipsoid around the crown and an upright
// cylinder around the trunk. A volume on the ray from the pivot to the
// camera counts as a wall hit, so `resolveClip` pulls the camera in front of
// the crown and eases it back out after the tree. The tree meshes do not
// change.
//
// The crown sizes come from CANOPY_FIT (src/sim/canopy-fit.js): for each
// species and variant, the smallest crown ellipsoid that holds both tree
// meshes of that variant, the procedural tree (src/level/geo/trees.js, with
// its `grow` scale and crown offset) and the Blender GLB tree of the pbr look
// (assets/trees). scripts/canopy-fit.mjs makes the table with fitCrown().
// The ellipsoid is round about the trunk, so the placement yaw does not
// change it. The size is times the placement scale. A pivot inside a
// crown skips the crown entry but can still hit the trunk.


// The species and variant of a tree placement, as the render picks them.
function speciesOf(p) {
  const [, species, variant] = treeKindFor(p).split(":");
  return { species: p.species && TREE_SPECIES[p.species] ? p.species : species, variant: Number(variant) };
}

// Pure: the smallest upright crown ellipsoid, round about the trunk axis,
// that holds every point at or over `bottom`. `meshes`: flat [x, y, z, ...]
// position arrays in the template space. The ellipsoid bottom stays at most
// `drop` m under `bottom`. `pad` makes it a little larger. Returns
// { y, h, reach } in m: the center height, the half height and the radius,
// or null when no point is at or over `bottom`.
export function fitCrown(meshes, bottom, { drop = 1, pad = 0.02, steps = 48 } = {}) {
  const ys = [];
  const rs = [];
  let top = -Infinity;
  for (const P of meshes) {
    for (let i = 0; i < P.length; i += 3) {
      if (P[i + 1] < bottom) continue;
      ys.push(P[i + 1]);
      rs.push(Math.hypot(P[i], P[i + 2]));
      top = Math.max(top, P[i + 1]);
    }
  }
  if (!ys.length) return null;
  let best = null;
  for (let a = 0; a <= steps; a += 1) {
    const y = bottom + ((top - bottom) * a) / steps;
    const need = Math.max(top - y, y - bottom, 1e-3);
    for (let b = 1; b <= steps; b += 1) {
      const h = need * (1 + (b / steps) * 1.5);
      if (y - h < bottom - drop) break;
      let reach = 0;
      for (let i = 0; i < ys.length; i += 1) {
        const t = (ys[i] - y) / h;
        reach = Math.max(reach, rs[i] / Math.sqrt(1 - t * t));
      }
      const cost = reach * reach * h;
      if (!best || cost < best.cost) best = { y, h, reach, cost };
    }
  }
  if (!best) {
    // No ellipsoid fits over `bottom - drop`: a sphere around the points.
    const y = (top + bottom) / 2;
    const h = (top - bottom) / 2 + drop;
    best = { y, h, reach: Math.max(...rs.map((r, i) => r / Math.sqrt(1 - ((ys[i] - y) / h) ** 2))) };
  }
  const k = 1 + pad;
  return { y: best.y, h: best.h * k, reach: best.reach * k };
}

// Pure: the canopy volume of one tree at a placement, or null for a prop
// that is not a tree. { crown: { center, radii }, trunk: { x, z, r, y0, y1 } }
// in world meters.
export function treeVolume(p) {
  if (!isTreeKind(p.kind) && !p.species) return null;
  const { species, variant } = speciesOf(p);
  const sp = TREE_SPECIES[species];
  const fit = CANOPY_FIT[species]?.[variant];
  if (!sp || !fit) return null;
  const s = p.scale ?? 1;
  const y = p.y ?? 0;
  const reach = fit.reach * s;
  const half = fit.h * s;
  const center = y + fit.y * s;
  // Keep the skater's silhouette clear when the orbit swings past the bark.
  // The GLB trunks can be wider than the procedural ones at shoulder height.
  const leaning = sp.trunk.radius + sp.trunk.lean * sp.trunk.height * 0.5;
  const bark = TREE_TRUNK_RADIUS[species][variant] * s;
  const trunkR = Math.max(leaning * s, bark) + SKATE.bodyRadius;
  return {
    crown: { center: [p.x, center, p.z], radii: [reach, half, reach] },
    trunk: { x: p.x, z: p.z, r: trunkR, bark, y0: y, y1: center },
  };
}

// Pure: the canopy volumes of a level's props.
export function canopyVolumes(props) {
  const out = [];
  for (const p of props ?? []) {
    const v = treeVolume(p);
    if (v) out.push(v);
  }
  return out;
}

function insideCrown(c, q) {
  const dx = (q[0] - c.center[0]) / c.radii[0];
  const dy = (q[1] - c.center[1]) / c.radii[1];
  const dz = (q[2] - c.center[2]) / c.radii[2];
  return dx * dx + dy * dy + dz * dz < 1;
}

function insideTrunk(t, q) {
  return q[1] >= t.y0 && q[1] <= t.y1 && Math.hypot(q[0] - t.x, q[2] - t.z) < t.r;
}

// Pure: is the point `q` inside the crown or the trunk of a volume.
export function insideVolume(v, q) {
  return insideCrown(v.crown, q) || insideTrunk(v.trunk, q);
}

// Entry distance along the unit ray (o, d) into the crown ellipsoid, or
// Infinity. Scaled to a unit sphere.
function crownEntry(c, o, d) {
  const ox = (o[0] - c.center[0]) / c.radii[0];
  const oy = (o[1] - c.center[1]) / c.radii[1];
  const oz = (o[2] - c.center[2]) / c.radii[2];
  const dx = d[0] / c.radii[0];
  const dy = d[1] / c.radii[1];
  const dz = d[2] / c.radii[2];
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const cc = ox * ox + oy * oy + oz * oz - 1;
  const disc = b * b - 4 * a * cc;
  if (disc < 0 || a < 1e-12) return Infinity;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 ? t : Infinity;
}

// Entry distance along the unit ray (o, d) into the trunk cylinder, or
// Infinity: the side wall, or the top cap from above.
function trunkEntry(t, o, d, radius) {
  let best = Infinity;
  const ox = o[0] - t.x;
  const oz = o[2] - t.z;
  const a = d[0] * d[0] + d[2] * d[2];
  if (a > 1e-12) {
    const b = 2 * (ox * d[0] + oz * d[2]);
    const c = ox * ox + oz * oz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o[1] + d[1] * s;
      if (s >= 0 && y >= t.y0 && y <= t.y1) best = s;
    }
  }
  if (Math.abs(d[1]) > 1e-12) {
    for (let k = 0; k < 2; k += 1) {
      const s = ((k === 0 ? t.y0 : t.y1) - o[1]) / d[1];
      if (s >= 0 && s < best && Math.hypot(ox + d[0] * s, oz + d[2] * s) <= radius) best = s;
    }
  }
  return best;
}

// Pure: the tree volume distance (m from the pivot) under which a tree
// volume does not stop the camera, for a screen of aspect width / height
// (#474). A volume that near would put the camera on the skater: she is
// below a low crown, or she passes a trunk. On a wide screen this is the
// closest camera distance. On a tall screen the camera aims higher, and the
// skater leaves the frame when the camera is nearer than 2 m.
// min k.minDistance / typical 2 / max 2.5 for the tall value.
export const CANOPY_NEAR_TALL = 2;
export function canopyNear(aspect, k = CAMERA) {
  return aspect < k.portraitAspect ? Math.max(k.minDistance, CANOPY_NEAR_TALL) : k.minDistance;
}

// The unit ray direction of canopyDistance, reused each call.
const RAY_DIR = [0, 0, 0];

// Pure: the distance from `from` toward `to` to the first canopy volume on
// the segment, or Infinity. Starting under a low crown still leaves its
// trunk between the camera and the skater. `near` (m, #474): a volume that
// the ray goes into nearer than this stops the ray only at the bark of its
// trunk, with no crown and no trunk clearance. It is for a ray that starts
// at the edge of a tree volume (the skater is below a low crown, or she
// passes a trunk), where the volume would put the camera on her. Each other
// volume on the ray keeps its crown and its clearance.
// The exception is for a ray that goes through the edge of the crown and out
// of it. When `to` (the camera point) is in that crown, the camera would
// stay in the leaves (#731: a path through a crown at head height). The ray
// then stops at `hold` (m, default `near`), or where it goes into the crown
// when that is farther. This is also for a ray that starts in the crown.
// With `near` 0 a ray that starts in a crown does not stop at that crown.
// `clearance` (#748) is for the swing of the camera, not for the clip. With
// it, a volume nearer than `near` stops the ray at the clearance of its
// trunk, not only at the bark. The clip must not stop there (the camera
// would be on the skater), but the camera must swing away, or the trunk
// stays against her side on the screen.
export function canopyDistance(from, to, volumes, near = 0, hold = near, clearance = false) {
  return rayDistance(from, to, volumes, near, hold, clearance);
}

function rayDistance(from, to, volumes, near, hold, clearance, read) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-9) return Infinity;
  // A reused unit vector: this runs each frame.
  const u = RAY_DIR;
  u[0] = dx / len;
  u[1] = dy / len;
  u[2] = dz / len;
  let best = Infinity;
  for (let i = 0; i < volumes.length; i += 1) {
    const v = read ? read(volumes[i]) : volumes[i];
    // Inside the extra clearance, the ray has already crossed its outer
    // boundary. Test the bark so the camera can still swing to a clear side.
    const { trunk } = v;
    const inside = insideTrunk(trunk, from);
    if (inside && (trunk.bark == null || Math.hypot(from[0] - trunk.x, from[2] - trunk.z) < trunk.bark)) continue;
    const radius = inside ? trunk.bark : trunk.r;
    const crown = crownEntry(v.crown, from, u);
    let t = Math.min(crown, trunkEntry(trunk, from, u, radius));
    if (t < near) t = trunkEntry(trunk, from, u, clearance ? radius : trunk.bark ?? radius);
    // The camera point is in the crown (#731): the ray stops where it goes
    // into the crown, or at `hold` when that is nearer.
    if (near > 0 && insideCrown(v.crown, to)) t = Math.min(t, Math.max(hold, insideCrown(v.crown, from) ? 0 : crown));
    if (t < best) best = t;
  }
  return best <= len ? best : Infinity;
}

// A numeric key for a cell. The 2^21 span holds +/- 16,000 km of 16 m cells.
const SPAN = 2097152;
const keyOf = (ix, iz) => (ix + SPAN / 2) * SPAN + (iz + SPAN / 2);

function canopyGrid(volumes, cell) {
  const grid = new Map();
  volumes.forEach((v, i) => {
    const r = Math.max(v.crown.radii[0], v.crown.radii[2], v.trunk.r);
    for (let ix = Math.floor((v.crown.center[0] - r) / cell); ix <= Math.floor((v.crown.center[0] + r) / cell); ix += 1) {
      for (let iz = Math.floor((v.crown.center[2] - r) / cell); iz <= Math.floor((v.crown.center[2] + r) / cell); iz += 1) {
        const k = keyOf(ix, iz);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(i);
      }
    }
  });
  return grid;
}

// Pure: a grid of canopy volumes for fast segment queries. `cell` in m.
// `distance(from, to)` is canopyDistance over the volumes near the segment;
// `inside(q)` says if a point is in any volume. `near()` gives a new array
// (for tests and debug). `distance` and `inside` run each frame, so they
// use numeric cell keys and reuse one list and one stamp per volume: no
// new Set, array or string per query.
export function createCanopyIndex(volumes, cell = 16) {
  return canopyQueries(cell, volumes.length, canopyGrid(volumes, cell), volumes);
}

// Opt-in for treeVolume placements. Keep doubles for exact ray contacts.
// Build separately so the query closures retain neither the source objects
// nor the temporary Map and its per-cell lists.
export function createCompactCanopyIndex(props, cell = 16) {
  const volumes = canopyVolumes(props);
  const data = new Float64Array(volumes.length * 8);
  volumes.forEach(({ crown, trunk }, i) => {
    data.set([...crown.center, crown.radii[0], crown.radii[1], trunk.r, trunk.bark, trunk.y0], i * 8);
  });
  const grid = canopyGrid(volumes, cell);
  const keys = Float64Array.from(grid.keys()).sort();
  const offsets = new Uint32Array(keys.length + 1);
  for (let i = 0; i < keys.length; i++) offsets[i + 1] = offsets[i] + grid.get(keys[i]).length;
  const ids = volumes.length <= 65536 ? new Uint16Array(offsets[keys.length]) : new Uint32Array(offsets[keys.length]);
  for (let i = 0; i < keys.length; i++) ids.set(grid.get(keys[i]), offsets[i]);
  return canopyQueries(cell, volumes.length, null, null, { keys, offsets, ids, data });
}

function cellIndex(keys, key) {
  let lo = 0, hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (keys[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return keys[lo] === key ? lo : -1;
}

// The trunk shares the crown's axis and ends at its center. The crown
// has equal horizontal radii. Reuse one object for all ray and point tests.
function unpackTree(data, i, v = { crown: { center: [], radii: [] }, trunk: {} }) {
  const k = i * 8;
  const { center, radii } = v.crown;
  center[0] = v.trunk.x = data[k];
  center[1] = v.trunk.y1 = data[k + 1];
  center[2] = v.trunk.z = data[k + 2];
  radii[0] = radii[2] = data[k + 3];
  radii[1] = data[k + 4];
  v.trunk.r = data[k + 5];
  v.trunk.bark = data[k + 6];
  v.trunk.y0 = data[k + 7];
  return v;
}

function canopyQueries(cell, count, grid, volumes, packed = null) {
  let scratch;
  const read = packed ? (i) => {
    scratch = unpackTree(packed.data, i, scratch);
    return scratch;
  } : null;
  // The query stamp of each volume: a volume is in the list once per query.
  const stamps = new Uint32Array(count);
  let stamp = 0;
  const found = [];
  // Fills `found` with the volumes in the cells of the box. Returns its length.
  function collect(minX, minZ, maxX, maxZ) {
    found.length = 0;
    stamp += 1;
    if (stamp === 0xffffffff) {
      stamps.fill(0);
      stamp = 1;
    }
    const x1 = Math.floor(maxX / cell);
    const z0 = Math.floor(minZ / cell);
    const z1 = Math.floor(maxZ / cell);
    for (let ix = Math.floor(minX / cell); ix <= x1; ix += 1) {
      for (let iz = z0; iz <= z1; iz += 1) {
        const key = keyOf(ix, iz);
        const slot = packed ? cellIndex(packed.keys, key) : 0;
        if (slot < 0) continue;
        const list = packed ? packed.ids : grid.get(key);
        if (!list) continue;
        const end = packed ? packed.offsets[slot + 1] : list.length;
        for (let j = packed ? packed.offsets[slot] : 0; j < end; j += 1) {
          const i = list[j];
          if (stamps[i] === stamp) continue;
          stamps[i] = stamp;
          found.push(packed ? i : volumes[i]);
        }
      }
    }
    return found.length;
  }
  return {
    count,
    near(minX, minZ, maxX, maxZ) {
      collect(minX, minZ, maxX, maxZ);
      if (packed) return found.map(i => unpackTree(packed.data, i));
      return found.slice();
    },
    distance(from, to, near = 0, hold = near, clearance = false) {
      if (!collect(Math.min(from[0], to[0]), Math.min(from[2], to[2]), Math.max(from[0], to[0]), Math.max(from[2], to[2]))) return Infinity;
      return rayDistance(from, to, found, near, hold, clearance, read);
    },
    inside(q) {
      collect(q[0], q[2], q[0], q[2]);
      for (let i = 0; i < found.length; i += 1) if (insideVolume(read ? read(found[i]) : found[i], q)) return true;
      return false;
    },
  };
}
