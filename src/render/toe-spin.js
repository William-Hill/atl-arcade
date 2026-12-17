import { Euler, Vector3 } from "three";
import { generatedDance, placeSkate } from "./generated-dance.js";
import { aim, rotate } from "./pose.js";
import { ANIM } from "./skater-anim.js";

const cache = new WeakMap();
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);

// Left ankle relative to the front wheel contact patch in metres,
// with the heel raised just short of loading the toe stop. Compact
// boots have a different sole and the ankle is not on the axle.
function pivotFor(name, small) {
  if (name === "nia") return small
    ? { pitch: 12, ankle: new Vector3(-0.077, 0.224, -0.030) }
    : { pitch: 11, ankle: new Vector3(-0.112, 0.189, 0.01) };
  return small
    ? { pitch: 18, ankle: new Vector3(-0.042, 0.352, -0.017) }
    : { pitch: 20, ankle: new Vector3(-0.040, 0.357, 0) };
}

function gather({ sign, upper, elbow, elbowDrop }, close, wind, marcus) {
  // Desktop Nia already has some elbow flexion in the bind pose.
  const bend = elbowDrop > 0.1 ? 0.12 : 0.55;
  rotate(elbow, up, sign * (bend + 0.45 * close));
  // Keep the longer arms further apart to protect the shoulder seam.
  const reach = marcus ? 0.30 : 0.40;
  const width = marcus ? 0.48 : 0.55;
  const arm = new Vector3(0.16 + reach * close + sign * wind, -0.38 - 0.22 * close, sign * (1 - width * close));
  aim(upper, elbow, arm);
  rotate(upper, arm, sign * (marcus ? 0.28 : 0.18));
}

function spin({ hips, spine, chest, neck, limbs, height }, beat, pivot, marcus) {
  const phase = beat * Math.PI * 2;
  // Wind the shoulders against the turn, rise into a tight half
  // turn, then open again before the next award.
  const rise = 0.5 - 0.5 * Math.cos(phase);
  const sweep = Math.sin(phase);
  const wind = -0.18 * Math.cos(phase - 0.6);
  const center = new Vector3(-0.038 + 0.028 * rise, height - 0.09 + 0.073 * rise, -0.018);
  hips.position.copy(hips.parent.worldToLocal(center));
  rotate(spine, across, -0.22 + 0.15 * rise);
  rotate(chest, up, wind);
  rotate(neck, up, -0.5 * wind);
  rotate(neck, across, 0.15 - 0.09 * rise);

  const [left, right] = limbs;
  placeSkate(left, pivot.ankle, new Vector3(0.3, 0, -0.035), new Euler(0, 0, -pivot.pitch * Math.PI / 180));
  const free = new Vector3(-0.10 + 0.045 * rise - 0.045 * sweep,
    right.floor + 0.065 + 0.19 * rise, 0.225 - 0.045 * rise + 0.052 * sweep);
  placeSkate(right, free, new Vector3(0.3, 0, 0.09), new Euler(0, -0.12, -0.19 - 0.3 * rise));
  for (const limb of limbs) gather(limb, rise, wind, marcus);
}

export function withToeSpin(model, small) {
  const { animations } = model;
  if (!cache.has(animations)) {
    const pivot = pivotFor(model.name, small);
    const pose = (rig, beat) => spin(rig, beat, pivot, model.name === "marcus");
    const clips = animations.map(clip => clip.name === "dance_spin"
      ? generatedDance(model, clip.name, 1, ANIM.clipBeat, pose) : clip);
    cache.set(animations, clips);
    model.root.updateMatrixWorld(true);
  }
  return cache.get(animations);
}
