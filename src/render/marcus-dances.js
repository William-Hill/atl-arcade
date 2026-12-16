import { AnimationClip, AnimationMixer, QuaternionKeyframeTrack, VectorKeyframeTrack } from "three";
import { ANIM } from "./skater-anim.js";
import { stompClip } from "./atown-stomp.js";
import { bankheadAccent } from "./bankhead.js";
import { snapLeanAccent } from "./snap-lean.js";
import { prepareFingers } from "./marcus-fingers.js";

const danceCache = new WeakMap();

// Sample the fixed corrections once in Marcus's local space. The game
// mixer can then turn, blend and retime them like any other dance.
function accentClip(root, clip, bone, arms) {
  const bankhead = clip.name === "dance_bankhead";
  const correct = bankhead
    ? bankheadAccent(bone, arms, -0.06, [])
    : snapLeanAccent(bone, arms, 0.42, []);
  const legs = { hips: bone("Hips"), left: { foot: bone("LeftFoot") }, right: { foot: bone("RightFoot") } };
  const spine = ["Spine", "Spine1", "Spine2"].map(bone);
  const joints = bankhead
    ? [...spine, bone("Neck"), ...arms.flatMap(a => [a.shoulder, a.upper, a.elbow, a.hand, a.thumb])]
    : [spine[1], ...arms.flatMap(a => [a.upper, a.elbow])];
  const times = [];
  const tracks = new Map();
  function record(joint, property, Type) {
    const name = joint.name + "." + property;
    tracks.set(name, { value: joint[property], Type, values: [] });
  }
  for (const joint of joints) record(joint, "quaternion", QuaternionKeyframeTrack);
  if (bankhead) for (const joint of spine) record(joint, "position", VectorKeyframeTrack);

  const mixer = new AnimationMixer(root);
  mixer.clipAction(clip).play();
  const saved = new Map();
  function saveBone(joint) {
    saved.set(joint, [joint.position.clone(), joint.quaternion.clone()]);
  }
  const blend = { weights: { [clip.name]: 1 } };
  const samples = 72;
  for (let i = 0; i <= samples; i++) {
    const time = clip.duration * i / samples;
    mixer.setTime(time);
    times.push(time);
    correct({ blend, legs, saveBone }, time / ANIM.clipBeat);
    for (const { value, values } of tracks.values()) value.toArray(values, values.length);
    // The compact GLB omits constant tracks. Restore those bones too.
    for (const [joint, [position, rotation]] of saved) {
      joint.position.copy(position);
      joint.quaternion.copy(rotation);
    }
    saved.clear();
  }
  mixer.stopAllAction();
  const result = clip.tracks.filter(track => !tracks.has(track.name));
  for (const [name, { Type, values }] of tracks) result.push(new Type(name, times, values));
  return new AnimationClip(clip.name, clip.duration, result);
}

// The one-second Manual looks up for the first half and holds the
// last angle until wrap. Mirror the glance for a soft return. The
// compact take has far fewer keys, so reflect times, not frame indices.
function manualLoop(clip) {
  const tracks = clip.tracks.map(track => {
    if (!track.name.endsWith("Head.quaternion")) return track;
    const { times, values } = track;
    const peak = times.indexOf(clip.duration / 2);
    if (peak < 1) return track;
    const t = Array.from(times.subarray(0, peak + 1));
    const q = Array.from(values.subarray(0, 4 * (peak + 1)));
    for (let i = peak - 1; i >= 0; i--) {
      t.push(clip.duration - times[i]);
      q.push(...values.subarray(i * 4, i * 4 + 4));
    }
    return new QuaternionKeyframeTrack(track.name, t, q);
  });
  return new AnimationClip(clip.name, clip.duration, tracks);
}

export function marcusDances(model, small, chase) {
  const { root, skinnedMesh, animations } = model;
  const bone = name => skinnedMesh.skeleton.bones.find(joint => joint.name.endsWith(name));
  const sides = ["Left", "Right"];
  if (!small) prepareFingers(skinnedMesh, bone, chase);
  if (!danceCache.has(animations)) {
    const arms = sides.map(side => ({
      shoulder: bone(side + "Shoulder"), upper: bone(side + "Arm"),
      elbow: bone(side + "ForeArm"), hand: bone(side + "Hand"), thumb: bone(side + "HandThumb1"),
    }));
    const clips = animations.map(clip => {
      if (clip.name === "manual") return manualLoop(clip);
      if (clip.name === "dance_snaplean" || clip.name === "dance_bankhead") return accentClip(root, clip, bone, arms);
      return clip;
    });
    clips.push(stompClip(model, 60 / ANIM.clipBeat));
    danceCache.set(animations, clips);
    root.updateMatrixWorld(true);
  }
  return danceCache.get(animations);
}
