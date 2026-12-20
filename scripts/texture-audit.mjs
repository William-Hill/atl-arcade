// The texture and material audit of the Eastside packages (#491).
// It reads each GLB that the zone views load (assets/eastside, the output of
// scripts/assets/pack-eastside.mjs, #620) and writes the tables: each
// texture with its uses, its bytes and its draws, and each package with its
// materials. src/perf/texture-audit.js has the pure part.
//
// Usage:
//   node scripts/texture-audit.mjs                 (writes reports/texture-audit-491/)
//   node scripts/texture-audit.mjs --out <folder>
//   node scripts/texture-audit.mjs --check         (fails if the tables in the folder are old)
import { hash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve, posix } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { auditTextures, verdict } from "../src/perf/texture-audit.js";

const ROOT = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const out = resolve(ROOT, arg("out", "reports/texture-audit-491"));
const SOURCE = "assets/eastside";

// The packages are the GLB files that the zone views name, as in
// pack-eastside.mjs.
const views = readdirSync(resolve(ROOT, "src/render")).filter((name) => /^(eastside-zone-?\d|zone7-view)\.js$/.test(name));
const files = [...new Set(views.flatMap((file) => {
  const code = readFileSync(resolve(ROOT, "src/render", file), "utf8");
  return [...code.matchAll(/"\.\.\/\.\.\/(assets\/eastside\/[^"]+\.glb)"/g)].map((m) => m[1]);
}))].sort();

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
});

const packages = [];
for (const file of files) {
  const path = resolve(ROOT, file);
  const doc = await io.read(path);
  const root = doc.getRoot();
  const textures = root.listTextures();
  const materials = root.listMaterials();
  const index = (t) => (t ? textures.indexOf(t) : null);
  const draws = [];
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const uv = prim.getAttribute("TEXCOORD_0");
      const count = prim.getIndices()?.getCount() ?? prim.getAttribute("POSITION").getCount();
      const material = prim.getMaterial();
      draws.push({
        mesh: mesh.getName(),
        material: material ? materials.indexOf(material) : null,
        triangles: count / 3,
        uv: uv ? [...uv.getMin([]), ...uv.getMax([])] : null,
      });
    }
  }
  packages.push({
    file: posix.relative(SOURCE, file),
    bytes: statSync(path).size,
    textures: textures.map((t) => {
      const image = t.getImage();
      const [width, height] = t.getSize();
      return { id: hash("sha256", image).slice(0, 24), name: t.getName(), bytes: image.length, width, height, shared: /(^|\/)shared\//.test(t.getURI()) };
    }),
    materials: materials.map((m) => ({
      name: m.getName(),
      maps: {
        base: index(m.getBaseColorTexture()),
        normal: index(m.getNormalTexture()),
        orm: index(m.getMetallicRoughnessTexture()),
        occlusion: index(m.getOcclusionTexture()),
        emissive: index(m.getEmissiveTexture()),
      },
      alphaMode: m.getAlphaMode(),
      doubleSided: m.getDoubleSided(),
    })),
    draws,
  });
}

const audit = auditTextures(packages);
// #476 is open and has no device trace (read on 2026-12-19).
const decision = verdict(audit.totals, { measured: false });
const { totals: t } = audit;
const n = (v) => v.toLocaleString("en-US");
const kb = (v) => (v / 1024).toFixed(1);
const mb = (v) => (v / 1024 / 1024).toFixed(2);

const md = [];
md.push("# Texture audit of the Eastside packages (#491)", "");
md.push("`node scripts/texture-audit.mjs` makes this file from the GLB files in `assets/eastside`. Do not edit it.", "");
md.push("## Totals", "");
md.push("| Item | Value |", "|---|---:|");
md.push(`| Packages | ${t.packages} (${mb(t.packageBytes)} MB of GLB) |`);
md.push(`| Draws (one for each primitive) | ${n(t.draws)} |`);
md.push(`| Triangles | ${n(t.triangles)} |`);
md.push(`| Materials in use | ${n(t.materials)} |`);
md.push(`| Draws of sign letters (meshes named in capital letters) | ${n(t.letteringDraws)}, on ${n(t.letteringMaterials)} materials, ${n(t.letteringWithMap)} with a map |`);
md.push(`| Flat materials (a color, no map) | ${n(t.flatMaterials)}, on ${n(t.flatDraws)} draws |`);
md.push(`| Materials with a map | ${n(t.texturedMaterials)}, on ${n(t.texturedDraws)} draws |`);
md.push(`| Materials with a map that repeats (UV outside 0..1) | ${n(t.tilingMaterials)} |`);
md.push(`| Materials with a map that does not repeat | ${n(t.packableMaterials)}, on ${n(t.packableDraws)} draws |`);
md.push(`| Texture uses in the packages | ${n(t.textureCopies)} |`);
md.push(`| Different images | ${n(t.textures)} (${kb(t.textureBytes)} KB of WebP) |`);
md.push(`| Shared maps of #620 | ${n(t.sharedTextures)} (${kb(t.sharedBytes)} KB), ${n(t.sharedCopies)} uses |`);
md.push(`| Images after the shared maps are subtracted | ${n(t.restTextures)} (${kb(t.restBytes)} KB) |`);
md.push(`| ... in more than one package | ${n(t.restRepeated)} |`);
md.push(`| ... more than one time in one package | ${n(t.duplicateImages)} extra copies |`);
md.push(`| ... that repeat on the mesh | ${n(t.restTiling)} |`);
md.push(`| ... that do not repeat (an atlas can hold them) | ${n(t.restPackable)} (${kb(t.restPackableBytes)} KB) |`);
md.push(`| ... with no draw | ${n(t.restUnused)} |`);
md.push(`| GPU memory if all packages are loaded (RGBA8 with mips) | ${mb(t.gpuBytes)} MB |`);
md.push(`| ... of which second and later GPU copies of shared maps | ${mb(t.sharedGpuCopyBytes)} MB |`);
md.push(`| Draws that a merge of meshes with one material can remove | ${n(t.sameMaterialSaves)} |`);
md.push(`| Most draws that an atlas of the maps that do not repeat can remove | ${n(t.packableSaves)} |`);
md.push(`| Most draws that a merge of the flat materials can remove | ${n(t.flatMergeSaves)} |`);
md.push("", `Verdict of the script: ${decision.pack ? "pack one family" : `do not pack (${decision.reasons.join(", ")})`}.`, "");

md.push("## Packages", "");
md.push("| Package | KB | Draws | Flat materials / draws | Map materials / draws | Maps that repeat | Textures (shared) | Embedded KB | GPU MB | Atlas saves at most | Flat merge saves at most |");
md.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
for (const p of audit.packages) {
  md.push(`| \`${p.file}\` | ${kb(p.bytes)} | ${p.draws} | ${p.flatMaterials} / ${p.flatDraws} | ${p.texturedMaterials} / ${p.texturedDraws} | ${p.tilingMaterials} | ${p.textures} (${p.sharedTextures}) | ${kb(p.embeddedBytes)} | ${mb(p.gpuBytes)} | ${p.packableSaves} | ${p.flatMergeSaves} |`);
}

md.push("", "## Textures", "");
md.push("One line for each different image, largest first. \"Uses\" is the number of packages that hold or name the image.", "");
md.push("| Image | Name | Size | KB | Roles | Shared (#620) | Uses | Materials | Draws | Repeats | Packages |");
md.push("|---|---|---|---:|---|---|---:|---:|---:|---|---|");
for (const x of audit.textures) {
  md.push(`| \`${x.id.slice(0, 10)}\` | ${x.names.join(", ")} | ${x.width}x${x.height} | ${kb(x.bytes)} | ${x.roles.join(", ") || "none"} | ${x.shared ? "yes" : "no"} | ${x.copies} | ${x.materials} | ${x.draws} | ${x.tiles ? "yes" : "no"} | ${x.packages.map((f) => `\`${f.replace(/\.glb$/, "")}\``).join(", ")} |`);
}

md.push("", "## Surfaces with more than one bake", "");
md.push("One material name, one role and one size, but other bytes. #620 shares only equal bytes.", "");
md.push("| Material | Role | Size | Variants | Not shared | KB (all variants) | Packages |", "|---|---|---|---:|---:|---:|---:|");
for (const r of audit.rebakes) md.push(`| ${r.name} | ${r.role} | ${r.size} | ${r.variants} | ${r.notShared} | ${kb(r.bytes)} | ${r.packages} |`);
md.push("");

const json = `${JSON.stringify({ source: SOURCE, decision, ...audit }, null, 1)}\n`;
const text = `${md.join("\n")}`;
if (args.includes("--check")) {
  const same = readFileSync(resolve(out, "audit.json"), "utf8") === json && readFileSync(resolve(out, "audit.md"), "utf8") === text;
  console.log(same ? "the tables are current" : "the tables are old: run node scripts/texture-audit.mjs");
  process.exit(same ? 0 : 1);
}
mkdirSync(out, { recursive: true });
writeFileSync(resolve(out, "audit.json"), json);
writeFileSync(resolve(out, "audit.md"), text);
console.log(md.slice(4, 31).join("\n"));
