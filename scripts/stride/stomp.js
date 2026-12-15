import {
  AnimationClip, Euler, MathUtils, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack,
} from "three";
import { solveTwoBone } from "../../src/render/foot-ik.js";
import { aim, rotate } from "./correction.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);
const position = joint => joint.getWorldPosition(new Vector3());
const rotation = joint => joint.getWorldQuaternion(new Quaternion()).normalize();
const ease = MathUtils.smoothstep;

// Time since the last two-skate landing. One side takes two beats.
function phrase(beat) {
  const t = beat % 2;
  const side = beat < 2 ? 1 : -1;
  const kick = Math.sin(2 * Math.PI * MathUtils.clamp(t - 0.75, 0, 1)) ** 2;
  const lifted = ease(t, 0.35, 0.78) - ease(t, 1.67, 2);
  const flight = MathUtils.clamp((t - 1.58) / 0.42, 0, 1);
  const hop = 0.085 * 4 * flight * (1 - flight);
  const landing = Math.sin(Math.PI * MathUtils.clamp(t / 0.52, 0, 1)) ** 2;
  const open = ease(t, 0.24, 0.94) - ease(t, 1.52, 2);
  const shift = side * (2 * ease(t, 1.58, 2) - 1) * 0.19;
  return { t, side, kick, lifted, hop, landing, open, shift };
}

function step(leg, motion) {
  const { thigh, shin, foot, sign, bind, floor } = leg;
  const { side, kick, lifted, hop, shift } = motion;
  const free = sign === side ? lifted : 0;
  // Keep the supporting truck still until takeoff. The other skate
  // stays clear through the recoil between the two diagonal kicks.
  const ankle = new Vector3(
    free * (0.045 + 0.30 * kick),
    floor + hop + free * (0.26 - 0.075 * kick),
    shift + sign * (0.11 + free * (0.11 + 0.27 * kick)),
  );
  const hip = position(thigh);
  const pole = hip.clone().lerp(ankle, 0.5).add(new Vector3(0.3, 0, sign * (0.04 + 0.14 * free)));
  const target = solveTwoBone(hip.toArray(), position(shin).toArray(), position(foot).toArray(),
    ankle.toArray(), pole.toArray());
  aim(thigh, shin, new Vector3().fromArray(target.knee).sub(hip));
  aim(shin, foot, new Vector3().fromArray(target.ankle).sub(position(shin)));
  const turn = new Euler(0, -sign * free * 0.52, free * (0.35 * kick - 0.09), "YXZ");
  foot.quaternion.copy(rotation(shin).invert().multiply(new Quaternion().setFromEuler(turn)).multiply(bind));
}

function sweep(arm, motion) {
  const { shoulder, upper, elbow, hand, sign } = arm;
  const { side, open, kick, t } = motion;
  // Spread the arms through the kicks. Stagger the wrists vertically
  // as they fold across the chest to catch the landing.
  const closed = 1 - open;
  rotate(shoulder, up, sign * 0.46 * closed);
  const lead = side * sign;
  const swing = Math.sin(2 * Math.PI * (t - 0.12));
  aim(upper, elbow, new Vector3(0.22 * closed + 0.035 * open,
    -0.15 + open * (0.04 + 0.06 * kick - 0.05 * lead), sign * (0.35 * open - 0.10)));
  aim(elbow, hand, new Vector3(0.07 + open * (0.06 + 0.055 * lead),
    (0.09 + sign * 0.08) * closed + open * (0.09 + 0.045 * swing),
    sign * (0.39 * open - 0.21)));
  rotate(hand, up, sign * (0.22 - 0.48 * open));
  rotate(hand, across, 0.88 * open);
}

// Author one seamless four-count on a freshly loaded Marcus rig. The
// preview plays this clip directly so the glide solver cannot pin a hop.
export function stompClip(model, bpm) {
  const bones = model.skinnedMesh.skeleton.bones;
  const bone = name => bones.find(joint => joint.name.endsWith(name));
  const hips = bone("Hips");
  const spine = bone("Spine");
  const chest = bone("Spine2");
  const neck = bone("Neck");
  const limbs = ["Left", "Right"].map((name, i) => {
    const foot = bone(name + "Foot");
    return {
      sign: i === 0 ? -1 : 1, foot, bind: rotation(foot), floor: position(foot).y,
      thigh: bone(name + "UpLeg"), shin: bone(name + "Leg"),
      shoulder: bone(name + "Shoulder"), upper: bone(name + "Arm"),
      elbow: bone(name + "ForeArm"), hand: bone(name + "Hand"),
    };
  });
  const joints = [spine, chest, neck, ...limbs.flatMap(limb =>
    [limb.thigh, limb.shin, limb.foot, limb.shoulder, limb.upper, limb.elbow, limb.hand])];
  const rest = joints.map(joint => joint.quaternion.clone());
  const origin = hips.position.clone();
  const times = [];
  const positions = [];
  const rotations = joints.map(() => []);
  const samples = 36;
  for (let i = 0; i <= 4 * samples; i++) {
    const beat = i / samples;
    const motion = phrase(beat % 4);
    const { t, side, kick, lifted, hop, landing, open, shift } = motion;
    joints.forEach((joint, j) => joint.quaternion.copy(rest[j]));
    const load = ease(t, 0.16, 0.79) - ease(t, 1.43, 1.84);
    const center = new Vector3(-0.055 - 0.06 * landing,
      1.06 - 0.12 * landing - 0.012 * lifted - 0.043 * kick + hop,
      shift - side * 0.075 * load);
    hips.position.copy(hips.parent.worldToLocal(center));
    rotate(spine, forward, -side * (0.14 * open + 0.06 * kick));
    rotate(spine, across, -0.17 - 0.17 * landing + 0.24 * open);
    rotate(chest, up, -side * (0.26 * open + 0.12 * kick));
    rotate(neck, up, -side * 0.16 * open);
    rotate(neck, across, 0.11 * landing - 0.10 * open);
    for (const limb of limbs) {
      step(limb, motion);
      sweep(limb, motion);
    }
    times.push(beat * 60 / bpm);
    positions.push(...hips.position.toArray());
    joints.forEach((joint, j) => rotations[j].push(...joint.quaternion.normalize().toArray()));
  }
  hips.position.copy(origin);
  joints.forEach((joint, j) => joint.quaternion.copy(rest[j]));
  return new AnimationClip("dance_atownstomp", -1, [
    new VectorKeyframeTrack(hips.name + ".position", times, positions),
    ...joints.map((joint, i) => new QuaternionKeyframeTrack(joint.name + ".quaternion", times, rotations[i])),
  ]);
}
