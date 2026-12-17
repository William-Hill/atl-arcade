import { Euler, Vector3 } from "three";
import { generatedDance, placeSkate } from "./generated-dance.js";
import { aim, rotate } from "./pose.js";
import { ANIM } from "./skater-anim.js";

const cache = new WeakMap();
const elbowAxis = new Vector3(0.16, 1, 0).normalize();
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);

// Ankle relative to the loaded wheels, in metres. Leave room for the
// knee to travel forward without levering the boot onto its toe stop.
function supportFor(marcus, small) {
  if (marcus) return small
    ? { ankle: new Vector3(-0.0775, 0.345, -0.020), pitch: 0.2, seat: 0.685 }
    : { ankle: new Vector3(-0.089, 0.348, 0.001), pitch: 0.2, seat: 0.685 };
  return small
    ? { ankle: new Vector3(-0.083, 0.219, -0.025), pitch: 0.14, seat: 0.630 }
    : { ankle: new Vector3(-0.118, 0.188, -0.011), pitch: 0.16, seat: 0.589 };
}

function reach({ sign, upper, elbow, elbowDrop }, tuck, wind) {
  // Desktop Nia already has a bent elbow at rest.
  const bend = elbowDrop > 0.1 ? 0.12 : 0.56;
  rotate(elbow, elbowAxis, sign * (bend + 0.46 * tuck));
  const arm = new Vector3(0.17 + 0.32 * tuck + sign * wind, -0.42 - 0.16 * tuck, sign * (0.91 - 0.40 * tuck));
  aim(upper, elbow, arm);
  rotate(upper, arm, sign * 0.20);
}

function sit({ hips, spine, chest, neck, limbs }, beat, pivot, marcus) {
  const phase = beat * 2 * Math.PI;
  // Open over the downbeat, then extend through the opposite facing.
  const dip = 0.5 - 0.5 * Math.cos(phase);
  const wind = -0.13 * Math.cos(phase - 0.48);
  const support = limbs[marcus ? 0 : 1];
  const free = limbs[marcus ? 1 : 0];
  const center = new Vector3(-0.09 - 0.039 * dip, pivot.seat + 0.19 * (1 - dip), free.sign * (marcus ? 0.043 : 0.03));
  hips.position.copy(hips.parent.worldToLocal(center));
  // Roll Marcus's pelvis under the seat to share the deep fold
  // between pelvis and thigh. Counter it above to keep his gaze level.
  const tilt = marcus ? 0.21 : 0;
  rotate(hips, across, tilt);
  rotate(spine, across, -tilt - 0.24 - 0.20 * dip);
  rotate(chest, up, wind);
  rotate(neck, up, -0.6 * wind);
  rotate(neck, across, 0.16 + 0.18 * dip);

  placeSkate(support, pivot.ankle, new Vector3(0.3, 0, marcus ? 0.089 : 0.04), new Euler(0, 0, -pivot.pitch));
  rotate(free.thigh, across, 1.43 - tilt + 0.15 * dip);
  rotate(free.shin, across, -1.18 + 0.76 * dip);
  rotate(free.foot, across, -0.23 - 0.22 * dip);
  for (const limb of limbs) reach(limb, dip, wind);
}

export function withSitSpin(model, small) {
  const { animations } = model;
  if (!cache.has(animations)) {
    const marcus = model.name === "marcus";
    const support = supportFor(marcus, small);
    const pose = (rig, beat) => sit(rig, beat, support, marcus);
    const hips = model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith("Hips"));
    const clips = animations.map(clip => clip.name === "dance_sitspin"
      ? generatedDance(model, clip.name, 1, ANIM.clipBeat, pose, [hips]) : clip);
    cache.set(animations, clips);
    model.root.updateMatrixWorld(true);
  }
  return cache.get(animations);
}
