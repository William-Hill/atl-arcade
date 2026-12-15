import { MathUtils, Quaternion, Vector3 } from "three";
import { modelScale, bodyFor } from "../../src/sim/skate/body.js";
import { wrapAngle } from "../../src/render/skater-anim.js";

const scale = modelScale(bodyFor("marcus"));
const clamp = (x, limit) => MathUtils.clamp(x, -limit, limit);
const dot = (x, w) => x.reduce((sum, value, i) => sum + value * w[i], 0);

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

// Fixed 60 Hz, one fresh layer per replay. Only current and past poses
// enter these features. The offline teacher can see the full trajectory.
export function correction(trucks, bone, weights) {
  const chest = bone("Spine1");
  const arms = [bone("LeftArm"), bone("RightArm")];
  const previous = [];
  const heading = [];
  const errors = [Array(5).fill(0), Array(5).fill(0)];
  let load = 0;
  let filteredHip;
  return ({ state, stride, lean, blend, legs, saveBone, moveAnkle }) => {
    const push = blend.weights.push ?? 0;
    const phase = 2 * Math.PI * stride.time / stride.duration;
    const turn = lean / 0.22;
    const speed = state.speed / 10;
    const feet = [legs.left, legs.right];
    const ankles = feet.map(leg => leg.foot.getWorldPosition(new Vector3()));
    const up = new Vector3(0, 1, 0);
    const forward = new Vector3(1, 0, 0).applyAxisAngle(up, state.yaw);
    const yawInputs = trucks.map((read, i) => {
      const now = read();
      const before = previous[i] ?? now;
      const dx = now.x - before.x;
      const dz = now.z - before.z;
      const error = previous[i] ? wrapAngle(Math.atan2(-dz, dx) - now.yaw) : 0;
      previous[i] = now;
      const history = errors[i];
      history.unshift(clamp(error, 0.4));
      history.length = 5;
      const side = i ? -1 : 1;
      return [...history, speed * history[0], turn, push * side,
        push * Math.sin(phase) * side, push * Math.cos(phase) * side, wrapAngle(now.yaw - state.yaw)];
    });

    // Load the supporting leg as the other heel rises. Let the upper
    // body counterbalance and the arms carry through the bank.
    const support = clamp((ankles[1].y - ankles[0].y) / 0.09, 1);
    load += 0.15 * (push * support - load);
    for (const joint of [...legs.all, chest, ...arms]) saveBone(joint);
    legs.hips.position.x += 0.026 * load / scale;
    rotate(chest, forward, -0.065 * load);
    chest.updateMatrixWorld(true);
    for (const arm of arms) rotate(arm, up, -0.11 * load + 0.09 * turn);

    const left = up.clone().cross(forward);
    const pelvis = legs.hips.getWorldPosition(new Vector3());
    const hip = pelvis.clone().sub(new Vector3(...state.position)).dot(left);
    filteredHip = MathUtils.lerp(filteredHip ?? hip, hip, 0.25);
    pelvis.addScaledVector(left, 0.075 * Math.tanh((filteredHip - hip) / 0.075));
    legs.hips.position.copy(legs.hips.parent.worldToLocal(pelvis));

    // Aim down the last segment of travel. Learn only the remaining
    // steering error, with the same ankle limit in both treatments.
    feet.forEach((leg, i) => {
      moveAnkle(leg, ankles[i].toArray());
      const rule = clamp(errors[i][0], 0.17);
      const residual = weights ? dot(yawInputs[i], weights) : 0;
      // A short push can reverse the error in one tick. Limit the
      // resulting world heading as well as the angle at the ankle.
      const raw = previous[i].yaw;
      const from = wrapAngle((heading[i] ?? raw) - raw);
      const target = clamp(rule + residual, 0.17);
      const angle = clamp(from + clamp(target - from, 2.6 / 60), 0.17);
      heading[i] = raw + angle;
      rotate(leg.foot, up, angle);
    });
    return yawInputs;
  };
}
