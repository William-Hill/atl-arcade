// Pack the two desktop first-frame variants (#561) from their authoring GLBs.
// Run from the repo root. Install sharp as for scripts/assets/compress-glb.mjs.
//   npm i --no-save sharp@0.35.5
//   node scripts/assets/pack-skater-transfer.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const root = "assets/skaters";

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

for (const [name, maps] of [
  ["nia/hero", [["Braids and roots", 1536, 78]]],
  ["marcus", [["nylon", 1024, 86], ["portrait", 3072, 76], ["quarters", 1536, 84]]],
]) {
  const input = `${root}/${name}/skater.glb`;
  let doc = await io.read(input);
  doc.getRoot().listExtensionsUsed().find((extension) => extension.extensionName === "KHR_draco_mesh_compression")?.dispose();
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 14 }));
  const packed = await io.writeBinary(doc);
  doc = await io.readBinary(packed);
  const textures = doc.getRoot().listTextures();
  for (const [name, size, quality] of maps) {
    const texture = textures.find((map) => map.getName() === name);
    if (!texture) throw new Error(`${input}: missing texture ${name}`);
    const original = texture.getImage();
    const encoded = await webp(original, quality, size);
    if (encoded.length < original.length) texture.setImage(encoded);
  }
  write(input, await io.writeBinary(doc));
}
