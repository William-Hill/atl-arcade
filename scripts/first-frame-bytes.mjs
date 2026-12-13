// The first-frame download table (#561). For each path, a new Chromium
// context with an empty cache opens the game and adds the encoded (on the
// wire) bytes of each request that started before the `atl:first-frame`
// mark. It also records when the load screen clears and when the player's
// skater model is in the scene.
//
// Usage:
//   node scripts/first-frame-bytes.mjs --base https://skate-atl.vercel.app [--paths all] [--out reports/first-frame/run.json] [--md out.md] [--budget docs/perf/budget.json]
//   node scripts/first-frame-bytes.mjs --preview   (serves dist/ with `vite preview`; run `npm run build` first)
//
// --paths takes a comma list of path ids (FIRST_FRAME_PATHS in
// scripts/first-frame-lib.mjs) or "all". --budget makes the run fail when a
// path is over its cap. Bytes come from the Chrome DevTools protocol
// (Network.loadingFinished encodedDataLength); start times come from the
// Resource Timing entries of the page, on the same clock as the mark.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium, devices } from "@playwright/test";
import { FIRST_FRAME_PATHS, firstFrameRows, overBudget, pathUrl, renderFirstFrameTable } from "./first-frame-lib.mjs";

const args = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const usePreview = args.includes("--preview");
const ids = (arg("paths", "all") ?? "all").split(",");
const paths = ids.includes("all") ? FIRST_FRAME_PATHS : FIRST_FRAME_PATHS.filter((p) => ids.includes(p.id));
const repeat = Number(arg("repeat", "1"));
const settleMs = Number(arg("settle", "4000"));

let server = null;
let base = arg("base");
if (usePreview) {
  const { preview } = await import("vite");
  server = await preview({ preview: { port: Number(arg("port", "4189")), strictPort: false }, logLevel: "silent" });
  base = server.resolvedUrls.local[0];
}
if (!base) throw new Error("Give --base <url> or --preview");
base = base.replace(/\/$/, "");

const gpu = args.includes("--gpu");
const launchArgs = ["--no-sandbox", "--disable-dev-shm-usage", gpu ? "--ignore-gpu-blocklist" : "--enable-unsafe-swiftshader"];
const browser = await chromium.launch({ args: launchArgs });

async function measure(path) {
  const { defaultBrowserType, ...phone } = devices["Pixel 7"]; // eslint-disable-line no-unused-vars
  const ctx = await browser.newContext(path.phone ? phone : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const reqs = new Map();
  cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, { url: e.response.url, encoding: e.response.headers["content-encoding"] ?? e.response.headers["Content-Encoding"] ?? "" }));
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.bytes = e.encodedDataLength;
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(4000);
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
  const url = `${base}/${pathUrl(path)}`;
  await page.goto(url, { waitUntil: "commit" });
  await page.waitForFunction(() => performance.getEntriesByName("atl:first-frame").length > 0, null, { timeout: 180000, polling: 50 });
  // The skater model in the scene (or a load error). The page can reload
  // on its own (a lost WebGL context on a phone profile), so the timing is
  // read at once, from the first page.
  await page.waitForFunction(() => window.__atl?.skaterModel && (window.__atl.skaterModel.loaded || window.__atl.skaterModel.error), null, { timeout: 180000, polling: 50 });
  const timing = await page.evaluate(() => ({
    ff: performance.getEntriesByName("atl:first-frame")[0]?.startTime ?? null,
    skaterMs: Math.round(performance.now()),
    loaderGone: window.__loaderGone,
    skaterError: window.__atl.skaterModel.error,
    started: performance.getEntriesByType("resource").map((e) => [e.name, e.startTime]),
    nav: performance.getEntriesByType("navigation")[0]?.name ?? null,
  }));
  const skaterMs = timing.skaterMs;
  // Let the requests that started before the first frame finish.
  await page.waitForTimeout(settleMs);
  await ctx.close();
  const files = [...reqs.values()].filter((r) => r.bytes != null && !r.url.startsWith("data:"));
  const encodings = Object.fromEntries(files.filter((r) => /\.(glb|wasm|js)$/.test(r.url.split("?")[0])).map((r) => [r.url.split("/").pop(), r.encoding]));
  const rows = firstFrameRows(files, timing.started, timing.ff, timing.nav);
  return { id: path.id, url, firstFrameMs: Math.round(timing.ff), loaderGoneMs: timing.loaderGone == null ? null : Math.round(timing.loaderGone), skaterMs, skaterError: timing.skaterError, rows, encodings, errors };
}

const runs = [];
for (const path of paths) {
  for (let n = 0; n < repeat; n += 1) {
    const run = await measure(path);
    runs.push(run);
    const before = run.rows.filter((r) => r.before);
    const total = before.reduce((s, r) => s + r.bytes, 0);
    console.log(`${run.id}: ${(total / 1048576).toFixed(2)} MiB before the first frame (${before.length} requests), first frame ${run.firstFrameMs} ms, load screen clear ${run.loaderGoneMs} ms, skater in ${run.skaterMs} ms${run.skaterError ? ` (error ${run.skaterError})` : ""}`);
    for (const r of before.filter((r) => r.bytes >= 100 * 1024).sort((a, b) => b.bytes - a.bytes)) console.log(`    ${String(r.bytes).padStart(9)}  ${r.file}`);
  }
}
await browser.close();
if (server) await new Promise((r) => server.httpServer.close(r));

const report = { date: new Date().toISOString(), base, runs };
const out = arg("out");
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));
}
const md = arg("md");
if (md) {
  mkdirSync(dirname(md), { recursive: true });
  writeFileSync(md, renderFirstFrameTable(report));
}
const budgetFile = arg("budget");
if (budgetFile) {
  const fails = overBudget(runs, JSON.parse(readFileSync(budgetFile, "utf8")));
  if (fails.length) {
    console.error(`Over the first-frame cap:\n  ${fails.join("\n  ")}`);
    process.exit(1);
  }
  console.log("Every path is under its first-frame cap.");
}
