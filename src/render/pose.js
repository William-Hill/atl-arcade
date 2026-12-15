import { Quaternion, Vector3 } from "three";

// Swing the existing limb into the pose, preserving its length and twist.
export function aim(joint, end, direction, weight = 1) {
  const from = end.getWorldPosition(new Vector3()).sub(joint.getWorldPosition(new Vector3())).normalize();
  const turn = new Quaternion().setFromUnitVectors(from, direction.normalize());
  const swing = new Quaternion().slerp(turn, weight);
  const parent = joint.parent.getWorldQuaternion(new Quaternion()).normalize();
  joint.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
}

export function rotate(bone, axis, angle) {
  bone.parent.updateWorldMatrix(true, false);
  const local = axis.clone().transformDirection(bone.parent.matrixWorld.clone().invert());
  bone.rotateOnWorldAxis(local, angle);
}
