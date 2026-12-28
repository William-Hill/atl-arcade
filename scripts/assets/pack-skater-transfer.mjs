// Pack the two desktop first-frame variants (#561) from their authoring GLBs.
// Run from the repo root. Install sharp as for scripts/assets/compress-glb.mjs.
//   npm i --no-save sharp@0.35.5
//   node scripts/assets/pack-skater-transfer.mjs
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { Matrix4 } from "three";
import { parseGlb, writeGlb } from "./glb-anim-dedup.js";

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const root = "assets/skaters";
// The skin repair is opt-in and works only in an isolated staging tree.
const repair = process.argv.includes("--skin-preview");
if (repair && realpathSync(".").startsWith(realpathSync(new URL("../../", import.meta.url)))) {
  throw new Error("Build skin previews in a scratch directory outside the project");
}


function write(input, bytes) {
  const file = input.replace(/\.glb$/, "-transfer.glb");
  if (bytes.length >= 10_000_000) throw new Error(`${file} exceeds 10 MB`);
  writeFileSync(file, bytes);
  console.log(`${file}: ${bytes.length} bytes, sha256 ${sha256(bytes)}, input ${sha256(readFileSync(input))}`);
}

function webp(image, quality, size) {
  const encoder = sharp(image);
  if (size) encoder.resize(size, size, { fit: "inside", withoutEnlargement: true });
  return encoder.webp({ quality, effort: 6, alphaQuality: 100 }).toBuffer();
}

// Meshopt folds one position transform into every inverse bind matrix.
// Keep it available to restore metres for the game's bind-space effects.
function firstInverseBind(doc) {
  const skins = doc.getRoot().listSkins();
  if (skins.length !== 1) throw new Error("Expected one skin in the authoring GLB");
  return new Matrix4().fromArray(skins[0].getInverseBindMatrices().getElement(0, []));
}

const vertexId = "_TRANSFER_VERTEX_ID";
const chaseMeshName = "Transfer chase index staging";

function trackChaseVertices(doc) {
  const root = doc.getRoot();
  const chase = root.getExtras().chaseIndices;
  return Object.entries(chase ?? {}).map(([material, id]) => {
    const primitive = root.listMeshes().flatMap((mesh) => mesh.listPrimitives())
      .find((primitive) => primitive.getMaterial()?.getName() === material);
    if (!primitive) throw new Error(`No primitive for chase material ${material}`);
    const position = primitive.getAttribute("POSITION");
    const original = root.listAccessors()[id].getArray();
    // Move these IDs with the vertex data so the alternate triangles follow the same reorder.
    const vertexIds = doc.createAccessor().setType("SCALAR").setBuffer(position.getBuffer())
      .setArray(Uint32Array.from({ length: position.getCount() }, (_, index) => index));
    primitive.setAttribute(vertexId, vertexIds);
    return { material, primitive, original, sourceCount: position.getCount() };
  });
}

function stageChaseIndices(doc, chase) {
  if (!chase.length) return;
  const staged = doc.createMesh(chaseMeshName);
  for (const { material, primitive, original, sourceCount } of chase) {
    const tracking = primitive.getAttribute(vertexId);
    const sourceIds = tracking.getArray();
    const remap = new Int32Array(sourceCount).fill(-1);
    sourceIds.forEach((source, index) => { remap[source] = index; });
    const IndexArray = sourceIds.length > 65535 ? Uint32Array : Uint16Array;
    const indices = IndexArray.from(original, (source) => {
      if (!(remap[source] >= 0)) throw new Error(`Missing vertex ${source} in ${material}`);
      return remap[source];
    });
    primitive.setAttribute(vertexId, null);
    const buffer = tracking.getBuffer();
    tracking.dispose();
    const accessor = doc.createAccessor(material).setType("SCALAR").setBuffer(buffer).setArray(indices);
    // Encode the alternate index buffer as triangles, just like the full one.
    staged.addPrimitive(doc.createPrimitive().setIndices(accessor));
  }
}

function linkChaseIndices(bytes, chase) {
  if (!chase.length) return bytes;
  const { json, bin } = parseGlb(bytes);
  // The temporary mesh let the writer encode the indices. The game swaps
  // the accessors on the original primitives, so the packed GLB needs no extra mesh.
  const last = json.meshes.pop();
  if (last.name !== chaseMeshName) throw new Error("Missing staged chase indices");
  json.extras.chaseIndices = Object.fromEntries(chase.map(({ material }, i) => [material, last.primitives[i].indices]));
  return writeGlb({ json, bin });
}

for (const [name, maps] of [
  ["nia/hero", [
    ["Braids and roots", 1024, 70],
    ["Color_af778c75-b04a-4561-80e7-5ffeeee8620f", 1280, 76],
    ["Color_8b2fecab-d0de-4e01-872f-938e29fe9ae6", 1536, 76],
    ["Nia_Tripo_NORMAL", 1024, 76],
    ["Nia_Tripo_Color", 1536, 76],
    ["laces", 384, 78],
    ["Nia cheek roughness", 512, 76],
  ]],
  ["marcus", [
    ["nylon", 1024, 80],
    ["portrait", 2048, 76],
    ["quarters", 1280, 80],
    ["trims", 1024, 72],
    ["rollers", 1024, 72],
  ]],
]) {
  const input = `${root}/${name}/skater.glb`;
  const doc = await io.read(input);
  doc.getRoot().listExtensionsUsed().find((extension) => extension.extensionName === "KHR_draco_mesh_compression")?.dispose();
  const chase = trackChaseVertices(doc);
  const originalBind = firstInverseBind(doc);
  // Eight-bit weights reintroduce shorts stretch on the fitted Marcus rig.
  const weights = repair && name === "marcus" ? { quantizeWeight: 16 } : {};
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 14, ...weights }));
  const positionDecode = originalBind.invert().multiply(firstInverseBind(doc)).toArray();
  const model = doc.getRoot();
  model.setExtras({ ...model.getExtras(), positionDecode });
  stageChaseIndices(doc, chase);
  const textures = doc.getRoot().listTextures();
  for (const [name, size, quality] of maps) {
    const texture = textures.find((map) => map.getName() === name);
    if (!texture) throw new Error(`${input}: missing texture ${name}`);
    const original = texture.getImage();
    const encoded = await webp(original, quality, size);
    if (encoded.length < original.length) texture.setImage(encoded);
  }
  write(input, linkChaseIndices(await io.writeBinary(doc), chase));
}
