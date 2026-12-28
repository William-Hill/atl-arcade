// The first-frame download table (#561). For each path, a new Chromium
// context with an empty cache opens the game and adds the encoded (on the
// wire) bytes of each request that started before the `atl:first-frame`
// mark. It also records when the load screen clears and when the player's
// skater model is in the scene.
//
// Usage:
//   node scripts/first-frame-bytes.mjs --base https://skate-atl.vercel.app [--paths all] [--out reports/first-frame/run.json] [--md out.md] [--budget docs/perf/budget.json]
//   node scripts/first-frame-bytes.mjs --preview   (serves dist/ with `vite preview` and Brotli; run `npm run build` first)
//   --extra "&npcseed=1" adds to the query of each path.
//
// --paths takes a comma list of path ids (FIRST_FRAME_PATHS in
// scripts/first-frame-lib.mjs) or "all". --budget makes the run fail when a
// path is over its cap. Bytes come from the Chrome DevTools protocol
// (Network.loadingFinished encodedDataLength). The start time of a request is
// the wall time of its Network.requestWillBeSent event, taken against
// performance.timeOrigin of the page, so it is on the clock of the mark.

import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";
import zlib, { brotliCompressSync } from "node:zlib";
import { chromium, devices } from "@playwright/test";
import { documentWindow, firstFrameRows, optionValue, overBudget, parseBudget, parseRepeat, pathUrl, pendingBeforeFirstFrame, renderFirstFrameTable, selectPaths, unknownBytesBeforeFirstFrame, workerEstimateTargets } from "./first-frame-lib.mjs";

const args = process.argv.slice(2);
// A value option with no value is an error (optionValue), so a last
// "--budget" cannot skip the cap check.
const arg = (name, fallback = null) => optionValue(args, name, fallback);
const usePreview = args.includes("--preview");
// An unknown path id or a bad --repeat stops the run before the browser
// starts, so --budget never passes with no measurement.
const paths = selectPaths(arg("paths", "all"));
const repeat = parseRepeat(arg("repeat", "1"));
const settleMs = Number(arg("settle", "4000"));
// The longest wait (ms) for a request that started before the first frame
// and did not end yet. Then the run is "not complete".
const pendingWaitMs = Number(arg("pending-wait", "30000"));
// The longest time (ms) for one worker script probe (request and body).
const PROBE_TIMEOUT_MS = 30000;
// Read the output and budget options now, so a bad option stops the run
// before the browser starts.
const out = arg("out");
const md = arg("md");
const budgetFile = arg("budget");
// A bad budget file (not an object, or no cap for a selected path) stops
// the run here.
const budget = budgetFile ? parseBudget(readFileSync(budgetFile, "utf8"), paths) : null;

let server = null;
let base = arg("base");
// With --preview, every file but the images and the audio goes out with
// Brotli, as on Vercel (it compresses the GLB and WASM files too). The
// encoded sizes are near the Vercel sizes, not equal to them.
const brotliAll = {
  name: "first-frame-brotli",
  configurePreviewServer(srv) {
    const cache = new Map();
    srv.middlewares.use((req, res, next) => {
      const path = (req.url ?? "").split("?")[0];
      if (!/\bbr\b/.test(req.headers["accept-encoding"] ?? "") || /\.(png|jpe?g|webp|avif|gif|mp3|ogg|m4a|woff2)$/.test(path)) return next();
      const root = resolve("dist");
      let file;
      try {
        file = resolve(root, `.${decodeURIComponent(path === "/" ? "/index.html" : path)}`);
        if (!file.startsWith(`${root}${sep}`) || !statSync(file).isFile()) return next();
      } catch {
        return next();
      }
      if (!cache.has(file)) cache.set(file, brotliCompressSync(readFileSync(file), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }));
      const type = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".glb": "model/gltf-binary" }[extname(file)] ?? "application/octet-stream";
      res.setHeader("Content-Type", type);
      res.setHeader("Content-Encoding", "br");
      res.end(cache.get(file));
    });
  },
};
if (usePreview) {
  const { preview } = await import("vite");
  server = await preview({ plugins: [brotliAll], preview: { port: Number(arg("port", "4189")), strictPort: false }, logLevel: "silent" });
  base = server.resolvedUrls.local[0];
}
if (!base) throw new Error("Give --base <url> or --preview");
base = base.replace(/\/$/, "");

const gpu = args.includes("--gpu");
const launchArgs = ["--no-sandbox", "--disable-dev-shm-usage", gpu ? "--ignore-gpu-blocklist" : "--enable-unsafe-swiftshader"];
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: launchArgs });

async function measure(path) {
  const { defaultBrowserType, ...phone } = devices["Pixel 7"]; // eslint-disable-line no-unused-vars
  const ctx = await browser.newContext(path.phone ? phone : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const { frameTree } = await cdp.send("Page.getFrameTree");
  const mainFrameId = frameTree.frame.id;
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  // Each request keeps the wall-clock time (ms) of its first send, so a
  // request that ends late (or never shows in Resource Timing, as a worker
  // request) still has its own start time. A redirect keeps the first time.
  // `docs` keeps the wall time of each main-frame document request, so the
  // bytes come from one document only (the page can reload itself, as with
  // the look step-down of the frame governor).
  const reqs = new Map();
  const docs = [];
  cdp.on("Network.requestWillBeSent", (e) => {
    if (reqs.has(e.requestId)) return;
    reqs.set(e.requestId, { url: e.request.url, wallMs: e.wallTime * 1000, encoding: "" });
    if (e.type === "Document" && e.frameId === mainFrameId) docs.push(e.wallTime * 1000);
  });
  cdp.on("Network.responseReceived", (e) => {
    const r = reqs.get(e.requestId);
    if (!r) return;
    r.url = e.response.url;
    r.responded = true;
    r.encoding = e.response.headers["content-encoding"] ?? e.response.headers["Content-Encoding"] ?? "";
  });
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.bytes = e.encodedDataLength;
  });
  cdp.on("Network.loadingFailed", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.failed = true;
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  // The script URL of each dedicated worker of the page.
  const workerUrls = new Set();
  page.on("worker", (w) => workerUrls.add(w.url()));
  await page.addInitScript(() => {
    // The time when the load screen leaves the page or hides.
    window.__loaderGone = null;
    const check = () => {
      const el = document.getElementById("loader");
      // loader.hide() sets data-hidden="1" (src/ui/loader.js).
      if (window.__loaderGone == null && document.readyState !== "loading" && (!el || el.dataset.hidden === "1")) {
        window.__loaderGone = performance.now();
      }
      if (window.__loaderGone == null) requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
  const url = `${base}/${pathUrl(path)}${arg("extra", "")}`;
  await page.goto(url, { waitUntil: "commit" });
  await page.waitForFunction(() => performance.getEntriesByName("atl:first-frame").length > 0, null, { timeout: 180000, polling: 50 });
  // The clock of the mark, read at once from the page that made it.
  const mark = await page.evaluate(() => ({ timeOrigin: performance.timeOrigin, ff: performance.getEntriesByName("atl:first-frame")[0].startTime }));
  // The skater model in the scene (or a load error), on the same page.
  let skater = { skaterMs: null, loaderGone: null, skaterError: null, samePage: false };
  try {
    await page.waitForFunction(() => window.__atl?.skaterModel && (window.__atl.skaterModel.loaded || window.__atl.skaterModel.error), null, { timeout: 180000, polling: 50 });
    skater = await page.evaluate(() => ({ timeOrigin: performance.timeOrigin, skaterMs: Math.round(performance.now()), loaderGone: window.__loaderGone, skaterError: window.__atl.skaterModel.error }));
    skater.samePage = skater.timeOrigin === mark.timeOrigin;
  } catch (err) {
    skater.skaterError = `no skater: ${err.message.split("\n")[0]}`;
  }
  // A reload between the mark and the skater gives times on another clock: drop them.
  if (!skater.samePage) Object.assign(skater, { skaterMs: null, loaderGone: null, skaterError: skater.skaterError ?? "the page reloaded" });
  // Let the requests that started before the first frame finish, and wait
  // (bounded) for any of them that is still open.
  await page.waitForTimeout(settleMs);
  // The load screen can hide after the skater loads: read its time again,
  // from the same page only.
  if (skater.samePage && skater.loaderGone == null) {
    const late = await page.evaluate(() => ({ timeOrigin: performance.timeOrigin, loaderGone: window.__loaderGone })).catch(() => null);
    if (late?.timeOrigin === mark.timeOrigin) skater.loaderGone = late.loaderGone;
  }
  const win = () => documentWindow(docs, mark.timeOrigin);
  const timed = () => {
    const w = win();
    // data: and blob: URLs use no network.
    return [...reqs.values()].filter((r) => !/^(data|blob):/.test(r.url) && r.wallMs >= w.start - 1 && r.wallMs < w.end).map((r) => ({ ...r, startMs: r.wallMs - mark.timeOrigin }));
  };
  for (let waited = 0; waited < pendingWaitMs && pendingBeforeFirstFrame(timed(), mark.ff).length; waited += 250) await new Promise((r) => setTimeout(r, 250));
  // A worker script request starts on the page, but its end shows only on
  // the worker target, so the page session has no bytes for it. Load each
  // such URL again in a new page of the same context (no cache) and take the
  // encoded size from its Resource Timing entry. These rows are estimates.
  // Only worker script URLs get an estimate; any other open request stays
  // open, and the run is "not complete".
  const open = workerEstimateTargets(pendingBeforeFirstFrame(timed(), mark.ff), workerUrls);
  if (open.length) {
    const probe = await ctx.newPage();
    await probe.goto(`${base}/brand/loader-art.svg`).catch(() => {});
    for (const r of open) {
      // The abort deadline covers the request and the body. On a timeout
      // the size stays unknown, and the run is "not complete".
      const size = await probe
        .evaluate(
          async ({ u, ms }) => {
            const signal = AbortSignal.timeout(ms);
            await (await fetch(u, { cache: "no-store", signal })).arrayBuffer();
            const e = performance.getEntriesByName(u).pop();
            return e && e.transferSize > 0 ? e.transferSize : null;
          },
          { u: r.url, ms: PROBE_TIMEOUT_MS }
        )
        .catch(() => null);
      const req = [...reqs.values()].find((q) => q.url === r.url && q.wallMs === r.wallMs);
      if (size != null && req) Object.assign(req, { bytes: size, estimated: true });
    }
  }
  await ctx.close();
  const requests = timed();
  // Open requests, and requests that failed after a response (bytes lost).
  const incomplete = unknownBytesBeforeFirstFrame(requests, mark.ff).map((r) => r.url);
  const files = requests.filter((r) => r.bytes != null);
  const encodings = Object.fromEntries(files.filter((r) => /\.(glb|wasm|js)$/.test(r.url.split("?")[0])).map((r) => [r.url.split("/").pop(), r.encoding]));
  const rows = firstFrameRows(files, mark.ff);
  const timing = { ff: mark.ff, loaderGone: skater.loaderGone, skaterError: skater.skaterError };
  const skaterMs = skater.skaterMs;
  const documents = win().documents;
  return { id: path.id, url, firstFrameMs: Math.round(timing.ff), loaderGoneMs: timing.loaderGone == null ? null : Math.round(timing.loaderGone), skaterMs, skaterError: timing.skaterError, documents, incomplete, rows, encodings, errors };
}

const runs = [];
for (const path of paths) {
  for (let n = 0; n < repeat; n += 1) {
    const run = await measure(path);
    runs.push(run);
    const before = run.rows.filter((r) => r.before);
    const total = before.reduce((s, r) => s + r.bytes, 0);
    console.log(`${run.id}: ${(total / 1048576).toFixed(2)} MiB before the first frame (${before.length} requests), first frame ${run.firstFrameMs} ms, load screen clear ${run.loaderGoneMs} ms, skater in ${run.skaterMs} ms${run.skaterError ? ` (error ${run.skaterError})` : ""}${run.documents > 1 ? ` (${run.documents} documents; bytes from the first-frame page only)` : ""}${run.incomplete.length ? ` (NOT COMPLETE: ${run.incomplete.length} open requests)` : ""}`);
    for (const u of run.incomplete) console.log(`    open: ${u}`);
    for (const r of before.filter((r) => r.bytes >= 100 * 1024).sort((a, b) => b.bytes - a.bytes)) console.log(`    ${String(r.bytes).padStart(9)}  ${r.file}`);
  }
}
await browser.close();
if (server) await new Promise((r) => server.httpServer.close(r));

const report = { date: new Date().toISOString(), base, runs };
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));
}
if (md) {
  mkdirSync(dirname(md), { recursive: true });
  writeFileSync(md, renderFirstFrameTable(report));
}
if (budget) {
  const fails = overBudget(runs, budget);
  if (fails.length) {
    console.error(`Over the first-frame cap:\n  ${fails.join("\n  ")}`);
    process.exit(1);
  }
  console.log("Every path is under its first-frame cap.");
}
