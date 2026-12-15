import { MathUtils, Vector3 } from "three";
import { loadSkaterModel } from "../../src/render/skater-model.js";
import { createSkaterView } from "../../src/render/skater-view.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { STYLE, dancesFor } from "../../src/sim/skate/constants.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { createSkater, stepSkater } from "../../src/sim/skate/skater.js";
import { bankheadAccent } from "./bankhead.js";
import { bankheadHands } from "./bankhead-hands.js";
import { rotate } from "./correction.js";
import { truck } from "./replay.js";

const position = bone => bone.getWorldPosition(new Vector3());

const step = 1 / 60;
const forward = new Vector3(1, 0, 0);
const across = new Vector3(0, 0, 1);

// Straight-line replay. Marcus faces +X, and his left hand is on -Z.
// Read the actual lean so the lift follows a blended pose on entry and exit.
function snapLeanAccent(bone, arms, fixed, weights) {
  const chest = bone("Spine1");
  const head = bone("Head");
  return ({ blend, legs, saveBone }) => {
    const weight = blend.weights.dance_snaplean ?? 0;
    if (!weight) return null;
    const lean = position(head).z - position(legs.hips).z;
    const side = Math.sign(lean);
    const lift = weight * MathUtils.smoothstep(Math.abs(lean), 0, 0.14);
    const { upper, elbow, hand } = arms[side > 0 ? 0 : 1];
    for (const joint of [chest, upper, elbow]) saveBone(joint);
    rotate(chest, forward, 0.15 * side * lift);
    rotate(upper, forward, 0.20 * side * lift);
    rotate(elbow, across, 0.30 * lift);

    // A further elbow bend rotates the wrist in the forward/up plane.
    const forearm = position(hand).sub(position(elbow));
    const height = position(head).y - position(elbow).y;
    const inputs = [1, forearm.x, forearm.y, height, lift];
    // Fade in a smooth, bounded residual. A hard limit snapped the wrist
    // as the arm crossed out of the range of the training examples.
    const prediction = weights.reduce((sum, w, i) => sum + w * inputs[i], 0);
    const residual = 0.15 * Math.tanh(prediction / 0.15);
    if (fixed || residual) rotate(elbow, across, lift * (fixed + residual));
    return inputs;
  };
}

export async function danceReplay(small, { bpm, speed, clip = "dance_snaplean" }, variant, fit, draw) {
  const slot = dancesFor(STYLE.moves[0], "marcus").findIndex(dance => dance.clip === clip);
  if (slot < 0) throw Error("Unknown dance " + clip);
  const model = await loadSkaterModel("marcus", null, { small });
  const bone = name => model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith(name));
  const arms = ["Left", "Right"].map(side => ({
    shoulder: bone(side + "Shoulder"), upper: bone(side + "Arm"),
    elbow: bone(side + "ForeArm"), hand: bone(side + "Hand"),
  }));
  const feet = ["Left", "Right"].map(side => truck(model, bone(side + "Foot")));
  const hips = bone("Hips");
  const head = bone("Head");
  const fixed = variant === "fixed" || variant === "model" ? fit.fixed : 0;
  const weights = variant === "model" ? fit.weights : [];
  const measureHands = clip === "dance_bankhead"
    ? bankheadHands(model, bone, variant !== "original" && !small) : null;
  const correct = clip === "dance_bankhead"
    ? bankheadAccent(bone, arms, fixed, weights)
    : snapLeanAccent(bone, arms, fixed, weights);
  let phase;
  let inputs;
  const view = createSkaterView({
    footIk: !small,
    sampleGround: FLAT_GROUND.sampleGround,
    strideLayer: variant === "original" ? null : pose => { inputs = correct(pose, phase); },
  });
  view.attachModel(model);
  const env = { skater: "marcus", bpm, skate: skateFor(bodyFor("marcus")) };
  let state = { ...createSkater(null), speed, styleCount: [slot, 0] };
  view.respawn(state);
  const frames = [];
  const beat = 3600 / bpm;
  // Start from coast, hold for three two-beat loops, then coast out.
  for (let tick = -30; tick < Math.ceil(6 * beat) + 42; tick++) {
    phase = tick / beat;
    state = stepSkater(state, { style1: tick >= 0 && tick < 5 * beat }, step, FLAT_GROUND, env);
    view.sync(state, step, { time: (tick + 30) * step, bpm });
    if (tick >= 0 && tick < 6 * beat && view.clip !== clip) {
      throw Error(`Expected ${clip} at ${bpm} BPM, tick ${tick}. Got ${view.clip}`);
    }
    // Remove horizontal travel while retaining the contact solver's height.
    const origin = new Vector3(state.position[0], 0, state.position[2]);
    const pelvis = position(hips).sub(origin);
    frames.push({
      tick, phase, hip: pelvis.y, hipX: pelvis.x, hipZ: pelvis.z, head: position(head).y,
      hands: measureHands?.(),
      shoulders: arms.map(arm => position(arm.upper).sub(origin).toArray()),
      elbows: arms.map(arm => position(arm.elbow).sub(origin).toArray()),
      wrists: arms.map(arm => position(arm.hand).sub(origin).toArray()),
      feet: feet.map(read => read(true)), inputs,
    });
    if (draw) await draw(view.group, state, tick, model);
  }
  return frames;
}
