// Loaded only by the local player preview. Keep the parser cache and any
// other consumer of its clips untouched, even on a character switch.
import { AnimationClip } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { alignNiaClips } from "./nia.js";
import { GRAB_CLIPS, GRIND_CLIPS, MANUAL_CLIPS } from "./skater-anim.js";

const allowed = new Set([...GRAB_CLIPS, ...GRIND_CLIPS, ...MANUAL_CLIPS, "land_stumble"]);
const sources = {
  nia: [
    new URL("../../assets/skaters/trick-preview/nia-desktop.glb", import.meta.url),
    new URL("../../assets/skaters/trick-preview/nia-compact.glb", import.meta.url),
  ],
  marcus: [
    new URL("../../assets/skaters/trick-preview/marcus-desktop.glb", import.meta.url),
    new URL("../../assets/skaters/trick-preview/marcus-compact.glb", import.meta.url),
  ],
};

export function replaceTrickRotations(originals, patches) {
  const byName = new Map(patches.map(patch => [patch.name, patch]));
  if (!byName.size || byName.size !== patches.length) throw Error("Invalid trick clip set");
  const clips = originals.map(clip => {
    const patch = byName.get(clip.name);
    if (!patch) return clip;
    byName.delete(clip.name);
    if (!allowed.has(clip.name) || Math.abs(clip.duration - patch.duration) > 1e-6) {
      throw Error("Unexpected trick or timing: " + clip.name);
    }
    const channels = new Map(clip.tracks.map(track => [track.name, track]));
    for (const track of patch.tracks) {
      // Compact Tuck Knee can add a previously stationary shoulder.
      if (!track.name.endsWith(".quaternion") || (!channels.has(track.name) && !track.name.endsWith("Shoulder.quaternion"))) {
        throw Error("Unexpected trick channel: " + track.name);
      }
      channels.set(track.name, track);
    }
    return new AnimationClip(clip.name, clip.duration, [...channels.values()], clip.blendMode);
  });
  if (byName.size) throw Error("Missing player clips: " + [...byName].join(", "));
  return clips;
}

export async function previewTricks(name, small, originals) {
  const { animations } = await new GLTFLoader().loadAsync(sources[name][Number(small)].href);
  if (name === "nia") alignNiaClips(animations);
  return replaceTrickRotations(originals, animations);
}
