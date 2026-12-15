// Regenerate the ride variants from the original landmark exports (#477).
// Run from the repo root with sharp 0.35.5, like pack-skater-transfer.mjs.
//   npm i --no-save sharp@0.35.5
//   node scripts/assets/pack-eastside.mjs
import assert from "node:assert/strict";
import { hash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { posix as path } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { draco } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import sharp from "sharp";
import { parseGlb, writeGlb } from "./glb-anim-dedup.js";

const output = "assets/eastside";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
  "draco3d.encoder": await draco3d.createEncoderModule(),
});
const sources = readdirSync("src/render").filter(name => /^(eastside-zone-?\d|zone7-view)\.js$/.test(name));
const paths = sources.flatMap(file => {
  const code = readFileSync("src/render/" + file, "utf8");
  return [...code.matchAll(/"\.\.\/\.\.\/(assets\/eastside\/[^"]+\.glb)"/g)].map(match => match[1]);
}).sort();
assert.equal(paths.length, 35, "Expected all Eastside packages, including side paths");
assert.equal(paths.length, new Set(paths).size);

const provenance = new Map();
function save(file, bytes, inputs) {
  const folder = path.dirname(file);
  mkdirSync(folder, { recursive: true });
  if (!provenance.has(folder)) provenance.set(folder, {});
  const files = provenance.get(folder);
  const name = path.basename(file);
  const sha256 = hash("sha256", bytes);
  // Distinct originals can encode to the same WebP. Each source GLB
  // contributes one input object shared by all of its images.
  if (files[name]) {
    assert.equal(files[name].sha256, sha256);
    files[name].inputs = [...new Set([...files[name].inputs, ...inputs])];
    return;
  }
  writeFileSync(file, bytes);
  files[name] = { sha256, inputs };
}

// Try a tighter Draco encoding on the JPEG exports. The WebP studies
// already use a smaller encoding. Keep those geometry streams verbatim.
async function geometry(bytes) {
  const { json, bin } = parseGlb(bytes);
  // Only embedded images and Draco primitives can reference the rebuilt views.
  assert.ok(json.accessors.every(a => a.bufferView == null && !a.sparse));
  assert.ok(json.bufferViews.every(view => view.buffer === 0));
  assert.ok(json.images.every(image => image.bufferView != null));
  const views = json.bufferViews.map(view => {
    const start = view.byteOffset ?? 0;
    return bin.subarray(start, start + view.byteLength);
  });
  if (json.extensionsUsed.includes("EXT_texture_webp")) return { json, views };
  const doc = await io.readBinary(bytes);
  await doc.transform(draco({
    method: "edgebreaker", encodeSpeed: 5, decodeSpeed: 5,
    quantizePosition: 20, quantizeNormal: 12, quantizeTexcoord: 16,
  }));
  const packed = parseGlb(await io.writeBinary(doc));
  // Edgebreaker drops degenerate triangles on some pavement meshes.
  // Retain those streams verbatim, along with any that would grow.
  for (const [i, mesh] of json.meshes.entries()) {
    assert.equal(mesh.name, packed.json.meshes[i].name);
    for (const [j, prim] of mesh.primitives.entries()) {
      const next = packed.json.meshes[i].primitives[j];
      if (json.accessors[prim.indices].count !== packed.json.accessors[next.indices].count) continue;
      const stream = prim.extensions.KHR_draco_mesh_compression;
      const encoded = next.extensions.KHR_draco_mesh_compression;
      const view = packed.json.bufferViews[encoded.bufferView];
      if (view.byteLength >= views[stream.bufferView].length) continue;
      const start = view.byteOffset ?? 0;
      views[stream.bufferView] = packed.bin.subarray(start, start + view.byteLength);
      assert.deepEqual(Object.keys(encoded.attributes).sort(), Object.keys(prim.attributes).sort());
      stream.attributes = encoded.attributes;
      for (const [name, index] of Object.entries(prim.attributes)) {
        const accessor = packed.json.accessors[next.attributes[name]];
        assert.equal(accessor.componentType, json.accessors[index].componentType);
        json.accessors[index].count = accessor.count;
      }
    }
  }
  return { json, views };
}

const textures = new Map();
const packages = [];
for (const file of paths) {
  const source = file.replace(output, "assets/landmarks");
  const bytes = readFileSync(source);
  const { json, views } = await geometry(bytes);
  const input = { source, sha256: hash("sha256", bytes), credits: path.dirname(source) + "/provenance.json" };
  const images = json.images.map(image => {
    const data = views[image.bufferView];
    const id = hash("sha256", data);
    if (!textures.has(id)) textures.set(id, { data, sources: new Set() });
    const texture = textures.get(id);
    texture.sources.add(input);
    return texture;
  });
  for (const texture of json.textures) {
    const index = texture.extensions?.EXT_texture_webp?.source ?? texture.source;
    texture.extensions = { EXT_texture_webp: { source: index } };
    delete texture.source;
  }
  for (const material of json.materials) {
    if (!material.normalTexture) continue;
    const normal = json.textures[material.normalTexture.index];
    images[normal.extensions.EXT_texture_webp.source].normal = true;
  }
  for (const list of [json.extensionsUsed, json.extensionsRequired]) {
    if (!list.includes("EXT_texture_webp")) list.push("EXT_texture_webp");
  }
  packages.push({ file, json, views, images, input });
}

// Keep every mip source at its original dimensions. A shared map lives
// beside the packages instead of being embedded in each one.
for (const texture of textures.values()) {
  texture.data = await sharp(texture.data).webp({
    quality: texture.normal ? 70 : 58, alphaQuality: 100, effort: 5,
  }).toBuffer();
  if (texture.sources.size > 1) {
    texture.file = output + "/shared/" + hash("sha256", texture.data).slice(0, 24) + ".webp";
    save(texture.file, texture.data, [...texture.sources]);
  }
}

for (const { file, json, views, images, input } of packages) {
  const parts = [];
  let length = 0;
  json.bufferViews = [];
  function append(bytes) {
    const index = json.bufferViews.length;
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    const padding = (4 - bytes.length % 4) % 4;
    parts.push(bytes, Buffer.alloc(padding));
    length += bytes.length + padding;
    return index;
  }
  for (const [index, image] of json.images.entries()) {
    const texture = images[index];
    image.mimeType = "image/webp";
    if (texture.file) {
      delete image.bufferView;
      image.uri = path.relative(path.dirname(file), texture.file);
    } else {
      image.bufferView = append(texture.data);
    }
  }
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) {
      const stream = primitive.extensions.KHR_draco_mesh_compression;
      stream.bufferView = append(views[stream.bufferView]);
    }
  }
  json.buffers = [{ byteLength: length }];
  const packed = writeGlb({ json, bin: Buffer.concat(parts) });
  assert.ok(packed.length < 10_000_000);
  save(file, packed, [input]);
  console.log(file, packed.length);
}

for (const [folder, files] of provenance) {
  const record = {
    date: "2026-12-15",
    tool: "node scripts/assets/pack-eastside.mjs (glTF Transform 4.5.1, Draco 1.5.9, sharp 0.35.5)",
    prompt: "Compress the existing Eastside ride exports and share matching maps across location packages.",
    credits: "Original artists, references and licenses in the input provenance files below.",
    files,
  };
  writeFileSync(folder + "/provenance.json", JSON.stringify(record, null, 2) + "\n");
}
