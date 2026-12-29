import * as THREE from "three";
import { yawFromHeading } from "../sim/skate/controller.js";
import { NO_LOOK, cameraGoal, cameraPivot, canopyNear, canopyVolumes, chooseSwing, createCanopyIndex, createCompactCanopyIndex, createCameraState, createLook, framingFor, isVert, orbitAbout, placeCamera, resolveClip, smoothFactor, stepCamera, stepLook, stepSwing } from "../sim/camera.js";
import { CAMERA_FX, cameraFxOffsets, createCameraFx, stepCameraFx } from "../sim/camera-fx.js";
import { CAMERA } from "../sim/skate/constants.js";
import { ALL_GROUPS, GROUP, collisionGroups } from "../physics/world.js";
import { fenceRayDistance } from "../level/edge-fence.js";
import { createShake, feelTriggers, fovTarget, motionPolicy, shakeAngles, shakePunch, startShake, stepFov, stepShake } from "./effects/feel.js";

// Applies the pure camera state to a Three.js camera and keeps it out of
// walls with a Rapier ray from the skater pivot toward the camera. The
// trees have no colliders, so the same ray also tests the canopy volumes of
// the tree props (src/sim/camera.js, #230); `canopy: false` turns that off.
// The edge fence has no collider either, so the ray also stops at the inner
// face of `fence` (src/level/edge-fence.js, playtest 2026-11-08).
//
// A wall or the fence close to the skater would pull the camera in to her
// back, so the camera swings around her to a clear side first (`swing`, an
// orbit offset like the look yaw; src/sim/camera.js, playtest 2026-11-09).
//
// Game feel (#105, src/render/effects/feel.js): a short shake on a bonk and
// a wider field of view at high speed. `motion()` gives the reduced-motion
// and ?fx=0 state ({ reducedMotion, off }); with either, both stay off. The
// shake is a small rotation after the placement and a short push toward the
// skater along the clear ray, so it cannot move the camera into a wall. The
// base field of view is camera.userData.baseFov (renderer.js sets it for the
// screen shape).
//
// The camera effects (#253, src/sim/camera-fx.js) go on top of the placed
// pose: the landing dip and shake in the camera's own right and up axes, the
// grind lean roll, and the zoom punch on the FOV. The speed FOV of #253 is 0
// here, because the #105 feel already gives the speed FOV (merge of #257).
// The dip and the shake stop while the wall clip holds the camera: they move
// the camera off the clip ray, where the clip margin does not protect it.
const FX_TUNING = { ...CAMERA_FX, speedFov: 0 };

// --- The next skate feature (#474) ----------------------------------------
//
// On a straight approach the skater is between the camera and the rail: her
// body covers the rail from about 8 m (wide screen) or 11 m (tall screen) to
// the snap. On a tall screen a carve also puts the rail out of the narrow
// frame. So the camera turns a small angle around the skater (`lead`, an
// orbit offset like the swing) to show the next feature at one side of her,
// or to bring it back into the frame. The functions below are pure: plain
// arrays, no Three.js. The lead is render state only; the simulation does not
// read it. With reduced motion the lead is slow (leadTuning): the owner
// decision of 2026-12-19 replaced the zero lead, because the skater covered
// the rail on each straight approach.
// The test point of the camera for a crown at the skater is this far (m) past the hold distance.
const CLIP_PROBE = 0.01;

export const FEATURE_VIEW = {
  far: 24, // m: a feature farther than this is not the next feature. min 12 / typical 24 / max 40.
  near: 1.5, // m: a feature nearer than this is at the skates; the lead lets go. min 0.5 / typical 1.5 / max 3.
  cone: 0.9, // rad from the heading: a feature in this cone can become the next feature. min 0.5 / typical 0.9 / max 1.3.
  keepCone: 1.25, // rad: the next feature stays the next feature in this wider cone. min cone / typical 1.25 / max 1.6.
  turnCost: 8, // m of distance that 1 rad off the heading costs in the choice. min 0 / typical 8 / max 20.
  keepBonus: 3, // m in favor of the feature that is already the next feature. min 0 / typical 3 / max 8.
  bodyHalf: 0.35, // m: half the width of the skater on the screen. min 0.25 / typical 0.35 / max 0.5.
  bodyTop: 1.7, // m above the feet: the top of the skater. min 1.5 / typical 1.7 / max 1.9.
  clear: 0.07, // rad kept between the side of the skater and the feature. min 0.02 / typical 0.07 / max 0.12.
  coverAhead: 4, // m before the body covers the feature that the lead starts. min 0 / typical 4 / max 8.
  frame: 0.72, // part of the half width of the frame that holds the feature. min 0.5 / typical 0.72 / max 0.9.
  max: 0.42, // rad: the largest lead. min 0.2 / typical 0.42 / max 0.7.
  rate: 0.7, // rad/s: the largest lead speed. min 0.3 / typical 0.7 / max 2.
  smoothing: 6, // 1/s rate the lead chases its target. min 1.5 / typical 6 / max 10.
  deadband: 0.02, // rad: a target change smaller than this does not move the lead. min 0 / typical 0.02 / max 0.06.
  reducedRate: 0.25, // rad/s: the largest lead speed with reduced motion. min 0 (no lead) / typical 0.25 / max rate.
  reducedSmoothing: 3, // 1/s rate the lead chases its target with reduced motion. min 1 / typical 3 / max smoothing.
};

// Pure: the lead tuning for the motion setting. With reduced motion the lead
// has the same targets and the same limit, but a lower speed and a softer
// start. Returns `k` itself for normal motion.
const reducedTunings = new WeakMap();
export function leadTuning(reduced, k = FEATURE_VIEW) {
  if (!reduced) return k;
  let slow = reducedTunings.get(k);
  if (!slow) {
    slow = { ...k, rate: Math.min(k.rate, k.reducedRate), smoothing: Math.min(k.smoothing, k.reducedSmoothing) };
    reducedTunings.set(k, slow);
  }
  return slow;
}

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Pure: the skate features the camera can lead to. `grindables` are the grind
// edges of the level ({ id, feature, points }); only the placed skate objects
// (":object:" in the id) count, not each curb of the city. `placements` are
// the skate objects ({ id, kind, position }); a ramp has no grind edge, so it
// is one point. Returns [{ id, object, kind, a, b }] with a and b as [x, y, z].
export function skateFeatures(grindables = [], placements = []) {
  const out = [];
  for (const g of grindables ?? []) {
    if (!g?.id?.includes(":object:") || !(g.points?.length >= 2)) continue;
    out.push({ id: g.id, object: g.feature ?? g.id, kind: g.id.split(":")[0], a: [...g.points[0]], b: [...g.points[g.points.length - 1]] });
  }
  for (const p of placements ?? []) {
    if (p?.kind !== "ramp" || !p.position) continue;
    out.push({ id: p.id, object: p.id, kind: "ramp", a: [...p.position], b: [...p.position] });
  }
  return out;
}

// Pure: the point of the segment a-b nearest to `p` in the ground plane.
export function nearestOnFeature(feature, p) {
  const { a, b } = feature;
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len2 = dx * dx + dz * dz;
  const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / len2));
  return [a[0] + dx * t, a[1] + (b[1] - a[1]) * t, a[2] + dz * t];
}

// Pure: the next feature for a skater, or null. The feature is in the cone
// about the skater heading and between `near` and `far`. The nearest wins,
// with a cost for the turn to it. `current` (a feature id) stays the choice in
// a wider cone, so a carve does not change the feature at each swing. The
// feature under the skates (skater.grind.id) is not the next feature.
// Returns { feature, point, distance, bearing }: `bearing` is the angle of
// the point from the skater heading, in the sense of the skater yaw.
export function pickFeature(skater, features, current = null, k = FEATURE_VIEW) {
  const p = skater.position;
  const riding = skater.state === "grind" ? skater.grind?.id : null;
  let best = null;
  for (const feature of features ?? []) {
    if (feature.id === riding) continue;
    const point = nearestOnFeature(feature, p);
    const dx = point[0] - p[0];
    const dz = point[2] - p[2];
    const distance = Math.hypot(dx, dz);
    if (distance > k.far || distance < k.near) continue;
    const bearing = distance < 1e-6 ? 0 : wrapAngle(yawFromHeading(dx, dz) - skater.yaw);
    const kept = feature.id === current || feature.object === current;
    if (Math.abs(bearing) > (kept ? k.keepCone : k.cone)) continue;
    const cost = distance + Math.abs(bearing) * k.turnCost - (kept ? k.keepBonus : 0);
    if (!best || cost < best.cost) best = { feature, point, distance, bearing, cost };
  }
  if (!best) return null;
  const { cost: _cost, ...out } = best;
  return out;
}

// Pure: the distance ahead of the skater up to which her body covers a point
// on the camera axis. `range` is the ground distance from the camera to the
// skater, `height` the camera height above her feet, `y` the height of the
// point above her feet. Infinity when the camera is at or below her top.
export function coverDistance(range, height, y = 0, k = FEATURE_VIEW) {
  if (y >= k.bodyTop) return 0;
  if (height <= k.bodyTop) return Infinity;
  return (range * (k.bodyTop - y)) / (height - k.bodyTop);
}

// Pure: the angle at the camera between the skater and a point at `distance`
// m from her and `angle` rad from the camera axis through her. `range` is
// the ground distance from the camera to the skater.
export function sideAngle(distance, angle, range) {
  return Math.atan2(distance * Math.sin(angle), range + distance * Math.cos(angle));
}

// The angle about the skater that puts the point at `want` rad from her, as
// seen from the camera. The inverse of sideAngle. Null when no angle does.
function angleFor(want, distance, range) {
  const t = Math.tan(want);
  const q = (t * range) / (distance * Math.hypot(1, t));
  if (Math.abs(q) > 1) return null;
  return Math.asin(q) + Math.atan(t);
}

// Pure: the lead (orbit offset in rad, in the sense of the look yaw) that
// shows a feature point. `target`: { distance, angle, y }, with `angle` the
// angle of the point from the camera heading about the skater (in the sense
// of the yaw) and `y` its height above her feet. `view`: { range, height,
// halfWidth, side }: the ground range and the height of the camera, the half
// width of the frame in rad, and the side (+1 or -1) to use when the point is
// dead ahead. The lead is 0 when the point is in the frame and clear of her.
export function leadTarget(target, view, k = FEATURE_VIEW) {
  if (!target || !(target.distance > 0)) return 0;
  const { distance, angle } = target;
  const { range, height, halfWidth } = view;
  const now = sideAngle(distance, angle, range);
  const outer = halfWidth * k.frame;
  const inner = Math.min(Math.atan(k.bodyHalf / range) + k.clear, outer);
  const clamp = (v) => Math.max(-k.max, Math.min(k.max, v));
  // Out of the frame: turn toward the point until it is at the frame limit.
  if (Math.abs(now) > outer) {
    const side = Math.sign(now);
    const at = angleFor(side * outer, distance, range);
    return at === null ? clamp(side * k.max) : clamp(wrapAngle(angle - at));
  }
  // Behind the skater on the screen: turn away until it is clear of her side.
  const covered = distance < coverDistance(range, height, target.y ?? 0, k) + k.coverAhead;
  if (covered && Math.abs(now) < inner) {
    const side = view.side || (Math.abs(now) > 1e-3 ? Math.sign(now) : 1);
    // The point goes to `side` of her: the camera turns to the other side.
    const at = angleFor(side * inner, distance, range);
    return at === null ? clamp(-side * k.max) : clamp(wrapAngle(angle - at));
  }
  return 0;
}

// Pure: one frame of the lead toward its target: smoothed, and no faster
// than `rate`. A target change inside the deadband does not start a move.
export function stepLead(lead, target, dt, k = FEATURE_VIEW) {
  const gap = target - lead;
  if (Math.abs(gap) < 1e-4) return target;
  if (target !== 0 && Math.abs(gap) < k.deadband) return lead;
  const max = k.rate * dt;
  return lead + Math.max(-max, Math.min(max, gap * smoothFactor(k.smoothing, dt)));
}

// Pure: a point in the normalized screen of a camera at `position` that
// looks at `lookAt`, with a vertical field of view `fov` (deg) and `aspect`
// (width / height). { x, y } are -1..1 in the frame; `z` is the depth in m
// (negative behind the camera).
export function screenPoint(position, lookAt, point, fov, aspect) {
  let f = [lookAt[0] - position[0], lookAt[1] - position[1], lookAt[2] - position[2]];
  const fl = Math.hypot(f[0], f[1], f[2]) || 1;
  f = [f[0] / fl, f[1] / fl, f[2] / fl];
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / rl, 0, r[2] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [point[0] - position[0], point[1] - position[1], point[2] - position[2]];
  const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const t = Math.tan((fov * Math.PI) / 360);
  if (Math.abs(z) < 1e-9) return { x: 0, y: 0, z: 0 };
  return { x: (d[0] * r[0] + d[2] * r[2]) / (z * t * aspect), y: (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (z * t), z };
}

// Pure: how much of a feature the player can see. 11 points on the feature:
// `inFrame` is the part in the frame, `clear` the part in the frame and not
// behind the skater's body (a box from her feet to her top). 0..1 each.
export function featureView(position, lookAt, skaterPosition, feature, fov, aspect, k = FEATURE_VIEW) {
  const feet = screenPoint(position, lookAt, skaterPosition, fov, aspect);
  const top = screenPoint(position, lookAt, [skaterPosition[0], skaterPosition[1] + k.bodyTop, skaterPosition[2]], fov, aspect);
  const half = feet.z > 0 ? k.bodyHalf / (feet.z * Math.tan((fov * Math.PI) / 360) * aspect) : 0;
  const N = 10;
  let inFrame = 0;
  let clear = 0;
  for (let i = 0; i <= N; i += 1) {
    const p = [0, 1, 2].map((j) => feature.a[j] + ((feature.b[j] - feature.a[j]) * i) / N);
    const q = screenPoint(position, lookAt, p, fov, aspect);
    if (!(q.z > 0) || Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue;
    inFrame += 1;
    const behind = feet.z > 0 && q.z > feet.z && Math.abs(q.x - feet.x) < half && q.y > Math.min(feet.y, top.y) && q.y < Math.max(feet.y, top.y);
    if (!behind) clear += 1;
  }
  return { inFrame: inFrame / (N + 1), clear: clear / (N + 1) };
}

export function createFollowCamera(camera, { cameraBoundary, RAPIER, world, skater, props = [], canopy: canopyOn = true, compactCanopy = false, fence = null, motion = () => ({}), features = [], lead: leadOn = true }) {
  // The first pose uses the tuning for the screen shape, so a tall screen
  // does not start at the landscape pose and ease in after each reset.
  let state = createCameraState(skater, framingFor(camera.aspect));
  let fx = createCameraFx();
  let offsets = cameraFxOffsets(fx, FX_TUNING);
  const canopy = compactCanopy ? createCompactCanopyIndex(props) : createCanopyIndex(canopyVolumes(props));
  const rayGroups = collisionGroups(ALL_GROUPS, GROUP.wall | GROUP.ground | GROUP.ledge);
  const origin = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const candidate = new THREE.Vector3();
  let look = createLook();
  let lastHit = null;
  let lastCanopyHit = null;
  let allowed = Infinity;
  let shake = createShake();
  let fovBoost = 0;
  let forcedBoost = null;
  let shakeAt = null;
  let swing = 0;
  // True until the first update after the start or a reset: a camera cut.
  // A wall or the fence at the skater then swings the camera in that frame,
  // not at swingRate: at the rate, the camera was on her back for 0.2 s (#746).
  let cut = true;
  // The lead to the next skate feature (#474): the orbit offset, the feature,
  // the side of the skater that shows it, and what the player sees of it.
  let lead = 0;
  let next = null;
  let leadSide = 0;
  let seen = null;
  if (camera.isPerspectiveCamera && camera.userData.baseFov === undefined) camera.userData.baseFov = camera.fov;

  function wallDistance(cam, pivot) {
    origin.set(pivot[0], pivot[1], pivot[2]);
    dir.set(cam.position[0] - pivot[0], cam.position[1] - pivot[1], cam.position[2] - pivot[2]);
    const len = dir.length();
    if (len < 1e-6) return Infinity;
    dir.divideScalar(len);
    const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = world.castRay(ray, len, true, undefined, rayGroups);
    const distance = hit ? (hit.timeOfImpact ?? hit.toi) : Infinity;
    return cameraBoundary ? Math.min(distance, cameraBoundary(pivot, cam.position)) : distance;
  }

  function applyOffset(right, up) {
    const start = camera.position.toArray();
    candidate.set(right, up, 0).applyQuaternion(camera.quaternion).add(camera.position);
    const movement = { position: candidate.toArray() };
    const length = Math.hypot(right, up);
    const distance = wallDistance(movement, start);
    const free = resolveClip(Infinity, length, distance, 0);
    camera.position.lerp(candidate, free / length);
  }

  // The distance from the pivot to the first tree volume that stops the
  // camera on the ray to a camera point, or Infinity.
  function leavesAt(pivot, position, clearance = false) {
    if (!canopyOn || !canopy.count) return Infinity;
    const near = canopyNear(camera.aspect);
    return canopy.distance(pivot, position, near, near + CAMERA.clipMargin, clearance);
  }

  // The blockers on the ray from the pivot to a camera point: the walls
  // (Rapier), the edge fence and the tree canopies.
  function blockers(pivot, position) {
    const wall = Math.min(wallDistance({ position }, pivot), fenceRayDistance(fence, pivot, position));
    // A tree volume very near the pivot: the skater is at the edge of a low
    // crown or of the clearance of a trunk. That volume would put the camera
    // on her, so only its bark stops the camera (#474).
    const leaves = leavesAt(pivot, position);
    return { wall, leaves, distance: Math.min(wall, leaves) };
  }

  // The room for the swing on the ray from the pivot to a camera point: the
  // blockers, and also the trunk clearance of a tree at the skater (#748).
  // The clip does not stop at that clearance (the camera would be on her,
  // #474), so the swing must turn the camera away from the trunk.
  function swingRoom(pivot, position, clip = blockers(pivot, position).distance) {
    return Math.min(clip, leavesAt(pivot, position, true));
  }

  // The side (+1 or -1) of the skater for a feature dead ahead: the side
  // where the lead is clear at more of 3 points nearer the feature, the
  // last at FEATURE_VIEW.near from it. 0 on a tie: leadTarget picks.
  function sideAhead(current, next, target, view, k) {
    const dx = next.point[0] - current.position[0];
    const dz = next.point[2] - current.position[2];
    const h = Math.hypot(dx, dz);
    if (!(h > FEATURE_VIEW.near)) return 0;
    let score = 0;
    for (const f of [2 / 3, 1 / 3, 0]) {
      const d = FEATURE_VIEW.near + (next.distance - FEATURE_VIEW.near) * f;
      const t = Math.max(0, 1 - d / h);
      const ahead = { ...current, position: [current.position[0] + dx * t, current.position[1], current.position[2] + dz * t] };
      for (const side of [1, -1]) {
        const offset = leadTarget({ ...target, distance: d }, { ...view, side });
        const goal = cameraGoal(ahead, state.yaw, k, { yaw: look.yaw + offset, pitch: look.pitch }).position;
        if (offset === 0 || blockers(cameraPivot(ahead), goal).distance === Infinity) score += side;
      }
    }
    return Math.sign(score);
  }

  // `extraFov` is the #253 zoom punch (deg) on top of the base and the boost.
  function applyFeel(current, dt, extraFov = 0) {
    const policy = motionPolicy(motion());
    if (!policy.shake) shake = createShake();
    else shake = shakeAt === null ? stepShake(shake, dt) : { ...shake, t: shakeAt };
    const a = shakeAngles(shake);
    if (a.pitch || a.yaw || a.roll) {
      camera.rotateX(a.pitch);
      camera.rotateY(a.yaw);
      camera.rotateZ(a.roll);
    }
    if (camera.isPerspectiveCamera) {
      const target = forcedBoost ?? (policy.fov ? fovTarget(current.speed ?? 0) : 0);
      fovBoost = forcedBoost ?? stepFov(fovBoost, target, dt);
      const fov = camera.userData.baseFov + fovBoost + extraFov;
      if (Math.abs(fov - camera.fov) > 1e-4) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
  }

  return {
    // `lookDelta` is { yaw, pitch } in rad for this frame (mapLook), or null.
    // `events` are the sim events since the last frame. `fxOpts.reduced`
    // keeps only a smaller speed FOV (prefers-reduced-motion, ?camfx=0).
    update(current, dt, lookDelta = null, events = [], fxOpts = {}) {
      look = stepLook(look, lookDelta ?? NO_LOOK, dt);
      const k = framingFor(camera.aspect);
      const pivot = cameraPivot(current);
      // The lead to the next feature. Off on vert, while the player turns the
      // camera, and while a wall swings the camera. Slow with reduced motion.
      next = features.length ? pickFeature(current, features, next?.feature.id ?? null) : null;
      const fov = camera.userData.baseFov ?? camera.fov ?? 60;
      const still = motion().reducedMotion || fxOpts.reduced;
      let want = 0;
      if (leadOn && next && !isVert(current) && swing === 0 && look.yaw === 0 && look.pitch === 0) {
        const base = cameraGoal(current, state.yaw, k, look);
        const range = Math.hypot(base.position[0] - current.position[0], base.position[2] - current.position[2]);
        const target = { distance: next.distance, angle: wrapAngle(current.yaw + next.bearing - state.yaw), y: next.point[1] - current.position[1] };
        // The side of the skater for the feature: the side of the middle of
        // the feature, so a rail at an angle does not cross behind her. For
        // a rail dead ahead, the side where the lead now shows it: a lead
        // from the last feature does not cross behind her, where her body
        // covers the rail.
        const f = next.feature;
        const mx = (f.a[0] + f.b[0]) / 2 - current.position[0];
        const mz = (f.a[2] + f.b[2]) / 2 - current.position[2];
        const sideSlop = 0.03;
        const midYaw = yawFromHeading(mx, mz);
        const midAngle = wrapAngle(midYaw - state.yaw);
        const midDistance = Math.hypot(mx, mz);
        const mid = sideAngle(midDistance, midAngle, range);
        const shownNow = Math.abs(lead) > 1e-3 ? Math.sign(sideAngle(target.distance, target.angle - lead, range)) : 0;
        const halfWidth = Math.atan(Math.tan((fov * Math.PI) / 360) * camera.aspect);
        const view = { range, height: k.height, halfWidth, side: Math.abs(mid) > sideSlop ? Math.sign(mid) : shownNow || leadSide };
        // On an oblique approach the rail's middle can cross the heading
        // before the smoothed camera catches up. Aim for the side it will
        // occupy, so the lead doesn't turn back through the skater (#636).
        const bearing = wrapAngle(midYaw - current.yaw);
        const spread = wrapAngle(bearing - next.bearing);
        const side = Math.sign(spread);
        if (f.kind === "rail" && Math.abs(spread) > sideSlop && side * bearing >= -sideSlop &&
            side * mid < 0 && Math.abs(mid) < halfWidth * FEATURE_VIEW.frame) {
          view.side = side;
          target.distance = midDistance;
          target.y = (f.a[1] + f.b[1]) / 2 - current.position[1];
          target.angle = midAngle;
        }
        // A rail dead ahead with no side yet: the side where the lead stays
        // clear nearer the rail, where the lead is largest. A tree beside
        // the line can block one side only there (#474).
        want = leadTarget(target, view);
        if (want !== 0 && view.side === 0) {
          view.side = sideAhead(current, next, target, view, k);
          if (view.side !== 0) want = leadTarget(target, view);
        }
        // The lead does not go where a wall, the fence or a tree blocks the
        // camera: try the other side of the skater, then no lead.
        if (want !== 0) {
          const clearAt = (offset) => blockers(pivot, cameraGoal(current, state.yaw, k, { yaw: look.yaw + offset, pitch: look.pitch }).position).distance === Infinity;
          if (!clearAt(want)) {
            const shown = Math.sign(sideAngle(target.distance, target.angle - want, range)) || 1;
            const other = leadSide === 0 ? leadTarget(target, { ...view, side: -shown }) : 0;
            want = other !== 0 && Math.sign(other) !== Math.sign(want) && clearAt(other) ? other : 0;
          }
          // The side of the skater where the lead shows the feature.
          if (want !== 0) leadSide = Math.sign(sideAngle(target.distance, target.angle - want, range)) || leadSide;
        }
      }
      // The side holds while a lead is on, so the camera does not change sides.
      if (want === 0 && Math.abs(lead) < 1e-3) leadSide = 0;
      lead = leadOn ? stepLead(lead, want, dt, leadTuning(Boolean(still))) : 0;
      const orbit = (offset) => (offset + lead === 0 ? look : { yaw: look.yaw + offset + lead, pitch: look.pitch });
      state = stepCamera(state, current, dt, k, orbit(swing));
      let hits = blockers(pivot, state.position);
      let full = Math.hypot(state.position[0] - pivot[0], state.position[1] - pivot[1], state.position[2] - pivot[2]);
      // Swing around the skater when a blocker is close (not on vert, where
      // the orbit yaw holds). The probes test the camera goal at each offset.
      if (!isVert(current) && (swing !== 0 || swingRoom(pivot, state.position, hits.distance) < CAMERA.swingBelow * full)) {
        const goalAt = (offset) => cameraGoal(current, state.yaw, k, orbit(offset)).position;
        const g = goalAt(0);
        const range = Math.hypot(g[0] - pivot[0], g[1] - pivot[1], g[2] - pivot[2]);
        const target = chooseSwing((offset) => swingRoom(pivot, goalAt(offset)), range, swing);
        // The first frame after a cut goes to the clear side at once (#746).
        const next = stepSwing(swing, target, cut ? Infinity : dt);
        if (next !== swing) {
          state = { ...state, position: orbitAbout(state.position, current.position, next - swing) };
          swing = next;
          hits = blockers(pivot, state.position);
          full = Math.hypot(state.position[0] - pivot[0], state.position[1] - pivot[1], state.position[2] - pivot[2]);
        }
      }
      cut = false;
      lastHit = Number.isFinite(hits.wall) ? hits.wall : null;
      lastCanopyHit = Number.isFinite(hits.leaves) ? hits.leaves : null;
      allowed = resolveClip(allowed, full, hits.distance, dt);
      let placed = placeCamera(state, pivot, allowed);
      // A camera pulled in on its ray (in front of a wall, or on its way
      // out again) can be in a crown that the full ray goes through and
      // out of. The crown then holds the camera at `canopyNear` (#731). The
      // test point is not nearer than that, so the camera does not go out
      // into the crown and back in again.
      if (allowed < full) {
        const reach = Math.min(full, Math.max(allowed, canopyNear(camera.aspect) + CAMERA.clipMargin + CLIP_PROBE));
        const leaves = leavesAt(pivot, placeCamera(state, pivot, reach).position);
        if (leaves < reach) {
          lastCanopyHit = Math.min(lastCanopyHit ?? Infinity, leaves);
          // Only nearer: the camera does not go out past a wall here.
          allowed = Math.min(allowed, resolveClip(Infinity, full, leaves, dt));
          placed = placeCamera(state, pivot, allowed);
        }
      }
      // The bonk punch: toward the pivot on the clear ray, never past 1 m from it.
      const punch = motionPolicy(motion()).shake ? Math.min(shakePunch(shake), Math.max(0, Math.min(allowed, full) - 1)) : 0;
      const pos = placed.position;
      if (punch > 0) {
        const d = Math.hypot(pos[0] - pivot[0], pos[1] - pivot[1], pos[2] - pivot[2]);
        const f = d > 1e-6 ? (d - punch) / d : 1;
        camera.position.set(pivot[0] + (pos[0] - pivot[0]) * f, pivot[1] + (pos[1] - pivot[1]) * f, pivot[2] + (pos[2] - pivot[2]) * f);
      } else camera.position.set(pos[0], pos[1], pos[2]);
      camera.lookAt(placed.lookAt[0], placed.lookAt[1], placed.lookAt[2]);
      seen = next ? featureView([camera.position.x, camera.position.y, camera.position.z], placed.lookAt, current.position, next.feature, fov, camera.aspect) : null;

      fx = stepCameraFx(fx, current, events, dt, fxOpts, FX_TUNING);
      offsets = cameraFxOffsets(fx, FX_TUNING);
      const clipped = allowed < full - 1e-3;
      if (!clipped && offsets.right !== 0) applyOffset(offsets.right, 0);
      if (!clipped && offsets.up !== 0) applyOffset(0, offsets.up);
      if (offsets.roll !== 0) camera.rotateZ(offsets.roll);
      applyFeel(current, dt, offsets.fov);
    },
    // A simulation tick: the skater before and after. A bonk starts a shake.
    observe(prev, next) {
      if (!motionPolicy(motion()).shake) return;
      const { bonk } = feelTriggers(prev, next);
      if (bonk > 0) shake = startShake(shake, bonk);
    },
    // The screenshot hooks: a shake of strength 0..1 now (`hold`: keep it
    // at that age in s), and a held field-of-view boost in degrees (null to
    // let go).
    bump(strength = 1, hold = null) {
      shakeAt = hold === null ? null : Number(hold);
      if (motionPolicy(motion()).shake) shake = startShake(createShake(), strength);
    },
    holdFov(boost) {
      forcedBoost = boost == null ? null : Number(boost);
    },
    get feel() {
      return { fovBoost, fov: camera.fov, shake: { ...shake, ...shakeAngles(shake) } };
    },
    reset(current) {
      state = createCameraState(current, framingFor(camera.aspect));
      fx = createCameraFx();
      offsets = cameraFxOffsets(fx, FX_TUNING);
      look = createLook();
      allowed = Infinity;
      swing = 0;
      cut = true;
      lead = 0;
      next = null;
      leadSide = 0;
      seen = null;
      shake = createShake();
      fovBoost = 0;
    },
    get state() {
      return state;
    },
    get look() {
      return look;
    },
    // The effect offsets of the last frame: { fov, right, up, roll, flash }.
    // `fov` is the zoom punch only (the speed FOV is `feel.fovBoost`).
    get fx() {
      return offsets;
    },
    // The orbit offset (rad) of the swing around a close blocker.
    get swing() {
      return swing;
    },
    // The next skate feature (#474), or null: its id and kind, the distance
    // (m) and the bearing (rad) from the skater, the lead (rad), and the part
    // of it in the frame and clear of the skater (0..1 each).
    get feature() {
      return next ? { id: next.feature.id, object: next.feature.object, kind: next.feature.kind, distance: next.distance, bearing: next.bearing, lead, ...seen } : { id: null, lead };
    },
    get lastHit() {
      return lastHit;
    },
    get lastCanopyHit() {
      return lastCanopyHit;
    },
    // The canopy volumes, for the Playwright tests.
    canopy,
  };
}
