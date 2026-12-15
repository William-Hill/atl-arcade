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
const takeoff = 1.58;
const flightTime = 2 - takeoff;
const hopHeight = 0.085;

// Carry the vertical speed of the jump into the knee bend and out of
// the push. Keep the supporting skate planted throughout the bend.
function hipHeight(t, hop) {
  const speed = 4 * hopHeight / flightTime;
  if (t < 0.26) return 1.04 - 0.12 * ease(t, 0, 0.26) - speed * t * (1 - t / 0.26) ** 2;
  if (t < 1.42) {
    return 0.92 + 0.13 * ease(t, 0.26, 0.76) - 0.048 * ease(t, 0.76, 1)
      + 0.04 * ease(t, 1, 1.22) - 0.067 * ease(t, 1.22, 1.42);
  }
  if (t < takeoff) {
    const push = (t - 1.42) / (takeoff - 1.42);
    return 0.975 + 0.065 * ease(push, 0, 1) + speed * (t - takeoff) * push ** 2;
  }
  return 1.04 + hop;
}

// Time since the last two-skate landing. One side takes two beats.
function phrase(beat) {
  const t = beat % 2;
  const side = beat < 2 ? 1 : -1;
  const first = ease(t, 0.69, 1) - ease(t, 1, 1.25);
  const second = ease(t, 1.25, 1.5) - ease(t, 1.5, 1.87);
  const kick = 0.84 * first + second;
  const lifted = ease(t, 0.30, 0.73) - ease(t, takeoff, 2);
  const flight = MathUtils.clamp((t - takeoff) / flightTime, 0, 1);
  const hop = hopHeight * 4 * flight * (1 - flight);
  const landing = ease(t, 0, 0.25) - ease(t, 0.25, 0.76);
  const open = ease(t, 0.16, 0.96) - ease(t, 1.35, 2);
  const shift = side * (2 * ease(t, takeoff, 2) - 1) * 0.19;
  return { t, side, kick, second, lifted, hop, landing, open, shift };
}

function step(leg, motion) {
  const { thigh, shin, foot, sign, bind, floor } = leg;
  const { side, kick, second, lifted, hop, shift } = motion;
  const free = sign === side ? lifted : 0;
  // Keep the supporting truck still until takeoff. The other skate
  // stays clear through the recoil between the two diagonal kicks.
  const ankle = new Vector3(
    free * (0.035 + 0.32 * kick + 0.025 * second),
    floor + hop + free * (0.225 - 0.085 * kick - 0.025 * second),
    shift + sign * (0.11 + free * (0.085 + 0.29 * kick + 0.025 * second)),
  );
  const hip = position(thigh);
  const pole = hip.clone().lerp(ankle, 0.5).add(new Vector3(0.3, 0, sign * (0.04 + 0.14 * free)));
  const target = solveTwoBone(hip.toArray(), position(shin).toArray(), position(foot).toArray(),
    ankle.toArray(), pole.toArray());
  aim(thigh, shin, new Vector3().fromArray(target.knee).sub(hip));
  aim(shin, foot, new Vector3().fromArray(target.ankle).sub(position(shin)));
  const turn = new Euler(0, -sign * free * 0.62, free * (0.46 * kick - 0.12), "YXZ");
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
  // Let the elbows lead the sweep and the hands trace an arc. Keep
  // some bend in the arms until the chest opens on the second kick.
  const follow = ease(t, 0.22, 1.03) - ease(t, 1.41, 2);
  const reach = -0.43 + 1.92 * open;
  const arc = -1.24 + (2.12 - 0.24 * lead + 0.25 * kick) * follow;
  aim(upper, elbow, new Vector3(Math.cos(reach),
    -0.62 + open * (0.07 + 0.39 * kick - 0.12 * lead), sign * Math.sin(reach)));
  aim(elbow, hand, new Vector3(Math.cos(arc),
    (0.54 + sign * 0.21) * closed + open * (0.38 - 0.21 * kick),
    sign * Math.sin(arc)));
  rotate(hand, up, sign * (0.22 - 0.48 * open));
  rotate(hand, across, 0.58 * follow);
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
    const { t, side, kick, hop, landing, open } = motion;
    joints.forEach((joint, j) => joint.quaternion.copy(rest[j]));
    // Move over the support leg, then lead the hop with the hips.
    // The last part of the transfer continues after the feet land.
    const load = ease(t, 0.08, 0.79) - ease(t, 1.04, 1.78);
    const travel = ease(t, 1.31, 2.23) + 1 - ease(t + 2, 1.31, 2.23);
    const center = new Vector3(-0.04 - 0.08 * landing + 0.035 * kick,
      hipHeight(t, hop), side * (0.38 * travel - 0.19 - 0.11 * load));
    hips.position.copy(hips.parent.worldToLocal(center));
    rotate(spine, forward, -side * (0.12 * open + 0.11 * kick));
    rotate(spine, across, -0.14 - 0.25 * landing + 0.22 * open + 0.14 * kick);
    rotate(chest, up, -side * (0.32 * open + 0.14 * kick));
    rotate(neck, up, -side * 0.22 * open);
    rotate(neck, across, 0.18 * landing - 0.18 * open - 0.12 * kick);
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
