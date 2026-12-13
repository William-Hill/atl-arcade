import { expect, it } from "vitest";
import { cheer, createFaceState, stepFace } from "./face-anim.js";
import { marcusControls } from "./marcus-model.js";

it.each([30, 60, 120])("Marcus squints on landing and eases out of a cheer at %i Hz", (fps) => {
  const names = ["HemDrop", "Blink.L", "Smile.L", "Jaw", "LipLift", "RLGrin", "RLCheer"];
  const mesh = {
    material: { name: "test" },
    morphTargetDictionary: Object.fromEntries(names.map((name, i) => [name, i])),
    morphTargetInfluences: [],
    geometry: { morphAttributes: { position: names.map(() => ({ array: [0.1, 0, 0] })) } },
  };
  const { face } = marcusControls([mesh]);
  const weight = (name) => mesh.morphTargetInfluences[mesh.morphTargetDictionary[name]];
  let state = createFaceState();
  function advance(clip, seconds) {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      state = stepFace(state, clip, 1 / fps);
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

  face.set("happy", "open");
  expect(weight("Jaw")).toBeCloseTo(0.67);
  expect(weight("RLCheer")).toBe(1);
});
