// Build both push cycles on the Marcus #591 rig. Run with Node 24 and
// the dependencies of graft-clips.mjs. Inputs are the two #591 GLBs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { solveTwoBone } from "../../src/render/foot-ik.js";
import { bodyFor, modelScale } from "../../src/sim/skate/body.js";
import { readGlb, restDifference, splice, writeGlb } from "../skater-clips-splice.mjs";

const desktop = "assets/skaters/marcus/skater.glb";
const compact = "assets/skaters/marcus/skater-1024.glb";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco.createDecoderModule(),
});
const rig = (await io.read(desktop)).getRoot();
const clip = (name) => rig.listAnimations().find((a) => a.getName() === name);
if (clip("push_relaxed")) throw Error("Start with Marcus from #591");
const joint = (name) => rig.listNodes().find((n) => n.getName() === "mixamorig:" + name);
const position = (node) => new Vector3().fromArray(node.getWorldTranslation());
const rotation = (node) => new Quaternion().fromArray(node.getWorldRotation()).normalize();
const cycle = 44;
const fps = 30;
const scale = modelScale(bodyFor("marcus"));

// Metres in the unscaled player, X left, Z forward. Keep both weight
// changes on the same keys. Heel recovery lasts from key 36 to key 53.
const relaxed = { name: "push_relaxed", speed: 3, rate: 0.76, reach: 0.09, drive: 0.19, lift: 0.079, sway: 0.71, height: 0.035, soften: 0.53 };
const power = { name: "push", speed: 10, rate: 1.08, reach: 0.166, drive: 0.355, lift: 0.135, sway: 1, height: -0.025, soften: 0.08 };

function wheels(frame, stride) {
  const t = (frame + cycle - 9) % cycle;
  const drive = MathUtils.smoothstep(t, 19, 28);
  const recover = MathUtils.smoothstep(t, 28, 44);
  const load = MathUtils.smoothstep(t, 0, 8);
  const lift = Math.sin(Math.PI * MathUtils.clamp((t - 27) / 17, 0, 1)) ** 2;
  return new Vector3(
    0.17 + stride.reach * (drive - recover),
    0.002 + stride.lift * lift,
    0.12 + 0.066 * (1 - load + recover) - stride.drive * (drive - recover),
  );
}

function setWorldRotation(node, q) {
  node.setRotation(rotation(node.getParentNode()).invert().multiply(q).normalize().toArray());
}

function aim(node, child, target) {
  const pivot = position(node);
  const from = position(child).sub(pivot).normalize();
  const to = new Vector3().fromArray(target).sub(pivot).normalize();
  setWorldRotation(node, new Quaternion().setFromUnitVectors(from, to).multiply(rotation(node)));
}

const legs = ["Left", "Right"].map((side, i) => {
  const foot = joint(side + "Foot");
  return { thigh: joint(side + "UpLeg"), shin: joint(side + "Leg"), foot, bind: rotation(foot), side: i ? -1 : 1 };
});

function stroke(leg, frame, stride) {
  const { thigh, shin, foot, bind, side } = leg;
  const path = wheels(frame, stride);
  // Point along the wheel travel, including the distance the player rolls
  // during this key. Let the toe trail down while the free skate returns.
  const delta = wheels(frame + 0.5, stride).sub(wheels(frame - 0.5, stride));
  const advance = stride.speed / (fps * stride.rate * scale);
  const heading = Math.atan2(delta.x, delta.z + advance);
  // Open the returning foot as it clears the ground to spare the ankle.
  const yaw = side * MathUtils.lerp(heading, 0.14, MathUtils.smoothstep(path.y, 0.015, 0.09));
  const pitch = path.y * 1.6;
  const turn = new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, "YXZ"));
  path.x *= side;
  // In bind, the ankle is 291 mm above and 53 mm behind the truck midpoint.
  const ankle = new Vector3(0, 0.290815, -0.053).applyQuaternion(turn).add(path);
  // Guide the knee ahead of the hip-to-ankle line, even on the shorter
  // stroke where the original trailing knee can fall behind that line.
  const pole = position(thigh).lerp(ankle, 0.5).add(new Vector3(side * 0.055, 0, 0.3));
  const solve = solveTwoBone(thigh.getWorldTranslation(), shin.getWorldTranslation(), foot.getWorldTranslation(), ankle.toArray(), pole.toArray());
  aim(thigh, shin, solve.knee);
  aim(shin, foot, solve.ankle);
  setWorldRotation(foot, turn.multiply(bind));
}

const output = new Document();
const buffer = output.createBuffer();
const accessor = (type, data) => output.createAccessor().setBuffer(buffer).setType(type).setArray(Float32Array.from(data));
const times = accessor("SCALAR", Array.from({ length: cycle + 1 }, (_, i) => i / fps));
const nodes = new Map();
const tracks = [];
for (const channel of clip("push").listChannels()) {
  const source = channel.getSampler().getOutput();
  const node = channel.getTargetNode();
  const path = channel.getTargetPath();
  // Two-key rotations include the held finger curls. Let graft-clips
  // discard only rotations matching the rest pose.
  if (source.getCount() === 2 && path !== "rotation") continue;
  if (source.getCount() !== 2 && source.getCount() !== cycle + 1) throw Error("Unexpected Push source");
  if (!nodes.has(node)) {
    nodes.set(node, output.createNode(node.getName()).setTranslation(node.getTranslation())
      .setRotation(node.getRotation()).setScale(node.getScale()));
  }
  const coast = clip("coast").listChannels().find((c) => c.getTargetNode() === node && c.getTargetPath() === path);
  tracks.push({ node, path, source, neutral: coast.getSampler().getOutput().getElement(0, []) });
}

for (const stride of [relaxed, power]) {
  const animation = output.createAnimation(stride.name);
  const keys = tracks.map(() => []);
  for (let frame = 0; frame <= cycle; frame++) {
    // The shoulder and hand keys come from the Unreal rolling solve.
    // Ease them toward Coast for a smaller arm swing on a relaxed push.
    for (const { node, path, source, neutral } of tracks) {
      const value = source.getElement(source.getCount() === 2 ? 0 : frame % cycle, []);
      if (path === "translation") {
        value[0] *= stride.sway;
        value[1] += stride.height;
        node.setTranslation(value);
      } else {
        const q = new Quaternion().fromArray(value);
        if (!/Leg|Foot/.test(node.getName())) q.slerp(new Quaternion().fromArray(neutral), stride.soften);
        node.setRotation(q.normalize().toArray());
      }
    }
    stroke(legs[0], frame, stride);
    stroke(legs[1], frame + cycle / 2, stride);
    tracks.forEach(({ node, path }, i) => keys[i].push(...(path === "rotation" ? node.getRotation() : node.getTranslation())));
  }
  tracks.forEach(({ node, path }, i) => {
    const values = accessor(path === "rotation" ? "VEC4" : "VEC3", keys[i]);
    const sampler = output.createAnimationSampler().setInput(times).setOutput(values);
    animation.addSampler(sampler).addChannel(output.createAnimationChannel().setTargetNode(nodes.get(node)).setTargetPath(path).setSampler(sampler));
  });
}

const temp = mkdtempSync(join(tmpdir(), "marcus-push-"));
try {
  const clips = join(temp, "strides.glb");
  await io.write(clips, output);
  const players = [desktop, compact].map((file) => {
    const player = readGlb(file);
    if (restDifference(player, readGlb(clips)) > 1e-3) throw Error("Unexpected rest pose");
    const encoded = join(temp, "packed.glb");
    execFileSync(process.execPath, ["scripts/assets/graft-clips.mjs", file, clips, encoded, "--prune-rest"]);
    return splice(player, readGlb(encoded));
  });
  writeGlb(desktop, players[0]);
  writeGlb(compact, players[1]);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
