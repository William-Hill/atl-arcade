import { expect, it } from "vitest";
import { Bone, Skeleton, Vector3 } from "three";
import { cheer, createFaceState, stepFace } from "./face-anim.js";
import { marcusControls } from "./marcus-model.js";

it("bends each boot with its shin even when the feet use different bind axes", () => {
  const bones = [];
  for (const [side, sign] of [["Left", 1], ["Right", -1]]) {
    const shin = new Bone();
    const foot = new Bone();
    foot.name = side + "Foot";
    shin.add(foot);
    shin.rotation.z = sign * 0.2;
    foot.rotation.y = sign * 0.7;
    shin.updateMatrixWorld(true);
    bones.push(shin, foot);
  }
  const mesh = {
    skeleton: new Skeleton(bones),
    material: { name: "Skates - black leather" },
    morphTargetDictionary: { HemDrop: 0, "CuffPitch.L": 1, "CuffSide.L": 2, "CuffPitch.R": 3, "CuffSide.R": 4 },
    morphTargetInfluences: [],
    geometry: { morphAttributes: { position: Array.from({ length: 5 }, () => ({ array: [1, 0, 0] })) } },
  };
  const controls = marcusControls([mesh]);
  controls.flexBoots();
  for (const value of mesh.morphTargetInfluences.slice(1)) expect(value).toBeCloseTo(0);

  // Hold the left boot flat while its shin leans forward. Roll the right
  // boot outwards relative to its shin. Both movements are in bind space.
  const [leftShin, leftFoot, , rightFoot] = bones;
  const leftBind = leftShin.quaternion.clone().multiply(leftFoot.quaternion);
  leftShin.rotateOnWorldAxis(new Vector3(1, 0, 0), Math.PI / 6);
  leftFoot.quaternion.copy(leftShin.quaternion).invert().multiply(leftBind);
  rightFoot.rotateOnWorldAxis(new Vector3(0, 0, 1), -Math.PI / 6);
  controls.flexBoots();
  const [, pitchL, sideL, pitchR, sideR] = mesh.morphTargetInfluences;
  expect(pitchL).toBeCloseTo(-0.5);
  expect(sideL).toBeCloseTo(0);
  expect(pitchR).toBeCloseTo(0);
  expect(sideR).toBeCloseTo(-0.5);
});

it.each([30, 60, 120])("Marcus squints on landing and eases out of a cheer at %i Hz", (fps) => {
  const names = ["HemDrop", "Blink.L", "Smile.L", "Jaw", "LipLift", "RLGrin", "RLCheer", "RLFocus", "Concern", "Purse"];
  const mesh = {
    material: { name: "test" },
    morphTargetDictionary: Object.fromEntries(names.map((name, i) => [name, i])),
    morphTargetInfluences: [],
    geometry: { morphAttributes: { position: names.map(() => ({ array: [0.1, 0, 0] })) } },
  };
  const { face, reset } = marcusControls([mesh]);
  const weight = (name) => mesh.morphTargetInfluences[mesh.morphTargetDictionary[name]];
  let state = createFaceState();
  function advance(clip, seconds) {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      state = stepFace(state, clip, 1 / fps, false, face.reactions);
      face.set(state.eyes, state.mouth, 1 / fps, state);
    }
  }

  advance("coast", 1);
  const cruising = weight("Smile.L");
  advance("land", 0.06);
  expect(weight("Blink.L")).toBeGreaterThan(0.12);
  advance("coast", 0.35);
  expect(weight("Blink.L")).toBeLessThan(0.02);
  expect(weight("Smile.L")).toBeGreaterThan(cruising + 0.15);

  advance("coast", 0.6);
  state = cheer(state);
  advance("coast", 0.05);
  expect(weight("RLGrin")).toBeGreaterThan(weight("RLCheer"));
  expect(weight("Jaw")).toBeLessThan(0.25);
  advance("coast", 0.45);
  expect(weight("Jaw")).toBeGreaterThan(0.6);
  const midCheerLip = weight("LipLift");
  const midCheerLid = weight("Blink.L");
  advance("coast", 0.4);
  expect(weight("Jaw")).toBeLessThan(0.56);
  expect(weight("LipLift")).toBeGreaterThan(midCheerLip);
  advance("coast", 0.25);
  expect(weight("Blink.L")).toBeGreaterThan(midCheerLid + 0.03);
  expect(weight("Jaw")).toBeLessThan(0.45);
  expect(weight("RLGrin")).toBeGreaterThan(weight("RLCheer"));

  advance("coast", 0.39);
  expect(state.grinCheek).toBeGreaterThan(state.cornerPull);
  expect(weight("Smile.L")).toBeGreaterThan(cruising + 0.18);
  advance("coast", 1);
  expect(weight("Smile.L")).toBeCloseTo(cruising);
  for (let i = 0; i < Math.round(0.15 * fps); i++) {
    state = stepFace(state, "coast", 1 / fps, true, face.reactions);
    face.set(state.eyes, state.mouth, 1 / fps, state);
  }
  expect(weight("RLFocus")).toBeGreaterThan(0.4);
  advance("jump", 0.07);
  expect(state.fixation).toBeGreaterThan(state.intent);
  advance("jump", 0.1);
  expect(weight("RLFocus")).toBeGreaterThan(0.55);
  advance("land_stumble", 0.1);
  expect(state.squint).toBeGreaterThan(state.press);
  advance("land_stumble", 0.11);
  expect(weight("Blink.L")).toBeGreaterThan(0.65);
  expect(weight("Concern")).toBeGreaterThan(0.43);
  expect(weight("Purse")).toBeGreaterThan(0.4);
  advance("coast", 0.6);
  expect(weight("Concern")).toBeCloseTo(0);
  face.set("happy", "open");
  expect(weight("Jaw")).toBeCloseTo(0.67);
  expect(weight("RLCheer")).toBe(1);
  reset();
  expect(weight("Jaw")).toBe(0);
  expect(weight("RLCheer")).toBe(0);
});
