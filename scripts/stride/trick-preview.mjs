// Fit only the review clips, then audit the actual sidecar keys in Blender.
// Keep the four player GLBs and the compact Draco geometry intact.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { outsideDirectory } from "../assets/preview-directory.js";
import { includeRocketPose, makePatch } from "./trick-keys.js";
import { readGlb, writeGlb } from "../skater-clips-splice.mjs";
import { decodeTransfer } from "../blender/decode-skin-transfer.mjs";

const hash = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const read = file => JSON.parse(readFileSync(file));
const root = realpathSync(process.cwd());
const stage = resolve(process.argv[2] || ".");
const target = join(realpathSync(dirname(stage)), basename(stage));
assert(outsideDirectory(root, target), "Provide a new directory outside this checkout");
mkdirSync(stage);
assert(outsideDirectory(root, realpathSync(stage)));
const output = join(stage, "trick-preview");
mkdirSync(output);
const provenance = {
  tool: "scripts/stride/trick-preview.mjs and trick-poses.py, Blender 5.2.4, Three.js, glTF Transform",
  prompt: "Fit hand targets, ankle limits, symmetric tuck, grind support and manual axle pitch on both current players. Preserve clip timing and skin.",
  credits: "Skate ATL procedural edits based on local 02d39587 trick, manual and tuck trials. No third-party motion or paid generation.",
  date: new Date().toISOString().slice(0, 10),
  scope: "Player preview only. No prior blind scores apply to these exports.",
  files: {},
};

// Attach only the rotations by joint name. Preserve every other channel,
// including translations, unanimated joints, and Nia's one-frame origin.
function reassemble(source, patch) {
  const { json, bin } = readGlb(source);
  const delta = readGlb(patch);
  const first = json.accessors.length;
  const view = json.bufferViews.length;
  for (const v of delta.json.bufferViews) json.bufferViews.push({ ...v, byteOffset: bin.length + v.byteOffset });
  for (const a of delta.json.accessors) json.accessors.push({ ...a, bufferView: view + a.bufferView });
  for (const clip of delta.json.animations) {
    const anim = json.animations.find(a => a.name === clip.name);
    for (const { sampler, target } of clip.channels) {
      const name = delta.json.nodes[target.node].name;
      const channel = anim.channels.find(c => json.nodes[c.target.node].name === name && c.target.path === "rotation");
      if (!channel) {
        // Compact clips omit shoulders at rest. A solved Tuck may need them.
        assert(name.endsWith("Shoulder"));
        const node = json.nodes.findIndex(n => n.name === name);
        assert(node >= 0);
        anim.channels.push({ target: { node, path: "rotation" }, sampler: anim.samplers.length });
        anim.samplers.push({ input: first + clip.samplers[sampler].input, output: first + clip.samplers[sampler].output });
        continue;
      }
      const { input, output } = clip.samplers[sampler];
      const old = json.accessors[anim.samplers[channel.sampler].input];
      for (const key of ["min", "max"]) assert(Math.abs(old[key][0] - json.accessors[first + input][key][0]) < 1e-6);
      channel.sampler = anim.samplers.push({ input: first + input, output: first + output }) - 1;
    }
  }
  json.buffers[0].byteLength = bin.length + delta.bin.length;
  return { json, bin: Buffer.concat([bin, delta.bin]) };
}

for (const who of ["nia", "marcus"]) for (const tier of ["desktop", "compact"]) {
  const id = who + "-" + tier;
  if (process.env.RIG && process.env.RIG !== id) continue;
  const dir = join(stage, id);
  mkdirSync(dir);
  const compact = tier === "compact";
  const base = compact ? who + "/skater-1024.glb" : "repair-preview/" + who + ".glb";
  const model = "assets/skaters/" + base;
  const source = compact ? model : join(dir, "base.glb");
  if (!compact) await decodeTransfer(model, source);
  const blender = (...args) => execFileSync(process.env.BLENDER || "blender", [
    "-b", "--factory-startup", "--python-exit-code", "1", "-t", "2",
    "-P", "scripts/stride/trick-poses.py", "--", who, tier, ...args,
  ], { stdio: "inherit" });
  const fit = process.argv[3] ? join(process.argv[3], id) : dir;
  if (fit === dir) blender(source, dir);
  assert.equal(read(join(fit, "fit.json")).sha256, hash(source));
  const patch = join(output, id + ".glb");
  const keys = read(join(fit, "keys.json"));
  const rocketSource = id === "marcus-compact" ? "assets/skaters/marcus/skater.glb" : null;
  if (rocketSource) includeRocketPose(keys, readGlb(rocketSource));
  writeGlb(patch, makePatch(keys));
  const combined = join(dir, "combined.glb");
  writeGlb(combined, reassemble(source, patch));
  blender(combined, dir, "--measure");
  const report = read(join(dir, "check.json"));
  assert.equal(report.sha256, hash(combined));
  for (const [clip, { before: r }] of Object.entries(report.clips)) {
    assert.equal(r.gate.status, "PASS", id + " " + clip);
    assert(r.strain.pass && (r.maxPalmErrorMm ?? 0) <= 10 && Math.min(...Object.values(r.groundMinMm)) >= 0,
      id + " " + clip + " strain, palm or floor failure");
  }
  provenance.files[id + ".glb"] = {
    ...(rocketSource ? { rocketSource, rocket_sha256: hash(rocketSource) } : {}),
    base, source_provenance: "../" + base.split("/")[0] + "/provenance.json",
    source_sha256: hash(model), sha256: hash(patch), clips: Object.keys(keys),
  };
}
assert(Object.keys(provenance.files).length, "Unknown RIG");
writeFileSync(join(output, "provenance.json"), JSON.stringify(provenance, null, 2) + "\n");
