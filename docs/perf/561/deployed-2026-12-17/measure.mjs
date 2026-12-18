// Cold first-frame transfer for one path of #561, against a deployed base URL.
//   node measure.mjs --base https://skate-atl.vercel.app --quality high --skater nia --mode free --out DIR
// One fresh Chromium process and an empty context per run. Counts the encoded
// bytes (body + response headers) of every request, page or worker, that
// started at or before the `atl:first-frame` mark.
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const base = arg("base", "https://skate-atl.vercel.app").replace(/\/$/, "");
const quality = arg("quality", "high");
const skater = arg("skater", "nia");
const mode = arg("mode", "free"); // free | intro
const outDir = arg("out", "out");
const tag = arg("tag", "");
const id = `${quality}-${skater}-${mode}${tag ? "-" + tag : ""}`;
fs.mkdirSync(outDir, { recursive: true });

const url = `${base}/?level=beltline-eastside&look=pbr&mute=1&quality=${quality}&skater=${skater}` + (mode === "intro" ? "&intro=1" : "&run=free") + arg("extra", "");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const ctxOpts = quality === "phone" ? { ...devices["Pixel 7"] } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 };
const ctx = await browser.newContext(ctxOpts);
const page = await ctx.newPage();

const reqs = new Map();
const errors = [];
const workers = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
page.on("worker", (w) => workers.push(w.url()));
ctx.on("request", (r) => reqs.set(r, { url: r.url(), type: r.resourceType(), sw: Boolean(r.serviceWorker()), done: false }));
ctx.on("requestfinished", async (r) => {
  const e = reqs.get(r);
  if (!e) return;
  try {
    const s = await r.sizes();
    const resp = await r.response();
    const h = resp ? await resp.allHeaders() : {};
    Object.assign(e, { body: s.responseBodySize, headers: s.responseHeadersSize, status: resp?.status(), enc: h["content-encoding"] ?? "", ctype: h["content-type"] ?? "", clen: h["content-length"] ?? "", cache: h["x-vercel-cache"] ?? "", fromSW: resp?.fromServiceWorker() ?? false });
  } catch (err) {
    e.sizeError = String(err).slice(0, 120);
  }
  e.start = r.timing().startTime;
  e.end = r.timing().startTime + r.timing().responseEnd;
  e.done = true;
});
ctx.on("requestfailed", (r) => {
  const e = reqs.get(r);
  if (e) Object.assign(e, { failed: r.failure()?.errorText ?? "failed", start: r.timing().startTime, done: true });
});

await page.addInitScript(() => {
  const t = (window.__m = { loaderHidden: null, loaderRemoved: null, ff: null, ffState: null, long: [] });
  const mark = performance.mark.bind(performance);
  performance.mark = (name, ...rest) => {
    const m = mark(name, ...rest);
    if (name === "atl:first-frame" && t.ff === null) {
      t.ff = m.startTime;
      const sm = window.__atl?.skaterModel;
      t.ffState = { atl: Boolean(window.__atl), loaded: sm ? sm.loaded : null, small: sm ? sm.small : null, name: sm ? sm.name : null };
    }
    return m;
  };
  const watch = () => {
    const el = document.getElementById("loader");
    if (!el) return void requestAnimationFrame(watch);
    new MutationObserver(() => {
      if (t.loaderHidden === null && el.dataset.hidden === "1") t.loaderHidden = performance.now();
      if (t.loaderRemoved === null && !el.isConnected) t.loaderRemoved = performance.now();
    }).observe(document.documentElement, { attributes: true, childList: true, subtree: true, attributeFilter: ["data-hidden"] });
  };
  watch();
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => t.long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: "longtask", buffered: true });
  } catch {}
});

const wallStart = Date.now();
await page.goto(url, { waitUntil: "commit" });
await page.waitForFunction(() => window.__m && window.__m.ff !== null, null, { timeout: 300000, polling: 50 });
const shot = (name, opts = {}) => page.screenshot({ path: path.join(outDir, `${id}-${name}.png`), ...opts }).catch((e) => errors.push(`shot ${name}: ${String(e).slice(0, 120)}`));
// The page after the first-frame poll returns (the loader may still be over
// it), and the canvas alone under the loader. The game does not stop at the
// mark, so on a busy main thread these show a later frame than the mark.
await shot("first-frame-raw");
await shot("first-frame-canvas", { style: "#loader{display:none!important}" });
const atFirst = await page.evaluate(() => ({
  origin: performance.timeOrigin,
  ff: window.__m.ff,
  ffState: window.__m.ffState,
  loadedNow: window.__atl?.skaterModel?.loaded ?? null,
  small: window.__atl?.skaterModel?.small ?? null,
  quality: window.__atl?.quality ?? null,
}));

// The loader gone and the skater in the scene.
await page.waitForFunction(() => window.__m.loaderRemoved !== null || window.__m.loaderHidden !== null, null, { timeout: 300000, polling: 50 }).catch(() => errors.push("loader did not clear in 300 s"));
await page.waitForFunction(() => window.__atl?.skaterModel?.loaded === true || window.__atl?.skaterModel?.error, null, { timeout: 300000, polling: 100 }).catch(() => errors.push("skater not loaded in 300 s"));
const skaterAt = await page.evaluate(() => performance.now());
await page.waitForTimeout(1500);
await shot("loader-clear");

// In play: push forward (free skate) or let the intro run, then look at the
// clip and the face, and hold three expressions.
const state = () => page.evaluate(() => {
  const s = window.__atl?.skaterModel;
  return s ? { name: s.name, loaded: s.loaded, small: s.small, error: s.error ? String(s.error) : null, clip: s.clip ?? null, face: s.face ?? null, weights: s.weights ?? null, materialKey: (() => { try { return s.materialKey; } catch { return null; } })() } : null;
});
const clips = [];
const sample = async (label) => {
  const s = await state();
  clips.push({ label, t: Math.round(await page.evaluate(() => performance.now())), clip: s?.clip, face: s?.face });
  return s;
};
await sample("before-input");
if (mode === "free") {
  await page.keyboard.down("w");
  await page.waitForTimeout(2500);
  await sample("push");
  await shot("in-play");
  await page.waitForTimeout(1500);
  await page.keyboard.down("a");
  await page.waitForTimeout(800);
  await sample("carve");
  await page.keyboard.up("a");
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  await sample("jump");
  await page.keyboard.up("w");
  await page.waitForTimeout(1500);
  await sample("coast");
} else {
  await page.waitForTimeout(3000);
  await sample("intro");
  await shot("in-play");
}
const faces = [];
for (const [eyes, mouth] of [["open", "smile"], ["closed", "smile"], ["open", "open"]]) {
  const got = await page.evaluate(([e, m]) => {
    const s = window.__atl?.skaterModel;
    if (!s?.holdFace) return null;
    s.holdFace(e, m);
    return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(s.face))));
  }, [eyes, mouth]);
  faces.push({ asked: { eyes, mouth }, got });
  await shot(`face-${eyes}-${mouth}`);
}
await page.evaluate(() => window.__atl?.skaterModel?.holdFace?.());
const final = await state();

// Let the requests that started before the first frame finish.
const ffEpoch = atFirst.origin + atFirst.ff;
const pre = () => [...reqs.values()].filter((e) => e.start === undefined || e.start <= ffEpoch);
for (let i = 0; i < 240 && pre().some((e) => !e.done); i += 1) await page.waitForTimeout(500);
const marks = await page.evaluate(() => ({
  m: window.__m,
  marks: performance.getEntriesByType("mark").filter((x) => x.name.startsWith("atl:")).map((x) => [x.name, Math.round(x.startTime)]),
  pageResources: performance.getEntriesByType("resource").map((r) => r.name),
  swController: Boolean(navigator.serviceWorker?.controller),
}));
const inPage = new Set(marks.pageResources);
const rows = [...reqs.values()].map((e) => ({ ...e, bytes: (e.body ?? 0) + (e.headers ?? 0), before: e.start !== undefined && e.start <= ffEpoch, startMs: e.start !== undefined ? Math.round(e.start - atFirst.origin) : null, inPageTiming: inPage.has(e.url) }));
const before = rows.filter((r) => r.before);
const sum = (a, k) => a.reduce((s, r) => s + (r[k] ?? 0), 0);
const isWorkerScript = (r) => workers.includes(r.url);
const result = {
  id, url, base, quality, skater, mode, documents: rows.filter((r) => r.type === "document").map((r) => r.url),
  when: new Date(wallStart).toISOString(),
  ua: await page.evaluate(() => navigator.userAgent),
  gpu: await page.evaluate(() => { try { const g = document.createElement("canvas").getContext("webgl2"); const x = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(x.UNMASKED_RENDERER_WEBGL); } catch { return null; } }),
  mainScript: rows.find((r) => /\/assets\/main-[^/]+\.js$/.test(r.url))?.url ?? null,
  firstFrameMs: Math.round(atFirst.ff),
  skaterLoadedAtFirstFrame: atFirst.ffState?.loaded ?? atFirst.loadedNow,
  ffState: atFirst.ffState, loadedJustAfterFirstFrame: atFirst.loadedNow, tier: atFirst.quality, small: atFirst.small,
  loaderHiddenMs: marks.m.loaderHidden === null ? null : Math.round(marks.m.loaderHidden),
  loaderRemovedMs: marks.m.loaderRemoved === null ? null : Math.round(marks.m.loaderRemoved),
  skaterLoadedSeenMs: Math.round(skaterAt),
  before: { requests: before.length, bodyBytes: sum(before, "body"), headerBytes: sum(before, "headers"), bytes: sum(before, "bytes"), mib: +(sum(before, "bytes") / 1048576).toFixed(4), unfinished: before.filter((r) => !r.done).length, failed: before.filter((r) => r.failed).length, sizeErrors: before.filter((r) => r.sizeError).length },
  workers: { urls: workers, scriptRequests: before.filter(isWorkerScript).length, scriptBytes: sum(before.filter(isWorkerScript), "bytes"), notInPageTiming: before.filter((r) => !r.inPageTiming && r.type !== "document").length, notInPageTimingBytes: sum(before.filter((r) => !r.inPageTiming && r.type !== "document"), "bytes") },
  serviceWorker: { controller: marks.swController, requests: rows.filter((r) => r.sw || r.fromSW).length },
  all: { requests: rows.length, bytes: sum(rows, "bytes") },
  clips, faces, final, marks: marks.marks, longTasksOver150: marks.m.long.filter(([, d]) => d >= 150), errors,
  files: before.sort((a, b) => b.bytes - a.bytes).map((r) => ({ url: r.url.replace(base, ""), type: r.type, bytes: r.bytes, body: r.body, enc: r.enc, status: r.status, startMs: r.startMs, worker: isWorkerScript(r), inPageTiming: r.inPageTiming, failed: r.failed, cache: r.cache })),
  after: rows.filter((r) => !r.before).sort((a, b) => b.bytes - a.bytes).slice(0, 40).map((r) => ({ url: r.url.replace(base, ""), bytes: r.bytes, startMs: r.startMs })),
};
fs.writeFileSync(path.join(outDir, `${id}.json`), JSON.stringify(result, null, 1));
console.log(`${id}: ${result.before.mib} MiB, ${result.before.requests} req, ff ${result.firstFrameMs} ms, loader ${result.loaderHiddenMs}/${result.loaderRemovedMs} ms, skater@ff ${result.skaterLoadedAtFirstFrame}, clip ${JSON.stringify(final?.clip)}, face ${JSON.stringify(final?.face)}, main ${result.mainScript?.split("/").pop()}, errors ${errors.length}`);
await browser.close();
