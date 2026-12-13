import { MathUtils, Quaternion, Vector3 } from "three";
import { DANCE_CLIPS, GRIND_CLIPS, stepFacing } from "./skater-anim.js";
import { findFxBones } from "./anim-fx-rig.js";

// Compact Marcus has rigid wheels but no terrain IK or separate wheel
// material. Cache the rigid vertices in foot space once on model load.
// Only the height row of each foot matrix changes the contact height.
export function compactSkateHeight(meshes) {
  const point = new Vector3();
  const feet = new Map();
  for (const mesh of meshes) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const { bones, boneInverses } = mesh.skeleton;
    for (let i = 0; i < position.count; i++) {
      if (skinWeight.getX(i) !== 1) continue;
      const index = skinIndex.getX(i);
      const foot = bones[index];
      if (!foot.name.endsWith("Foot")) continue;
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(boneInverses[index]);
      if (!feet.has(foot)) feet.set(foot, []);
      feet.get(foot).push(point.x, point.y, point.z);
    }
  }
  return () => {
    let height = Infinity;
    for (const [foot, points] of feet) {
      foot.updateWorldMatrix(true, false);
      const m = foot.matrixWorld.elements;
      for (let i = 0; i < points.length; i += 3) {
        const y = m[1] * points[i] + m[5] * points[i + 1] + m[9] * points[i + 2] + m[13];
        height = Math.min(height, y);
      }
    }
    return height;
  };
}

// Marcus carries the authored entry poses on the pelvis. For all dances,
// pick the lower skate, breaking near ties by hip position.
export function createMarcusMotion(root, legs, saveBone, moveAnkle) {
  const entries = legs?.hips.userData.danceEntries;
  if (!entries) return null;
  const upper = findFxBones(root);
  const { left, right, hips } = legs;
  const a = new Vector3();
  const b = new Vector3();
  const pelvis = new Vector3();
  const q = new Quaternion();
  const anchor = new Vector3();
  let entry = null;
  let drift = 0;

  // If a jump or manual cuts a spin, settle along the shorter arc at
  // the original turn rate. A full turn and a held repeat stay on beat.
  let lastSpin = 0;
  function turn(spin, dt, beat) {
    if (!spin && lastSpin) {
      const end = lastSpin < Math.PI ? 0 : 2 * Math.PI;
      spin = stepFacing(lastSpin, end, dt, beat / 2);
      if (spin === end) spin = 0;
    }
    lastSpin = spin;
    return spin;
  }

  function begin(blend, to, fade, beat) {
    if (!blend) {
      entry = null;
      drift = 0;
      lastSpin = 0;
      return fade;
    }
    const from = blend.target;
    // A quick release can interrupt the transfer halfway through. Let
    // the ankle finish easing out on its own clock while the torso exits.
    if (DANCE_CLIPS.includes(from) && (to === "coast" || to === "push")) return beat * 0.7;
    entry = null;
    // Let the trailing skate finish the drive through a banked glide too.
    const gliding = (clip) => clip === "coast" || clip === "carve_left" || clip === "carve_right";
    if ((from === "push" && gliding(to)) || (gliding(from) && to === "push")) return 0.34;
    if (!DANCE_CLIPS.includes(to)) {
      // Keep the takeoff on its own clock, including at slow tempos.
      return DANCE_CLIPS.includes(from) && to === "jump" ? 0.24 : fade;
    }
    if (from !== "push" && from !== "coast" && !DANCE_CLIPS.includes(from)) return fade;

    left.foot.getWorldPosition(a);
    right.foot.getWorldPosition(b);
    hips.getWorldPosition(pelvis);
    const useLeft = Math.abs(a.y - b.y) > 0.02 ? a.y < b.y : a.distanceToSquared(pelvis) < b.distanceToSquared(pelvis);
    const pose = entries[to]?.[useLeft ? 0 : 1];
    root.worldToLocal(anchor.copy(useLeft ? a : b));
    // Sit Spin needs the second half of its single beat for the low seat.
    const duration = beat * (to === "dance_sitspin" ? 0.55 : 0.8);
    entry = { support: useLeft ? left : right, duration, elapsed: 0 };
    // The three authored moves also pass through a Control Rig pose.
    if (pose) {
      entry.position = new Vector3().fromArray(pose.position);
      entry.joints = legs.all.map((bone) => {
        const name = bone.name.replace(/^mixamorig[:_]?/, "");
        return [bone, new Quaternion().fromArray(pose[name]).normalize()];
      });
    }
    return duration;
  }

  function transfer(dt) {
    if (!entry) return;
    entry.elapsed += dt;
    if (entry.elapsed >= entry.duration) {
      entry = null;
      return;
    }
    const t = entry.elapsed / entry.duration;
    // The dance clock is already running. Pass through the loaded pose
    // halfway into the fade and release the rolling skate into the step.
    if (entry.joints) {
      const weight = 0.62 * Math.sin(Math.PI * t) ** 2;
      for (const bone of legs.all) saveBone(bone);
      for (const [bone, target] of entry.joints) bone.quaternion.slerp(target, weight);
      hips.position.lerp(entry.position, weight);
    } else {
      saveBone(entry.support.upLeg);
      saveBone(entry.support.leg);
      saveBone(entry.support.foot);
    }
    entry.support.foot.getWorldPosition(a);
    b.copy(anchor);
    root.localToWorld(b);
    a.lerp(b, 1 - MathUtils.smoothstep(t, 0.12, 1));
    moveAnkle(entry.support, a.toArray());
  }

  // Tilt about the direction of travel in each joint's parent frame.
  function rock(bone, angle) {
    saveBone(bone);
    root.getWorldQuaternion(q);
    a.set(1, 0, 0).applyQuaternion(q);
    bone.parent.getWorldQuaternion(q);
    a.applyQuaternion(q.invert());
    bone.quaternion.premultiply(q.setFromAxisAngle(a, angle));
  }

  function balance(state, blend) {
    if (state.state === "grind") drift = state.grind?.balance ?? 0;
    if (!drift) return;
    // Follow the grind fade on the way in and through the exit pop.
    let weight = 0;
    for (const clip of GRIND_CLIPS) weight += blend.weights[clip] ?? 0;
    if (!weight) {
      drift = 0;
      return;
    }
    const amount = drift * weight;
    const targets = [left.foot.getWorldPosition(a).toArray(), right.foot.getWorldPosition(b).toArray()];
    for (const bone of legs.all) saveBone(bone);
    hips.getWorldPosition(pelvis);
    root.worldToLocal(pelvis);
    pelvis.z += 0.09 * amount;
    pelvis.y -= 0.035 * amount ** 2;
    root.localToWorld(pelvis);
    hips.position.copy(hips.parent.worldToLocal(pelvis));
    moveAnkle(left, targets[0]);
    moveAnkle(right, targets[1]);
    rock(upper.Spine, -0.17 * amount);
    rock(upper.Spine2, -0.09 * amount);
    rock(upper.Neck, 0.19 * amount);
    rock(upper.LeftArm, -0.24 * amount);
    rock(upper.RightArm, -0.24 * amount);
  }

  return { begin, transfer, balance, turn };
}
