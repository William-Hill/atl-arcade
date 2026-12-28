import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { AnimationClip, Bone, BufferGeometry, Float32BufferAttribute, Group, Matrix4, QuaternionKeyframeTrack, VectorKeyframeTrack } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { GREYBOX } from "../level/greybox.js";
import { prepareGrindables } from "../sim/skate/grind.js";
import { alignNiaClips } from "./nia.js";
import { createRailMotion, previewRails } from "./rail-motion.js";
import { replaceTrickRotations } from "./trick-preview.js";

const folder = "assets/skaters/trick-preview/";
const { files } = JSON.parse(readFileSync(folder + "provenance.json"));
const sha = data => createHash("sha256").update(data).digest("hex");
const rotation = name => new QuaternionKeyframeTrack(name + ".quaternion", [0, 1], [0,0,0,1, 0,0,0,1]);
const clip = (name, tracks, duration = 1) => new AnimationClip(name, duration, tracks);

describe("trick review rotations", () => {
  it("preserves cached player tracks and unrelated clips", () => {
    const old = rotation("LeftArm");
    const next = rotation("LeftArm");
    const root = new VectorKeyframeTrack("Hips.position", [0, 1], [0,0,0, 0,1,0]);
    const base = [clip("air_mute", [root, old]), clip("coast", [old])];
    const result = replaceTrickRotations(base, [clip("air_mute", [next])]);
    expect(result[0].tracks[1]).toBe(next);
    expect(result[0].tracks[0]).toBe(root);
    expect(result[1]).toBe(base[1]);
    expect(base[0].tracks[1]).toBe(old);
    expect(() => replaceTrickRotations(base, [clip("coast", [next])])).toThrow();
    expect(() => replaceTrickRotations(base, [clip("air_mute", [next], .5)])).toThrow();
    expect(() => replaceTrickRotations(base, [clip("air_mute", [root])])).toThrow();
  });

  it("restores the Greybox bar radius for preview rendering only", () => {
    const rail = { id: "bar", kind: "rail" };
    const ledge = { id: "other", kind: "ledge" };
    const source = { ...rail, radius: .05, spline: {} };
    const [preview, unchanged] = previewRails([rail, ledge], [source]);
    expect(preview.radius).toBe(.05);
    expect(rail.radius).toBeUndefined();
    expect(unchanged).toBe(ledge);
  });

  it.each(["nia-desktop", "nia-compact", "marcus-desktop", "marcus-compact"])(
    "binds %s to its source, timing and exact rotation set", async id => {
      const file = id + ".glb";
      const record = files[file];
      const bytes = readFileSync(folder + file);
      expect(sha(bytes)).toBe(record.sha256);
      expect(sha(readFileSync("assets/skaters/" + record.base))).toBe(record.source_sha256);
      if (record.rocketSource) expect(sha(readFileSync(record.rocketSource))).toBe(record.rocket_sha256);
      const { animations } = await new GLTFLoader().parseAsync(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ""
      );
      if (id.startsWith("nia")) alignNiaClips(animations);
      expect(animations.map(a => a.name)).toEqual(record.clips);
      expect(record.clips).toEqual(expect.arrayContaining([
        "air_rocket", "air_tuckknee", "grind_makio", "grind_royale", "manual_toe",
      ]));
      expect(record.clips.includes("land_stumble")).toBe(id.endsWith("compact"));
      for (const animation of animations) {
        expect(animation.tracks.every(t => t.times[0] === 0 && t.name.endsWith(".quaternion"))).toBe(true);
      }
      if (id === "marcus-compact") {
        const rocket = animations.find(a => a.name === "air_rocket");
        expect(rocket.tracks.map(t => t.name)).toEqual(expect.arrayContaining([
          "mixamorigSpine2.quaternion", "mixamorigLeftHand.quaternion", "mixamorigRightHand.quaternion",
        ]));
      }
    });
});

it.each([
  [true, .05, "grind_unity", .13, .05],
  [true, .05, "grind_frontside", .08, .05],
  [true, .025, "grind_unity", .08, 0],
  [false, .05, "grind_unity", .08, .04],
])("keeps the Unity split specific to the wide preview (preview %s, radius %s, %s)", (trickPreview, radius, clip, split, height) => {
  const root = new Group();
  const bone = name => {
    const b = new Bone();
    b.name = name;
    root.add(b);
    return b;
  };
  ["Spine", "Spine2", "Neck", "LeftArm", "RightArm"].forEach(bone);
  const feet = [bone("LeftFoot"), bone("RightFoot")];
  const legs = { hips: bone("Hips"), left: { foot: feet[0] }, right: { foot: feet[1] }, all: [] };
  const skeleton = { bones: feet, boneInverses: feet.map(() => new Matrix4()) };
  const model = { name: "nia", controls: {}, trickPreview, skinnedMesh: { skeleton, bindMatrix: new Matrix4() } };
  for (const [i, foot] of feet.entries()) foot.position.x = (i ? -1 : 1) * (.08 - .136);
  const motion = createRailMotion(root, model, legs, () => {}, (leg, target) => leg.foot.position.fromArray(target));
  motion.balance({ state: "grind" }, { weights: { [clip]: 1 } }, { kind: "rail", radius });
  for (const [i, foot] of feet.entries()) {
    const sign = i ? -1 : 1;
    expect(foot.position.x + sign * .136).toBeCloseTo(sign * split, 6);
    expect(foot.position.y + .04).toBeCloseTo(height, 6);
    if (trickPreview) expect(foot.position.z + .035).toBeCloseTo(0, 6);
  }
});

it.each([
  [true, .05, "rail", "grind_soul", 1, false, "rail-kinked"],
  [true, .05, "rail", "grind_royale", 0, false, "rail-kinked"],
  [true, .05, "rail", "grind_soul", 1, false, "rail-curved"],
  [true, .05, "rail", "grind_royale", 0, false, "rail-curved"],
  [true, .05, "rail", "grind_soul", 1, true],
  [true, .05, "rail", "grind_royale", 0, true],
  [true, .025, "rail", "grind_soul", 1, false],
  [true, .05, "ledge", "grind_soul", 1, false],
  [false, .05, "rail", "grind_soul", 1, false],
])("lengthwise contact %# for preview %s, radius %s, %s, %s", (trickPreview, radius, kind, clip, index, corrected, id = "rail-straight") => {
  const root = new Group();
  const bone = name => {
    const b = new Bone();
    b.name = name;
    root.add(b);
    return b;
  };
  ["Spine", "Spine2", "Neck", "LeftArm", "RightArm"].forEach(bone);
  const feet = [bone("LeftFoot"), bone("RightFoot")];
  const legs = { hips: bone("Hips"), left: { foot: feet[0] }, right: { foot: feet[1] }, all: feet };
  const skeleton = { bones: feet, boneInverses: feet.map(() => new Matrix4()) };
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, .02, .02, 0, .02, .001], 3));
  geometry.setAttribute("skinIndex", new Float32BufferAttribute([index, index], 1));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute([1, .5], 1));
  const skinnedMesh = { skeleton, bindMatrix: new Matrix4(), geometry };
  const model = { name: "nia", controls: {}, trickPreview, skinnedMesh, skinnedMeshes: [skinnedMesh] };
  const motion = createRailMotion(root, model, legs, () => {}, (leg, target) => leg.foot.position.fromArray(target));
  const rail = prepareGrindables(GREYBOX).find(g => g.id === id);
  expect(rail).toBeDefined();
  motion.balance({ state: "grind" }, { weights: { [clip]: 1 } }, { ...rail, kind, radius });
  const p = feet[index].position;
  expect(p.y).toBeCloseTo(0, 6);
  if (corrected) {
    // At y=20 mm the octagonal tube edge is 41.716 mm out.
    const gap = p.z + .02 - (.05 - .02 * (Math.SQRT2 - 1));
    expect(gap).toBeLessThanOrEqual(0);
    expect(gap).toBeGreaterThan(-.0002);
    const anchor = feet[1 - index].position;
    expect(anchor.y + .04).toBeCloseTo(.05, 6);
    expect(anchor.z + .035).toBeCloseTo(0, 6);
  } else expect(p.z).toBe(0);
});
