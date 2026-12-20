import { beforeAll, expect, test } from "vitest";
import * as THREE from "three";
import { world } from "../../e2e/skate-objects-ride.js";
import { createPhysicsWorld, initPhysics } from "../physics/world.js";
import { treeTrunkRadius } from "../level/geo/trees.js";
import { createSkater, stepSkater } from "../sim/skate/skater.js";
import { SKATE } from "../sim/skate/constants.js";
import { createFollowCamera } from "./follow-camera.js";

// The follow camera of the Eastside level with no browser: the level, its
// walls (Rapier), its trees and its fence are those of the page. The frame
// rate is a parameter, so a result does not depend on the renderer.

let RAPIER;
let physics;

beforeAll(async () => {
  RAPIER = await initPhysics();
  physics = createPhysicsWorld(RAPIER, world().level);
}, 120000);

// `hz`: the camera frames for each second. The simulation runs at 60 Hz:
// one tick for each frame at 60, two at 30, one for each second frame at 120.
// `onFrame(camera, skater, follow)` runs after each camera frame.
function ride({ position, yaw, frames, input = {}, hz = 60 }, onFrame) {
  const { level, env, skaterEnv } = world();
  let s = createSkater(level, { position, yaw });
  const camera = new THREE.PerspectiveCamera(60, 1280 / 720);
  const follow = createFollowCamera(camera, { RAPIER, world: physics.world, skater: s, props: env.props, fence: env.fence });
  let debt = 0;
  for (let tick = 0; tick < frames; ) {
    debt += 60 / hz;
    for (; debt >= 1 && tick < frames; debt -= 1, tick += 1) s = stepSkater(s, input, 1 / 60, env, skaterEnv);
    follow.update(s, 1 / hz, null, []);
    onFrame(camera, s, follow);
  }
}

// #746: e2e/camera-pushin.spec.js starts a ride 0.4 m from the east fence.
// The camera goal behind the skater is outside the fence. Before the fix
// the camera swung to the clear side at swingRate, and the clip held it at
// her back until then: 13 frames nearer than 3 m at 60 Hz (0.80 m on the
// first frame, 1.13 m on frame 6, the value of the hardware GPU run).
test.each([30, 60, 120])("a ride that starts at the east fence: the camera is not on the skater on any frame at %i Hz (#746)", (hz) => {
  const { env } = world();
  const x = env.fence.maxX - 0.4;
  const z = 176;
  const y = env.sampleGround(x, z).height;
  const distances = [];
  let past = 0;
  ride({ position: [x, y, z], yaw: Math.PI / 2 + 0.6, frames: 90, input: { push: true }, hz }, (camera, s) => {
    const p = camera.position;
    distances.push(Math.hypot(p.x - s.position[0], p.y - s.position[1] - 1, p.z - s.position[2]));
    if (p.x >= env.fence.maxX) past += 1;
  });
  expect(distances.length).toBeGreaterThanOrEqual(45);
  // Measured on 2026-12-20: 3.49 m, 3.48 m and 3.48 m (5.88 m on the first frame).
  expect(Math.min(...distances)).toBeGreaterThan(3);
  expect(past).toBe(0);
});

// #748: e2e/nia.spec.js stops the skater 1.37 m from the grove pine. The
// trunk is on the line to the camera behind her, so the camera swings. With
// the `near` exception of #474 (PR #722) the swing probes stopped only at
// the bark of a tree that near: the swing ended 0.956 m from the trunk axis,
// with the trunk against her side on the screen. Before #722: 1.204 m.
test("the grove pine: the camera swings until the trunk clears the skater's width, and stays off her (#748)", () => {
  const pine = { x: 349.54, z: -67.75, kind: "tree_tall", species: "pine", scale: 1.3 };
  const { env } = world();
  expect(env.props.some((p) => Math.hypot(p.x - pine.x, p.z - pine.z) < 0.01)).toBe(true);
  const position = [348.25, env.sampleGround(348.25, -67.28).height, -67.28];
  const need = treeTrunkRadius(pine) + SKATE.bodyRadius;
  let nearest = Infinity;
  let clearance = 0;
  let distance = 0;
  ride({ position, yaw: -2.96213, frames: 120 }, (camera, s) => {
    const dx = camera.position.x - s.position[0];
    const dz = camera.position.z - s.position[2];
    distance = Math.hypot(dx, dz);
    clearance = Math.abs(dx * (pine.z - s.position[2]) - dz * (pine.x - s.position[0])) / distance;
    nearest = Math.min(nearest, Math.hypot(dx, camera.position.y - s.position[1] - 1, dz));
  });
  // Measured on 2026-12-20: 1.204 m, the value before PR #722. The need is 1.054 m.
  expect(clearance).toBeGreaterThan(need);
  expect(distance).toBeGreaterThan(3);
  // The trunk clearance does not clip the camera: it is never on the skater (#474).
  expect(nearest).toBeGreaterThan(3);
});
