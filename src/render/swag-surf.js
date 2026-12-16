import { Vector3 } from "three";
import { generatedDance, placeSkate } from "./generated-dance.js";
import { aim, rotate } from "./pose.js";
import { ANIM } from "./skater-anim.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);
const cache = new WeakMap();

// One two-beat sweep from crest to crest. Holding TRICK mirrors the
// next sweep so the hands can keep travelling across the repeat.
function wave({ hips, spine, chest, neck, limbs, height }, beat) {
  const phase = Math.PI * (beat - 0.33) / 2;
  const shift = Math.cos(phase + 0.2);
  const sway = Math.cos(phase);
  const dip = Math.sin(phase) ** 2;
  const center = new Vector3(-0.06 - 0.10 * dip, height - 0.10 - 0.135 * dip, 0.128 * shift);
  hips.position.copy(hips.parent.worldToLocal(center));

  for (const limb of limbs) {
    const { upper, elbow, hand, sign, floor } = limb;
    placeSkate(limb, new Vector3(0, floor, sign * 0.225), new Vector3(0.3, 0, sign * 0.08));

    // The outside hand leads. Let the elbow lift before the wrist, then
    // sweep both hands down and across as the knees compress.
    const arc = phase + sign * 0.13 * Math.sin(phase);
    const lift = Math.cos(2 * arc);
    const reach = new Vector3(0.80, 0.14 + 0.55 * lift, sign * (0.85 + 0.10 * lift));
    rotate(elbow, up, sign * (0.97 + 0.29 * lift));
    aim(upper, elbow, reach);
    const restRoll = limb.elbowDrop > 0.1 ? 0.98 : 0.57;
    const roll = restRoll + 0.78 * Math.cos(2 * arc - 0.42);
    rotate(upper, reach, sign * roll);
    rotate(hand, across, -0.20);
  }

  rotate(spine, forward, 0.30 * sway);
  rotate(spine, across, -0.07 - 0.63 * dip);
  rotate(chest, forward, 0.12 * sway);
  rotate(chest, up, -0.56 * Math.cos(phase + 0.35));
  rotate(neck, forward, -0.15 * sway);
  rotate(neck, across, 0.09 + 0.24 * dip);
}

export function withSwagSurf(model) {
  const { animations } = model;
  if (!cache.has(animations)) {
    const clips = animations.map(clip => clip.name === "dance_swagsurf"
      ? generatedDance(model, clip.name, 4, ANIM.clipBeat, wave) : clip);
    cache.set(animations, clips);
    model.root.updateMatrixWorld(true);
  }
  return cache.get(animations);
}
