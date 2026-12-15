import { Vector3 } from "three";
import { generatedDance, placeSkate } from "./generated-dance.js";
import { aim, rotate } from "./pose.js";
import { ANIM } from "./skater-anim.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);
const cache = new WeakMap();

// The linked Atlanta Hawks crowd at 2.6–4.4 s (see atl-dance-references).
// Let the hips start the transfer, then roll the shoulders over each skate.
function wave({ hips, spine, chest, neck, limbs, height }, beat) {
  const phase = Math.PI * beat;
  const shift = Math.sin(phase + 0.24);
  const sway = Math.sin(phase);
  const dip = shift * shift;
  const center = new Vector3(-0.065 - 0.08 * dip, height - 0.095 - 0.115 * dip, 0.128 * shift);
  hips.position.copy(hips.parent.worldToLocal(center));
  rotate(spine, forward, 0.31 * sway);
  rotate(spine, across, -0.10 - 0.32 * dip);
  rotate(chest, forward, 0.14 * sway);
  rotate(chest, up, -0.18 * Math.cos(phase));
  rotate(neck, forward, -0.16 * sway);
  rotate(neck, across, 0.10 + 0.08 * dip);

  for (const limb of limbs) {
    const { upper, elbow, hand, sign, floor } = limb;
    // Keep both trucks rolling straight as the knees compress.
    placeSkate(limb, new Vector3(0, floor, sign * 0.225), new Vector3(0.3, 0, sign * 0.08));
    // Rest the elbows on imaginary neighbors. The forearms hang forward
    // and follow each reversal a little later than the shoulders.
    const reach = new Vector3(0.18 + sign * 0.15 * Math.cos(phase), -0.06 - sign * 0.2 * sway, sign);
    aim(upper, elbow, reach);
    // Nia's desktop rig starts with bent, lowered arms. It needs less
    // inward rotation than the three T-poses to keep the elbow on its hinge.
    const roll = limb.elbowDrop > 0.1 ? 0.3 : 0.82;
    rotate(upper, reach, -sign * roll);
    aim(elbow, hand, new Vector3(0.78, -0.82 + sign * 0.1 * sway, sign * 0.16 + 0.18 * Math.sin(phase - 0.35)));
    rotate(hand, across, -0.28);
  }
}

export function withSwagSurf(model) {
  const { animations } = model;
  if (!cache.has(animations)) {
    const clips = animations.map(clip => clip.name === "dance_swagsurf"
      ? generatedDance(model, clip.name, 2, ANIM.clipBeat, wave) : clip);
    cache.set(animations, clips);
    model.root.updateMatrixWorld(true);
  }
  return cache.get(animations);
}
