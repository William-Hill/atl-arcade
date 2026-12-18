// Summarize continuity manifests: node analyze.mjs <run dir> ...
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";

const mmss = t => `${String(Math.floor(t / 60)).padStart(2, "0")}:${(t % 60).toFixed(3).padStart(6, "0")}`;
const xz = p => `(${p[0].toFixed(2)}, ${p[2].toFixed(2)})`;
const out = {};
for (const dir of process.argv.slice(2)) {
  const manifest = readdirSync(dir).find(f => f.endsWith(".json") && !f.includes("frames"));
  if (!manifest) { console.log("## " + dir + ": no manifest"); continue; }
  const j = JSON.parse(readFileSync(dir + "/" + manifest));
  const folder = dir + "/" + manifest.replace(".json", "");
  console.log(`\n## ${manifest}  renderer=${j.meta.renderer}  bundle=${j.meta.bundle} player=${j.meta.player} firstFrame=${Math.round(j.meta.firstFrameMs)}ms errors=${j.errors.length} blocked=${j.blocked.length}`);
  console.log(`   chrome=${j.meta.chrome} quality=${j.meta.render.quality}/${j.meta.render.look}/${j.meta.render.post} crowd=${j.meta.crowd} peds=${j.meta.peds} cars=${j.meta.cars}+${j.meta.parked} skaters=${j.meta.skaters}`);
  const rows = [];
  for (const r of j.results) {
    const s = r.end.stats;
    const samples = existsSync(`${folder}/${r.name}.json`) ? JSON.parse(readFileSync(`${folder}/${r.name}.json`)) : [];
    const faults = [];
    let prev = null, run = null;
    const flush = () => { if (run) faults.push(`${run.label} ${mmss(run.t0)}-${mmss(run.t1)} m ${run.m0.toFixed(1)}-${run.m1.toFixed(1)} at ${xz(run.p)} x${run.n}`); run = null; };
    for (const a of samples) {
      const kinds = [];
      const p = a.screen;
      if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1) kinds.push("offscreen");
      if (prev) {
        for (const k of ["bonks", "slides", "falls", "respawns"]) if (a.stats[k] > prev.stats[k]) kinds.push(k);
        if (a.bumps > prev.bumps) kinds.push("crowd-bump");
      }
      if (a.nearest && a.nearest.gap < 0.55) kinds.push(`close-${a.nearest.group}${a.nearest.id}(${a.nearest.gap.toFixed(3)}m)`);
      const kind = kinds.map(k => k.replace(/\(.*/, "")).join("+");
      if (kind && run && run.kind === kind && a.frame - run.last <= 2) { run.t1 = a.t; run.m1 = a.m; run.n++; run.last = a.frame; }
      else { flush(); if (kind) run = { kind, label: kinds.join("+"), t0: a.t, t1: a.t, m0: a.m, m1: a.m, p: a.position, n: 1, last: a.frame }; }
      prev = a;
    }
    flush();
    const notReady = r.shots.flatMap(sh => sh.zones.flatMap((z, i) => z ? Object.entries(z).filter(([, v]) => v === "failed" || v === "error").map(([k, v]) => `${sh.file}:zone${i + 2}.${k}=${v}`) : []));
    rows.push({ ride: r.name, fps: r.fps, frames: r.total, simS: +(r.total / r.fps).toFixed(1), wallMin: +(r.wallMs / 60000).toFixed(1), metres: +r.travelled.toFixed(1),
      finishErr: +r.error.toFixed(3), bonks: s.bonks, slides: s.slides, falls: s.falls, respawns: s.respawns, bumps: r.end.bumps, offscreen: r.outside, close: r.close,
      maxDrift: +r.worst.drift.toFixed(2), shots: r.shots.length, MB: r.bytes ? +(r.bytes / 1e6).toFixed(3) : null, resp: r.responses });
    if (faults.length) console.log(`   [${r.name}] ` + faults.slice(0, 14).join("\n   [" + r.name + "] ") + (faults.length > 14 ? `\n   [${r.name}] ... ${faults.length - 14} more` : ""));
    if (notReady.length) console.log(`   [${r.name}] failed zones: ${[...new Set(notReady.map(x => x.split(":")[1]))].join(", ")}`);
    if (r.closest?.nearest) console.log(`   [${r.name}] closest ${r.closest.nearest.group}${r.closest.nearest.id} ${r.closest.nearest.gap.toFixed(3)} m at ${mmss(r.closest.t)} m ${r.closest.m.toFixed(1)} ${xz(r.closest.position)}`);
  }
  console.table(rows);
  out[manifest] = rows;
  if (process.env.BYTES && j.files) {
    const files = j.files.filter(f => f.bytes > 0);
    const group = {};
    let br = 0;
    for (const f of files) {
      const ext = f.path === "/" ? "html" : f.path.split(".").pop();
      const g = group[ext] ??= { n: 0, bytes: 0, brotli: 0 };
      g.n++; g.bytes += f.bytes;
      const local = "dist" + (f.path === "/" ? "/index.html" : decodeURIComponent(f.path));
      // Vercel compresses text, glb and wasm; images go as they are.
      const b = existsSync(local) && !/\.(jpg|png|webp|ktx2|woff2|mp3|ogg)$/.test(local)
        ? brotliCompressSync(readFileSync(local), { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length : f.bytes;
      g.brotli += b; br += b;
    }
    console.table(group);
    console.log("total CDP bytes", files.reduce((n, f) => n + f.bytes, 0), "responses", files.length, "| Brotli q9 estimate", br);
    console.table(files.toSorted((a, b) => b.bytes - a.bytes).slice(0, 12).map(f => ({ path: f.path.split("/").pop(), bytes: f.bytes, enc: f.encoding })));
  }
}
