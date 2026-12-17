import { readFileSync } from "node:fs";
import { Bone, Group, Quaternion, Vector3 } from "three";
import { expect, it } from "vitest";
import { bodyFor, modelScale } from "../sim/skate/body.js";
import { ANIM } from "./skater-anim.js";
import { withSmoothQuad } from "./smooth-quad.js";

// Keep the actual bind transforms. No texture, geometry or decoder needed.
function rig(path) {
  const bytes = readFileSync(new URL(`../../assets/skaters/${path}.glb`, import.meta.url));
  const json = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  const bones = json.nodes.map(node => {
    const bone = new Bone();
    bone.name = node.name;
    if (node.rotation) bone.quaternion.fromArray(node.rotation);
    if (node.translation) bone.position.fromArray(node.translation);
    if (node.scale) bone.scale.fromArray(node.scale);
    return bone;
  });
  json.nodes.forEach(({ children }, i) => children?.forEach(j => bones[i].add(bones[j])));
  const root = new Group();
  root.rotation.y = Math.PI / 2;
  root.scale.setScalar(modelScale(bodyFor(path.split("/")[0])));
  for (const i of json.scenes[0].nodes) root.add(bones[i]);
  const animations = [{ name: "coast" }, { name: "dance_smoothquad" }];
  return { root, animations, skinnedMesh: { skeleton: { bones: json.skins[0].joints.map(i => bones[i]) } } };
}

it.each(["nia/hero/skater-transfer", "nia/skater-1024", "marcus/skater-transfer", "marcus/skater-1024"])(
  "joins Smooth Quad in pose and velocity on %s without changing the source rig", path => {
    const model = rig(path);
    const pose = () => model.skinnedMesh.skeleton.bones.map(b => [...b.position, ...b.quaternion]);
    const bind = pose();
    const clips = withSmoothQuad(model);
    expect(pose()).toEqual(bind);
    expect(withSmoothQuad(model)).toBe(clips);
    expect(clips[0]).toBe(model.animations[0]);
    expect(clips[1]).not.toBe(model.animations[1]);
    expect(clips[1].duration).toBeCloseTo(2 * ANIM.clipBeat);
    for (const track of clips[1].tracks) {
      const last = track.times.length - 1;
      const size = track.getValueSize();
      const key = i => (size === 4 ? new Quaternion() : new Vector3()).fromArray(track.values, i * size);
      expect(key(0)).toEqual(key(last));
      expect(track.times[last] - track.times[last - 1]).toBeCloseTo(track.times[1], 6);
      if (size === 4) {
        const turn = i => key(i + 1).multiply(key(i).invert()).normalize();
        expect(turn(last - 1).angleTo(turn(0)), track.name).toBeLessThan(0.00001);
      } else {
        const delta = i => key(i + 1).sub(key(i));
        expect(delta(last - 1).distanceTo(delta(0))).toBeLessThan(0.000001);
      }
    }
  },
);
