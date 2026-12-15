import { AnimationMixer, Vector3 } from "three";
import { skateContacts } from "../../src/render/marcus-detail.js";
import { loadSkaterModel } from "../../src/render/skater-model.js";
import { FLAT_GROUND } from "../../src/sim/skate/controller.js";
import { truck } from "./replay.js";
import { stompClip } from "../../src/render/atown-stomp.js";
import { replayStudio } from "./video.js";

export async function stompReplay(small, bpm, render) {
  const model = await loadSkaterModel("marcus", null, { small, sourceClips: true });
  const bone = name => model.skinnedMesh.skeleton.bones.find(joint => joint.name.endsWith(name));
  const feet = ["Left", "Right"].map(side => truck(model, bone(side + "Foot")));
  const wrists = ["Left", "Right"].map(side => bone(side + "Hand"));
  const hips = bone("Hips");
  const clip = stompClip(model, bpm);
  const mixer = new AnimationMixer(model.root);
  mixer.clipAction(clip).play();
  const studio = render ? replayStudio(552) : null;
  const contacts = render ? skateContacts(model) : null;
  studio?.scene.add(model.root);
  const target = new Vector3(0, 0.94, 0);
  const frames = [];
  // Include the first frame after wrap to check the second landing.
  const duration = 4 * 3600 / bpm;
  for (let tick = 0; tick <= Math.ceil(duration); tick++) {
    mixer.setTime(tick / 60);
    model.controls?.flexBoots();
    const [left, right] = wrists.map(wrist => wrist.getWorldPosition(new Vector3()));
    const pelvis = hips.getWorldPosition(new Vector3());
    frames.push({
      beat: tick * bpm / 3600, feet: feet.map(read => read(true)), span: right.z - left.z,
      height: pelvis.y, hipZ: pelvis.z, wrists: [left.toArray(), right.toArray()],
    });
    if (studio && tick < duration) {
      contacts(FLAT_GROUND.sampleGround);
      await window.saveFrame("front", tick, studio.capture(target, new Vector3(4.65, 0.26, 0)));
      await window.saveFrame("angle", tick, studio.capture(target, new Vector3(3.8, 0.4, -2.65)));
    }
  }
  studio?.renderer.dispose();
  return frames;
}
