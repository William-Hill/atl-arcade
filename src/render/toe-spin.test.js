import { AnimationClip, Group, NumberKeyframeTrack } from "three";
import { expect, it } from "vitest";
import { ANIM } from "./skater-anim.js";
import { createSkaterView } from "./skater-view.js";

// A linear marker exposes the mixer time without a renderer or a GLB.
function player() {
  const root = new Group();
  const spin = new AnimationClip("dance_spin", ANIM.clipBeat, [
    new NumberKeyframeTrack(".position[x]", [0, ANIM.clipBeat], [0, 1]),
  ]);
  const view = createSkaterView({ fxScale: 0 });
  view.attachModel({
    root, name: "nia", animations: [spin, new AnimationClip("idle", 1, []), new AnimationClip("coast", 1, [])],
    skinnedMesh: { skeleton: { bones: [] } },
  });
  return { root, view };
}

it.each([90, 115, 130])("keeps the pose on the body turn through fractional beats at %i BPM", bpm => {
  const { root, view } = player();
  const duration = 60 / bpm;
  const step = Math.ceil(60 * duration);
  const state = tick => ({
    tick, state: "rolling", position: [10, 0, 2], speed: 8, yaw: 0.7,
    style: { clip: "dance_spin", duration, time: (tick % step) / 60 },
  });
  view.respawn(state(0));
  // Render every other tick and check the pose even when a wrap falls
  // between renders. An independent mixer clock drifts at 115 and 130.
  for (let tick = 2; tick < step * 8; tick += 2) {
    const s = state(tick);
    view.sync(s, 1 / 30, { time: tick / 60, bpm });
    const phase = s.style.time / duration;
    expect(root.position.x).toBeCloseTo(phase, 5);
    expect(view.group.rotation.y).toBeCloseTo(s.yaw + phase * 2 * Math.PI, 5);
  }
  const last = root.position.x;
  view.sync({ ...state(step * 8), style: null }, 1 / 30);
  expect(root.position.x).toBeCloseTo(last * view.weights.dance_spin, 3);
});
