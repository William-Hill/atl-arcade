import { Euler, MathUtils, Vector3 } from "three";
import { generatedDance, placeSkate } from "./generated-dance.js";
import { fingerChains } from "./marcus-fingers.js";
import { aim, rotate } from "./pose.js";
import { ANIM } from "./skater-anim.js";

const forward = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const across = new Vector3(0, 0, 1);
const cache = new WeakMap();

// Step out on the rising side. The other skate rolls straight under the
// body until the stepping skate turns inward and gathers on the dip.
function step(limb, beat) {
  const { sign, floor } = limb;
  const time = sign > 0 ? beat : (beat + 2) % 4;
  const out = MathUtils.smootherstep(time, 0, 0.58);
  const back = MathUtils.smootherstep(time, 0.98, 2);
  const lift = 4 * out * (1 - out);
  const turn = 4 * back * (1 - back);
  const ankle = new Vector3(0.08 * lift, floor + 0.125 * lift, sign * (0.10 + 0.27 * (out - back)));
  const toe = new Euler(0, sign * (0.10 * turn - 0.14 * lift), 0);
  placeSkate(limb, ankle, new Vector3(0.3, 0, sign * 0.04), toe);
}

// Work from the fingertips back toward the wrist in the resting hand's
// frame. The pinky opens last and the fingers soften as the hand falls.
function ripple(chains, sign, arc) {
  const knuckle = i => chains[i][0].getWorldPosition(new Vector3());
  const hinge = knuckle(1).sub(knuckle(4)).normalize().multiplyScalar(sign);
  for (const [i, chain] of chains.entries()) {
    const curl = 0.5 - 0.5 * Math.cos(2 * arc + 1.32 - i * 0.18);
    const bend = i === 0 ? 0.13 * curl : 0.47 * curl;
    rotate(chain[2], hinge, bend * 0.6);
    rotate(chain[1], hinge, bend);
    rotate(chain[0], hinge, bend * 0.75 - 0.10);
  }
}

function armWave(limb, chains, phase, opening) {
  const { upper, elbow, hand, sign } = limb;

  const arc = phase + sign * 0.12 * Math.sin(phase);
  ripple(chains, sign, arc);

  // Tip the fingers up first. Roll around the forearm to turn the
  // palm over without bending the wrist sideways.
  const forearm = hand.getWorldPosition(new Vector3()).sub(elbow.getWorldPosition(new Vector3())).normalize();
  const pitch = forearm.clone().cross(up).normalize();
  rotate(hand, pitch, -1.07 * Math.sin(2 * phase + 0.51 - 0.12 * opening));
  const bent = limb.elbowDrop > 0.1; // Desktop Nia starts with bent arms.
  const restTurn = bent ? -0.26 : 0.36;
  const turn = -sign * (restTurn + 0.72 * Math.cos(2 * arc + 1.25)) - 0.37 * Math.cos(phase + 0.6);
  rotate(elbow, forearm, turn);

  // Delay the elbow most at the crest. As the fingertips turn down,
  // the wrist still rises, then the elbow follows it over the top.
  const delay = 0.67 + 0.19 * Math.cos(2 * arc);
  const lift = Math.cos(2 * arc - delay);
  const reach = new Vector3(0.80, 0.20 + 0.89 * lift, sign * (0.85 + 0.10 * lift));
  rotate(elbow, up, sign * (1.01 + 0.25 * lift));
  aim(upper, elbow, reach);
  const restRoll = bent ? 0.98 : 0.57;
  const roll = restRoll + 0.78 * Math.cos(2 * arc + 0.84);
  rotate(upper, reach, sign * roll);

  // Ease into the first crest. Leave room for a higher return sweep.
  rotate(upper, across, -(sign < 0 ? 0.33 : 0.09) * opening);
}

function wave({ hips, spine, chest, neck, limbs, height }, beat, fingers, head) {
  const phase = Math.PI * (beat - 0.82) / 2;
  // Delay the weight transfer until the leading skate has opened out.
  const rock = Math.cos(phase + 0.09);
  const shift = 0.65 * rock + 0.35 * rock ** 3;
  const sway = Math.cos(phase);
  const opening = Math.max(0, sway) ** 3;
  // Sit back early on the descent, then rise through the next step.
  const dip = Math.sin(phase + 0.2 - 0.08 * Math.cos(2 * phase)) ** 2;
  const center = new Vector3(-0.05 - 0.21 * dip, height - 0.08 - 0.26 * dip, 0.255 * shift);
  hips.position.copy(hips.parent.worldToLocal(center));

  for (const [index, limb] of limbs.entries()) {
    step(limb, beat);
    armWave(limb, fingers[index], phase, opening);
  }

  // Keep the shoulders sinking as the hips rebound. Open the chest
  // against the fold so the arms still carry the wave out in front.
  const fold = Math.sin(phase - 0.14) ** 2;
  rotate(spine, forward, 0.44 * sway);
  rotate(spine, across, -0.07 - 0.92 * fold);
  rotate(chest, forward, 0.14 * Math.cos(phase - 0.28));
  rotate(chest, across, 0.22 * fold);
  rotate(chest, up, -0.56 * Math.cos(phase + 0.22));

  // Open the trailing arm to keep the lower wave clear of the face.
  rotate(limbs[0].upper, up, 0.50 * opening);
  rotate(limbs[1].upper, up, -0.18 * opening);

  // Let the neck settle into the lean, then nod through the dip.
  rotate(neck, forward, -0.17 * Math.cos(phase + 0.45));
  rotate(neck, across, 0.10 + 0.29 * Math.sin(phase + 0.08) ** 2);
  rotate(neck, up, 0.12 * Math.sin(phase));
  rotate(head, forward, 0.06 * Math.sin(phase));
  rotate(head, across, 0.11 * Math.cos(2 * phase - 0.26));
}

export function withSwagSurf(model) {
  const { animations } = model;
  if (!cache.has(animations)) {
    const bone = suffix => model.skinnedMesh.skeleton.bones.find(joint => joint.name.endsWith(suffix));
    const fingers = ["Left", "Right"].map(side => fingerChains(bone, side));
    const joints = fingers.flatMap(hand => hand.flatMap(chain => chain.slice(0, 3)));
    const head = bone("Head");
    joints.push(head);
    const pose = (rig, beat) => wave(rig, beat, fingers, head);
    const clips = animations.map(clip => clip.name === "dance_swagsurf"
      ? generatedDance(model, clip.name, 4, ANIM.clipBeat, pose, joints) : clip);
    cache.set(animations, clips);
    model.root.updateMatrixWorld(true);
  }
  return cache.get(animations);
}
