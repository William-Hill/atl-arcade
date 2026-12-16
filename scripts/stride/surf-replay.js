import { Quaternion, Vector3 } from "three";
import { loadSkaterModel } from "../../src/render/skater-model.js";
import { createSkaterView } from "../../src/render/skater-view.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { createSkater, stepSkater } from "../../src/sim/skate/skater.js";
import { supportProbe } from "./replay.js";
import { fingertip } from "./bankhead-hands.js";

export async function surfReplay({ skater, small, bpm, original = false, push = false, interrupt = false, tap = false, speed = 10 }, draw) {
  const model = await loadSkaterModel(skater, null, { small, chase: true, sourceClips: original });
  const bone = name => model.skinnedMesh.skeleton.bones.find(joint => joint.name.endsWith(name));
  const shape = small ? "SurfSmile" : "Jaw";
  const portrait = model.skinnedMeshes.find(mesh => mesh.morphTargetDictionary?.[shape] !== undefined);
  const sides = ["Left", "Right"];
  const probes = sides.map(side => supportProbe(model, bone(side + "Foot")));
  const tips = sides.map(side => ["Index", "Middle", "Ring", "Pinky"].map(name =>
    fingertip(model.skinnedMeshes, bone(side + "Hand" + name + "4"))));
  const view = createSkaterView({ footIk: !small, sampleGround: FLAT_GROUND.sampleGround });
  view.attachModel(model);
  const env = { skater, bpm, skate: skateFor(bodyFor(skater)), tricks: true };
  const clip = "dance_swagsurf";
  let state = { ...createSkater(null), speed };
  view.respawn(state);
  const frames = [];
  const beat = 3600 / bpm;
  const end = interrupt ? Math.ceil(1.4 * beat) : (tap ? 1 : 3) * Math.ceil(2 * beat);
  for (let tick = -36; tick < end + 36; tick++) {
    const phase = tick / beat;
    const input = {
      push: push && tick < 0, style1: tap ? tick === 0 : phase >= 0 && phase < 5,
      flick: tick === 0 ? { style1: skater === "nia" ? "u" : "n" } : null,
      jump: interrupt && tick === end,
    };
    state = stepSkater(state, input, 1 / 60, FLAT_GROUND, env);
    view.sync(state, 1 / 60, { time: (tick + 36) / 60, bpm });
    // Refresh the skinned meshes as a renderer would before reading vertices.
    view.group.updateMatrixWorld(true);
    if (tick >= 0 && tick < end && view.clip !== clip) throw Error("Unexpected clip " + view.clip);
    const origin = new Vector3(...state.position);
    const pos = name => bone(name).getWorldPosition(new Vector3()).sub(origin);
    const hips = pos("Hips");
    const limbs = sides.map((side, i) => {
      const shoulder = pos(side + "Arm");
      const elbow = pos(side + "ForeArm");
      const hand = pos(side + "Hand");
      const thigh = pos(side + "UpLeg");
      const knee = pos(side + "Leg");
      const foot = pos(side + "Foot");
      const bend = (a, b, c) => a.clone().sub(b).angleTo(b.clone().sub(c)) * 180 / Math.PI;
      const inverse = bone(side + "Hand").getWorldQuaternion(new Quaternion()).invert();
      const visible = tips[i].map(read => read().clone().sub(origin));
      const tipHeight = visible.reduce((sum, tip) => sum + tip.y, 0) / visible.length;
      const fingers = visible.map(tip => tip.sub(hand).applyQuaternion(inverse));
      return { shoulder, elbow, hand, fingers, tipHeight, foot, gap: probes[i](),
        kneeBend: bend(thigh, knee, foot), elbowBend: bend(shoulder, elbow, hand) };
    });
    const head = bone("Head").getWorldQuaternion(new Quaternion());
    const chest = bone("Spine2").getWorldQuaternion(new Quaternion());
    // The skater travels along +X. The side axis measures the lean,
    // while the forward axis follows the chin through the dip.
    const tilt = q => new Vector3(0, 0, -1).applyQuaternion(q).y;
    const expression = portrait ? portrait.morphTargetInfluences[portrait.morphTargetDictionary[shape]]
      : Number(model.face?.mouth === "open");
    frames.push({
      phase, hips, limbs, clip: view.clip, points: state.justStyled?.points,
      headHeight: pos("Head").y, headTilt: tilt(head), chestTilt: tilt(chest),
      chin: new Vector3(1, 0, 0).applyQuaternion(head).y, expression,
    });
    if (draw) await draw(view.group, state, tick, model);
  }
  return frames;
}
