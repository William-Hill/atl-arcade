import { beforeEach, expect, test, vi } from "vitest";
import * as THREE from "three";
import { FEATURE_VIEW, coverDistance, createFollowCamera, featureView, leadTarget, leadTuning, nearestOnFeature, pickFeature, screenPoint, sideAngle, skateFeatures, stepLead } from "./follow-camera.js";
import { cameraPivot, createCameraState } from "../sim/camera.js";

const offsets = vi.hoisted(() => ({ right: 0, up: 0, roll: 0, fov: 0, flash: 0 }));
vi.mock("../sim/camera-fx.js", () => ({
  CAMERA_FX: {},
  createCameraFx: () => ({}),
  stepCameraFx: (fx) => fx,
  cameraFxOffsets: () => offsets,
}));

beforeEach(() => Object.assign(offsets, { right: 0, up: 0, roll: 0, fov: 0 }));

function setup(hits = []) {
  const skater = { position: [0, 0, 0], yaw: 0, speed: 0 };
  const camera = new THREE.PerspectiveCamera(60);
  const castRay = vi.fn(() => hits.shift() ?? null);
  const RAPIER = { Ray: class { constructor(origin, dir) { Object.assign(this, { origin, dir }); } } };
  const follow = createFollowCamera(camera, { RAPIER, world: { castRay }, skater });
  const base = new THREE.Vector3(...createCameraState(skater).position);
  return { camera, castRay, base, update: () => follow.update(skater, 1 / 60) };
}

test.each([1, -1])("limits signed local offsets and starts the up query after the right movement (%s)", (sign) => {
  offsets.right = sign * 0.2;
  offsets.up = sign * 0.3;
  const { camera, castRay, base, update } = setup([null, { timeOfImpact: 0.1 }, { toi: 0.15 }]);
  update();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const afterRight = base.clone().addScaledVector(right, sign * 0.05);
  expect(new THREE.Vector3(...Object.values(castRay.mock.calls[1][0].origin)).distanceTo(base)).toBeLessThan(1e-10);
  expect(new THREE.Vector3(...Object.values(castRay.mock.calls[2][0].origin)).distanceTo(afterRight)).toBeLessThan(1e-10);
  expect(camera.position.distanceTo(afterRight.addScaledVector(up, sign * 0.1))).toBeLessThan(1e-10);
});

test("unobstructed offsets retain their full local movement", () => {
  offsets.right = -0.2;
  offsets.up = 0.3;
  const { camera, base, update } = setup();
  update();
  const expected = base.add(new THREE.Vector3(-0.2, 0.3, 0).applyQuaternion(camera.quaternion));
  expect(camera.position.distanceTo(expected)).toBeLessThan(1e-10);
});

test("zero offsets make no additional queries", () => {
  const { camera, castRay, base, update } = setup();
  update();
  expect(castRay).toHaveBeenCalledTimes(1);
  expect(camera.position.distanceTo(base)).toBeLessThan(1e-10);
});

test("clipped cameras suppress movement offsets", () => {
  offsets.right = 0.2;
  offsets.up = -0.3;
  const { camera, castRay, base, update } = setup([{ timeOfImpact: 1 }]);
  update();
  // The close wall also makes the swing probes (#257 merge: the epic swing
  // around a close blocker), but each ray starts at the skater pivot: no
  // ray starts at the camera for an offset movement.
  const pivot = new THREE.Vector3(...cameraPivot({ position: [0, 0, 0], yaw: 0, speed: 0 }));
  for (const [ray] of castRay.mock.calls) expect(new THREE.Vector3(...Object.values(ray.origin)).distanceTo(pivot)).toBeLessThan(1e-10);
  expect(camera.position.distanceTo(base)).toBeGreaterThan(1);
});

test("a blocker at the movement origin prevents movement", () => {
  offsets.right = 0.2;
  const { camera, base, update } = setup([null, { timeOfImpact: 0 }]);
  update();
  expect(camera.position.distanceTo(base)).toBeLessThan(1e-10);
});

// --- The next skate feature (#474) ----------------------------------------

// heading(0) is +x. A 3 m rail on the x axis, `d` m ahead of the origin.
const railAt = (d, z = 0) => ({ id: "rail:object:r:top", object: "r", kind: "rail", a: [d, 0.3, z], b: [d + 3, 0.3, z] });
const at = (x = 0, z = 0, yaw = 0) => ({ position: [x, 0, z], yaw, speed: 5, velocity: [5 * Math.cos(yaw), 0, -5 * Math.sin(yaw)], state: "rolling" });

test("skateFeatures keeps the placed grind edges and the ramps", () => {
  const grindables = [
    { id: "rail:object:rack:top", feature: "rack", points: [[0, 1, 0], [1, 1, 0], [3, 1, 0]] },
    { id: "ledge:curb:w1", feature: "w1", points: [[0, 0, 0], [9, 0, 0]] },
  ];
  const placements = [{ id: "ramp:1", kind: "ramp", position: [5, 0, 5] }, { id: "rack", kind: "rail", position: [1, 0, 0] }];
  expect(skateFeatures(grindables, placements)).toEqual([
    { id: "rail:object:rack:top", object: "rack", kind: "rail", a: [0, 1, 0], b: [3, 1, 0] },
    { id: "ramp:1", object: "ramp:1", kind: "ramp", a: [5, 0, 5], b: [5, 0, 5] },
  ]);
  expect(skateFeatures()).toEqual([]);
});

test("nearestOnFeature stays on the segment", () => {
  const f = railAt(4);
  expect(nearestOnFeature(f, [0, 0, 2])).toEqual([4, 0.3, 0]);
  expect(nearestOnFeature(f, [5, 0, 2])).toEqual([5, 0.3, 0]);
  expect(nearestOnFeature(f, [20, 0, 2])).toEqual([7, 0.3, 0]);
});

test("pickFeature takes the nearest feature in the cone ahead", () => {
  const ahead = railAt(8);
  const far = { ...railAt(14, 1), id: "far" };
  const behind = { ...railAt(-12), id: "behind" };
  const got = pickFeature(at(), [far, behind, ahead]);
  expect(got.feature).toBe(ahead);
  expect(got.distance).toBeCloseTo(8);
  expect(got.bearing).toBeCloseTo(0);
  expect(pickFeature(at(), [behind])).toBeNull();
  expect(pickFeature(at(), [railAt(FEATURE_VIEW.far + 1)])).toBeNull();
  expect(pickFeature(at(), [railAt(0.5)])).toBeNull();
});

test("pickFeature gives the bearing in the sense of the yaw", () => {
  // heading(yaw) is [cos, 0, -sin]: a point at -z is at a positive yaw.
  const left = { id: "left", object: "left", kind: "ramp", a: [5, 0, -5], b: [5, 0, -5] };
  expect(pickFeature(at(), [left]).bearing).toBeCloseTo(Math.PI / 4);
  expect(pickFeature(at(0, 0, Math.PI / 4), [left]).bearing).toBeCloseTo(0);
});

test("pickFeature keeps the current feature in a wider cone and skips the rail under the skates", () => {
  const side = { id: "side", object: "side", kind: "ramp", a: [4, 0, -6], b: [4, 0, -6] };
  const angle = Math.atan2(6, 4);
  expect(angle).toBeGreaterThan(FEATURE_VIEW.cone);
  expect(angle).toBeLessThan(FEATURE_VIEW.keepCone);
  expect(pickFeature(at(), [side])).toBeNull();
  expect(pickFeature(at(), [side], "side").feature).toBe(side);
  const rail = railAt(2);
  expect(pickFeature({ ...at(), state: "grind", grind: { id: rail.id } }, [rail])).toBeNull();
});

test("coverDistance is the ground the body hides ahead of the skater", () => {
  // Camera 6.6 m back and 2.8 m up, body top 1.7 m, rail 0.3 m: 8.4 m.
  expect(coverDistance(6.6, 2.8, 0.3)).toBeCloseTo(8.4);
  expect(coverDistance(6.6, 2.8, 1.8)).toBe(0);
  expect(coverDistance(6.6, 1.6, 0)).toBe(Infinity);
});

const WIDE = { range: 6.6, height: 2.8, halfWidth: Math.atan(Math.tan(Math.PI / 6) * (16 / 9)), side: 0 };
const TALL = { range: 5.5, height: 2.2, halfWidth: Math.atan(Math.tan(Math.PI / 6) * (393 / 852)), side: 0 };

test.each([["wide", WIDE], ["tall", TALL]])("leadTarget shows a covered feature at the side of the skater (%s)", (_name, view) => {
  const target = { distance: 5, angle: 0, y: 0.3 };
  const lead = leadTarget(target, view);
  expect(lead).not.toBe(0);
  expect(Math.abs(lead)).toBeLessThanOrEqual(FEATURE_VIEW.max);
  const shown = Math.abs(sideAngle(target.distance, target.angle - lead, view.range));
  expect(shown).toBeCloseTo(Math.atan(FEATURE_VIEW.bodyHalf / view.range) + FEATURE_VIEW.clear, 5);
  expect(shown).toBeLessThan(view.halfWidth);
  // The side is the choice of the caller.
  expect(Math.sign(sideAngle(5, -leadTarget(target, { ...view, side: 1 }), view.range))).toBe(1);
  expect(Math.sign(sideAngle(5, -leadTarget(target, { ...view, side: -1 }), view.range))).toBe(-1);
});

test("leadTarget is 0 for a feature in view, far ahead or above the skater", () => {
  expect(leadTarget({ distance: 20, angle: 0, y: 0.3 }, WIDE)).toBe(0);
  expect(leadTarget({ distance: 6, angle: 0.4, y: 0.3 }, WIDE)).toBe(0);
  expect(leadTarget({ distance: 6, angle: 0, y: 2 }, WIDE)).toBe(0);
  expect(leadTarget(null, WIDE)).toBe(0);
});

test("leadTarget turns toward a feature out of the frame, to the limit", () => {
  for (const sign of [1, -1]) {
    const target = { distance: 12, angle: sign * 0.45, y: 0.3 };
    expect(Math.abs(sideAngle(12, target.angle, TALL.range))).toBeGreaterThan(TALL.halfWidth);
    const lead = leadTarget(target, TALL);
    expect(Math.sign(lead)).toBe(sign);
    expect(Math.abs(sideAngle(12, target.angle - lead, TALL.range))).toBeCloseTo(TALL.halfWidth * FEATURE_VIEW.frame, 5);
  }
  expect(leadTarget({ distance: 12, angle: 1.2, y: 0.3 }, TALL)).toBe(FEATURE_VIEW.max);
});

test("stepLead is smooth, has a speed limit and a deadband", () => {
  const dt = 1 / 60;
  expect(stepLead(0, 0.4, dt)).toBeCloseTo(FEATURE_VIEW.rate * dt);
  expect(stepLead(0.2, 0.2 + FEATURE_VIEW.deadband / 2, dt)).toBe(0.2);
  expect(stepLead(0.01, 0, dt)).toBeLessThan(0.01);
  let lead = 0;
  for (let i = 0; i < 240; i += 1) lead = stepLead(lead, 0.3, dt);
  expect(Math.abs(lead - 0.3)).toBeLessThanOrEqual(FEATURE_VIEW.deadband);
  for (let i = 0; i < 240; i += 1) lead = stepLead(lead, 0, dt);
  expect(lead).toBe(0);
});

test("screenPoint puts the look point at the center and keeps the sides", () => {
  const cam = [-6, 3, 0];
  const look = [0, 1, 0];
  const center = screenPoint(cam, look, look, 60, 16 / 9);
  expect(center.x).toBeCloseTo(0);
  expect(center.y).toBeCloseTo(0);
  expect(center.z).toBeGreaterThan(0);
  // The camera looks along +x: +z is at the right of the screen.
  expect(screenPoint(cam, look, [0, 1, 2], 60, 16 / 9).x).toBeGreaterThan(0);
  expect(screenPoint(cam, look, [0, 2, 0], 60, 16 / 9).y).toBeGreaterThan(0);
  expect(screenPoint(cam, look, [-10, 1, 0], 60, 16 / 9).z).toBeLessThan(0);
  // The same projection as Three.js.
  const camera = new THREE.PerspectiveCamera(60, 16 / 9);
  camera.position.set(...cam);
  camera.lookAt(...look);
  camera.updateMatrixWorld();
  const p = new THREE.Vector3(3, 0.3, 1.5).project(camera);
  const q = screenPoint(cam, look, [3, 0.3, 1.5], 60, 16 / 9);
  expect(q.x).toBeCloseTo(p.x, 6);
  expect(q.y).toBeCloseTo(p.y, 6);
});

test("featureView: the skater covers a rail dead ahead, and a camera at her side shows it", () => {
  const rail = railAt(4);
  const behind = featureView([-6.6, 2.8, 0], [2, 1, 0], [0, 0, 0], rail, 60, 16 / 9);
  expect(behind.inFrame).toBe(1);
  expect(behind.clear).toBe(0);
  const a = 0.35;
  const side = featureView([-6.6 * Math.cos(a), 2.8, 6.6 * Math.sin(a)], [2 * Math.cos(a), 1, -2 * Math.sin(a)], [0, 0, 0], rail, 60, 16 / 9);
  expect(side.clear).toBe(1);
  expect(featureView([-6.6, 2.8, 0], [2, 1, 0], [0, 0, 0], railAt(-30), 60, 16 / 9)).toEqual({ inFrame: 0, clear: 0 });
});

// A follow camera on a skater that rolls along +x toward a rail dead ahead.
function ride({ features, aspect = 16 / 9, motion, lead, fxOpts, castRay = () => null, frames = 90 }) {
  let skater = at(0);
  const camera = new THREE.PerspectiveCamera(60, aspect);
  const RAPIER = { Ray: class { constructor(origin, dir) { Object.assign(this, { origin, dir }); } } };
  const follow = createFollowCamera(camera, { RAPIER, world: { castRay }, skater, features, motion, lead });
  let most = 0;
  for (let i = 0; i < frames; i += 1) {
    skater = { ...skater, position: [skater.position[0] + 5 / 60, 0, 0] };
    const before = JSON.stringify(skater);
    follow.update(skater, 1 / 60, null, [], fxOpts);
    // The camera reads the skater and does not change her.
    expect(JSON.stringify(skater)).toBe(before);
    most = Math.max(most, Math.abs(follow.feature.lead));
  }
  return { follow, camera, most, position: camera.position.toArray(), quaternion: camera.quaternion.toArray() };
}

test.each([["wide", 16 / 9], ["tall", 393 / 852]])("the lead shows a rail dead ahead (%s)", (_name, aspect) => {
  const features = [railAt(14)];
  const off = ride({ features, aspect, lead: false });
  expect(off.follow.feature).toMatchObject({ id: "rail:object:r:top", kind: "rail", lead: 0 });
  expect(off.follow.feature.clear).toBeLessThan(0.5);
  const on = ride({ features, aspect });
  expect(Math.abs(on.follow.feature.lead)).toBeGreaterThan(0.1);
  expect(on.most).toBeLessThanOrEqual(FEATURE_VIEW.max + 1e-9);
  expect(on.follow.feature.clear).toBe(1);
  expect(on.follow.feature.inFrame).toBe(1);
});

test("with no feature the camera is the same as before, and it has no lead", () => {
  const none = ride({ features: [] });
  const off = ride({ features: [railAt(14)], lead: false });
  expect(none.follow.feature).toEqual({ id: null, lead: 0 });
  expect(off.position).toEqual(none.position);
  expect(off.quaternion).toEqual(none.quaternion);
});

test("leadTuning: reduced motion keeps the targets and the limit, with a lower speed", () => {
  expect(leadTuning(false)).toBe(FEATURE_VIEW);
  const slow = leadTuning(true);
  expect(slow).toMatchObject({ rate: 0.25, smoothing: 3, max: FEATURE_VIEW.max, deadband: FEATURE_VIEW.deadband, clear: FEATURE_VIEW.clear });
  expect(leadTuning(true)).toBe(slow);
  // A reduced rate of 0 gives no lead; a rate above the normal rate does not make the lead faster.
  expect(stepLead(0, 0.3, 1 / 60, leadTuning(true, { ...FEATURE_VIEW, reducedRate: 0 }))).toBe(0);
  expect(leadTuning(true, { ...FEATURE_VIEW, reducedRate: 5, reducedSmoothing: 50 })).toMatchObject({ rate: FEATURE_VIEW.rate, smoothing: FEATURE_VIEW.smoothing });
  // One second toward a far target: 0.25 rad at most, against 0.7 rad.
  const after = (k) => Array.from({ length: 60 }).reduce((lead) => stepLead(lead, 0.42, 1 / 60, k), 0);
  expect(after(slow)).toBeLessThanOrEqual(0.25 + 1e-9);
  expect(after(slow)).toBeGreaterThan(0.2);
  expect(after(FEATURE_VIEW)).toBeGreaterThan(0.35);
});

// Owner decision of 2026-12-19 (#474): with reduced motion the lead is slow, not 0.
test.each([["the setting", { motion: () => ({ reducedMotion: true }) }], ["the system or ?camfx=0", { fxOpts: { reduced: true } }]])("reduced motion (%s): a slow lead shows a rail dead ahead", (_name, opts) => {
  for (const aspect of [16 / 9, 393 / 852]) {
    const log = rideLog({ features: [railAt(14)], aspect, frames: 130, ...opts }).frames;
    const normal = rideLog({ features: [railAt(14)], aspect, frames: 130 }).frames;
    const speed = (frames) => Math.max(...frames.map((f, i) => Math.abs(f.lead - (i ? frames[i - 1].lead : 0)) * 60));
    expect(speed(log)).toBeLessThanOrEqual(FEATURE_VIEW.reducedRate + 1e-9);
    expect(speed(normal)).toBeGreaterThan(FEATURE_VIEW.reducedRate);
    expect(Math.max(...log.map((f) => Math.abs(f.lead)))).toBeGreaterThan(0.1);
    expect(Math.max(...log.map((f) => Math.abs(f.lead)))).toBeLessThanOrEqual(FEATURE_VIEW.max + 1e-9);
    // From 6 m to 2.5 m before the rail, the player sees it.
    const near = log.filter((f) => f.distance >= 2.5 && f.distance <= 6);
    expect(near.length).toBeGreaterThan(30);
    expect(near.filter((f) => f.clear >= 0.5).length / near.length).toBeGreaterThanOrEqual(0.9);
  }
});

test("reduced motion with ?camlead=0: no lead, and the camera pose does not change", () => {
  const none = ride({ features: [] });
  const still = ride({ features: [railAt(14)], lead: false, motion: () => ({ reducedMotion: true }), fxOpts: { reduced: true } });
  expect(still.most).toBe(0);
  expect(still.position).toEqual(none.position);
  expect(still.quaternion).toEqual(none.quaternion);
});

test("the lead does not go to a side where a wall blocks the camera", () => {
  // A wall at each side: only the ray straight behind the skater is clear.
  const castRay = (ray) => (Math.abs(ray.dir.z) > 0.02 ? { timeOfImpact: 3 } : null);
  const walled = ride({ features: [railAt(14)], castRay });
  expect(walled.most).toBe(0);
  // A wall at one side only: the lead takes the other side.
  const oneSide = ride({ features: [railAt(14)], castRay: (ray) => (ray.dir.z > 0.02 ? { timeOfImpact: 3 } : null) });
  expect(oneSide.most).toBeGreaterThan(0.1);
  expect(oneSide.position[2]).toBeLessThan(0);
});

test("reset clears the lead", () => {
  const { follow } = ride({ features: [railAt(14)] });
  expect(follow.feature.lead).not.toBe(0);
  follow.reset(at(0));
  expect(follow.feature).toEqual({ id: null, lead: 0 });
});

// A planter at one side, then a rail dead ahead (#474, the Ponce line of
// train 2): the lead for the planter must not cross behind the skater to the
// other side for the rail, because the skater covers the rail on the way.
test.each([[2], [-2]])("after a feature at the side (z %d), the lead keeps a rail dead ahead clear", (z) => {
  const planter = { id: "ledge:object:p:front", object: "p", kind: "ledge", a: [4, 0.5, z], b: [7, 0.5, z] };
  const rail = railAt(11);
  for (const aspect of [16 / 9, 393 / 852]) {
    const { frames } = rideLog({ features: [planter, rail], aspect, frames: 110 });
    const approach = frames.filter((f) => f.id === rail.id && f.distance >= 2.5 && f.distance <= 12);
    expect(approach.length).toBeGreaterThan(20);
    const clear = approach.filter((f) => f.clear >= 0.5).length / approach.length;
    expect(clear).toBeGreaterThanOrEqual(0.9);
  }
});

// A tree beside the line, near the rail, on one side (#474, the Ponce rack
// rail after #550 made the trunk volumes wider): the lead shows a rail dead
// ahead from the side of the skater that the trunk does not block.
test.each([[-1], [1]])("a tree beside the line (z %d) does not stop the lead to a rail dead ahead", (z) => {
  const rail = railAt(11);
  const props = [{ kind: "tree_round", species: "oak", x: 4, y: 0, z, yaw: 0 }];
  const share = (frames) => {
    const approach = frames.filter((f) => f.id === rail.id && f.distance >= 2.5 && f.distance <= 12);
    expect(approach.length).toBeGreaterThan(20);
    return approach.filter((f) => f.clear >= 0.5).length / approach.length;
  };
  const wide = rideLog({ features: [rail], aspect: 16 / 9, frames: 110, props }).frames;
  expect(share(wide)).toBeGreaterThanOrEqual(0.9);
  expect(Math.max(...wide.map((f) => Math.abs(f.lead)))).toBeGreaterThan(0.3);
  // The tall screen sees the rail as well as with no tree.
  const tall = (withProps) => share(rideLog({ features: [rail], aspect: 393 / 852, frames: 110, props: withProps }).frames);
  expect(tall(props)).toBe(tall([]));
});

function rideLog({ features, aspect, frames, props = [], motion, fxOpts }) {
  let skater = at(0);
  const camera = new THREE.PerspectiveCamera(60, aspect);
  const RAPIER = { Ray: class { constructor(origin, dir) { Object.assign(this, { origin, dir }); } } };
  const follow = createFollowCamera(camera, { RAPIER, world: { castRay: () => null }, skater, features, props, motion });
  const log = [];
  for (let i = 0; i < frames; i += 1) {
    skater = { ...skater, position: [skater.position[0] + 5 / 60, 0, 0] };
    follow.update(skater, 1 / 60, null, [], fxOpts);
    log.push({ ...follow.feature });
  }
  return { frames: log };
}
