// Small animation-only GLBs. The player supplies the corresponding skin.
import assert from "node:assert/strict";
import { Quaternion } from "three";
import { accessorBytes } from "../skater-clips-splice.mjs";

export function makePatch(clips) {
  const json = { asset: { version: "2.0" }, nodes: [], animations: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [];
  let size = 0;
  function append(array, definition) {
    chunks.push(Buffer.from(array.buffer));
    const bufferView = json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: array.byteLength }) - 1;
    size += array.byteLength;
    return json.accessors.push({ ...definition, bufferView }) - 1;
  }
  for (const [name, { start, end, keys }] of Object.entries(clips)) {
    const animation = { name, samplers: [], channels: [] };
    json.animations.push(animation);
    const count = end - start + 1;
    const times = Float32Array.from({ length: count }, (_, i) => (start + i) / 30);
    const input = append(times, { type: "SCALAR", componentType: 5126, count, min: [times[0]], max: [times.at(-1)] });
    for (const [bone, values] of Object.entries(keys)) {
      if (!name.startsWith("air_") && !bone.endsWith("Leg") && !bone.endsWith("Foot")
          && !(name === "grind_soul" && bone.endsWith("RightArm"))) continue;
      let node = json.nodes.findIndex(n => n.name === bone);
      if (node < 0) node = json.nodes.push({ name: bone }) - 1;
      assert.equal(values.length, count);
      const q = values.map(v => new Quaternion().fromArray(v).normalize());
      for (let i = 1; i < count; i++) {
        if (q[i - 1].dot(q[i]) < 0) q[i].fromArray(q[i].toArray().map(x => -x));
      }
      const rotations = Int16Array.from(q.flatMap(v => v.toArray()), x => Math.round(x * 32767));
      const output = append(rotations, { type: "VEC4", componentType: 5122, normalized: true, count });
      const sampler = animation.samplers.push({ input, output }) - 1;
      animation.channels.push({ sampler, target: { node, path: "rotation" } });
    }
  }
  json.buffers.push({ byteLength: size });
  return { json, bin: Buffer.concat(chunks) };
}

// The compact Rocket is solved on the desktop action (same bind pose).
// Keep the spine and wrists of that action as well as the fitted limbs.
// Otherwise the original compact torso pulls the palms off their targets.
export function includeRocketPose(keys, glb) {
  const { json } = glb;
  const { start, end, keys: tracks } = keys.air_rocket;
  const rocket = json.animations.find(a => a.name === "air_rocket");
  for (const joint of ["Hips", "Spine", "Spine1", "Spine2", "LeftHand", "RightHand", "Neck", "Head"]) {
    const name = "mixamorig:" + joint;
    const channel = rocket.channels.find(c => json.nodes[c.target.node].name === name && c.target.path === "rotation");
    const { input, output } = rocket.samplers[channel.sampler];
    const times = json.accessors[input];
    const values = json.accessors[output];
    assert.equal(Math.round(times.min[0] * 30), start);
    assert.equal(Math.round(times.max[0] * 30), end);
    assert.equal(values.componentType, 5126);
    const bytes = accessorBytes(glb, output);
    const q = new Float32Array(bytes.buffer, bytes.byteOffset, values.count * 4);
    const held = values.count === 2 && q.slice(0, 4).every((v, i) => Math.abs(v - q[i + 4]) < 1e-6);
    assert(held || values.count === end - start + 1);
    tracks[name] = Array.from({ length: end - start + 1 }, (_, i) => {
      const offset = held ? 0 : 4 * i;
      return Array.from(q.subarray(offset, offset + 4));
    });
  }
}
