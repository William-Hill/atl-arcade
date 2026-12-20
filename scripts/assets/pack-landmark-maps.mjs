// Make the ride variants of the eight landmark GLBs (#477).
//   node scripts/assets/pack-landmark-maps.mjs
// The landmark GLBs embed the same brick, trim and window maps. A map that two
// or more files hold goes to assets/landmark-ride/shared/ one time, and each
// ride variant points at it. The image bytes and the Draco streams do not
// change. The exports in assets/landmarks/ stay as the source: run this
// script again after scripts/blender/landmarks.py or compress-glb.mjs.
import assert from "node:assert/strict";
import { hash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { LANDMARK_GLB_BRIDGES, LANDMARK_GLB_BUILDINGS } from "../../src/level/geo/landmarks.js";
import { parseGlb, writeGlb } from "./glb-anim-dedup.js";

const output = "assets/landmark-ride";
const keys = [...Object.keys(LANDMARK_GLB_BUILDINGS), ...LANDMARK_GLB_BRIDGES];
rmSync(output, { recursive: true, force: true });
mkdirSync(output + "/shared", { recursive: true });

const maps = new Map();
const packages = keys.map(key => {
  const source = `assets/landmarks/${key}/${key}.glb`;
  const bytes = readFileSync(source);
  const { json, bin } = parseGlb(bytes);
  // Only embedded images and Draco primitives point at the buffer views.
  assert.ok(json.accessors.every(a => a.bufferView == null && !a.sparse));
  assert.ok(json.bufferViews.every(view => view.buffer === 0));
  const views = json.bufferViews.map(view => bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  const input = { source, sha256: hash("sha256", bytes), credits: `assets/landmarks/${key}/provenance.json` };
  for (const image of json.images) {
    assert.equal(image.mimeType, "image/webp");
    const id = hash("sha256", views[image.bufferView]);
    if (!maps.has(id)) maps.set(id, { data: views[image.bufferView], inputs: new Set() });
    maps.get(id).inputs.add(input);
  }
  return { key, json, views, input };
});

const files = {};
for (const [id, map] of maps) {
  if (map.inputs.size < 2) continue;
  map.name = id.slice(0, 24) + ".webp";
  writeFileSync(`${output}/shared/${map.name}`, map.data);
  files["shared/" + map.name] = { sha256: id, inputs: [...map.inputs] };
}

for (const { key, json, views, input } of packages) {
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
  for (const image of json.images) {
    const data = views[image.bufferView];
    const map = maps.get(hash("sha256", data));
    if (map.name) {
      delete image.bufferView;
      image.uri = "shared/" + map.name;
    } else {
      image.bufferView = append(data);
    }
  }
  const streams = new Map();
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) {
      const stream = primitive.extensions.KHR_draco_mesh_compression;
      if (!streams.has(stream.bufferView)) streams.set(stream.bufferView, append(views[stream.bufferView]));
      stream.bufferView = streams.get(stream.bufferView);
    }
  }
  json.buffers = [{ byteLength: length }];
  const packed = writeGlb({ json, bin: Buffer.concat(parts) });
  writeFileSync(`${output}/${key}.glb`, packed);
  files[key + ".glb"] = { sha256: hash("sha256", packed), inputs: [input] };
  console.log(key, packed.length);
}

writeFileSync(output + "/provenance.json", JSON.stringify({
  date: "2026-12-20",
  tool: "node scripts/assets/pack-landmark-maps.mjs",
  prompt: "Move the maps that two or more landmark GLBs embed to one shared file each. Do not encode an image or a mesh again.",
  credits: "Original tools, references and licenses in the input provenance files below.",
  files,
}, null, 2) + "\n");
