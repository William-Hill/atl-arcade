import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createSkaterView, grindLean } from "./skater-view.js";
import { CLIPS } from "./skater-anim.js";
import { playerControls } from "./player-controls.js";

describe("place (#189)", () => {
  it("moves the group to the state position and heading, with no clip step", () => {
    const view = createSkaterView({ lean: false });
    view.place({ position: [3, 1.5, -7], yaw: 1.2 });
    expect(view.group.position.toArray()).toEqual([3, 1.5, -7]);
    expect(view.group.rotation.y).toBeCloseTo(1.2);
  });
});

// The spawn state of a new run: standing, speed 0, the first tick.
const spawn = (yaw) => ({ state: "rolling", speed: 0, yaw, position: [337, 24, -1.3], tick: 0, backward: false, style: null });
const FIVE_DEG = (5 * Math.PI) / 180;

describe("respawn (#231)", () => {
  it("faces the new heading at once, after a carve on the old heading", () => {
    const view = createSkaterView();
    // Ride and carve to the left on the old heading.
    for (let t = 1; t <= 30; t += 1) view.sync({ state: "rolling", speed: 6, yaw: -2 + t * 0.04, position: [t, 0, 0], tick: t, pushing: true, style: null }, 1 / 60);
    expect(Math.abs(view.lean)).toBeGreaterThan(0);
    view.respawn(spawn(1.464));
    expect(Math.abs(view.group.rotation.y - 1.464)).toBeLessThan(FIVE_DEG);
    expect(view.group.rotation.x).toBe(0);
    expect(view.group.rotation.z).toBe(0);
    expect(view.lean).toBe(0);
    expect(view.group.position.toArray()).toEqual([337, 24, -1.3]);
    // The next frame measures no turn from the old heading.
    view.sync(spawn(1.464), 1 / 60);
    expect(Math.abs(view.group.rotation.y - 1.464)).toBeLessThan(FIVE_DEG);
    expect(Math.abs(view.lean)).toBeLessThan(1e-6);
  });
});

// A small rig for the view: hips and two legs with Mixamo names, a skinned
// mesh, empty clips, and a face that records its last state.
function fakeModel() {
  const root = new THREE.Group();
  const bone = (name, y, parent) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(0, y, 0);
    parent.add(b);
    return b;
  };
  const hips = bone("Hips", 0.95, root);
  const bones = [hips];
  for (const [side, x] of [["Left", 0.1], ["Right", -0.1]]) {
    const up = bone(`${side}UpLeg`, 0, hips);
    up.position.x = x;
    const leg = bone(`${side}Leg`, -0.45, up);
    const foot = bone(`${side}Foot`, -0.42, leg);
    bones.push(up, leg, foot);
  }
  const geo = new THREE.BoxGeometry();
  const n = geo.attributes.position.count;
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  const skinnedMesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
  root.add(skinnedMesh);
  skinnedMesh.bind(new THREE.Skeleton(bones));
  const face = {
    eyes: "open",
    mouth: "neutral",
    set(eyes, mouth) {
      this.eyes = eyes;
      this.mouth = mouth;
    },
  };
  // An empty clip for each clip name, so the view has an action to blend.
  const animations = Object.keys(CLIPS).map((name) => new THREE.AnimationClip(name, 1, []));
  return { root, animations, skinnedMesh, face };
}

it.each([
  ["Left", 100, 0.30],
  ["Right", 120, 0.225],
])("carries the push off the %s skate into a dance and allows interruption", (side, bpm, fade) => {
  const model = fakeModel();
  const clip = "dance_crisscross";
  model.controls = { pushDanceOffsets: { [clip]: 0.1 }, reset() {}, advanceJacket() {} };
  model.root.getObjectByName(side + "Foot").position.y -= 0.05;
  const dance = model.animations.find((a) => a.name === clip);
  dance.tracks.push(new THREE.NumberKeyframeTrack(".position[z]", [0, 1], [0, 1]));
  const view = createSkaterView({ fxScale: 0 });
  view.attachModel(model);
  const roll = { ...spawn(0), speed: 5 };
  view.respawn({ ...roll, pushing: true });
  // Releasing push during the direction window starts a brief coast.
  view.sync({ ...roll, tick: 1 });
  const style = { clip, time: 0, duration: 120 / bpm };
  view.sync({ ...roll, style, tick: 2 }, 1 / 60, { time: 0, bpm });
  expect(view.clip).toBe(clip);
  expect(view.weights[clip]).toBeGreaterThan(0);
  expect(view.weights.push).toBeGreaterThan(0.9);
  view.sync({ ...roll, style, tick: 3 }, fade / 2 - 1 / 60);
  expect(view.weights[clip]).toBeCloseTo(0.5);
  expect(model.root.position.z).toBeCloseTo(0.5 * (0.1 + fade / 2 * 0.8 * bpm / 60));
  view.sync({ ...roll, state: "air", tick: 4, airTime: 0.01 }, 0.1);
  expect(view.weights).toEqual({ jump: 1 });
  view.respawn({ ...roll, style });
  expect(view.weights).toEqual({ [clip]: 1 });
  expect(model.root.position.z).toBeCloseTo(0);
});

it("keeps the supporting wheel on the path when the free skate reaches a tree collider", () => {
  const ground = (x) => x > 0 ? { id: "prop:tree_tall", height: 2 } : { id: "path", height: 0 };
  const view = createSkaterView({ footIk: true, sampleGround: ground });
  const model = fakeModel();
  model.controls = {
    reset() {},
    advanceJacket() {},
    wheelGaps(sample) {
      expect(sample(0.1, 0, 0.3)).toBeNull();
      expect(sample(0.1, 0, 2.3)).toEqual(ground(0.1));
      return [Infinity, 0.025];
    },
  };
  view.attachModel(model);
  view.sync({ ...spawn(0), position: [0, 0, 0], speed: 5, pushing: true });
  expect(view.footIk.plan.left.offset).toBe(0);
  expect(view.group.position.y).toBeCloseTo(-0.0245, 5);
});

it("supports a wheel on its rim as it rolls onto a raised path", () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -0.1, 0, 0, -0.1, 0.01, 0.02,
    0.1, 0, 0, 0.1, 0.01, 0.02,
  ], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 1, 1], 1));
  const wheels = new THREE.Mesh(geometry);
  wheels.skeleton = { bones: [{ name: "LeftFoot" }, { name: "RightFoot" }] };
  const controls = playerControls({ set() {} }, () => {}, wheels);
  const ground = (x, z) => x < 0 && z > 0.015 ? { id: "path", height: 0.04 } : { id: "grass", height: 0 };
  const [left, right] = controls.wheelGaps(ground, [0, 1, 0]);
  expect(left).toBeCloseTo(-0.03);
  expect(right).toBe(0);
});

it("eases the rail snap over simulation ticks and clears the offset on respawn", () => {
  const view = createSkaterView();
  const model = fakeModel();
  model.name = "nia";
  view.attachModel(model);
  view.sync({ ...spawn(0), position: [0, 0, 0] });
  const rail = (tick) => ({
    ...spawn(0), tick, state: "grind", speed: 6, velocity: [6, 0, 0], position: [1 + tick / 10, 0.3, 0],
    grind: { time: (tick - 1) / 60, balance: 0 },
  });
  view.sync(rail(1));
  expect(view.group.position.x).toBeLessThan(0.3);
  const first = view.group.position.clone();
  view.sync(rail(1), 0);
  expect(view.group.position).toEqual(first);
  view.sync(rail(9));
  expect(view.group.position.toArray()).toEqual(rail(9).position);
  // Catch the snap even when two simulation steps share a render.
  view.respawn({ ...spawn(0), position: [0, 0, 0] });
  view.sync(rail(2), 2 / 60);
  expect(view.group.position.x).toBeLessThan(0.5);
  const jump = { ...spawn(0), tick: 3, state: "air", position: [1.3, 0.3, 0], velocity: [6, 4, 0] };
  view.sync(jump);
  expect(view.group.position.toArray()).toEqual(jump.position);
  view.respawn({ ...spawn(0), position: [0, 0, 0] });
  view.sync(rail(1));
  view.respawn(spawn(0));
  expect(view.group.position.toArray()).toEqual(spawn(0).position);
});

it.each([
  ["nia", 1], ["nia", -1], ["marcus", 1], ["marcus", -1],
])("%s reaches the rail before a short grind ends in direction %i", (name, direction) => {
  const view = createSkaterView({ grindables: [{ id: "bar", total: 3 }] });
  const model = fakeModel();
  model.name = name;
  view.attachModel(model);
  view.sync({ ...spawn(0), position: [0, 0, 0] });
  for (let tick = 1; tick <= 3; tick++) {
    const distance = (tick - 1) * 8 / 60;
    const s = direction > 0 ? 2.7 + distance : 0.3 - distance;
    const position = [direction * distance, 0.3, 0.8];
    view.sync({
      ...spawn(0), tick, state: "grind", speed: 8, velocity: [direction * 8, 0, 0], position,
      grind: { id: "bar", s, direction, time: (tick - 1) / 60, balance: 0 },
    }, 0);
    if (tick === 3) {
      expect(view.group.position.toArray()).toEqual(position);
      expect(view.weights.grind_frontside).toBe(1);
    }
  }
});

it.each(["nia", "marcus"])("%s fades a late touch flick from the current rail pose", (name) => {
  const view = createSkaterView();
  const model = fakeModel();
  model.name = name;
  view.attachModel(model);
  view.respawn(spawn(0));
  const rail = (tick) => ({
    ...spawn(0), tick, state: "grind", speed: 6, velocity: [6, 0, 0],
    grind: { time: (tick - 1) / 60, balance: 0 },
    trick: { clip: tick < 9 ? "grind_frontside" : "grind_makio" },
  });
  for (let tick = 1; tick <= 9; tick++) view.sync(rail(tick));
  expect(view.clip).toBe("grind_makio");
  expect(view.weights.grind_makio).toBeGreaterThan(0);
  expect(view.weights.grind_makio).toBeLessThan(0.1);
  expect(view.weights.grind_frontside).toBeGreaterThan(0.9);
  for (let tick = 10; tick <= 19; tick++) view.sync(rail(tick));
  expect(view.weights).toEqual({ grind_makio: 1 });
});

it.each(["nia", "marcus"])("%s carries an interrupted snap into a hop and resets on respawn", (name) => {
  const view = createSkaterView();
  const model = fakeModel();
  model.name = name;
  view.attachModel(model);
  view.respawn({ ...spawn(0), position: [0, 0, 0] });
  const approach = { ...spawn(0), speed: 6, tick: 1, position: [0.1, 0.3, 1], velocity: [6, 0, 0] };
  view.sync({ ...approach, state: "grind", grind: { time: 0, balance: 0 } }, 0);
  const hop = { ...approach, state: "air", airFrom: "grind", tick: 2, velocity: [6, 4, 0] };
  view.sync(hop);
  expect(view.clip).toBe("jump");
  expect(view.group.position.z).toBeGreaterThan(0);
  expect(view.group.position.z).toBeLessThan(0.25);
  view.sync({ ...hop, tick: 12 });
  expect(view.group.position.toArray()).toEqual(hop.position);
  view.respawn(spawn(0));
  view.sync(hop);
  expect(view.group.position.toArray()).toEqual(hop.position);
});

it.each([
  ["nia", "clean", "land"],
  ["nia", "stumble", "land_stumble"],
  ["marcus", "clean", "land"],
  ["marcus", "stumble", "land_stumble"],
])("%s prepares on descent and starts the %s landing on impact", (name, result, clip) => {
  const view = createSkaterView({ footIk: true, sampleGround: () => ({ height: 0, normal: [0, 1, 0] }) });
  const model = fakeModel();
  model.name = name;
  const land = model.animations.find((clip) => clip.name === "land");
  land.tracks.push(new THREE.NumberKeyframeTrack(".position[z]", [0, 1], [0, 1]));
  view.attachModel(model);
  const air = { ...spawn(0), state: "air", speed: 4, position: [0, 0.2, 0], velocity: [4, 3, 0] };
  view.sync(air, 0.1);
  expect(view.weights.land).toBeUndefined();
  for (let i = 0; i < 6; i++) {
    view.sync({ ...air, position: [0, 0.3 - i * 0.05, 0], velocity: [4, -4, 0] });
    expect(view.clip).toBe("jump");
    expect(view.weights.jump + view.weights.land).toBeCloseTo(1);
    expect(model.root.position.z).toBe(0);
  }
  expect(view.weights.land).toBeGreaterThan(0.8);
  const impact = { ...spawn(0), position: [0, 0, 0], speed: 4, landing: { result } };
  view.sync(impact);
  expect(view.clip).toBe(clip);
  expect(view.weights[clip]).toBeGreaterThan(0);
  if (clip === "land_stumble") expect(view.weights.land).toBeGreaterThan(0.7);
  else expect(model.root.position.z).toBeGreaterThan(0);
  view.sync(impact, 0.1);
  expect(view.weights[clip]).toBeCloseTo(1);
  view.sync(air);
  expect(view.clip).toBe("jump");
  view.respawn(impact);
  expect(view.weights).toEqual({ coast: 1 });
});

describe("dances on the SPIN button", () => {
  it.each([
    ["dance_crisscross", 0],
    ["dance_smoothquad", 0],
    ["dance_atlrydin", 0],
    ["dance_spin", Math.PI],
    ["dance_sitspin", Math.PI],
  ])("%s adds the correct rotation halfway through the move", (clip, turn) => {
    const view = createSkaterView();
    view.attachModel(fakeModel());
    const style = { clip, anim: "spin", time: 0.5, duration: 1 };
    view.sync({ ...spawn(0.3), speed: 4, style });
    expect(view.group.rotation.y).toBeCloseTo(0.3 + turn);
  });
});

describe("respawn: the face and the foot IK of the old run (review of #232)", () => {
  it("drops the cheer face and the old IK plan", () => {
    // Flat ground 0.1 m over the skater root, so the IK has a plan.
    const view = createSkaterView({ footIk: true, sampleGround: () => ({ height: 0.1, normal: [0, 1, 0] }) });
    view.attachModel(fakeModel());
    const ride = (t) => ({ state: "rolling", speed: 4, yaw: 0, position: [t * 0.1, 0, 0], tick: t, pushing: false, style: null });
    view.cheer();
    for (let t = 1; t <= 20; t += 1) view.sync(ride(t), 1 / 60);
    expect(view.footIk.plan).not.toBe(null);
    const cheering = { ...view.face };
    view.respawn(spawn(1.464));
    expect(view.footIk.plan).toBe(null);
    // The next frame has the face of a new run, not the cheer.
    const fresh = createSkaterView({ footIk: true, sampleGround: () => ({ height: 0.1, normal: [0, 1, 0] }) });
    fresh.attachModel(fakeModel());
    fresh.sync(spawn(1.464), 1 / 60);
    view.sync(spawn(1.464), 1 / 60);
    expect(view.face).toEqual(fresh.face);
    expect(cheering).not.toEqual(fresh.face);
  });
});

// Axes: yaw 0 faces +x and positive yaw turns left (toward -z), so +z is the
// skater's right. A positive balance makes the skater fall off the right.
function upAfterLean(balance) {
  const g = new THREE.Object3D();
  g.rotation.set(grindLean({ state: "grind", grind: { balance } }), 0, 0, "YXZ");
  return new THREE.Vector3(0, 1, 0).applyEuler(g.rotation);
}

describe("grind lean", () => {
  it("tilts the capsule toward the side it will fall off", () => {
    expect(upAfterLean(0.5).z).toBeGreaterThan(0.1); // right
    expect(upAfterLean(-0.5).z).toBeLessThan(-0.1); // left
  });

  it("is zero off the rail", () => {
    expect(grindLean({ state: "rolling", grind: null })).toBe(0);
  });
});

describe("interrupted player moves (#638)", () => {
  it.each([
    ["dance_spin", 90, 0.4],
    ["dance_sitspin", 130, 0.65],
  ])("eases Nia out of %s at %i BPM, including a held frame", (clip, bpm, phase) => {
    const view = createSkaterView({ fxScale: 0 });
    const model = fakeModel();
    model.name = "nia";
    view.attachModel(model);
    const duration = 60 / bpm;
    const roll = { ...spawn(0.2), speed: 6 };
    const style = { clip, duration, time: phase * duration };
    const air = { ...roll, state: "air", tick: 2 };
    view.sync({ ...roll, style, tick: 1 }, 1 / 60, { time: 0, bpm });
    const angle = 0.2 + phase * 2 * Math.PI;
    expect(view.group.rotation.y).toBeCloseTo(angle);
    view.sync(air, 0);
    expect(view.group.rotation.y).toBeCloseTo(angle);
    view.sync(air);
    expect(view.clip).toBe("jump");
    expect(Math.abs(view.group.rotation.y - angle)).toBeCloseTo(2 * Math.PI / (60 * duration));
    view.sync(air, duration / 2);
    expect(view.group.rotation.y).toBeCloseTo(0.2);
    view.sync({ ...roll, style });
    view.respawn(roll);
    view.sync(roll);
    expect(view.group.rotation.y).toBeCloseTo(0.2);
  });

  it("keeps the landing preparation when a late Rocket Grab starts, then releases on respawn", () => {
    const view = createSkaterView({ sampleGround: () => ({ height: 0 }) });
    const model = fakeModel();
    model.name = "nia";
    view.attachModel(model);
    const air = { ...spawn(0), state: "air", speed: 6, velocity: [6, -4, 0] };
    view.respawn(air);
    view.sync({ ...air, position: [0, 0.42, 0] }, 0.05);
    const initial = view.weights.land;
    expect(initial).toBeGreaterThan(0);
    const trick = { clip: "air_rocket" };
    for (let i = 0; i < 6; i++) {
      view.sync({ ...air, trick, position: [0, 0.36 - 0.07 * i, 0] });
      expect(view.clip).toBe("air_rocket");
      expect(view.weights.land).toBeGreaterThanOrEqual(initial);
      expect(Object.values(view.weights).reduce((sum, w) => sum + w)).toBeCloseTo(1);
    }
    expect(view.weights.land).toBeGreaterThan(0.85);
    view.respawn({ ...spawn(0), speed: 6 });
    expect(view.weights).toEqual({ coast: 1 });
  });
});
