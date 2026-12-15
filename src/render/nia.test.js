import { Bone, Float32BufferAttribute, Matrix4, MeshStandardMaterial, Skeleton, Vector3 } from "three";
import { expect, it } from "vitest";
import { cheer, createFaceState, stepFace } from "./face-anim.js";
import { wheelMotion } from "./nia-detail.js";
import { attachNia } from "./nia.js";

it.each([30, 60, 120])("Nia follows the turn, landing and cheer at %i Hz", (fps) => {
  const names = ["Blink.L", "Smile.L", "Jaw", "LipLift", "Concern", "Purse", "RLGrin", "RLCheer", "RLFocus"];
  const mesh = {
    material: new MeshStandardMaterial({ name: "Ivory enamel" }),
    userData: {},
    morphTargetDictionary: Object.fromEntries(names.map((name, i) => [name, i])),
    morphTargetInfluences: [],
    geometry: { morphAttributes: { position: names.map(() => ({ array: [0.1, 0, 0] })) } },
  };
  const { face, gaze, reset } = attachNia([mesh]);
  const weight = (name) => mesh.morphTargetInfluences[mesh.morphTargetDictionary[name]];
  let state = createFaceState();
  function advance(clip, seconds, turn = 0, pending = false) {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      state = stepFace(state, clip, 1 / fps, pending);
      gaze.step(turn, 7, 1 / fps, state);
      face.set(state.eyes, state.mouth, 1 / fps, state);
    }
  }

  advance("carve_left", 0.5, 1);
  expect(gaze.mm[0]).toBeGreaterThan(2);
  expect(weight("RLFocus")).toBeGreaterThan(0.75);
  advance("land", 0.06);
  expect(weight("Blink.L")).toBeGreaterThan(0.36);
  expect(weight("RLFocus")).toBeGreaterThan(0.55);
  advance("coast", 0.35);
  expect(weight("Blink.L")).toBeCloseTo(0.24, 1);
  expect(weight("RLFocus")).toBeLessThan(0.06);
  expect(weight("RLGrin")).toBeGreaterThan(0.75);
  advance("coast", 0.5);
  state = cheer(state);
  advance("coast", 0.05);
  expect(weight("RLGrin")).toBeGreaterThan(weight("RLCheer"));
  expect(weight("Jaw")).toBeLessThan(0.08);
  advance("coast", 0.45);
  // The normalized jaw peaks at 500 ms, the eased pose just afterwards.
  expect(weight("Jaw")).toBeGreaterThan(0.29);
  expect(weight("Jaw")).toBeLessThanOrEqual(0.32);
  expect(weight("RLCheer")).toBeGreaterThan(0.87);
  const lip = weight("LipLift");
  const lid = weight("Blink.L");
  advance("coast", 0.4);
  expect(weight("LipLift")).toBeGreaterThan(lip);
  advance("coast", 0.22);
  expect(weight("Blink.L")).toBeGreaterThan(lid + 0.02);
  expect(weight("Jaw")).toBeLessThan(0.12);
  expect(weight("RLGrin")).toBeGreaterThan(weight("RLCheer"));

  advance("push", 0.39);
  expect(weight("Smile.L")).toBeGreaterThan(0.53);
  expect(weight("Smile.L")).toBeLessThan(0.65);
  advance("push", 0.16, 0, true);
  expect(gaze.mm[1]).toBeGreaterThan(1);
  expect(weight("RLFocus")).toBeGreaterThan(0.45);
  advance("land_stumble", 0.21);
  expect(weight("Blink.L")).toBeGreaterThan(0.64);
  expect(weight("Concern")).toBeGreaterThan(0.35);
  expect(weight("Purse")).toBeGreaterThan(0.25);
  advance("coast", 0.6);
  expect(weight("Concern")).toBeCloseTo(0);

  face.set("happy", "open");
  expect(weight("Jaw")).toBe(0.32);
  expect(weight("RLCheer")).toBe(1);
  reset();
  expect(gaze.mm).toEqual([0, 0]);
  expect(weight("Jaw")).toBe(0);
  expect(mesh.visible).toBe(false);
});

function wheelRig() {
  const material = new MeshStandardMaterial();
  const left = new Bone();
  const right = new Bone();
  left.name = "LeftFoot";
  right.name = "RightFoot";
  const motion = wheelMotion({
    material, position: new Vector3(), bindMatrix: new Matrix4(), skeleton: new Skeleton([left, right]),
    geometry: { attributes: {
      position: new Float32BufferAttribute([0.1, 0, 0, -0.1, 0, 0], 3),
      skinIndex: new Float32BufferAttribute([0, 1], 1),
    } },
  });
  const shader = { uniforms: {}, vertexShader: "#include <uv_vertex>" };
  material.onBeforeCompile(shader);
  return { left, right, ...motion, angles: shader.uniforms.wheelAngles.value };
}

it("rolls each skate by signed travel along its own axis and ignores sideways slip", () => {
  const { left, right, advance, angles } = wheelRig();
  const other = wheelRig();
  const rolling = { state: "rolling", speed: 3 };
  const dt = Math.PI * 0.029 / 2 / rolling.speed;
  advance(rolling, dt);
  expect(angles[0]).toBeCloseTo(Math.PI / 2);
  left.position.z -= rolling.speed * dt;
  right.position.x += 0.1;
  advance(rolling, dt);
  expect(angles[0]).toBeCloseTo(0);
  expect(angles[1]).toBeCloseTo(Math.PI / 2);
  expect(other.angles).toEqual([0, 0]);
});

it("ignores the lifted foot's swing without IK and lets both skates coast on a rail", () => {
  const { left, right, advance, angles } = wheelRig();
  const rolling = { state: "rolling", speed: 2 };
  advance(rolling, 0.01);
  const start = angles[0];
  left.position.set(0, 0.1, -0.4);
  right.position.z = 0.02;
  advance(rolling, 0.01);
  const coast = angles[0] - start;
  expect(coast).toBeGreaterThan(0);
  expect(coast).toBeLessThan(start);
  expect(angles[1]).toBeCloseTo(2 * start);
  const entry = angles.slice();
  left.position.z = 0.2;
  right.position.z = -0.3;
  advance({ state: "grind", speed: 8 }, 0.01);
  expect(angles[0] - entry[0]).toBeLessThan(coast);
  expect(angles[1] - entry[1]).toBeCloseTo(coast);
});

it("coasts on lift and in the air, then picks up backward travel on landing", () => {
  const { left, advance, angles, reset } = wheelRig();
  const rolling = { state: "rolling", speed: 2 };
  advance(rolling, 0.01);
  const start = angles[0];
  left.position.z = -0.2;
  advance(rolling, 0.01, [0.1, 0]);
  expect(angles[0]).toBeGreaterThan(start);
  expect(angles[0]).toBeLessThan(2 * start);
  expect(angles[1]).toBe(start);
  const lifted = angles[0];
  advance({ state: "air", speed: 0 }, 0.01);
  expect(angles[0]).toBeGreaterThan(lifted);
  const airborne = angles[0];
  advance({ ...rolling, backward: true }, 0.01);
  expect(angles[0]).toBeCloseTo(airborne - start);
  const stopped = angles.slice();
  left.position.z += 0.02;
  advance({ ...rolling, speed: 0 }, 0.01);
  advance(rolling, 0);
  expect(angles).toEqual(stopped);
  reset();
  expect(angles).toEqual([0, 0]);
  advance(rolling, 0.01);
  expect(angles).toEqual([start, start]);
});
