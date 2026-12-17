import { AnimationClip, Group, NumberKeyframeTrack } from "three";
import { expect, it } from "vitest";
import { ANIM } from "./skater-anim.js";
import { createSkaterView } from "./skater-view.js";

// A linear track reveals the phase even while the mixer fades into Jump.
it.each([90, 115, 130])("holds the last Sit Spin pose on a jump after repeated turns at %i BPM", bpm => {
  const root = new Group();
  const clip = "dance_sitspin";
  const animations = [
    new AnimationClip(clip, ANIM.clipBeat, [new NumberKeyframeTrack(".position[x]", [0, ANIM.clipBeat], [0, 1])]),
    new AnimationClip("idle", 1, []), new AnimationClip("jump", 1, []),
  ];
  const view = createSkaterView({ fxScale: 0 });
  view.attachModel({ root, name: "nia", animations, skinnedMesh: { skeleton: { bones: [] } } });
  const duration = 60 / bpm;
  const step = Math.ceil(duration * 60);
  const roll = { state: "rolling", position: [0, 0, 0], yaw: 0, speed: 8 };
  const style = tick => ({ clip, duration, time: (tick % step) / 60 });
  view.respawn({ ...roll, tick: 0, style: style(0) });
  let tick = 2;
  for (; tick < step * 3.65; tick += 2) {
    view.sync({ ...roll, tick, style: style(tick) }, 1 / 30, { time: tick / 60, bpm });
    expect(root.position.x).toBeCloseTo(style(tick).time / duration, 5);
  }
  const pose = root.position.x;
  const turn = view.group.rotation.y;
  const air = { ...roll, tick, state: "air", justJumped: true };
  view.sync(air, 0);
  expect(view.group.rotation.y).toBeCloseTo(turn);
  view.sync(air, 1 / 30);
  expect(view.clip).toBe("jump");
  expect(view.weights[clip]).toBeGreaterThan(0.5);
  // The view exposes weights rounded to three decimals.
  expect(root.position.x).toBeCloseTo(pose * view.weights[clip], 3);
  expect(view.group.rotation.y).toBeCloseTo(turn + 2 * Math.PI / (30 * duration));
});
