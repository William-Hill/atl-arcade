// Regenerate the ride variants from the original landmark exports (#477).
// A ride variant has the same maps and the same visible meshes as its export.
// It does not have the meshes that the game hides, and its geometry is on a
// coarser grid (see STEP). docs/decisions.md, 2026-12-20, has the numbers.
// Run from the repo root with sharp 0.35.5, like pack-skater-transfer.mjs.
//   npm i --no-save sharp@0.35.5
//   node scripts/assets/pack-eastside.mjs
import assert from "node:assert/strict";
import { hash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

// The position grid of a ride package (#477). A mesh gets the smallest
// number of bits with a step of 5 mm or less, from 12 to 16 bits. Leaves and
// grass get 14 bits at most, as the Ponce and McGruder studies have. A stream
// that is not finer than its target by one bit or more keeps its own grid.
const STEP = 0.005;
const PLANTS = /tree|leaf|foliage|grass|blade|seed|shrub|hedge|meadow|bloom|blossom|flower|perennial|sumac|ivy|vine/i;
function targetBits(name, extent) {
  const bits = Math.min(16, Math.max(12, Math.ceil(Math.log2(extent / STEP))));
  return PLANTS.test(name) ? Math.min(14, bits) : bits;
}

// These surfaces are only millimetres apart in the source exports (#762).
// Keep the source precision of each affected pair. Inman paving uses
// a separate position-preserving encode below.
// A second encode can move a joint through the paving, flatten a narrow
// sawcut or reverse a small triangle on the Zone 3 shoulder.
const RETAIN_GRID = new Set([
  "Trail_Zone1 pale brushed concrete",
  "Trail_Zone1 recessed control joints",
  "Trail_Zone3 aggregate",
  "Trail_Highland center sawcut",
  "Trail_Zone5 concrete scoring",
  "Trail_Zone5 Dobbs weathered concrete",
  "Trail_Zone6 concrete scoring",
  "Trail_Z7 cast sidewalk",
  "Trail_Z7 control joints",
  "Trail_Z7 crossing bars",
  "Trail_Z7 crossing table",
  "Trail_Z7 tactile plates",
]);

// The bits of the grid that a decoded attribute array is on: the extent over
// the smallest step between two values on one axis.
function gridBits(array, size, extent) {
  let step = Infinity;
  for (let axis = 0; axis < size; axis++) {
    const values = new Float32Array(array.length / size);
    for (let i = 0; i < values.length; i++) values[i] = array[i * size + axis];
    values.sort();
    for (let i = 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      if (d > extent * 2 ** -22 && d < step) step = d;
    }
  }
  return Math.log2(extent / step);
}
const extentOf = accessor => {
  const min = accessor.getMin([]);
  return Math.max(...accessor.getMax([]).map((v, axis) => v - min[axis]));
};
// A whole number of bits from 10 to 16, or null.
const wholeBits = bits => Math.abs(bits - Math.round(bits)) < 0.02 && bits > 9.9 && bits < 16.1 ? Math.round(bits) : null;

async function geometry(bytes, stats) {
  const { json, bin } = parseGlb(bytes);
  // Only embedded images and Draco primitives can reference the rebuilt views.
  assert.ok(json.accessors.every(a => a.bufferView == null && !a.sparse));
  assert.ok(json.bufferViews.every(view => view.buffer === 0));
  assert.ok(json.images.every(image => image.bufferView != null));
  const views = json.bufferViews.map(view => {
    const start = view.byteOffset ?? 0;
    return bin.subarray(start, start + view.byteLength);
  });
  // The bits that each primitive needs, and the primitives that are finer.
  const source = await io.readBinary(bytes);
  const meshes = source.getRoot().listMeshes();
  const wanted = new Map();
  for (const [i, mesh] of json.meshes.entries()) {
    assert.equal(mesh.name, meshes[i].getName());
    if (RETAIN_GRID.has(mesh.name)) continue;
    for (const [j, prim] of meshes[i].listPrimitives().entries()) {
      const position = prim.getAttribute("POSITION");
      const extent = extentOf(position);
      if (!(extent > 0)) continue;
      // Inman paving has no degenerate triangles. It can use Edgebreaker
      // without quantizing positions or UVs. Only its normals need 16 bits.
      // Preserve its original stream too if the encoder drops a triangle.
      if (mesh.name === "Trail_Zone6 Inman weathered concrete") {
        const key = "0,0,16";
        if (!wanted.has(key)) wanted.set(key, []);
        wanted.get(key).push([i, j]);
        continue;
      }
      const now = gridBits(position.getArray(), 3, extent);
      let bits = targetBits(mesh.name, extent);
      let uvBits = 14;
      if (now < bits + 1) {
        // Not finer than the target. Encode again on the grid that the
        // stream has (the positions do not move) with the slowest, smallest
        // Draco setting. Without a clear grid, the stream stays verbatim.
        const uv = prim.getAttribute("TEXCOORD_0");
        bits = wholeBits(now);
        uvBits = uv && extentOf(uv) > 0 ? wholeBits(gridBits(uv.getArray(), 2, extentOf(uv))) : 12;
        if (bits == null || uvBits == null || uvBits < 12) continue;
      }
      const key = bits + "," + uvBits;
      if (!wanted.has(key)) wanted.set(key, []);
      wanted.get(key).push([i, j]);
    }
  }
  // Two primitives can use one accessor (same type and count, no data of its
  // own). A new count for one primitive must not change the other, so that
  // primitive gets its own copy of the accessor first.
  const users = new Map();
  for (const mesh of json.meshes) {
    for (const prim of mesh.primitives) {
      for (const index of [prim.indices, ...Object.values(prim.attributes)]) users.set(index, (users.get(index) ?? 0) + 1);
    }
  }
  const setCount = (owner, name, count) => {
    const index = owner[name];
    if (json.accessors[index].count === count) return;
    if (users.get(index) > 1) {
      users.set(index, users.get(index) - 1);
      owner[name] = json.accessors.push({ ...json.accessors[index] }) - 1;
      users.set(owner[name], 1);
    }
    json.accessors[owner[name]].count = count;
  };
  for (const [key, list] of wanted) {
    const [bits, uvBits, normalBits = 10] = key.split(",").map(Number);
    const doc = await io.readBinary(bytes);
    await doc.transform(draco({
      method: "edgebreaker", encodeSpeed: 0, decodeSpeed: 5,
      quantizePosition: bits, quantizeNormal: normalBits, quantizeTexcoord: uvBits, quantizeColor: 8,
    }));
    const packed = parseGlb(await io.writeBinary(doc));
    // Edgebreaker drops the triangles with no area on the grid (two corners
    // on one point). They draw no pixel. Retain a stream that would grow.
    for (const [i, j] of list) {
      const prim = json.meshes[i].primitives[j];
      assert.equal(json.meshes[i].name, packed.json.meshes[i].name);
      const next = packed.json.meshes[i].primitives[j];
      const dropped = (json.accessors[prim.indices].count - packed.json.accessors[next.indices].count) / 3;
      assert.ok(dropped >= 0);
      if (bits === 0 && dropped > 0) continue;
      const stream = prim.extensions.KHR_draco_mesh_compression;
      const encoded = next.extensions.KHR_draco_mesh_compression;
      const view = packed.json.bufferViews[encoded.bufferView];
      if (view.byteLength >= views[stream.bufferView].length) continue;
      stats.requantized += 1;
      stats.triangles += json.accessors[prim.indices].count / 3;
      stats.dropped += dropped;
      setCount(prim, "indices", packed.json.accessors[next.indices].count);
      stats.saved += views[stream.bufferView].length - view.byteLength;
      const start = view.byteOffset ?? 0;
      views[stream.bufferView] = packed.bin.subarray(start, start + view.byteLength);
      assert.deepEqual(Object.keys(encoded.attributes).sort(), Object.keys(prim.attributes).sort());
      stream.attributes = encoded.attributes;
      for (const [name, index] of Object.entries(prim.attributes)) {
        const accessor = packed.json.accessors[next.attributes[name]];
        assert.equal(accessor.componentType, json.accessors[index].componentType);
        setCount(prim.attributes, name, accessor.count);
      }
    }
  }
  return { json, views };
}

// The meshes that the game hides in each load, in all modes: the zone 4
// comparison trees and the pavement that the level ground replaces
// (src/render/eastside-zone4.js), and the furniture of the old zone 2 studies
// (src/render/eastside-zone-2.js). The ride packages do not carry them. The
// landmark exports keep them for art review.
const HIDDEN = [
  [/\/eastside-zone-2\/legacy-/, /^Landscape_(Tree|Lamp|Furniture)_/],
  [/\/(eastside-zone4|highland-steel|painted-park)\//, /^Landscape_Tree_/],
  [/\/painted-park-pbr\.glb$/, /sidewalk and ramps|street asphalt|unmarked service pavement/],
  [/\/highland-current\.glb$/, /roadway asphalt|sidewalk concrete/],
];

// Removes the hidden mesh nodes, then each mesh, material, texture and image
// that no remaining part uses. Returns the removed node names.
function strip(file, json) {
  const rules = HIDDEN.filter(([path]) => path.test(file)).map(([, name]) => name);
  const removed = [];
  if (!rules.length) return removed;
  assert.ok(!json.animations && !json.skins && !json.cameras);
  assert.ok(json.nodes.every(node => !node.children));
  assert.equal(json.scenes.length, 1);
  assert.deepEqual(json.scenes[0].nodes, json.nodes.map((_, i) => i));
  json.nodes = json.nodes.filter(node => {
    const hidden = node.mesh != null && rules.some(rule => rule.test(node.name));
    if (hidden) removed.push(node.name);
    return !hidden;
  });
  json.scenes[0].nodes = json.nodes.map((_, i) => i);
  // Keep the parts in use, in their order, and renumber the references.
  function compact(key, used) {
    const index = new Map();
    json[key] = json[key].filter((_, i) => used.has(i) && index.set(i, index.size));
    return index;
  }
  const meshIndex = compact("meshes", new Set(json.nodes.map(node => node.mesh)));
  for (const node of json.nodes) if (node.mesh != null) node.mesh = meshIndex.get(node.mesh);
  const prims = json.meshes.flatMap(mesh => mesh.primitives);
  const materialIndex = compact("materials", new Set(prims.map(prim => prim.material)));
  for (const prim of prims) if (prim.material != null) prim.material = materialIndex.get(prim.material);
  // A texture reference is an object with an index, at any depth of a material.
  const refs = [];
  (function walk(value) {
    if (!value || typeof value !== "object") return;
    if (Number.isInteger(value.index) && !Array.isArray(value)) refs.push(value);
    for (const child of Object.values(value)) walk(child);
  })(json.materials);
  const textureIndex = compact("textures", new Set(refs.map(ref => ref.index)));
  for (const ref of refs) ref.index = textureIndex.get(ref.index);
  const sourceOf = texture => texture.extensions?.EXT_texture_webp ?? texture;
  const imageIndex = compact("images", new Set(json.textures.map(texture => sourceOf(texture).source)));
  for (const texture of json.textures) sourceOf(texture).source = imageIndex.get(sourceOf(texture).source);
  return removed;
}

const textures = new Map();
const packages = [];
const report = {};
// The shared maps change with the packages. Remove the maps of the last run.
for (const name of readdirSync(output + "/shared")) if (name.endsWith(".webp")) rmSync(output + "/shared/" + name);
for (const file of paths) {
  const source = file.replace(output, "assets/landmarks");
  const bytes = readFileSync(source);
  const stats = { requantized: 0, saved: 0, triangles: 0, dropped: 0 };
  const { json, views } = await geometry(bytes, stats);
  stats.removed = strip(file, json);
  report[file] = stats;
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
  console.log(file, packed.length, JSON.stringify(report[file]));
}

for (const [folder, files] of provenance) {
  const preservesDepth = packages.some(({ file, json }) =>
    path.dirname(file) === folder && json.meshes.some(mesh => RETAIN_GRID.has(mesh.name)));
  const record = {
    date: preservesDepth ? "2026-12-27" : "2026-12-20",
    tool: "node scripts/assets/pack-eastside.mjs (glTF Transform 4.5.1, Draco 1.5.9, sharp 0.35.5)",
    prompt: "Compress the existing Eastside ride exports and share matching maps across location packages. Remove the meshes that the game hides in each load. Encode the geometry on a grid of 5 mm or less (plants: 14 bits), or on the grid of the export when that grid is coarser."
      + (preservesDepth ? " Keep the source Draco streams for the depth-sensitive meshes listed in RETAIN_GRID (#762)." : "")
      + (folder === "assets/eastside/eastside-zone-6" ? " Keep Inman paving positions and UVs unquantized on re-encode." : ""),
    credits: "Original artists, references and licenses in the input provenance files below.",
    files,
  };
  writeFileSync(folder + "/provenance.json", JSON.stringify(record, null, 2) + "\n");
}
