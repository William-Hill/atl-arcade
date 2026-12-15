// Run from the project root on the five input players listed in provenance.
// Author Nia on each rig in glTF space (+X left, +Y up, +Z forward).
import { MathUtils, Object3D, Quaternion, Vector3 } from "three";
import { solveTwoBone } from "../../src/render/foot-ik.js";
import { accessorBytes, readGlb, writeGlb } from "../skater-clips-splice.mjs";
import { dedupAnimationAccessors } from "./glb-anim-dedup.js";

const ride = "dance_atlrydin";
const position = (joint) => joint.getWorldPosition(new Vector3());
const rotation = (joint) => joint.getWorldQuaternion(new Quaternion()).normalize();

function setRotation(joint, world) {
  joint.quaternion.copy(rotation(joint.parent).invert().multiply(world)).normalize();
}

function rock(joint, axis, degrees) {
  const delta = new Quaternion().setFromAxisAngle(axis, MathUtils.degToRad(degrees));
  setRotation(joint, delta.multiply(rotation(joint)));
}

function aim(joint, child, target) {
  const base = position(joint);
  const from = position(child).sub(base).normalize();
  const to = new Vector3().fromArray(target).sub(base).normalize();
  setRotation(joint, new Quaternion().setFromUnitVectors(from, to).multiply(rotation(joint)));
}

// Start with her relaxed hands, bent knees and the boot pitches from Coast.
// The compact and desktop players have different bind poses and leg lengths.
function coast(player) {
  const { nodes, animations, accessors } = player.json;
  const joints = nodes.map(() => new Object3D());
  nodes.forEach((node, i) => {
    for (const child of node.children ?? []) joints[i].add(joints[child]);
  });
  const clip = animations.find((a) => a.name === "coast");
  const property = { rotation: "quaternion", translation: "position", scale: "scale" };
  for (const { target, sampler } of clip.channels) {
    const index = clip.samplers[sampler].output;
    const { componentType } = accessors[index];
    const bytes = accessorBytes(player, index);
    const field = joints[target.node][property[target.path]];
    if (componentType === 5126) field.fromArray(new Float32Array(bytes.buffer, bytes.byteOffset, field.toArray().length));
    else if (componentType === 5122 && target.path === "rotation") {
      field.fromArray([0, 2, 4, 6].map((offset) => bytes.readInt16LE(offset) / 32767)).normalize();
    } else throw new Error("Unexpected Coast transform");
  }
  const bone = (part) => joints[nodes.findIndex((n) => n.name === "mixamorig:" + part)];
  const rest = joints.map((joint) => joint.quaternion.clone());
  const hips = bone("Hips");
  const center = hips.position.clone();
  const legs = ["Left", "Right"].map((side) => {
    const foot = bone(side + "Foot");
    return {
      side, foot, thigh: bone(side + "UpLeg"), shin: bone(side + "Leg"),
      ankle: position(foot), pitch: rotation(foot),
    };
  });
  return { joints, rest, bone, hips, center, legs, start: accessors[clip.samplers[0].input].min[0] };
}

const lateral = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const forward = new Vector3(0, 0, 1);

function glide(rig, beat, compact) {
  const { joints, rest, hips, center, bone, legs } = rig;
  joints.forEach((joint, i) => joint.quaternion.copy(rest[i]));
  // A long transfer between alternating loaded skates, with a slightly
  // deeper second bar. The low points fall on counts 1, 3, 5 and 7.
  const phase = beat * Math.PI / 2;
  const sway = Math.sin(phase);
  const drop = sway ** 2;
  const accent = Math.sin(phase / 2);
  hips.position.copy(center);
  hips.position.x += 0.085 * sway + 0.012 * Math.cos(phase);
  hips.position.y += 0.059 - drop * (0.042 - 0.006 * accent);
  hips.position.z -= 0.027;
  rock(hips, up, -6 * sway);
  rock(bone("Spine"), up, 11 * sway);
  rock(bone("Spine2"), forward, 5 * Math.sin(phase - 0.45));
  rock(bone("Neck"), forward, -4 * Math.sin(phase - 0.45));
  rock(bone("Head"), lateral, 4 * drop);

  for (const { side, foot, thigh, shin, ankle, pitch } of legs) {
    const sign = side === "Left" ? 1 : -1;
    const push = Math.max(0, -sign * sway) ** 2;
    const load = Math.max(0, sign * sway) ** 2;
    const target = ankle.clone();
    target.x = sign * (0.13 + 0.135 * push - 0.025 * load);
    target.z = center.z + 0.022 + 0.026 * sign * Math.cos(phase) + 0.07 * load - 0.176 * push;
    const pole = position(thigh).lerp(target, 0.5);
    pole.z += 0.3;
    pole.x += sign * (0.024 + 0.10 * push);
    const solution = solveTwoBone(position(thigh).toArray(), position(shin).toArray(),
      position(foot).toArray(), target.toArray(), pole.toArray());
    if (target.distanceTo(new Vector3().fromArray(solution.ankle)) > 0.001) throw new Error("Unreachable skate");
    aim(thigh, shin, solution.knee);
    aim(shin, foot, solution.ankle);
    setRotation(foot, pitch);
    rock(foot, up, sign * 8 * push);

    // The reaching arm trails the weight shift. Open the elbow on the
    // return and carry the hands a little higher through the second bar.
    rock(bone(side + "Arm"), lateral, sign * 17 * Math.sin(phase - 0.23) + 4 * accent);
    // The compact joggers flare farther out at the top of the thigh.
    if (compact) rock(bone(side + "Arm"), forward, sign * 9);
    rock(bone(side + "ForeArm"), lateral, 5 * sign * sway + 4 * accent);
  }
}

// Append plain animation buffers without re-encoding the existing players.
function addStride(player, compact) {
  const { json, bin } = player;
  if (json.animations.some((a) => a.name === ride)) throw new Error("Expected the pre-Rydin Nia");
  const rig = coast(player);
  const samples = 96;
  const poses = [];
  for (let frame = 0; frame < samples; frame++) {
    glide(rig, frame / 12, compact);
    poses.push({ hips: rig.hips.position.toArray(), rotations: rig.joints.map((joint) => joint.quaternion.toArray()) });
  }
  poses.push(poses[0]);
  let length = bin.length;
  const parts = [bin];
  const append = (values, type, bounds = {}) => {
    const bytes = Buffer.from(new Float32Array(values.flat()).buffer);
    const bufferView = json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length }) - 1;
    parts.push(bytes);
    length += bytes.length;
    return json.accessors.push({ bufferView, componentType: 5126, count: values.length, type, ...bounds }) - 1;
  };
  // Match Blender frame 1 on the hero so alignNiaClips shifts the entire library together.
  const times = poses.map((_, i) => Math.fround(rig.start + i / 15));
  const clock = (keys) => append(keys, "SCALAR", { min: [keys[0]], max: [keys.at(-1)] });
  const full = clock(times);
  const held = clock([times[0], times.at(-1)]);
  const clip = { name: ride, channels: [], samplers: [] };
  const channel = (node, path, values) => {
    const constant = values.every((v) => v.every((x, i) => x === values[0][i]));
    const output = append(constant ? [values[0], values[0]] : values, path === "rotation" ? "VEC4" : "VEC3");
    const sampler = clip.samplers.push({ input: constant ? held : full, output }) - 1;
    clip.channels.push({ sampler, target: { node, path } });
  };
  channel(rig.joints.indexOf(rig.hips), "translation", poses.map((p) => p.hips));
  for (const node of json.skins[0].joints) {
    channel(node, "rotation", poses.map((p) => p.rotations[node]));
  }
  json.animations.push(clip);
  json.buffers[0].byteLength = length;
  player.bin = Buffer.concat(parts);
  player.json = dedupAnimationAccessors(json, player.bin).json;
}

// Marcus already has an eight-beat Unreal solve. Begin two beats later,
// on his right skate, keeping the repeated endpoint and all beat accents.
function leadRight(player) {
  const { animations, accessors } = player.json;
  const clip = animations.find((a) => a.name === ride);
  for (const { output } of clip.samplers) {
    const track = accessors[output];
    const users = animations.flatMap((a) => a.samplers).filter((s) => s.output === output);
    if (users.length !== 1 || track.count !== 65 || track.componentType !== 5126) throw new Error("Unexpected stride");
    const bytes = accessorBytes(player, output);
    const original = Buffer.from(bytes);
    const stride = bytes.length / track.count;
    for (let i = 0; i <= 64; i++) {
      const start = ((i + 16) % 64) * stride;
      original.copy(bytes, i * stride, start, start + stride);
    }
  }
}

for (const path of ["nia/hero/skater", "nia/skater-1024", "nia/skater", "marcus/skater", "marcus/skater-1024"]) {
  const file = "assets/skaters/" + path + ".glb";
  const player = readGlb(file);
  if (path.startsWith("nia/")) addStride(player, !path.startsWith("nia/hero/"));
  else leadRight(player);
  writeGlb(file, player);
}
