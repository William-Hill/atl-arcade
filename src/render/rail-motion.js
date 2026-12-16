import { MathUtils, Quaternion, Vector3 } from "three";
import { findFxBones } from "./anim-fx-rig.js";
import { FEEL } from "./effects/feel.js";
import { GRIND_CLIPS, groupOf } from "./skater-anim.js";

// Match the range of the landing puff, in m/s into the surface.
export function impactWeight(speed) {
  return MathUtils.smoothstep(speed, FEEL.dust.minFall, FEEL.dust.fullFall);
}

// Seconds. Allow more time to cross the legs or lift the free skate.
// Marcus leads with the right and has a longer reach on the jump.
const timing = {
  nia: { approach: 0.14, pop: 0.1, descent: 0.16, stumble: 0.08 },
  marcus: { approach: 0.13, pop: 0.24, descent: 0.18, stumble: 0.12 },
};

export function railTiming(name, clip) {
  const profile = timing[name];
  if (!profile) return null;
  const extra = clip === "grind_makio" || clip === "grind_unity" ? 0.02 : 0;
  return { ...profile, approach: profile.approach + extra, pop: profile.pop + extra };
}

// Bind coordinates in metres at the underside of each skate between
// the trucks. The compact boots are asymmetric, particularly on Marcus.
const plates = {
  nia: {
    hero: [[0.136, 0.040, 0.035], [-0.136, 0.040, 0.035]],
    compact: [[0.201, 0.073, 0.055], [-0.198, 0.072, 0.055]],
  },
  marcus: {
    hero: [[0.218, 0.059, 0.031], [-0.218, 0.059, 0.031]],
    compact: [[0.217, 0.078, 0.020], [-0.228, 0.076, 0.040]],
  },
};

function acrossBar(clip, leading) {
  // Soul and Royale leave the other boot lengthwise. Makio lifts it.
  if (clip === "grind_royale") return !leading;
  return leading || clip === "grind_frontside" || clip === "grind_unity";
}

export function createRailMotion(root, model, legs, saveBone, moveAnkle) {
  if (!legs || !timing[model.name]) return null;
  const upper = findFxBones(root);
  if (!upper.Spine || !upper.Spine2 || !upper.Neck || !upper.LeftArm || !upper.RightArm) return null;
  const { left, right, hips } = legs;
  const feet = [left, right];
  const lead = model.name === "nia" ? 0 : 1;
  const { skeleton, bindMatrix } = model.skinnedMesh;
  const points = plates[model.name][model.controls ? "hero" : "compact"];
  const anchors = feet.map(({ foot }, i) => {
    const inverse = skeleton.boneInverses[skeleton.bones.indexOf(foot)];
    return new Vector3().fromArray(points[i]).applyMatrix4(bindMatrix).applyMatrix4(inverse);
  });
  const offsets = [new Vector3(), new Vector3()];
  const a = new Vector3();
  const pelvis = new Vector3();
  const q = new Quaternion();
  let drift = 0;
  let landing = null;

  function reset() {
    drift = 0;
    landing = null;
    for (const offset of offsets) offset.setScalar(0);
  }

  // The sim retains landFall after touchdown. Only consume it when
  // arriving from air, never on a later manual balance-out.
  function touchdown(action, anim, from, speed) {
    if (model.name !== "marcus") return;
    landing = null;
    action.timeScale = 1;
    if (!Number.isFinite(speed) || (from !== "jump" && groupOf(from) !== "trick")) return;
    const impact = impactWeight(speed);
    const stumble = anim.clip === "land_stumble";
    // Stretch the authored recovery along with its visual lock. The
    // stumble already sits lower and waves the arms for an extra 100 ms.
    const duration = anim.lock;
    anim.lock += 0.18 * impact - 0.06;
    action.timeScale = duration / anim.lock;
    landing = { action, clip: anim.clip, duration, depth: impact * (stumble ? 0.055 : 0.095) };
  }

  // Use the action clock so hit stop also freezes the knees. An
  // interruption carries only the outgoing share of the compression.
  function compression(blend) {
    if (!landing) return 0;
    const { action, clip, duration, depth } = landing;
    const weight = blend.weights[clip];
    if (!weight) {
      // Hit stop can hold the incoming stumble at zero for several frames.
      if (blend.target !== clip) landing = null;
      return 0;
    }
    const t = action.time;
    return depth * weight * MathUtils.smoothstep(t, 0, 0.09) * (1 - MathUtils.smoothstep(t, 0.09, duration));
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

  function balance(state, blend, rail) {
    // Desktop Nia's left hand sweeps through the raised knee on the
    // release. Open the shoulder only while both poses contribute.
    if (model.name === "nia" && model.controls && blend.weights.land) {
      const reach = 0.39 * (blend.weights.air_mute ?? 0) + 0.22 * (blend.weights.air_liukang ?? 0);
      if (reach) rock(upper.LeftArm, 4 * reach * blend.weights.land);
    }
    let weight = 0;
    for (const clip of GRIND_CLIPS) weight += blend.weights[clip] ?? 0;
    const depth = compression(blend);
    if (!weight && !depth) return;
    const riding = state.state === "grind";
    if (riding) drift = state.grind?.balance ?? 0;
    const amount = drift * weight;
    const targets = feet.map(({ foot }, i) => {
      const offset = offsets[i];
      foot.getWorldPosition(a);
      if (riding) {
        offset.setScalar(0);
        // The wheels can straddle a narrow rail. On a broad ledge
        // keep the authored wheel height instead.
        // Release a skate with the outgoing stance when a late flick
        // changes which boots cross the bar.
        let support = 0;
        if (rail?.kind === "rail" && rail.radius <= 0.03) {
          for (const clip of GRIND_CLIPS) {
            if (acrossBar(clip, i === lead)) support += blend.weights[clip] ?? 0;
          }
        }
        if (support) {
          offset.copy(anchors[i]).applyMatrix4(foot.matrixWorld);
          root.worldToLocal(offset);
          // Leave the along-rail stride intact. Fade the correction in
          // only as the boot turns across the bar.
          const velocity = state.velocity;
          if (velocity?.[1]) {
            const horizontal = Math.hypot(velocity[0], velocity[2]);
            if (horizontal > 0) offset.y -= offset.x * velocity[1] / horizontal;
          }
          offset.x = 0;
          offset.multiplyScalar(-MathUtils.smoothstep(weight, 0.5, 1) * (support / weight));
        }
      }
      root.worldToLocal(a).addScaledVector(offset, weight);
      return root.localToWorld(a).toArray();
    });
    for (const bone of legs.all) saveBone(bone);
    hips.getWorldPosition(pelvis);
    root.worldToLocal(pelvis);
    pelvis.z += 0.09 * amount;
    pelvis.y -= 0.035 * amount ** 2 + depth;
    root.localToWorld(pelvis);
    hips.position.copy(hips.parent.worldToLocal(pelvis));
    moveAnkle(left, targets[0]);
    moveAnkle(right, targets[1]);
    if (!amount) return;
    rock(upper.Spine, -0.17 * amount);
    rock(upper.Spine2, -0.09 * amount);
    rock(upper.Neck, 0.19 * amount);
    rock(upper.LeftArm, -0.24 * amount);
    rock(upper.RightArm, -0.24 * amount);
  }

  return { balance, reset, touchdown };
}
