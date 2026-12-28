// Staging for #458 / #459. Decode in Draco vertex order, including seam
// duplicates. Preserve that ordering for the morph and chase accessors.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { Matrix4, Object3D } from "three";
import { readGlb, writeGlb } from "../skater-clips-splice.mjs";

const [source, directory] = process.argv.slice(2);
if (!source || !directory) throw new Error("Usage: node scripts/blender/skin-stage.mjs SOURCE.glb STAGING_DIR");
const out = (name) => resolve(directory, name);
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
});
const root = (await io.read(source)).getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const parts = root.listMeshes()[0].listPrimitives();

function dump() {
  mkdirSync(directory, { recursive: true });
  const manifest = {
    sha256: sha256(source),
    bones: joints.map((bone) => bone.getName().split(":").at(-1)),
    origins: joints.map((bone) => bone.getWorldTranslation()),
    materials: parts.map((primitive) => primitive.getMaterial().getName()),
    clips: {},
    maxScaleDeviation: 0,
  };
  for (const [i, part] of parts.entries()) {
    for (const key of ["POSITION", "JOINTS_0", "WEIGHTS_0", "indices"]) {
      const field = key === "indices" ? part.getIndices() : part.getAttribute(key);
      if (field.getNormalized()) throw new Error("Unexpected normalized " + key);
      const Type = key === "indices" ? Uint32Array : key === "JOINTS_0" ? Uint8Array : Float32Array;
      writeFileSync(out(i + "-" + key), new Type(field.getArray()));
    }
  }
  // Record joint matrices for diagnostics. Use each animation's original
  // timestamps, including nonzero initial times. Blender remains the gate.
  const inv = joints.map((_, i) => new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i, [])));
  for (const clip of root.listAnimations()) {
    const nodes = new Map(root.listNodes().map((node) => {
      const object = new Object3D();
      object.position.fromArray(node.getTranslation());
      object.quaternion.fromArray(node.getRotation());
      object.scale.fromArray(node.getScale());
      return [node, object];
    }));
    for (const [node, object] of nodes) for (const child of node.listChildren()) object.add(nodes.get(child));
    const tracks = clip.listChannels().map((channel) => {
      const sampler = channel.getSampler();
      const times = sampler.getInput().getArray();
      const values = sampler.getOutput();
      const field = { rotation: "quaternion", translation: "position", scale: "scale" }[channel.getTargetPath()];
      if (!field) throw new Error("Unexpected animation channel");
      const object = nodes.get(channel.getTargetNode())[field];
      const key = (i) => object.clone().fromArray(values.getElement(i, []));
      if (field === "scale") {
        for (const value of values.getArray()) manifest.maxScaleDeviation = Math.max(manifest.maxScaleDeviation, Math.abs(1 - value));
      }
      let index = 0;
      return { times, apply(t) {
        while (index + 1 < times.length && times[index + 1] <= t) index++;
        object.copy(key(index));
        if (field === "quaternion") object.normalize();
        if (index + 1 >= times.length || t <= times[index]) return;
        const alpha = (t - times[index]) / (times[index + 1] - times[index]);
        if (field === "quaternion") object.slerp(key(index + 1).normalize(), alpha);
        else object.lerp(key(index + 1), alpha);
      } };
    });
    const start = Math.min(...tracks.map((t) => t.times[0]));
    const end = Math.max(...tracks.map((t) => t.times.at(-1)));
    const count = Math.round((end - start) * 30) + 1;
    const matrices = new Float32Array(count * joints.length * 16);
    const m = new Matrix4();
    for (let i = 0; i < count; i++) {
      for (const track of tracks) track.apply(start + i / 30);
      for (const [j, joint] of joints.entries()) {
        const object = nodes.get(joint);
        object.updateWorldMatrix(true, false);
        m.multiplyMatrices(object.matrixWorld, inv[j]).toArray(matrices, 16 * (i * joints.length + j));
      }
    }
    const key = "pose-" + Object.keys(manifest.clips).length;
    writeFileSync(out(key), matrices);
    manifest.clips[clip.getName()] = key;
  }
  writeFileSync(out("rig.json"), JSON.stringify(manifest, null, 2) + "\n");
}
function encode(draco, part, ids, weights, attributes) {
  const builder = new draco.MeshBuilder();
  const mesh = new draco.Mesh();
  const encoder = new draco.ExpertEncoder(mesh);
  const data = new draco.DracoInt8Array();
  try {
    const face = part.getIndices().getArray();
    builder.AddFacesToMesh(mesh, face.length / 3, Uint32Array.from(face));
    const count = ids.length / 4;
    for (const [name, type] of [["POSITION", "POSITION"], ["NORMAL", "NORMAL"], ["TEXCOORD_0", "TEX_COORD"]]) {
      const accessor = part.getAttribute(name);
      attributes[name] = builder.AddFloatAttributeToMesh(mesh, draco[type], count, accessor.getElementSize(), accessor.getArray());
    }
    attributes.JOINTS_0 = builder.AddUInt8Attribute(mesh, draco.GENERIC, count, 4, ids);
    attributes.WEIGHTS_0 = builder.AddFloatAttributeToMesh(mesh, draco.GENERIC, count, 4, weights);
    encoder.SetSpeedOptions(0, 5);
    encoder.SetEncodingMethod(draco.MESH_SEQUENTIAL_ENCODING);
    for (const [field, bits] of [["POSITION", 16], ["NORMAL", 10], ["TEXCOORD_0", 15], ["WEIGHTS_0", 10]]) {
      encoder.SetAttributeQuantization(attributes[field], bits);
    }
    const size = encoder.EncodeToDracoBuffer(false, data);
    if (size <= 0) throw new Error("Draco encoding failed");
    const bytes = Buffer.alloc(size);
    for (let i = 0; i < size; i++) bytes[i] = data.GetValue(i);
    return bytes;
  } finally {
    for (const item of [builder, mesh, encoder, data]) draco.destroy(item);
  }
}

async function pack() {
  const manifest = JSON.parse(readFileSync(out("rig.json"), "utf8"));
  if (manifest.sha256 !== sha256(source)) throw new Error("This fit belongs to another player");
  const { json, bin } = readGlb(source);
  const views = json.bufferViews.map(({ byteOffset = 0, byteLength }) => bin.subarray(byteOffset, byteOffset + byteLength));
  const draco = await draco3d.createEncoderModule();
  const plan = JSON.parse(readFileSync(out("fit.json"), "utf8"));
  const fitted = new Map();
  for (const i of plan.changed) {
    const part = parts[i];
    const primitive = json.meshes[0].primitives[i];
    const stream = primitive.extensions.KHR_draco_mesh_compression;
    const ids = new Uint8Array(readFileSync(out(i + "-joints")));
    const weights = new Float32Array(new Uint8Array(readFileSync(out(i + "-weights"))).buffer);
    if (ids.length !== 4 * part.getAttribute("POSITION").getCount() || ids.length !== weights.length) throw new Error("Incomplete fit");
    for (let j = 0; j < ids.length; j += 4) {
      let sum = 0;
      for (let k = j; k < j + 4; k++) {
        if (ids[k] >= joints.length || !(weights[k] >= 0 && weights[k] <= 1)) throw new Error("Invalid joint weight");
        sum += weights[k];
      }
      if (Math.abs(sum - 1) > 0.0003) throw new Error("Skin weights must sum to one");
    }
    views[stream.bufferView] = encode(draco, part, ids, weights, stream.attributes);
    fitted.set(i, { ids, weights });
  }
  // Remove dead animation buffers left by glb-anim-dedup. Sparse morphs,
  // images and Draco streams also hold direct bufferView references.
  const refs = [];
  JSON.stringify(json, function (key, value) {
    if (key === "bufferView") refs.push(this);
    return value;
  });
  const remap = new Map();
  const used = new Set(refs.map((ref) => ref.bufferView));
  const chunks = [];
  let length = 0;
  for (const [i, view] of views.entries()) {
    if (!used.has(i)) continue;
    remap.set(i, remap.size);
    const padding = (4 - length % 4) % 4;
    chunks.push(Buffer.alloc(padding), view);
    length += padding;
    Object.assign(json.bufferViews[i], { byteOffset: length, byteLength: view.length });
    length += view.length;
  }
  for (const ref of refs) ref.bufferView = remap.get(ref.bufferView);
  json.bufferViews = json.bufferViews.filter((_, i) => used.has(i));
  json.buffers[0].byteLength = length;
  const file = out("fit.glb");
  if (file === resolve(source)) throw new Error("The source must be immutable");
  writeGlb(file, { json, bin: Buffer.concat(chunks) });
  const check = (await io.read(file)).getRoot().listMeshes()[0].listPrimitives();
  for (const [i, { ids, weights }] of fitted) {
    const next = check[i];
    const deltas = {};
    for (const [key, limit] of Object.entries({ POSITION: 0, NORMAL: 0, TEXCOORD_0: 0, JOINTS_0: 0, WEIGHTS_0: 0.0005, indices: 0 })) {
      const values = (p) => key === "indices" ? p.getIndices().getArray() : p.getAttribute(key).getArray();
      const before = key === "JOINTS_0" ? ids : key === "WEIGHTS_0" ? weights : values(parts[i]);
      const after = values(next);
      let delta = 0;
      if (before.length !== after.length) throw new Error("Vertex count changed "+[i,key,before.length,after.length]);
      for (let j = 0; j < before.length; j++) delta = Math.max(delta, Math.abs(before[j] - after[j]));
      if (!(delta <= limit)) throw new Error("Unexpected " + key + " error " + delta);
      deltas[key] = delta;
    }
    console.log(i, deltas);
  }
  console.log(file, sha256(file), readFileSync(file).length);
}
if (process.argv.includes("--pack")) await pack();
else dump();
