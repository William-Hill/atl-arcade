import { MathUtils, Vector3 } from "three";
import { rotate } from "./pose.js";

const position = bone => bone.getWorldPosition(new Vector3());
const forward = new Vector3(1, 0, 0);
const across = new Vector3(0, 0, 1);

// In clip space Marcus faces +X, and his left hand is on -Z.
// Read the actual lean so the lift follows a blended pose on entry and exit.
export function snapLeanAccent(bone, arms, fixed, weights) {
  const chest = bone("Spine1");
  const head = bone("Head");
  return ({ blend, legs, saveBone }) => {
    const weight = blend.weights.dance_snaplean ?? 0;
    if (!weight) return null;
    const lean = position(head).z - position(legs.hips).z;
    const side = Math.sign(lean);
    const lift = weight * MathUtils.smoothstep(Math.abs(lean), 0, 0.14);
    const { upper, elbow, hand } = arms[side > 0 ? 0 : 1];
    for (const joint of [chest, upper, elbow]) saveBone(joint);
    rotate(chest, forward, 0.15 * side * lift);
    rotate(upper, forward, 0.20 * side * lift);
    rotate(elbow, across, 0.30 * lift);

    // A further elbow bend rotates the wrist in the forward/up plane.
    const forearm = position(hand).sub(position(elbow));
    const height = position(head).y - position(elbow).y;
    const inputs = [1, forearm.x, forearm.y, height, lift];
    // Fade in a smooth, bounded residual. A hard limit snapped the wrist
    // as the arm crossed out of the range of the training examples.
    const prediction = weights.reduce((sum, w, i) => sum + w * inputs[i], 0);
    const residual = 0.15 * Math.tanh(prediction / 0.15);
    if (fixed || residual) rotate(elbow, across, lift * (fixed + residual));
    return inputs;
  };
}
