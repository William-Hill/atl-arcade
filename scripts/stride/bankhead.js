import { MathUtils, Quaternion, Vector3 } from "three";
import { rotate } from "./correction.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const position = joint => joint.getWorldPosition(new Vector3());

// Swing the existing limb into the pose, preserving its length and twist.
function aim(joint, end, direction, weight) {
  const from = position(end).sub(position(joint)).normalize();
  const turn = new Quaternion().setFromUnitVectors(from, direction.normalize());
  const swing = new Quaternion().slerp(turn, weight);
  const parent = joint.parent.getWorldQuaternion(new Quaternion()).normalize();
  joint.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
}

// Follow through an eighth of a beat after each count.
// Positive span means open. Negative span puts the left wrist past the right.
function crossAmount(beat) {
  return (1 + Math.cos(Math.PI * (beat - 0.125))) / 2;
}

export function targetSpan(beat) {
  return 0.60 - 0.76 * crossAmount(beat);
}

export function bankheadAccent(arms, fixed, weights) {
  return ({ blend, saveBone }, beat) => {
    const weight = (blend.weights.dance_bankhead ?? 0) * MathUtils.smoothstep(beat, 0, 0.65)
      * (1 - MathUtils.smoothstep(beat, 5.5, 6));
    if (!weight) return null;
    const cross = crossAmount(beat);
    const shrug = (1 - Math.cos(4 * Math.PI * beat)) / 2;
    const target = targetSpan(beat) / 2;
    return arms.map(({ shoulder, upper, elbow, hand }, index) => {
      const side = index === 0 ? -1 : 1;
      for (const joint of [shoulder, upper, elbow]) saveBone(joint);
      rotate(shoulder, forward, -side * 0.15 * shrug * weight);

      // Stagger the crossed arms in height and depth so they pass each other.
      const reach = new Vector3(0.12, -0.15, side * 0.18);
      const fold = new Vector3(0.20, -0.07 - index * 0.09, -side * 0.12);
      aim(upper, elbow, reach.lerp(fold, cross), weight);
      const guard = new Vector3(0.12 - index * 0.06, 0.18, -side * 0.08);
      const inward = new Vector3(0.14 - index * 0.14, 0.12, -side * 0.17);
      aim(elbow, hand, guard.lerp(inward, cross), weight);

      const pivot = position(upper);
      const wrist = position(hand);
      const depth = wrist.x - pivot.x;
      const lateral = side * (wrist.z - pivot.z);
      const error = side * wrist.z - target;
      const inputs = [1, error, depth, lateral, cross];
      const prediction = weights.reduce((sum, w, i) => sum + w * inputs[i], 0);
      const turn = fixed + 0.32 * Math.tanh(prediction / 0.32);
      rotate(upper, up, side * turn * weight);
      return inputs;
    });
  };
}
