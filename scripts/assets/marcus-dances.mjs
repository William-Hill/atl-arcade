// Finish the one-beat Sit Spin and copy the twelve Groove loops to compact.
// ATL Rydin already shares its Unreal solve across both exports (#590).
// Run from the repository root with the dependencies of graft-clips.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MathUtils, Quaternion, Vector3 } from "three";
import { accessorBytes, readGlb, restDifference, splice, writeGlb } from "../skater-clips-splice.mjs";

// Work on private accessors only. Constant channels can share their data.
function floatTrack(player, name, bone, path) {
  const { animations, accessors, nodes } = player.json;
  const clip = animations.find((a) => a.name === name);
  const node = nodes.findIndex((n) => n.name === "mixamorig:" + bone);
  const channel = clip.channels.find((c) => c.target.node === node && c.target.path === path);
  const index = clip.samplers[channel.sampler].output;
  const users = animations.flatMap((a) => a.samplers).filter((s) => s.output === index);
  const track = accessors[index];
  if (users.length !== 1 || track.componentType !== 5126 || (name === "dance_sitspin" && track.count !== 25)) {
    throw new Error(`Unexpected ${name} keys for ${bone}`);
  }
  const bytes = accessorBytes(player, index);
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
}

function sitSpin(player) {
  // Hip heights in metres for the original left leg. Sample the lowest
  // left wheel in Blender and lift it to 0.6 mm at each of the 25 keys.
  const height = [
    .56155, .56362, .56446, .56446, .56362, .56155, .55777, .55207,
    .54486, .53707, .52987, .52417, .52038, .51832, .51748, .51748,
    .51832, .52038, .52417, .52987, .53707, .54486, .55207, .55777, .56155,
  ];
  const hips = floatTrack(player, "dance_sitspin", "Hips", "translation");
  height.forEach((y, frame) => { hips[frame * 3 + 1] = y; });

  // Extend the free leg forward from bind about the lateral axis. Keep
  // a soft knee and pulse two degrees with the turn.
  const lateral = new Vector3(0, 0, 1);
  for (const [bone, degrees] of [["RightUpLeg", 88], ["RightLeg", 18]]) {
    const keys = floatTrack(player, "dance_sitspin", bone, "rotation");
    const node = player.json.nodes.find((n) => n.name === "mixamorig:" + bone);
    const rest = new Quaternion().fromArray(node.rotation);
    for (let i = 0; i < height.length; i++) {
      const angle = degrees - 2 * Math.cos(i * Math.PI / 12);
      new Quaternion().setFromAxisAngle(lateral, MathUtils.degToRad(angle)).multiply(rest).normalize().toArray(keys, i * 4);
    }
  }
}

const fullPath = "assets/skaters/marcus/skater.glb";
const desktop = readGlb(fullPath);
const path = "assets/skaters/marcus/skater-1024.glb";
const compact = readGlb(path);
const clips = desktop.json.animations.filter((a) => a.name.startsWith("dance_") && a.name !== "dance_atlrydin");
if (clips.length !== 12 || restDifference(compact, desktop) > 1e-3) throw new Error("Unexpected Marcus clips or rest pose");
sitSpin(desktop);

// Give the encoder just the animated transforms and keys. The desktop
// meshes, material extensions and corrective shapes belong to the full rig.
const nodes = desktop.json.nodes.map(({ name, rotation, translation, scale }) => ({ name, rotation, translation, scale }));
const json = { asset: { version: "2.0" }, nodes, accessors: [], bufferViews: [], animations: [] };
const scratch = mkdtempSync(join(tmpdir(), "marcus-dances-"));
try {
  const loops = join(scratch, "loops.glb");
  const encoded = join(scratch, "encoded.glb");
  const source = { json: { ...desktop.json, animations: clips }, bin: desktop.bin };
  writeGlb(loops, splice({ json, bin: Buffer.alloc(0) }, source));
  execFileSync(process.execPath, ["scripts/assets/graft-clips.mjs", path, loops, encoded, "--prune-rest"]);
  // Restore the original Draco mesh and textures byte for byte.
  const result = splice(compact, readGlb(encoded));
  // On the compact skate hull these loops dip 5.9–8.2 mm below ground
  // in Blender. Leave the baked keys within the 5 mm contact tolerance.
  for (const name of ["dance_drumline", "dance_jamgroove", "dance_jamstep", "dance_smoothquad"]) {
    const hips = floatTrack(result, name, "Hips", "translation");
    for (let i = 1; i < hips.length; i += 3) hips[i] += 0.004;
  }
  writeGlb(path, result);
  writeGlb(fullPath, desktop);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
