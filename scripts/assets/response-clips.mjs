// Keys the contact response clips of #107 on each skater GLB.
//
// Run from the project root on the players that do not have the clips:
//   node scripts/assets/response-clips.mjs
//   node scripts/assets/pack-skater-transfer.mjs
// The second command packs the desktop players again.
//
// No animation tool: each pose starts from the first key of the coast clip
// of that GLB, in glTF space (+X left, +Y up, +Z forward). The legs and the
// arms use the two-bone IK of the game (src/render/foot-ik.js), so each rig
// (the compact and the desktop body of each skater) gets its own keys. The
// script adds plain float buffers and does not encode the mesh, the skin or
// the textures again. The method is that of scripts/assets/atl-rydin.mjs.
//
// Clips (30 keys per second):
//   wall_slide_left, wall_slide_right  the wall is on that side: a hand to the wall (a loop)
//   bonk                               the hands up to the wall and a push back
//   glance_left, glance_right          a quick step round a prop, with a turn to that side
//   land_hard                          a deep landing with a hand to the ground and a slow extension
//   rail_miss_left, rail_miss_right    a look and a reach to the rail on that side
import { MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from "three";
import { solveTwoBone } from "../../src/render/foot-ik.js";
import { accessorBytes, readGlb, writeGlb } from "../skater-clips-splice.mjs";
import { dedupAnimationAccessors } from "./glb-anim-dedup.js";

const FPS = 30;
const X = new Vector3(1, 0, 0); // left
const Y = new Vector3(0, 1, 0); // up
const Z = new Vector3(0, 0, 1); // forward
const SIDES = { Left: 1, Right: -1 };

const position = (joint) => joint.getWorldPosition(new Vector3());
const rotation = (joint) => joint.getWorldQuaternion(new Quaternion()).normalize();
const v = (x, y, z) => new Vector3(x, y, z);

function setRotation(joint, world) {
  joint.quaternion.copy(rotation(joint.parent).invert().multiply(world)).normalize();
}

// Turn a joint about a world axis. About X: forward. About Y: to the left.
// About Z: a lean to the right.
function rock(joint, axis, degrees) {
  if (!degrees) return;
  const delta = new Quaternion().setFromAxisAngle(axis, MathUtils.degToRad(degrees));
  setRotation(joint, delta.multiply(rotation(joint)));
}

function aim(joint, child, target) {
  const base = position(joint);
  const from = position(child).sub(base).normalize();
  const to = new Vector3().fromArray(target).sub(base).normalize();
  setRotation(joint, new Quaternion().setFromUnitVectors(from, to).multiply(rotation(joint)));
}

// A curve through [time, value] points with a smooth step between them.
function curve(t, points) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i += 1) {
    const [t1, v1] = points[i];
    const [t0, v0] = points[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * MathUtils.smoothstep(t, t0, t1);
  }
  return points.at(-1)[1];
}

// The rig of one GLB in its coast pose.
function loadRig(player) {
  const { nodes, animations, accessors } = player.json;
  const joints = nodes.map((node) => {
    const o = new Object3D();
    if (node.translation) o.position.fromArray(node.translation);
    if (node.rotation) o.quaternion.fromArray(node.rotation);
    if (node.scale) o.scale.fromArray(node.scale);
    return o;
  });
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
    if (componentType === 5126) field.fromArray(new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + 16)));
    else if (componentType === 5122 && target.path === "rotation") field.fromArray([0, 2, 4, 6].map((offset) => bytes.readInt16LE(offset) / 32767)).normalize();
    else throw new Error("Unexpected coast track");
  }
  const bone = (part) => {
    const index = nodes.findIndex((n) => n.name === "mixamorig:" + part);
    if (index < 0) throw new Error("No joint " + part);
    return joints[index];
  };
  const hips = bone("Hips");
  const rig = { joints, bone, hips, center: hips.position.clone(), start: accessors[clip.samplers[0].input].min[0] };
  rig.rest = joints.map((joint) => joint.quaternion.clone());
  rig.legs = {};
  rig.arms = {};
  for (const [side, sign] of Object.entries(SIDES)) {
    const foot = bone(side + "Foot");
    const thigh = bone(side + "UpLeg");
    const shin = bone(side + "Leg");
    rig.legs[side] = { sign, foot, thigh, shin, ankle: position(foot), pitch: rotation(foot), length: position(thigh).distanceTo(position(shin)) + position(shin).distanceTo(position(foot)) };
    const hand = bone(side + "Hand");
    // The palm in the frame of the hand: the fingers, and the palm normal
    // from the fingers and the thumb (the left hand: fingers x thumb).
    const inverse = rotation(hand).invert();
    const fingers = position(bone(side + "HandMiddle1")).sub(position(hand)).normalize();
    const thumb = position(bone(side + "HandThumb1")).sub(position(hand)).normalize();
    const normal = fingers.clone().cross(thumb).multiplyScalar(sign).normalize();
    rig.arms[side] = { sign, hand, arm: bone(side + "Arm"), fore: bone(side + "ForeArm"), fingers: fingers.applyQuaternion(inverse), normal: normal.applyQuaternion(inverse) };
    rig.arms[side].length = position(rig.arms[side].arm).distanceTo(position(rig.arms[side].fore)) + position(rig.arms[side].fore).distanceTo(position(hand));
  }
  rig.leg = (rig.legs.Left.length + rig.legs.Right.length) / 2;
  return rig;
}

function reset(rig) {
  rig.joints.forEach((joint, i) => joint.quaternion.copy(rig.rest[i]));
  rig.hips.position.copy(rig.center);
}

// The body: the hips offset (m) and the turns (degrees) of the hips, the
// spine (shared by its three joints) and the head.
function body(rig, { move = v(0, 0, 0), hips = {}, spine = {}, head = {} }) {
  rig.hips.position.copy(rig.center).add(move);
  const turn = (joint, t, share = 1) => {
    rock(joint, Y, (t.yaw ?? 0) * share);
    rock(joint, X, (t.pitch ?? 0) * share);
    rock(joint, Z, (t.roll ?? 0) * share);
  };
  turn(rig.hips, hips);
  for (const part of ["Spine", "Spine1", "Spine2"]) turn(rig.bone(part), spine, 1 / 3);
  turn(rig.bone("Neck"), head, 0.4);
  turn(rig.bone("Head"), head, 0.6);
}

// One skate at its coast place plus an offset (m). The boot keeps the pitch
// of the coast clip. Returns the distance that the leg could not reach.
function skate(rig, side, offset = v(0, 0, 0), yaw = 0) {
  const { sign, foot, thigh, shin, ankle, pitch } = rig.legs[side];
  const target = ankle.clone().add(offset);
  const pole = position(thigh).lerp(target, 0.5).add(v(sign * 0.03, 0, 0.3));
  const solution = solveTwoBone(position(thigh).toArray(), position(shin).toArray(), position(foot).toArray(), target.toArray(), pole.toArray());
  aim(thigh, shin, solution.knee);
  aim(shin, foot, solution.ankle);
  setRotation(foot, pitch);
  rock(foot, Y, yaw);
  return target.distanceTo(position(foot));
}

// One wrist toward a point relative to its shoulder joint, with the weight
// w (0: the arm of the clip pose). The reach is a fraction of the arm
// length, so the two bodies of a skater make the same shape. `elbow` is the
// side of the elbow bend, relative to the shoulder.
function reach(rig, side, to, elbow, w = 1) {
  const { arm, length } = rig.arms[side];
  reachTo(rig, side, position(arm).add(to.clone().multiplyScalar(length)), elbow, w);
}

// One wrist toward a point in the space of the model (the wall of the
// game is at a fixed distance from the center of the skater).
function reachTo(rig, side, point, elbow, w = 1) {
  if (w <= 0) return;
  const { hand, arm, fore } = rig.arms[side];
  const shoulder = position(arm);
  const wrist = position(hand);
  const target = wrist.clone().lerp(point, w);
  const pole = shoulder.clone().add(elbow);
  const solution = solveTwoBone(shoulder.toArray(), position(fore).toArray(), wrist.toArray(), target.toArray(), pole.toArray());
  aim(arm, fore, solution.knee);
  aim(fore, hand, solution.ankle);
}

// The distance (m) from the center of the skater to the wrist at a wall.
// The body stops SKATE.bodyRadius (0.3 m) from a wall, and the wrist stays
// a little inside that, so the palm is at the wall.
const WALL = 0.28;

// Turn a hand so that the fingers and the palm point along two world
// directions, with the weight w.
function palm(rig, side, fingers, normal, w = 1) {
  if (w <= 0) return;
  const { hand, fingers: f0, normal: n0 } = rig.arms[side];
  const basis = (f, n) => {
    const a = f.clone().normalize();
    const b = n.clone().addScaledVector(a, -n.dot(a)).normalize();
    return new Matrix4().makeBasis(a, b, a.clone().cross(b));
  };
  const now = rotation(hand);
  const from = basis(f0.clone().applyQuaternion(now), n0.clone().applyQuaternion(now));
  const delta = new Quaternion().setFromRotationMatrix(basis(fingers, normal).multiply(from.invert()));
  setRotation(hand, now.clone().slerp(delta.multiply(now), w));
}

const other = (side) => (side === "Left" ? "Right" : "Left");
const sideOf = (sign) => (sign > 0 ? "Left" : "Right");

// --- The clips -----------------------------------------------------------
// Each pose function sets the rig for the time t (s) and returns the
// largest distance that a skate could not reach.

// The wall is on the side `sign` (+1: left). A loop.
function wallSlide(rig, t, sign) {
  const wall = sideOf(sign);
  const phase = (2 * Math.PI * t) / 0.8;
  const bob = Math.sin(phase);
  body(rig, {
    move: v(-sign * 0.03, -0.045 + 0.008 * bob, 0),
    hips: { roll: sign * 4 },
    spine: { roll: -sign * 3, yaw: sign * 9, pitch: 4 },
    head: { yaw: sign * 24, pitch: 3 },
  });
  const miss = Math.max(skate(rig, wall), skate(rig, other(wall), v(-sign * 0.03, 0, -0.03)));
  // The hand of the wall side goes to the wall at shoulder height, the
  // palm on the wall and the elbow down. It moves a little along the wall
  // as the skater rolls.
  const shoulder = position(rig.arms[wall].arm);
  reachTo(rig, wall, v(sign * WALL, shoulder.y - 0.04 + 0.015 * Math.sin(2 * phase), shoulder.z + 0.2 + 0.03 * bob), v(sign * 0.05, -0.4, -0.25));
  palm(rig, wall, v(0, 0.8, 0.6), v(sign, 0, 0));
  // The other arm is out and low for balance.
  reach(rig, other(wall), v(-sign * 0.55, -0.6 - 0.02 * bob, 0.1), v(-sign * 0.3, -0.2, -0.3));
  return miss;
}

// The hit of a wall in front: the hands come up, the arms push, and the
// body rocks back.
function bonk(rig, t) {
  const crouch = curve(t, [[0, 0.25], [0.08, 1], [0.18, 0.9], [0.34, 0.35], [0.6, 0]]);
  const brace = curve(t, [[0, 0.35], [0.08, 1], [0.3, 1], [0.6, 0]]);
  const push = curve(t, [[0.08, 0], [0.3, 1], [0.6, 0]]);
  body(rig, {
    move: v(0, -0.08 * crouch, -0.05 * crouch - 0.1 * push),
    hips: { pitch: 2 * crouch - 3 * push },
    spine: { pitch: 3 * crouch - 8 * push },
    head: { pitch: -8 * crouch + 4 * push },
  });
  const miss = Math.max(skate(rig, "Left", v(0, 0, 0.05 * crouch)), skate(rig, "Right", v(0, 0, -0.06 * crouch)));
  // The palms stay at the wall. The body comes in on the bent arms, and
  // the arms push it back.
  for (const [side, sign] of Object.entries(SIDES)) {
    const shoulder = position(rig.arms[side].arm);
    reachTo(rig, side, v(sign * 0.13, shoulder.y - 0.05 + 0.03 * push, rig.center.z + WALL), v(sign * 0.4, -0.3, 0), brace);
    palm(rig, side, v(-sign * 0.15, 1, 0.1), v(0, 0, 1), brace);
  }
  return miss;
}

// A quick step round a prop. `sign` is the side of the turn (+1: left), so
// the prop is on the other side.
function glance(rig, t, sign) {
  const prop = sideOf(-sign);
  const e = curve(t, [[0, 0.2], [0.1, 1], [0.22, 1], [0.5, 0]]);
  const lift = curve(t, [[0, 0.3], [0.08, 1], [0.2, 1], [0.36, 0]]);
  body(rig, {
    move: v(sign * 0.07 * e, -0.035 * e, 0),
    hips: { roll: -sign * 9 * e, yaw: sign * 8 * e },
    spine: { roll: sign * 4 * e, yaw: sign * 8 * e, pitch: 5 * e },
    head: { yaw: sign * 8 * e },
  });
  // The skate of the prop side comes up and steps in and ahead of the
  // other skate.
  const miss = Math.max(skate(rig, prop, v(sign * 0.11 * e, 0.1 * lift, 0.1 * e), sign * 10 * e), skate(rig, other(prop), v(sign * 0.02 * e, 0, -0.03 * e)));
  // The arm of the prop side comes in front of the chest, away from the
  // prop. The other arm goes out.
  reach(rig, prop, v(sign * 0.3, -0.4, 0.5), v(-sign * 0.2, -0.4, -0.1), e);
  reach(rig, other(prop), v(sign * 0.75, -0.3, 0.05), v(sign * 0.2, -0.3, -0.3), e);
  return miss;
}

// A hard landing: a deep compression, the hand of the side `sign` to the
// ground, then a slow extension.
function landHard(rig, t, sign) {
  const down = sideOf(sign);
  const c = curve(t, [[0, 0.3], [0.1, 1], [0.24, 1], [0.5, 0.4], [0.8, 0]]);
  const touch = curve(t, [[0, 0.2], [0.1, 1], [0.26, 1], [0.5, 0]]);
  body(rig, {
    move: v(sign * 0.03 * c, -0.47 * rig.leg * c, -0.14 * c),
    hips: { pitch: 20 * c },
    spine: { pitch: 30 * c, roll: sign * 5 * touch },
    head: { pitch: -40 * c },
  });
  let miss = 0;
  for (const [side, s] of Object.entries(SIDES)) miss = Math.max(miss, skate(rig, side, v(s * 0.05 * c, 0, side === down ? -0.05 * c : 0.07 * c)));
  // The wrist goes down beside the skate. With the fingers down, the
  // fingertips touch the ground.
  const { arm, length } = rig.arms[down];
  const shoulder = position(arm);
  const ground = v(sign * 0.34, 0.2, rig.center.z + 0.2).sub(shoulder).divideScalar(length);
  reach(rig, down, ground, v(sign * 0.3, -0.1, -0.3), touch);
  palm(rig, down, v(0, -1, 0.25), v(0, -0.2, -1), touch);
  // The other arm goes out to the side and back for balance.
  reach(rig, other(down), v(-sign * 0.75, -0.05, -0.3), v(-sign * 0.2, -0.3, -0.4), c);
  return miss;
}

// A missed GRIND press: a look and a reach to the rail on the side `sign`.
function railMiss(rig, t, sign) {
  const rail = sideOf(sign);
  const e = curve(t, [[0, 0.15], [0.12, 1], [0.24, 1], [0.5, 0]]);
  body(rig, {
    move: v(sign * 0.02 * e, -0.035 * e, 0),
    hips: { roll: -sign * 3 * e },
    spine: { yaw: sign * 14 * e, roll: -sign * 5 * e, pitch: 5 * e },
    head: { yaw: sign * 38 * e, pitch: 14 * e },
  });
  const miss = Math.max(skate(rig, "Left"), skate(rig, "Right"));
  reach(rig, rail, v(sign * 0.72, -0.55, 0.22), v(sign * 0.2, -0.3, -0.3), e);
  palm(rig, rail, v(sign * 0.8, -0.3, 0.5), v(0, -1, 0), e);
  reach(rig, other(rail), v(-sign * 0.35, -0.8, -0.2), v(-sign * 0.3, -0.2, -0.3), e);
  return miss;
}

// `lead`: the side of the hand that goes down in the hard landing. Nia
// leads with the left skate and Marcus with the right skate
// (scripts/blender/skater_anim_v3.py), so the hand of the back skate goes
// down.
function clipsFor(lead) {
  return [
    { name: "wall_slide_left", seconds: 0.8, loop: true, pose: (rig, t) => wallSlide(rig, t, 1) },
    { name: "wall_slide_right", seconds: 0.8, loop: true, pose: (rig, t) => wallSlide(rig, t, -1) },
    { name: "bonk", seconds: 0.6, pose: bonk },
    { name: "glance_left", seconds: 0.5, pose: (rig, t) => glance(rig, t, 1) },
    { name: "glance_right", seconds: 0.5, pose: (rig, t) => glance(rig, t, -1) },
    { name: "land_hard", seconds: 0.8, pose: (rig, t) => landHard(rig, t, -lead) },
    { name: "rail_miss_left", seconds: 0.5, pose: (rig, t) => railMiss(rig, t, 1) },
    { name: "rail_miss_right", seconds: 0.5, pose: (rig, t) => railMiss(rig, t, -1) },
  ];
}

// Append plain animation buffers without re-encoding the existing players.
function addClips(player, lead) {
  const { json } = player;
  const clips = clipsFor(lead);
  if (json.animations.some((a) => clips.some((c) => c.name === a.name))) throw new Error("The player already has the response clips");
  const rig = loadRig(player);
  let length = player.bin.length;
  const parts = [player.bin];
  const append = (values, type, bounds = {}) => {
    const pad = (4 - (length % 4)) % 4;
    if (pad) {
      parts.push(Buffer.alloc(pad));
      length += pad;
    }
    const bytes = Buffer.from(new Float32Array(values.flat()).buffer);
    const bufferView = json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length }) - 1;
    parts.push(bytes);
    length += bytes.length;
    return json.accessors.push({ bufferView, componentType: 5126, count: values.length, type, ...bounds }) - 1;
  };
  const clock = (keys) => append(keys, "SCALAR", { min: [keys[0]], max: [keys.at(-1)] });
  const report = [];
  for (const { name, seconds, loop, pose } of clips) {
    const count = Math.round(seconds * FPS);
    const poses = [];
    let miss = 0;
    for (let frame = 0; frame <= count; frame += 1) {
      reset(rig);
      miss = Math.max(miss, pose(rig, frame / FPS));
      poses.push({ hips: rig.hips.position.toArray(), rotations: rig.joints.map((joint) => joint.quaternion.toArray()) });
    }
    if (loop) poses[count] = poses[0];
    // Keep each rotation on the short way from the key before it.
    for (let i = 1; i < poses.length; i += 1) {
      poses[i].rotations = poses[i].rotations.map((q, j) => {
        const p = poses[i - 1].rotations[j];
        return q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3] < 0 ? q.map((c) => -c) : q;
      });
    }
    // The first key time of the coast clip: Nia's clips start at Blender
    // frame 1, and alignNiaClips() (src/render/nia.js) moves all of them.
    const times = poses.map((_, i) => Math.fround(rig.start + i / FPS));
    const full = clock(times);
    const held = clock([times[0], times.at(-1)]);
    const clip = { name, channels: [], samplers: [] };
    let moving = 0;
    const channel = (node, path, values) => {
      const constant = values.every((value) => value.every((x, i) => Math.abs(x - values[0][i]) < 1e-7));
      if (!constant) moving += 1;
      const output = append(constant ? [values[0], values[0]] : values, path === "rotation" ? "VEC4" : "VEC3");
      const sampler = clip.samplers.push({ input: constant ? held : full, output, interpolation: "LINEAR" }) - 1;
      clip.channels.push({ sampler, target: { node, path } });
    };
    channel(rig.joints.indexOf(rig.hips), "translation", poses.map((p) => p.hips));
    for (const node of json.skins[0].joints) channel(node, "rotation", poses.map((p) => p.rotations[node]));
    json.animations.push(clip);
    report.push(`${name} ${poses.length} keys, ${moving} moving tracks, skate miss ${(miss * 1000).toFixed(1)} mm`);
  }
  json.buffers[0].byteLength = length;
  player.bin = Buffer.concat(parts);
  player.json = dedupAnimationAccessors(json, player.bin).json;
  return report;
}

const written = [];
for (const [path, lead] of [
  ["nia/hero/skater", 1],
  ["nia/skater", 1],
  ["nia/skater-1024", 1],
  ["marcus/skater", -1],
  ["marcus/skater-1024", -1],
]) {
  const file = "assets/skaters/" + path + ".glb";
  const player = readGlb(file);
  const before = player.bin.length;
  const report = addClips(player, lead);
  written.push([file, player]);
  console.log(`${file}: ${player.json.animations.length} clips, +${player.bin.length - before} bytes of keys`);
  for (const line of report) console.log("  " + line);
}
// Write only when each player has its clips.
for (const [file, player] of written) writeGlb(file, player);
