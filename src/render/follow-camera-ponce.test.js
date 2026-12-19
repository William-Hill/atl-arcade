import { beforeAll, expect, test } from "vitest";
import * as THREE from "three";
import { cameraRide, features } from "../../e2e/ponce-camera-rides.js";
import { world } from "../../e2e/skate-objects-ride.js";
import { createPhysicsWorld, initPhysics } from "../physics/world.js";
import { createSkater, stepSkater } from "../sim/skate/skater.js";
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
