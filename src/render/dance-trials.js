// Optional player clips only. Never edit the animation array shared by GLTF clones.
import { dancePass } from "./dance-pass.js";
import { MathUtils, Quaternion, Vector3 } from "three";
import { generatedDance, placeSkate } from "./generated-dance.js";
import { aim, rotate } from "./pose.js";
import { ANIM } from "./skater-anim.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);

export function jamPhrase(beat, step) {
  const phase = Math.PI * beat;
  const shift = -Math.cos(phase);
  // The pelvis changes side first. Both hands continue the old sweep a
  // fraction longer. Step accents the free boot instead of the arm arc.
  return {
    shift,
    dip: shift ** 2,
    reach: -(step ? 0.12 : 0.21) * Math.sin(phase),
  };
}

function jam({ hips, spine, chest, neck, limbs }, beat, step) {
  const { shift, dip, reach } = jamPhrase(beat, step);
  const width = step ? 0.16 : 0.18;
  const center = new Vector3(-0.05, 1.045 - 0.052 * dip, (width - 0.035) * shift);
  hips.position.copy(hips.parent.worldToLocal(center));
  rotate(spine, across, -0.12 - 0.055 * dip);
  rotate(chest, up, (step ? 0.12 : 0.21) * shift);
  rotate(neck, across, 0.11);

  for (const limb of limbs) {
    const { sign, upper, elbow, floor } = limb;
    const lift = step ? Math.max(0, -sign * shift) ** 2 : 0;
    const target = new Vector3(0.03 + 0.15 * lift, floor + 0.108 * lift, sign * (width + 0.105 * lift));
    placeSkate(limb, target, new Vector3(0.3, 0, sign * 0.055));
    // Bend from the T-pose before lowering the arm, keeping the wrist neutral.
    rotate(limb.shoulder, forward, sign * 0.25);
    rotate(elbow, up, sign * 0.48);
    aim(upper, elbow, new Vector3(-0.22, -1, sign * 0.55));
    rotate(upper, forward, -reach);
  }
}

export function danceTrials(model, trial, small = false) {
  if (model.name === "nia" && (trial === "1" || trial === "crisscross")) {
    model.clearCross = crossClearance(model, small);
  }
  return model.animations.map(clip => {
    if (trial !== "1" && trial !== clip.name.slice(6)) return clip;
    if (model.name === "nia" && clip.name === "dance_swagsurf") return dancePass(model, clip, 4, surf);
    if (clip.name === "dance_atlrydin") return dancePass(model, clip, 8, recovery(model.name === "nia"));
    if (clip.name === "dance_crisscross") return dancePass(model, clip, 2, crossing.bind(null, model.name === "nia", small));
    if (model.name === "marcus" && ["dance_jamgroove", "dance_jamstep"].includes(clip.name)) {
      const generated = generatedDance(model, clip.name, 2, ANIM.clipBeat,
        (rig, beat) => jam(rig, beat, clip.name === "dance_jamstep"));
      if (small && clip.name === "dance_jamgroove") generated.easeRightPush = true;
      if (clip.name === "dance_jamstep") generated.userData.jamStepTrial = true;
      return generated;
    }
    return clip;
  });
}

// Swing from the hip without changing knee bend or skate orientation.
function swing(leg, target, save) {
  save(leg.upLeg);
  save(leg.foot);
  const q = leg.foot.getWorldQuaternion(new Quaternion()).normalize();
  aim(leg.upLeg, leg.foot, target.sub(leg.upLeg.getWorldPosition(new Vector3())));
  const parent = leg.foot.parent.getWorldQuaternion(new Quaternion()).normalize();
  leg.foot.quaternion.copy(parent.invert().multiply(q));
}

// Crossfades can put the boots together even when each clip clears.
// Apply only to Nia's trial, after mixing and before grounding.
function crossClearance(model, small) {
  const left = model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith("LeftFoot"));
  left.updateWorldMatrix(true, false);
  const axis = forward.clone().transformDirection(left.matrixWorld.clone().invert());
  return (legs, weight, yaw, save) => {
    const a = legs.left.foot.getWorldPosition(new Vector3());
    const b = legs.right.foot.getWorldPosition(new Vector3());
    const right = across.clone().applyAxisAngle(up, yaw);
    const width = b.clone().sub(a).dot(right);
    const close = 1 - MathUtils.smoothstep(width, 0.08, 0.21);
    const spread = 4 * weight * (1 - weight) * close * (small ? 0.034 : 0.048);
    // The wheel probe misses the toe stop during the incoming Push.
    const pitch = axis.clone().transformDirection(legs.left.foot.matrixWorld).y;
    const angle = small ? 0 : Math.max(0, -pitch - 0.18) * Math.min(1, weight * 50);
    if (small && close) {
      a.addScaledVector(forward.clone().applyAxisAngle(up, yaw), 0.043 * close * weight);
      a.y += 0.026 * close * weight;
    }
    if (spread || (small && close)) swing(legs.left, a.addScaledVector(right, -spread), save);
    if (spread) swing(legs.right, b.addScaledVector(right, spread), save);
    if (angle) {
      save(legs.left.foot);
      rotate(legs.left.foot, right, angle);
    }
  };
}

// Widen the fore/aft stagger through the crossing. The existing clip still
// supplies the lead order on each rig. Give Nia extra clearance on the
// leading side so the trailing ankle stays within its bend limit.
function crossing(nia, small, legs, spine, beat, save) {
  const ankles = legs.map(leg => leg.foot.getWorldPosition(new Vector3()));
  const stride = ankles[1].x - ankles[0].x;
  const overlap = MathUtils.smoothstep(ankles[0].z - ankles[1].z, -0.32, 0);
  const lead = MathUtils.clamp(stride / 0.16, -1, 1);
  for (const [i,leg] of legs.entries()) {
    const { upper, thigh, shin, foot, sign } = leg;
    for (const joint of [upper, thigh, shin, foot]) save(joint);
    const target = ankles[i];
    const front = Math.max(0, sign * lead);
    if (nia) {
      // The compact clip always leads left. Keep its rear shin closer
      // to the source. On desktop, open the skates as the lead changes.
      target.z += (small ? 0.025 : 0.025 - 0.015 * front) * sign * overlap;
      target.x += (small ? 0.02 * sign * lead + 0.105 * front : 0.085 * sign * lead + 0.10 * front) * overlap;
      target.y += (small ? 0.13 : 0.07) * front * overlap;
    } else {
      target.x += 0.023 * sign * lead * overlap;
      target.y += 0.001 * front * overlap;
    }
    const pole = shin.getWorldPosition(new Vector3()).sub(thigh.getWorldPosition(new Vector3()).lerp(target, 0.5));
    placeSkate({ ...leg, bind:foot.getWorldQuaternion(new Quaternion()).normalize() }, target, pole);
    rotate(upper, forward, -sign * (0.14 + 0.20 * overlap) * (nia && !small ? 0.25 : 1));
  }
}

// Unwind turnout during the glide and gather, preserving the outward toe
// on the driving skate. The original hips, legs and opposite leads stay keyed.
function recovery(nia) {
  return (legs, spine, beat, save) => {
    const phase = beat * Math.PI / 2;
    const drive = (nia ? 1 : -1) * Math.sin(phase);
    for (const { foot, sign, forward } of legs) {
      save(foot);
      const direction = forward.clone().applyQuaternion(foot.getWorldQuaternion(new Quaternion()).normalize());
      const push = Math.max(0, drive * sign);
      rotate(foot, up, Math.atan2(direction.z,direction.x) * (1 - push ** 2));
    }
    if (nia) {
      save(spine);
      // Let the opposite shoulder finish the turn after the push.
      rotate(spine, up, -0.018 * Math.cos(phase));
    }
  };
}

// Roll the upper arm toward the bend plane, then cancel the roll at the
// elbow. This keeps the fingertip, wrist and elbow paths from #632.
function surf(arms, spine, beat, save) {
  for (const { upper, elbow, hand, hinge } of arms) {
    save(upper);
    save(elbow);
    const forearm = elbow.getWorldQuaternion(new Quaternion()).normalize();
    const axis = elbow.getWorldPosition(new Vector3()).sub(upper.getWorldPosition(new Vector3())).normalize();
    const normal = axis.clone().cross(hand.getWorldPosition(new Vector3()).sub(elbow.getWorldPosition(new Vector3()))).normalize();
    const rest = hinge.clone().applyQuaternion(upper.getWorldQuaternion(new Quaternion()).normalize());
    const offset = Math.atan2(axis.dot(rest.clone().cross(normal)), rest.dot(normal));
    const excess = Math.max(0, Math.abs(offset) - 0.42);
    rotate(upper, axis, Math.sign(offset) * excess);
    elbow.quaternion.copy(upper.getWorldQuaternion(new Quaternion()).normalize().invert()).multiply(forearm);
  }
}
