import {
  AnimationClip, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack,
} from "three";
import { solveTwoBone } from "./foot-ik.js";
import { aim } from "./pose.js";

const position = joint => joint.getWorldPosition(new Vector3());
const rotation = joint => joint.getWorldQuaternion(new Quaternion()).normalize();

// Aim the knee toward the pole and restore the bind-space boot orientation
// after bending the leg. An optional turn adds the free skate's own tilt.
export function placeSkate({ thigh, shin, foot, bind }, ankle, pole, turn) {
  const hip = position(thigh);
  const guide = hip.clone().lerp(ankle, 0.5).add(pole);
  const target = solveTwoBone(hip.toArray(), position(shin).toArray(), position(foot).toArray(),
    ankle.toArray(), guide.toArray());
  aim(thigh, shin, new Vector3().fromArray(target.knee).sub(hip));
  aim(shin, foot, new Vector3().fromArray(target.ankle).sub(position(shin)));
  foot.quaternion.copy(rotation(shin).invert());
  if (turn) foot.quaternion.multiply(new Quaternion().setFromEuler(turn));
  foot.quaternion.multiply(bind);
}

// Sample a periodic pose on the freshly loaded rig. Every sample starts
// in bind pose, including the wrap key at the end of the last beat.
export function generatedDance(model, name, beats, secondsPerBeat, pose, extraJoints = []) {
  const bones = model.skinnedMesh.skeleton.bones;
  const bone = name => bones.find(joint => joint.name.endsWith(name));
  const hips = bone("Hips");
  const spine = bone("Spine");
  const chest = bone("Spine2");
  const neck = bone("Neck");
  const limbs = ["Left", "Right"].map((name, i) => {
    const foot = bone(name + "Foot");
    const upper = bone(name + "Arm");
    const elbow = bone(name + "ForeArm");
    return {
      sign: i === 0 ? -1 : 1, foot, bind: rotation(foot), floor: position(foot).y,
      thigh: bone(name + "UpLeg"), shin: bone(name + "Leg"),
      shoulder: bone(name + "Shoulder"), upper, elbow, hand: bone(name + "Hand"),
      elbowDrop: position(upper).y - position(elbow).y,
    };
  });
  const joints = [spine, chest, neck, ...limbs.flatMap(limb =>
    [limb.thigh, limb.shin, limb.foot, limb.shoulder, limb.upper, limb.elbow, limb.hand]), ...extraJoints];
  const rest = joints.map(joint => joint.quaternion.clone());
  const origin = hips.position.clone();
  const rig = { hips, spine, chest, neck, limbs, height: position(hips).y };
  const times = [];
  const positions = [];
  const rotations = joints.map(() => []);
  const samples = 36;
  for (let i = 0; i <= beats * samples; i++) {
    const beat = i / samples;
    joints.forEach((joint, j) => joint.quaternion.copy(rest[j]));
    pose(rig, beat % beats);
    times.push(beat * secondsPerBeat);
    positions.push(...hips.position.toArray());
    joints.forEach((joint, j) => rotations[j].push(...joint.quaternion.normalize().toArray()));
  }
  hips.position.copy(origin);
  joints.forEach((joint, j) => joint.quaternion.copy(rest[j]));
  return new AnimationClip(name, -1, [
    new VectorKeyframeTrack(hips.name + ".position", times, positions),
    ...joints.map((joint, i) => new QuaternionKeyframeTrack(joint.name + ".quaternion", times, rotations[i])),
  ]);
}
