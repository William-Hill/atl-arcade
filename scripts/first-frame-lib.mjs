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

// Pure: one row for each finished request. `files` are { url, bytes,
// startMs }, with startMs in ms from the page time origin (the clock of the
// atl:first-frame mark). `before` is true when the request started before
// the first frame. A request with no start time counts as before (the safe
// side); with no first frame, nothing counts as before.
export function firstFrameRows(files, firstFrameMs) {
  return files.map((f) => {
    const startMs = Number.isFinite(f.startMs) ? f.startMs : null;
    const before = firstFrameMs != null && (startMs == null || startMs < firstFrameMs);
    const row = { file: fileName(f.url), url: f.url, bytes: f.bytes, startMs: startMs == null ? null : Math.round(startMs), before };
    // The size of a worker script comes from a second load (scripts/first-frame-bytes.mjs).
    if (f.estimated) row.estimated = true;
    return row;
  });
}

// Pure: the bytes of the requests that started before the first frame.
export function firstFrameBytes(rows) {
  return rows.filter((r) => r.before).reduce((sum, r) => sum + r.bytes, 0);
}

// Pure: the same in MiB, rounded to 0.01 for display only.
export function firstFrameMiB(rows) {
  return Math.round((firstFrameBytes(rows) / 1048576) * 100) / 100;
}

// Pure: the paths for a --paths value (a comma list of ids, or "all"). An
// unknown id is an error, so a typo cannot give a run with no measurement.
export function selectPaths(value, paths = FIRST_FRAME_PATHS) {
  const ids = String(value ?? "all").split(",").map((id) => id.trim()).filter(Boolean);
  // Check every id first, so "all" with a typo is also an error.
  const unknown = ids.filter((id) => id !== "all" && !paths.some((p) => p.id === id));
  if (unknown.length) throw new Error(`Unknown path id: ${unknown.join(", ")} (known: ${paths.map((p) => p.id).join(", ")})`);
  if (ids.length === 0 || ids.includes("all")) return paths;
  return paths.filter((p) => ids.includes(p.id));
}

// Pure: the --repeat value, a positive integer.
export function parseRepeat(value) {
  const n = Number(value ?? 1);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--repeat must be a positive integer, not ${value}`);
  return n;
}

// Pure: the wall-time window [start, end) of the measured document. `docs`
// are the wall times (ms) of the main-frame document requests. The measured
// document is the one that starts nearest to `timeOrigin` (the page that gave
// the first-frame mark); the window ends where the next document starts. A
// request outside the window belongs to another document (a reload).
export function documentWindow(docs, timeOrigin) {
  const sorted = [...docs].sort((x, y) => x - y);
  if (sorted.length === 0) return { start: -Infinity, end: Infinity, documents: 0 };
  let i = 0;
  for (let k = 1; k < sorted.length; k += 1) if (Math.abs(sorted[k] - timeOrigin) < Math.abs(sorted[i] - timeOrigin)) i = k;
  return { start: sorted[i], end: sorted[i + 1] ?? Infinity, documents: sorted.length };
}

// Pure: the requests that started before the first frame and did not end
// (no bytes and no failure). A run with one of these is not complete.
export function pendingBeforeFirstFrame(requests, firstFrameMs) {
  return requests.filter((r) => r.bytes == null && !r.failed && Number.isFinite(r.startMs) && r.startMs < firstFrameMs);
}

// Pure: the requests before the first frame with an unknown byte count: the
// open ones, and the ones that failed after a response. A failure before a
// response sends no body, so it adds no body bytes. A failure after a
// response can lose bytes that were received, so the run is not complete.
export function unknownBytesBeforeFirstFrame(requests, firstFrameMs) {
  const failedAfterResponse = requests.filter((r) => r.bytes == null && r.failed && r.responded && Number.isFinite(r.startMs) && r.startMs < firstFrameMs);
  return [...pendingBeforeFirstFrame(requests, firstFrameMs), ...failedAfterResponse];
}

// Pure: the value of a command-line option. The fallback applies only when
// the option is absent. An option with no value after it is an error, so a
// last "--budget" cannot skip the cap check.
export function optionValue(args, name, fallback = null) {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = args[i + 1];
  if (value == null || value.startsWith("--")) throw new Error(`--${name} needs a value`);
  return value;
}

// Pure: the budget from the text of a --budget file. The value must be an
// object with a "tiers" object, and each selected path needs a finite,
// positive firstDownloadMB cap. Any other value (null, false, 0, an array)
// is an error, so a bad file cannot skip the cap check.
export function parseBudget(text, paths = FIRST_FRAME_PATHS) {
  const budget = JSON.parse(text);
  const isObject = (v) => v != null && typeof v === "object" && !Array.isArray(v);
  if (!isObject(budget) || !isObject(budget.tiers)) throw new Error("The budget file must be an object with a \"tiers\" object");
  const missing = paths.filter((p) => {
    const cap = budget.tiers[p.tier]?.firstDownloadMB;
    return !(Number.isFinite(cap) && cap > 0);
  });
  if (missing.length) throw new Error(`No firstDownloadMB cap in the budget file for: ${missing.map((p) => `${p.id} (${p.tier})`).join(", ")}`);
  return budget;
}

// Pure: the open requests that can get an estimated size. Only the script
// of a dedicated worker can: its request ends on the worker target, so the
// page session never gets its bytes. Every other open request stays open,
// and its run stays "not complete".
export function workerEstimateTargets(open, workerUrls) {
  const urls = new Set(workerUrls);
  return open.filter((r) => urls.has(r.url));
}

// Pure: the paths over their firstDownloadMB cap (docs/perf/budget.json).
// `runs` are { id, rows, incomplete }; the tier of a run comes from
// FIRST_FRAME_PATHS. The check uses the raw bytes: a total equal to the cap
// passes, one byte more fails. A run with no finite, positive cap, or with
// requests before the first frame that did not end, also fails.
export function overBudget(runs, budget, paths = FIRST_FRAME_PATHS) {
  const fails = [];
  for (const run of runs) {
    const path = paths.find((p) => p.id === run.id);
    const cap = path ? budget.tiers?.[path.tier]?.firstDownloadMB : undefined;
    if (!(Number.isFinite(cap) && cap > 0)) {
      fails.push(`${run.id} has no firstDownloadMB cap${path ? ` for ${path.tier}` : ""}`);
      continue;
    }
    if (run.incomplete?.length) {
      fails.push(`${run.id} is not complete: ${run.incomplete.length} request(s) before the first frame did not end`);
      continue;
    }
    if (firstFrameBytes(run.rows) > cap * 1048576) fails.push(`${run.id} ${firstFrameMiB(run.rows)} MiB > ${cap} MiB`);
  }
  return fails;
}

// Pure: the Markdown tables of a report: one summary row per run, then the
// requests of 50 kB or more that started before the first frame.
export function renderFirstFrameTable(report) {
  const lines = [`Measured ${report.date} on ${report.base}.`, "", "| Path | Before the first frame (MiB) | Requests | First frame (ms) | Load screen clear (ms) | Skater in scene (ms) |", "|---|---:|---:|---:|---:|---:|"];
  for (const run of report.runs) {
    const before = run.rows.filter((r) => r.before);
    // A skater load error is not a load time.
    const skater = run.skaterError ? "failed" : (run.skaterMs ?? "-");
    const total = run.incomplete?.length ? `${firstFrameMiB(run.rows)} (not complete)` : firstFrameMiB(run.rows);
    lines.push(`| ${run.id} | ${total} | ${before.length} | ${run.firstFrameMs} | ${run.loaderGoneMs ?? "-"} | ${skater} |`);
  }
  for (const run of report.runs) {
    lines.push("", `${run.id}: requests of 50 kB or more that started before the first frame (encoded bytes).`, "", "| File | Bytes | Start (ms) |", "|---|---:|---:|");
    for (const r of run.rows.filter((r) => r.before && r.bytes >= 50 * 1024).sort((a, b) => b.bytes - a.bytes)) lines.push(`| ${r.file}${r.estimated ? " (estimate)" : ""} | ${r.bytes} | ${r.startMs} |`);
  }
  return `${lines.join("\n")}\n`;
}
