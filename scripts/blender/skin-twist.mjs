// Offline Marcus correction for the three axial twist regressions in #459.
// Turn about each posed long axis and undo the turn on its child. The
// shin, wheel and toe world targets, timestamps and clip lengths stay fixed.
import { Object3D, Vector3, Quaternion, MathUtils } from "three";
import { existsSync } from "node:fs";
import { readGlb, writeGlb, accessorBytes } from "../skater-clips-splice.mjs";

const [source, output] = process.argv.slice(2);
if (!source || !output || existsSync(output)) throw new Error("Supply SOURCE.glb and a new staging filename");
const glb = readGlb(source);
const { nodes, animations, accessors } = glb.json;
const used = animations.flatMap((c) => c.samplers.map((s) => s.output));
const position = (o) => o.getWorldPosition(new Vector3());
const orientation = (o) => o.getWorldQuaternion(new Quaternion()).normalize();
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

function track(objects, target, sampler) {
  const { count, componentType } = accessors[sampler.output];
  const node = target.node;
  const bytes = accessorBytes(glb, sampler.output);
  const Type = componentType === 5126 ? Float32Array : Int16Array;
  const values = new Type(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const field = { rotation: "quaternion", translation: "position", scale: "scale" }[target.path];
  const rotation = field === "quaternion";
  const stride = rotation ? 4 : 3;
  const input = accessorBytes(glb, sampler.input);
  const times = new Float32Array(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
  function read(frame) {
    const t = frame / 30;
    let k = 0;
    while (k + 1 < times.length && times[k + 1] <= t) k++;
    const current = objects[node][field].fromArray(values, k * stride);
    if (rotation) current.normalize();
    if (k === times.length - 1) return;
    const alpha = (t - times[k]) / (times[k + 1] - times[k]);
    const next = current.clone().fromArray(values, (k + 1) * stride);
    if (rotation) current.slerp(next.normalize(), alpha);
    else current.lerp(next, alpha);
  }
  function write(keys) {
    if (used.filter((i) => i === sampler.output).length > 1) throw new Error("Shared leg track");
    if (![5126, 5122].includes(componentType) || !rotation) throw new Error("Unexpected rotation format");
    if (count !== 2 && (count !== keys.length || !times.every((t, i) => Math.abs(t - i / 30) < 1e-5))) throw new Error("Unexpected leg key spacing");
    // The held leg of air_mute uses two identical local rotation keys.
    for (let i = 0; i < count; i++) {
      keys[count === 2 ? 0 : i].toArray().forEach((value, axis) => {
        const offset = i * 4 + axis;
        if (componentType === 5126) bytes.writeFloatLE(value, offset * 4);
        else bytes.writeInt16LE(Math.round(value * 32767), offset * 2);
      });
    }
  }
  return { node, count, rotation, read, write };
}

function untwist(bone, child, bind, limit) {
  const now = orientation(bone);
  const delta = now.clone().multiply(bind.clone().invert());
  const axis = new Vector3(0, 1, 0).applyQuaternion(bind);
  const angle = wrap(2 * Math.atan2(new Vector3(delta.x, delta.y, delta.z).dot(axis), delta.w));
  const target = Math.sign(angle) * Math.min(Math.abs(angle), limit);
  if (Math.abs(target - angle) < 1e-8) return;
  const direction = position(child).sub(position(bone)).normalize();
  const saved = orientation(child);
  const correction = new Quaternion().setFromAxisAngle(direction, target - angle);
  bone.quaternion.copy(orientation(bone.parent).invert().multiply(correction).multiply(now)).normalize();
  child.quaternion.copy(orientation(bone).invert().multiply(saved)).normalize();
}

for (const clip of animations.filter((a) => ["push", "push_relaxed", "air_mute"].includes(a.name))) {
  const objects = nodes.map((n) => {
    const object = new Object3D();
    if (n.rotation) object.quaternion.fromArray(n.rotation);
    if (n.translation) object.position.fromArray(n.translation);
    if (n.scale) object.scale.fromArray(n.scale);
    return object;
  });
  nodes.forEach((n, i) => n.children?.forEach((child) => objects[i].add(objects[child])));
  const bind = objects.map(orientation);
  const channels = clip.channels.map(({ target, sampler }) => track(objects, target, clip.samplers[sampler]));
  const frames = Math.max(...channels.map((channel) => channel.count));
  // The held thigh has just over one degree of additional world twist as
  // the pelvis turns. Reserve that range without adding new samples.
  const limit = MathUtils.degToRad(clip.name === "air_mute" ? 18.4 : 19.5);
  for (const side of ["Left", "Right"]) {
    const leg = ["UpLeg", "Leg", "Foot"].map((part) => nodes.findIndex((n) => n.name === "mixamorig:" + side + part));
    const keys = leg.map(() => []);
    for (let frame = 0; frame < frames; frame++) {
      for (const channel of channels) channel.read(frame);
      const ref = position(objects[leg[2]]);
      for (let i = 0; i < 2; i++) untwist(objects[leg[i]], objects[leg[i + 1]], bind[leg[i]], limit);
      if (position(objects[leg[2]]).distanceTo(ref) > 0.00002) throw new Error("Boot position moved");
      leg.forEach((id, i) => keys[i].push(objects[id].quaternion.clone()));
    }
    leg.forEach((id, i) => channels.find((c) => c.node === id && c.rotation).write(keys[i]));
  }
}
writeGlb(output, glb);
