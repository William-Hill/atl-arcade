import { MeshStandardMaterial } from "three";
import { expect, it } from "vitest";
import { cheer, createFaceState, stepFace } from "./face-anim.js";
import { wheelMotion } from "./nia-detail.js";
import { attachNia } from "./nia.js";

it.each([30, 60, 120])("Nia follows the turn, landing and cheer at %i Hz", (fps) => {
  const names = ["Blink.L", "Smile.L", "Jaw", "RLGrin", "RLCheer", "RLFocus"];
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
  function advance(clip, seconds, turn = 0) {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      state = stepFace(state, clip, 1 / fps);
      gaze.step(turn, 7, 1 / fps);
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
  expect(weight("Jaw")).toBeCloseTo(0.32, 2);
  expect(weight("RLCheer")).toBeGreaterThan(0.95);
  advance("coast", 0.65);
  expect(weight("Jaw")).toBeLessThan(0.12);
  expect(weight("RLGrin")).toBeGreaterThan(weight("RLCheer"));

  face.set("happy", "open");
  expect(weight("Jaw")).toBe(0.32);
  expect(weight("RLCheer")).toBe(1);
  reset();
  expect(gaze.mm).toEqual([0, 0]);
  expect(weight("Jaw")).toBe(0);
  expect(mesh.visible).toBe(false);
});

it("rolls the wheel print by signed travel and keeps each skater independent", () => {
  function wheel() {
    const material = new MeshStandardMaterial();
    const roll = wheelMotion(material);
    const shader = { uniforms: {}, vertexShader: "#include <uv_vertex>" };
    material.onBeforeCompile(shader);
    return { roll, angle: shader.uniforms.wheelAngle };
  }
  const player = wheel();
  const other = wheel();
  const quarterTurn = Math.PI * 0.029 / 2;
  player.roll({ speed: 3 }, quarterTurn / 3);
  expect(player.angle.value).toBeCloseTo(Math.PI / 2);
  expect(other.angle.value).toBe(0);
  player.roll({ speed: 3, backward: true }, quarterTurn / 3);
  expect(player.angle.value).toBeCloseTo(0);
});
