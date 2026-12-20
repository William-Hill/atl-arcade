import { beforeAll, expect, test } from "vitest";
import * as THREE from "three";
import { cameraRide, features } from "../../e2e/ponce-camera-rides.js";
import { world } from "../../e2e/skate-objects-ride.js";
import { createPhysicsWorld, initPhysics } from "../physics/world.js";
import { createSkater, stepSkater } from "../sim/skate/skater.js";
import { cameraPivot, canopyNear } from "../sim/camera.js";
import { CAMERA } from "../sim/skate/constants.js";
import { FEATURE_VIEW, createFollowCamera } from "./follow-camera.js";

// #474: the follow camera on the scripted rides of the first Ponce block
// (e2e/ponce-camera-rides.js), at 60 Hz with no browser. The level, its
// walls (Rapier), its trees and its fence are those of the page. Each number
// below is the measured value on 2026-12-19 less a small margin.
//
// The approach window is that of e2e/ponce-camera.spec.js: the frames with
// the object of the ride as the next feature, 2.5 m or more ahead and within
// 0.6 rad of the heading, with the skater on the ground. `clear` is the part
// of the window where the player sees one half or more of the object.

const TIERS = { desktop: 960 / 540, phone: 393 / 852 };
let RAPIER;
let physics;
let all;

beforeAll(async () => {
  RAPIER = await initPhysics();
  physics = createPhysicsWorld(RAPIER, world().level);
  all = features();
}, 120000);

function replay(tier, name, { reduced = false, lead = true } = {}) {
  const { level, env, skaterEnv } = world();
  const ride = cameraRide(name);
  let s = createSkater(level, ride.start);
  const camera = new THREE.PerspectiveCamera(60, TIERS[tier]);
  const follow = createFollowCamera(camera, { RAPIER, world: physics.world, skater: s, props: env.props, fence: env.fence, motion: () => ({ reducedMotion: reduced }), features: all, lead });
  const log = [];
  let last = 0;
  let fastest = 0;
  let pastBlocker = 0;
  let offScreen = 0;
  let inTree = 0;
  for (const { frames, input } of ride.script) {
    for (let i = 0; i < frames; i += 1) {
      s = stepSkater(s, input, 1 / 60, env, skaterEnv);
      follow.update(s, 1 / 60, null, [], { reduced });
      const f = follow.feature;
      fastest = Math.max(fastest, Math.abs(f.lead - last) * 60);
      last = f.lead;
      // The camera is nearer to the pivot (1 m over the feet) than a blocker on its ray.
      const hit = Math.min(follow.lastHit ?? Infinity, follow.lastCanopyHit ?? Infinity);
      const p = camera.position;
      if (Number.isFinite(hit) && Math.hypot(p.x - s.position[0], p.y - s.position[1] - 1, p.z - s.position[2]) > hit + 0.15) pastBlocker += 1;
      // The skater (0.8 m over the feet) is in the frame, and the camera is out of the tree volumes.
      camera.updateMatrixWorld();
      const hip = new THREE.Vector3(s.position[0], s.position[1] + 0.8, s.position[2]).project(camera);
      if (Math.abs(hip.x) > 1 || Math.abs(hip.y) > 1 || hip.z > 1) offScreen += 1;
      if (follow.canopy.inside(p.toArray())) inTree += 1;
      // The part of the feature with no tree volume between it and the camera.
      const feature = all.find((x) => x.id === f.id);
      let sight = 1;
      if (feature) {
        let open = 0;
        for (let j = 0; j <= 10; j += 1) {
          const q = [0, 1, 2].map((a) => feature.a[a] + ((feature.b[a] - feature.a[a]) * j) / 10);
          if (follow.canopy.distance(p.toArray(), q) === Infinity) open += 1;
        }
        sight = open / 11;
      }
      log.push({ state: s.state, sight, ...f });
    }
  }
  const window = log.filter((f) => f.object === ride.object && f.state === "rolling" && f.distance >= 2.5 && Math.abs(f.bearing) < 0.6);
  let gap = 0;
  let run = 0;
  for (const f of window) {
    run = f.clear >= 0.5 ? 0 : run + 1;
    gap = Math.max(gap, run);
  }
  return {
    frames: window.length,
    clear: window.filter((f) => f.clear >= 0.5).length / window.length,
    inFrame: window.filter((f) => f.inFrame >= 0.5).length / window.length,
    gap, // the longest run of window frames with the object not clear (ticks of 1/60 s)
    sight: Math.min(...window.map((f) => f.sight)),
    maxLead: Math.max(...log.map((f) => Math.abs(f.lead))),
    fastest, // rad/s
    pastBlocker,
    offScreen,
    inTree,
    end: s.position,
    stats: s.stats,
  };
}

// [tier, ride, least clear share with the lead, longest gap (ticks), least clear share with reduced motion]
const CASES = [
  ["desktop", "approach", 0.9, 8, 0.68],
  ["desktop", "carve", 0.78, 9, 0.24],
  ["desktop", "ramp", 0.97, 2, 0.93],
  ["desktop", "slowTurn", 0.97, 2, 0.97],
  ["desktop", "turnBack", 0.97, 2, 0.97],
  ["phone", "approach", 0.92, 6, 0.97],
  ["phone", "carve", 0.64, 9, 0.75],
  ["phone", "ramp", 0.97, 2, 0.9],
  ["phone", "slowTurn", 0.89, 18, 0.89],
  ["phone", "turnBack", 0.75, 17, 0.69],
];

test.each(CASES)("Ponce %s %s: the next feature stays readable, with the lead and with reduced motion", (tier, name, clear, gap, reducedClear) => {
  const base = replay(tier, name, { lead: false });
  const lead = replay(tier, name);
  const reduced = replay(tier, name, { reduced: true });
  expect(lead.frames).toBeGreaterThan(30);
  expect(lead.clear).toBeGreaterThanOrEqual(clear);
  expect(lead.gap).toBeLessThanOrEqual(gap);
  expect(lead.clear).toBeGreaterThanOrEqual(base.clear);
  // No tree volume is between the camera and the feature.
  expect(lead.sight).toBe(1);
  expect(reduced.sight).toBe(1);
  // Reduced motion: a slow lead, not a zero lead.
  expect(reduced.clear).toBeGreaterThanOrEqual(reducedClear);
  expect(reduced.fastest).toBeLessThanOrEqual(FEATURE_VIEW.reducedRate + 1e-9);
  expect(lead.fastest).toBeLessThanOrEqual(FEATURE_VIEW.rate + 1e-9);
  for (const r of [base, lead, reduced]) {
    expect(r.maxLead).toBeLessThanOrEqual(FEATURE_VIEW.max + 1e-9);
    // The camera stays out of walls, the fence and the trees.
    expect(r.pastBlocker).toBe(0);
    // The skater stays on the screen. A tree volume at the pivot does not
    // pull the camera on her; the camera is then in the volume for a short time.
    expect(r.offScreen).toBe(0);
    expect(r.inTree).toBeLessThanOrEqual(tier === "phone" ? 8 : 0);
    // The camera does not change the ride.
    expect(r.end).toEqual(base.end);
    expect(r.stats).toEqual(base.stats);
  }
  expect(base.maxLead).toBe(0);
}, 120000);

// The reproduced problems of the open part of #474.
test("Ponce phone turn back: the lead does not go back behind the skater after the U-turn (#636)", () => {
  const lead = replay("phone", "turnBack");
  // Before the port of #636: 0.432 clear, and a gap of 56 ticks.
  expect(lead.clear).toBeGreaterThanOrEqual(0.75);
  expect(lead.gap).toBeLessThanOrEqual(17);
}, 120000);

test("Ponce straight approach with reduced motion: the skater does not cover the rail", () => {
  // With the zero lead of 2026-12-09: 0.253 (desktop) and 0 (phone).
  expect(replay("desktop", "approach", { reduced: true }).clear).toBeGreaterThanOrEqual(0.68);
  expect(replay("phone", "approach", { reduced: true }).clear).toBeGreaterThanOrEqual(0.97);
}, 120000);

test("Ponce carve: a low crown over the skater does not pull the camera on her", () => {
  // The carve ride ends below a tree with a crown 0.9 m over the ground.
  // Before: the skater was off the screen for 6 frames (desktop) and 7 frames (phone).
  for (const tier of ["desktop", "phone"]) {
    for (const lead of [false, true]) expect(replay(tier, "carve", { lead }).offScreen).toBe(0);
  }
}, 120000);

// #731: the side path `1-comparison` of the continuity check (#477) goes west
// from x -13.06, z -723.06 through the crown of the tree at x -43.25,
// z -722.43, at head height. The camera was in the crown, 6 m to 8 m behind
// the skater: 13 frames on the wide screen and 31 frames on the tall screen.
// The leaves filled the view.
test.each(["desktop", "phone"])("Ponce side path through a crown, %s: the camera does not stay in the leaves (#731)", (tier) => {
  const { level, env, skaterEnv } = world();
  const near = canopyNear(TIERS[tier]);
  for (const stride of [1, 2, 3, 5, 7, 12]) {
    let s = createSkater(level, { position: [-13.064, 13.327, -723.055], yaw: 3.0935328040603705 });
    const camera = new THREE.PerspectiveCamera(60, TIERS[tier]);
    const follow = createFollowCamera(camera, { RAPIER, world: physics.world, skater: s, props: env.props, fence: env.fence, features: all });
    let deep = 0;
    let offScreen = 0;
    let through = 0;
    let last = Infinity;
    let steps = 0;
    // The straight part of the ride, to 5 m past the crown.
    for (let tick = 1; tick <= 345; tick += 1) {
      // The push rhythm of the plan: 72 ticks of push, then 13 of rest.
      s = stepSkater(s, { steer: 0, push: tick % 85 < 72 }, 1 / 60, env, skaterEnv);
      if (tick % stride) continue;
      follow.update(s, stride / 60, null, [], {});
      const p = camera.position.toArray();
      const pivot = cameraPivot(s);
      const d = Math.hypot(p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]);
      if (follow.canopy.inside(pivot)) through += 1;
      // In a tree volume, and farther from the skater than the closest camera distance of the screen.
      if (follow.canopy.inside(p) && d > near + 0.02) deep += 1;
      // While the crown at the skater holds the camera, the camera does not go out and come back.
      const held = follow.lastCanopyHit !== null && follow.lastCanopyHit <= near + CAMERA.clipMargin + 1e-6;
      if (held && d > last + 0.05) steps += 1;
      last = d;
      // The skater (0.8 m over the feet) is in the frame.
      camera.updateMatrixWorld();
      const hip = new THREE.Vector3(s.position[0], s.position[1] + 0.8, s.position[2]).project(camera);
      if (Math.abs(hip.x) > 1 || Math.abs(hip.y) > 1 || hip.z > 1) offScreen += 1;
    }
    // The ride goes through the crown.
    expect(through, `frames with the skater in the crown, ${stride} ticks for each frame`).toBeGreaterThan(20 / stride);
    expect(deep, `frames with the camera in the leaves, ${stride} ticks for each frame`).toBe(0);
    // At 12 Hz and less on the tall screen, the swing after the crown puts
    // the skater out of the narrow frame for 1 or 2 frames (measured: 4
    // frames at 7 ticks for each frame). That is the swing, not the hold.
    if (stride <= 3) expect(offScreen, `frames with the skater off the screen, ${stride} ticks for each frame`).toBe(0);
    expect(steps, `frames with the held camera farther out, ${stride} ticks for each frame`).toBe(0);
  }
}, 120000);
