// Run after atl-rydin.mjs. See assets/skaters/marcus/provenance.json.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { readGlb, writeGlb } from "../skater-clips-splice.mjs";

const file = "assets/skaters/marcus/skater-1024.glb";
const { atlRydin } = JSON.parse(readFileSync("assets/skaters/marcus/provenance.json", "utf8"));
const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
if (hash !== atlRydin.players["skater-1024.glb"].sha256) {
  throw new Error("Expected the ATL Rydin compact export. Restore it before recompressing.");
}

const { json, bin } = readGlb(file);
// Only the five largest packed roughness/metalness maps. Part 2 is the head.
const replacements = new Map();
for (const part of [0, 1, 3, 4, 5]) {
  const name = `marcus-tripo-pbr_tripo_part_${part}_rm`;
  const { bufferView } = json.images.find((image) => image.name === name);
  const { byteOffset, byteLength } = json.bufferViews[bufferView];
  const bytes = bin.subarray(byteOffset, byteOffset + byteLength);
  const resized = await sharp(bytes).resize(384, 384).webp({ quality: 75, effort: 6 }).toBuffer();
  replacements.set(bufferView, resized);
}

// Repack in view order, copying the original Draco and animation bytes verbatim.
const chunks = [];
let offset = 0;
for (const [index, view] of json.bufferViews.entries()) {
  const bytes = replacements.get(index) ?? bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
  view.byteOffset = offset;
  view.byteLength = bytes.length;
  const padding = Buffer.alloc((4 - bytes.length % 4) % 4);
  chunks.push(bytes, padding);
  offset += bytes.length + padding.length;
}
json.buffers[0].byteLength = offset;
writeGlb(file, { json, bin: Buffer.concat(chunks) });
