import { Euler, Quaternion, Vector3 } from "three";
import { generatedDance, placeSkate } from "./generated-dance.js";
import { aim, rotate } from "./pose.js";
import { ANIM } from "./skater-anim.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);
const cache = new WeakMap();

function glide(limb, phase, shift) {
  const { sign, floor } = limb;
  // Roll the loaded skate forward and let the other trace a shallow
  // arc behind it. Open on the downbeat and gather on the half beat.
  const width = 0.17 + 0.05 * Math.cos(2 * phase);
  const ankle = new Vector3(0.105 * sign * shift, floor, sign * width + 0.046 * shift);
  // Aim the trucks along the tangent at a cruising pace. Both axles
  // stay level throughout the transfer.
  const yaw = 0.6 * (0.10 * sign * Math.sin(2 * phase) + 0.046 * Math.sin(phase));
  placeSkate(limb, ankle, new Vector3(0.3, 0, sign * 0.036), new Euler(0, yaw, 0));
}

function sweep({ sign, upper, elbow, elbowDrop }, phase) {
  const reach = -sign * Math.cos(phase - 0.38);
  // Desktop Nia already has a soft elbow in her bind pose.
  const bend = elbowDrop > 0.1 ? 0.18 : 0.85;
  rotate(elbow, up, sign * (bend + 0.16 * reach));
  const arm = new Vector3(0.13 + 0.56 * reach, -0.86, sign * (0.58 - 0.22 * reach));
  aim(upper, elbow, arm);
  rotate(upper, arm, sign * 0.34);
}

function groove({ hips, spine, chest, neck, limbs, height }, beat) {
  const phase = Math.PI * beat;
  const shift = Math.cos(phase);
  const dip = shift * shift;
  const center = new Vector3(-0.105 - 0.035 * dip, height - 0.088 - 0.075 * dip, 0.174 * shift);
  hips.position.copy(hips.parent.worldToLocal(center));

  // Finish the shoulder tilt after the hip, leaving the gaze down the line.
  const follow = Math.cos(phase - 0.32);
  rotate(hips, up, 0.105 * shift);
  rotate(spine, across, -0.27 - 0.09 * dip);
  rotate(spine, forward, 0.13 * follow);
  rotate(chest, up, -0.23 * follow);
  rotate(neck, up, 0.125 * follow);
  rotate(neck, across, 0.25 + 0.06 * dip);
  rotate(neck, forward, -0.09 * follow);
  for (const limb of limbs) {
    glide(limb, phase, shift);
    sweep(limb, phase);
  }
}

function smoothQuad(model, name) {
  const hips = model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith("Hips"));
  const clip = generatedDance(model, name, 2, ANIM.clipBeat, groove, [hips]);
  // The mixer interpolates linearly between evenly spaced keys. Bisect
  // the two neighboring poses so the last and first intervals also
  // have the same velocity, including the direction of rotation.
  for (const track of clip.tracks) {
    const { values } = track;
    const size = track.getValueSize();
    const last = values.length - size;
    const mid = size === 4 ? new Quaternion() : new Vector3();
    const next = mid.clone().fromArray(values, size);
    mid.fromArray(values, last - size);
    if (size === 4) mid.slerp(next, 0.5).normalize();
    else mid.lerp(next, 0.5);
    mid.toArray(values, 0);
    mid.toArray(values, last);
  }
  return clip;
}

export function withSmoothQuad(model) {
  const { animations } = model;
  if (!cache.has(animations)) {
    const clips = animations.map(clip => clip.name === "dance_smoothquad"
      ? smoothQuad(model, clip.name) : clip);
    cache.set(animations, clips);
    model.root.updateMatrixWorld(true);
  }
  return cache.get(animations);
}
