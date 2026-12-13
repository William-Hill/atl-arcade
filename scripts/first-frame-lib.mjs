// Pure helpers for scripts/first-frame-bytes.mjs (#561): the measured paths,
// the per-request rows, the cap check, and the Markdown table. Tested in
// scripts/first-frame-lib.test.js.

// The paths of #561. `tier` names the block of docs/perf/budget.json that
// holds the firstDownloadMB cap. `phone` opens the page as a Pixel 7.
export const FIRST_FRAME_PATHS = [
  { id: "high-nia-free", tier: "high/pbr", query: "quality=high&skater=nia&run=free" },
  { id: "high-nia-intro", tier: "high/pbr", query: "quality=high&skater=nia&intro=1" },
  { id: "high-marcus-free", tier: "high/pbr", query: "quality=high&skater=marcus&run=free" },
  { id: "high-marcus-intro", tier: "high/pbr", query: "quality=high&skater=marcus&intro=1" },
  { id: "low-nia-free", tier: "low/pbr", query: "quality=low&skater=nia&run=free" },
  { id: "low-marcus-free", tier: "low/pbr", query: "quality=low&skater=marcus&run=free" },
  { id: "phone-nia-free", tier: "phone/pbr", query: "quality=phone&skater=nia&run=free", phone: true },
  { id: "phone-marcus-free", tier: "phone/pbr", query: "quality=phone&skater=marcus&run=free", phone: true },
];

// Pure: the page URL (without the origin) of a path.
export function pathUrl(path) {
  return `?level=beltline-eastside&look=pbr&mute=1&${path.query}`;
}

// Pure: the file name of a URL without the Vite build hash, so two builds
// give the same row names ("assets/skater-AbC123.glb" -> "skater.glb").
export function fileName(url) {
  const path = String(url).split(/[?#]/)[0];
  const name = path.slice(path.lastIndexOf("/") + 1) || "/";
  return name.replace(/-[A-Za-z0-9_-]{8}(\.[a-z0-9]+)$/, "$1");
}

// Pure: one row for each finished request. `started` holds [url, startMs]
// pairs from the Resource Timing entries. A request with no entry (the page
// itself) starts at 0. `before` is true when the request started before the
// first frame. Two requests of one URL each keep their own start time.
export function firstFrameRows(files, started, firstFrameMs, navUrl = null) {
  const starts = new Map();
  for (const [url, ms] of started) {
    if (!starts.has(url)) starts.set(url, []);
    starts.get(url).push(ms);
  }
  return files.map((f) => {
    const list = starts.get(f.url);
    const startMs = list?.length ? list.shift() : f.url === navUrl || !list ? 0 : null;
    return { file: fileName(f.url), url: f.url, bytes: f.bytes, startMs: startMs == null ? null : Math.round(startMs), before: startMs != null && firstFrameMs != null && startMs < firstFrameMs };
  });
}

// Pure: the MiB of the requests that started before the first frame.
export function firstFrameMiB(rows) {
  const bytes = rows.filter((r) => r.before).reduce((s, r) => s + r.bytes, 0);
  return Math.round((bytes / 1048576) * 100) / 100;
}

// Pure: the paths over their firstDownloadMB cap (docs/perf/budget.json).
// `runs` are { id, rows }; the tier of a run comes from FIRST_FRAME_PATHS.
export function overBudget(runs, budget, paths = FIRST_FRAME_PATHS) {
  const fails = [];
  for (const run of runs) {
    const path = paths.find((p) => p.id === run.id);
    const cap = path ? budget.tiers?.[path.tier]?.firstDownloadMB : undefined;
    if (cap == null) continue;
    const mib = firstFrameMiB(run.rows);
    if (mib > cap) fails.push(`${run.id} ${mib} MiB > ${cap} MiB`);
  }
  return fails;
}

// Pure: the Markdown tables of a report: one summary row per run, then the
// requests of 50 kB or more that started before the first frame.
export function renderFirstFrameTable(report) {
  const lines = [`Measured ${report.date} on ${report.base}.`, "", "| Path | Before the first frame (MiB) | Requests | First frame (ms) | Load screen clear (ms) | Skater in scene (ms) |", "|---|---:|---:|---:|---:|---:|"];
  for (const run of report.runs) {
    const before = run.rows.filter((r) => r.before);
    lines.push(`| ${run.id} | ${firstFrameMiB(run.rows)} | ${before.length} | ${run.firstFrameMs} | ${run.loaderGoneMs ?? "-"} | ${run.skaterMs ?? "-"} |`);
  }
  for (const run of report.runs) {
    lines.push("", `${run.id}: requests of 50 kB or more that started before the first frame (encoded bytes).`, "", "| File | Bytes | Start (ms) |", "|---|---:|---:|");
    for (const r of run.rows.filter((r) => r.before && r.bytes >= 50 * 1024).sort((a, b) => b.bytes - a.bytes)) lines.push(`| ${r.file} | ${r.bytes} | ${r.startMs} |`);
  }
  return `${lines.join("\n")}\n`;
}
