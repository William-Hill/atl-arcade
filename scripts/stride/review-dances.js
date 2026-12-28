// The eight dance rows from #510. Run both source rigs through the real
// selector and rolling blend, separately from the isolated scorecard stills.
import { Vector3 } from "three";
import { loadSkaterModel } from "../../src/render/skater-model.js";
import { createSkaterView } from "../../src/render/skater-view.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { createSkater, stepSkater } from "../../src/sim/skate/skater.js";
import { danceFor } from "../../src/sim/skate/tricks.js";
import { dancesFor, STYLE } from "../../src/sim/skate/constants.js";
import { supportProbe } from "./replay.js";

export async function reviewDances(skater, small, reverse = false) {
  const joints = ["Hips", "Spine2", "LeftArm", "RightArm", "LeftHand", "RightHand", "Head"];
  const cases = [
    ["style2", "l", "dance_spin"],
    ["style2", "d", "dance_sitspin"],
    ...(skater === "nia" ? [
      ["style2", "n", "dance_crisscross"],
      ["style1", "u", "dance_swagsurf"],
    ] : [
      ["style1", null, "dance_jamgroove"], // Original rotating selector only.
      ["style1", "d", "dance_jamstep"],
    ]),
  ];
  const ordered = values => reverse ? values.reverse() : values;
  const rows = [];
  for (const [button, dir, clip] of ordered(cases)) {
    const move = dir ? danceFor(button, skater, dir) : dancesFor(STYLE.moves[0], skater)[0];
    if (move.clip !== clip) throw Error("Unexpected slot for " + clip);
    for (const bpm of ordered([90, 100, 115, 130])) {
      for (const push of ordered([false, true])) {
        // The mixer binds unkeyed bones in their current pose. Start each
        // case from a pristine skeleton, using the cached player asset.
        const model = await loadSkaterModel(skater, null, { small, chase: true });
        const bone = suffix => model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith(suffix));
        const support = ["LeftFoot", "RightFoot"].map(name => supportProbe(model, bone(name)));
        const bones = joints.map(bone);
        const env = { skater, bpm, skate: skateFor(bodyFor(skater)), tricks: dir !== null };
        const view = createSkaterView({ footIk: !small, sampleGround: FLAT_GROUND.sampleGround });
        view.attachModel(model);
        let state = { ...createSkater(null), speed: 10 };
        view.respawn(state);
        const frames = [], awards = [];
        const cycle = move.beats * 3600 / bpm;
        for (let tick = -36; tick < Math.ceil(cycle) * 2 + 45; tick++) {
          const input = {
            push: push && tick < 0,
            [button]: tick >= 0 && tick < cycle * 1.5,
            flick: tick === 0 && dir ? { [button]: dir } : null,
          };
          state = stepSkater(state, input, 1 / 60, FLAT_GROUND, env);
          view.sync(state, 1 / 60, { time: (tick + 36) / 60, bpm });
          if (state.justStyled) {
            if (state.justStyled.name !== move.name) throw Error("Unexpected award for " + clip);
            awards.push({ tick, points: state.justStyled.points });
          }
          if (view.clip !== clip) continue;
          view.group.updateMatrixWorld(true);
          const origin = new Vector3(...state.position);
          const heights = bones.map(b => b.getWorldPosition(new Vector3()).sub(origin).y);
          if (!heights.every(Number.isFinite)) throw Error("Invalid pose for " + clip);
          frames.push({ tick, heights, support: support.map(probe => probe()) });
        }
        if (!frames.length) throw Error("Missing clip " + clip);
        const peakTicks = Object.fromEntries(joints.map((name, i) => [name,
          frames.reduce((a, b) => a.heights[i] >= b.heights[i] ? a : b).tick]));
        const gaps = frames.map(f => Math.min(...f.support));
        rows.push({
          skater, small, clip, bpm, push, awards, exit: view.clip, peakTicks,
          first: frames[0].tick, last: frames.at(-1).tick,
          minSupport: Math.min(...gaps), maxSupport: Math.max(...gaps),
        });
      }
    }
  }
  return rows;
}
