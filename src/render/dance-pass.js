// Sample an existing clip on the fresh rig and replace only the affected
// rotation tracks. Restore omitted constant tracks between samples as well.
import { AnimationClip, AnimationMixer, Quaternion, QuaternionKeyframeTrack, Vector3 } from "three";

export function dancePass(model, clip, beats, adjust) {
  const bones = model.skinnedMesh.skeleton.bones;
  const bone = suffix => bones.find(b => b.name.endsWith(suffix));
  const legs = ["Left", "Right"].map((side, i) => {
    const foot = bone(side + "Foot");
    const bind = foot.getWorldQuaternion(new Quaternion()).normalize();
    const upper = bone(side+"Arm"), elbow = bone(side+"ForeArm"), hand = bone(side+"Hand");
    const hinge = elbow.getWorldPosition(new Vector3()).sub(upper.getWorldPosition(new Vector3()))
      .cross(new Vector3(1,0,0)).normalize().applyQuaternion(upper.getWorldQuaternion(new Quaternion()).invert());
    return { sign:i ? 1 : -1, thigh:bone(side+"UpLeg"), shin:bone(side+"Leg"),
      upper, elbow, hand, hinge, foot, bind,
      forward:new Vector3(1,0,0).applyQuaternion(bind.clone().invert()) };
  });
  const spine = bone("Spine");
  const changed = new Map();
  const mixer = new AnimationMixer(model.root);
  mixer.clipAction(clip).play();
  const times = [];
  for (let i = 0; i <= beats * 36; i++) {
    const t = i / (beats * 36);
    mixer.setTime(t === 1 ? 0 : t * clip.duration);
    times.push(t * clip.duration);
    const restore = new Map();
    function save(joint) {
      restore.set(joint, joint.quaternion.clone());
    }
    adjust(legs, spine, t === 1 ? 0 : t * beats, save);
    for (const [joint, rotation] of restore) {
      if (!changed.has(joint)) changed.set(joint, []);
      changed.get(joint).push(...joint.quaternion.normalize().toArray());
      joint.quaternion.copy(rotation);
    }
  }
  mixer.stopAllAction();
  const tracks = new Map(clip.tracks.map(track => [track.name,track]));
  for (const [joint, values] of changed) {
    const name = joint.name + ".quaternion";
    tracks.set(name, new QuaternionKeyframeTrack(name, times, values));
  }
  return new AnimationClip(clip.name, clip.duration, [...tracks.values()]);
}
