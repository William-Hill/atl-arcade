import { MathUtils, Quaternion, Vector3 } from "three";
import { rotate } from "./correction.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);
const position = joint => joint.getWorldPosition(new Vector3());

// Swing the existing limb into the pose, preserving its length and twist.
function aim(joint, end, direction, weight) {
  const from = position(end).sub(position(joint)).normalize();
  const turn = new Quaternion().setFromUnitVectors(from, direction.normalize());
  const swing = new Quaternion().slerp(turn, weight);
  const parent = joint.parent.getWorldQuaternion(new Quaternion()).normalize();
  joint.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
}

// Art direction for Marcus, measured laterally from the middle of his chest.
export const wristOffset = 0.155;

export function bankheadAccent(bone, arms, fixed, weights) {
  const spine = bone("Spine");
  const middle = bone("Spine1");
  const chest = bone("Spine2");
  const neck = bone("Neck");
  const head = bone("Head");
  const fingers = ["Left", "Right"].map(side => ({
    thumb: bone(side + "HandThumb1"),
    tip: bone(side + "HandThumb4"),
    index: bone(side + "HandIndex3"),
    knuckle: bone(side + "HandIndex1"),
    bend: bone(side + "HandIndex2"),
  }));
  return ({ blend, legs, saveBone }, beat) => {
    const weight = (blend.weights.dance_bankhead ?? 0) * MathUtils.smoothstep(beat, 0, 0.65)
      * (1 - MathUtils.smoothstep(beat, 5.5, 6));
    if (!weight) return null;
    // Rock to the other side each beat.
    // Counter-rotate through the upper spine so the head stays upright.
    const rock = Math.sin(Math.PI * beat);
    const rise = Math.cos(2 * Math.PI * beat);
    for (const joint of [spine, middle, chest, neck]) saveBone(joint);
    // Sit back through center, then hinge forward at each side. Let the
    // head follow part of the pitch while the skates keep rolling.
    const lean = (0.045 - 0.23 * rise) * weight;
    rotate(spine, across, -lean);
    rotate(neck, across, 0.7 * lean);
    rotate(spine, forward, 0.27 * rock * weight);
    rotate(chest, forward, -0.20 * rock * weight);
    rotate(chest, up, -0.12 * rock * weight);
    rotate(neck, forward, -0.08 * rock * weight);

    // The wheel solver moves the whole rig afterwards. Use the rolling
    // ankles as the height reference and absorb the extra knee bob across
    // the spine, leaving a smaller nod on the main beat.
    const ankles = (position(legs.left.foot).y + position(legs.right.foot).y) / 2;
    const nod = ankles + 1.19 + 0.012 * rise;
    const lift = MathUtils.clamp(nod - position(head).y, -0.03, 0.03) * weight;
    for (const joint of [spine, middle, chest]) {
      const target = position(joint);
      target.y += lift / 3;
      joint.position.copy(joint.parent.worldToLocal(target));
    }

    // Keep the main lift through center from Kia Barnes's loop. Layer a
    // smaller rebound at the side without speeding up the head or torso.
    const rebound = Math.cos(4 * Math.PI * beat);
    const height = ankles + 1.044 + 0.028 * rise + 0.029 * rebound;
    const shoulderY = (position(arms[0].upper).y + position(arms[1].upper).y) / 2;
    for (const { shoulder, upper } of arms) {
      saveBone(shoulder);
      const direction = position(upper).sub(position(shoulder));
      direction.y += height - shoulderY;
      aim(shoulder, upper, direction, weight);
    }
    // Both hands follow the same lateral arc just behind the torso.
    const follow = Math.sin(Math.PI * (beat - 0.12));
    const reachForward = -Math.cos(2 * Math.PI * (beat - 0.05));
    const pulse = 0.55 * Math.cos(2 * Math.PI * (beat - 0.14))
      + 0.6 * Math.cos(4 * Math.PI * (beat - 0.06));
    const center = (position(arms[0].upper).z + position(arms[1].upper).z) / 2;
    return arms.map(({ upper, elbow, hand }, index) => {
      const side = index === 0 ? -1 : 1;
      saveBone(upper);
      saveBone(elbow);
      saveBone(hand);

      // Keep the elbows down by the ribs. Let the wrists follow the
      // shoulder pulse with a small delay, one hand higher than the other.
      const reach = new Vector3(0.11 + 0.014 * pulse, -0.25, -side * 0.006);
      const forearm = new Vector3(0.16 - 0.03 * side + 0.03 * reachForward, 0.19 + 0.03 * pulse, -side * 0.125);
      aim(upper, elbow, reach, weight);
      aim(elbow, hand, forearm, weight);

      rotate(upper, up, -0.245 * follow * weight);
      const pivot = position(upper);
      const wrist = position(hand);
      const depth = wrist.x - pivot.x;
      const lateral = side * (wrist.z - pivot.z);
      const error = side * (wrist.z - center - 0.06 * follow) - wristOffset;
      const inputs = [1, error, depth, lateral, pulse];
      const prediction = weights.reduce((sum, w, i) => sum + w * inputs[i], 0);
      const turn = fixed + 0.32 * Math.tanh(prediction / 0.32);
      rotate(upper, up, side * turn * weight);
      // Turn the fists up and rest each thumb outside the curled index.
      rotate(hand, forward, side * 0.45 * weight);
      const { thumb, tip, index: finger, knuckle, bend } = fingers[index];
      const outside = position(bend).sub(position(knuckle)).multiplyScalar(0.5);
      saveBone(thumb);
      aim(thumb, tip, position(finger).add(outside).sub(position(thumb)), weight);
      return inputs;
    });
  };
}
