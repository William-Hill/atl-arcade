// Performance baseline (npm run perf). It builds the game (or serves a given
// build), opens the BeltLine Eastside in headless Chromium for each quality
// tier (low, phone, high) and each look (pbr, toon), rides the same trail
// path in every run, and records:
// - the frame time over the ride (mean, p95, median FPS),
// - renderer.info: draw calls, triangles, geometries, textures,
// - the JS heap (CDP Runtime.getHeapUsage),
// - the time to the first game frame (the atl:first-frame mark),
// - the bytes on the wire by type (JS, GLB, textures, WASM, data, other),
// - the cost of each system per frame (?perf=1, src/perf/frame-cost.js).
//
// Headless Chromium draws with SwiftShader, a software GPU on the CPU. The
// GPU numbers (frame time, render cost) are relative only: compare two runs
// on the same machine, not with a phone.
//
// Usage:
//   npm run perf
//   npm run perf -- --dist dist --repeat 2 --seconds 15 --tiers low,phone --looks toon
//   npm run perf -- --out docs/perf/baseline.json --md docs/perf/baseline.md
//   npm run perf -- --gpu --populated --tiers high --looks pbr
//   npm run perf -- --budget docs/perf/budget.json   (exit 1 when a run is over the budget)
// --no-build serves dist/ as it is. --gpu uses the machine GPU (ANGLE Metal).

import { execSync } from "node:child_process";
import { cpus, loadavg } from "node:os";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, resolve, sep } from "node:path";
import { frameTail, installStudyProbe, order, studyReport } from "./glen-iris-study.mjs";
import { preview } from "vite";
import { chromium } from "@playwright/test";
import { chainStrips, followLineScript } from "../src/playtest/trail-script.js";
import { createLevelEnv } from "../src/level/ground.js";
import { checkBudget, toonRatios, classifyUrl, firstFrameMB, frameStats, renderMarkdown, spliceMarkdown } from "./perf-lib.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const LEVEL = "beltline-eastside";
const tiers = arg("tiers", "low,phone,high").split(",");
const looks = arg("looks", "pbr,toon").split(",");
const repeat = Number(arg("repeat", "1"));
const seconds = Number(arg("seconds", "15"));
const port = Number(arg("port", "5790"));
const dist = resolve(arg("dist", "dist"));
const out = arg("out", "reports/perf/perf.json");
const md = arg("md", null);
const budgetPath = arg("budget", null);
const gpu = args.includes("--gpu");
const maxWall = Number(arg("max-wall", "150"));
// Extra URL parameters for every run, for example "&peds=0".
const populated = args.includes("--populated");
const study = args.includes("--glen-iris-abba");
if (study && (!args.includes("--dist") || repeat !== 4 || tiers.join() !== "phone" ||
  !["pbr", "pbr,toon"].includes(looks.join()) || seconds !== 15 || populated || args.includes("--append") || args.includes("--extra"))) {
  throw Error("Use --glen-iris-abba --dist <study-build> --repeat 4 --tiers phone --looks pbr,toon with the default ride and no extra flags");
}
const extra = study ? "&seed=123&facts=offline&time=12&weather=clear&date=06-21" : arg("extra", "");

if (!args.includes("--no-build") && !args.includes("--dist")) {
  console.log("building dist/ ...");
  execSync("npx vite build", { cwd: ROOT, stdio: "ignore" });
}
if (!existsSync(dist)) throw new Error(`no build at ${dist}`);

// The fixed path: the same trail ride as the playtest, planned with the pure
// controller, so each run sees the same views.
const levelJson = JSON.parse(readFileSync(resolve(ROOT, "levels", LEVEL, "level.json"), "utf8"));
const [trail] = chainStrips(levelJson.strips, "trail");
const ride = followLineScript(trail, levelJson.spawn, createLevelEnv(levelJson), { frames: Math.round(seconds * 60) }).script;

// Gzip the .wasm files, as the host (Vercel) does (see scripts/load-check.mjs).
const wasmGzip = {
  name: "perf-wasm-gzip",
  configurePreviewServer(server) {
    const cache = new Map();
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? "").split("?")[0];
      if (!path.endsWith(".wasm") || !/gzip/.test(req.headers["accept-encoding"] ?? "")) return next();
      try {
        const file = resolve(dist, `.${decodeURIComponent(path)}`);
        if (!file.startsWith(`${dist}${sep}`)) return next();
        if (!cache.has(path)) cache.set(path, gzipSync(readFileSync(file)));
      } catch {
        return next();
      }
      res.setHeader("Content-Type", "application/wasm");
      res.setHeader("Content-Encoding", "gzip");
      res.end(cache.get(path));
    });
  },
};

const server = await preview({ plugins: [wasmGzip], build: { outDir: dist }, preview: { host: "127.0.0.1", port, strictPort: true }, logLevel: "error" });
// Localhost only: the server is not open to the network.
const base = `http://127.0.0.1:${port}`;
const launchArgs = ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", ...(gpu ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])];
// Closes the server when the browser does not start (a missing Chromium).
let browser;
try {
  browser = await chromium.launch({ headless: true, args: launchArgs });
} catch (e) {
  await new Promise((r) => server.httpServer.close(r));
  throw e;
}

// --append adds the runs to the ones already in --out (a second pass).
const runs = args.includes("--append") && out && existsSync(resolve(ROOT, out)) ? JSON.parse(readFileSync(resolve(ROOT, out), "utf8")).runs : [];
const errors = [];
const round = (v, d = 1) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

async function oneRun(quality, look, n) {
  // One viewport for every tier (1280 x 720, pixel ratio 1), so the tiers
  // differ only in their settings. The governor is off, so a slow software
  // frame does not step the tier down during the ride.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const inspect = study && look === "pbr";
  const building = inspect ? order[n - 1] : null;
  if (inspect) await page.addInitScript(installStudyProbe);
  // The default resource timing buffer keeps 250 entries; the high pbr run
  // asks for about 310 files, so the late ones had no start time (#190).
  await page.addInitScript(() => performance.setResourceTimingBufferSize(2000));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const reqs = new Map();
  cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, { url: e.response.url, mime: e.response.mimeType }));
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.bytes = e.encodedDataLength;
  });
  const runErrors = [];
  page.on("pageerror", (e) => runErrors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && runErrors.push(m.text()));

  const load = loadavg()[0];
  await page.goto(`${base}/?level=${LEVEL}&quality=${quality}&look=${look}&perf=1&mute=1&npcseed=1&governor=0&run=free${populated ? "&skaters=1" : ""}${extra}${building ? "&opencities=" + building : ""}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 0, null, { timeout: 240000, polling: 100 });
  const firstFrameMs = await page.evaluate(() => performance.getEntriesByName("atl:first-frame")[0]?.startTime ?? null);
  // Wait for the late loads (props, skater, NPC skaters, people, cars), then
  // two more seconds for the shader compiles.
  await page.waitForFunction(
    (populated) => {
      const a = window.__atl;
      return (a.level.props?.loaded || a.level.props?.error) && (a.skaterModel?.loaded || a.skaterModel?.error)
        && a.frames > 30 && (!populated || !a.skaters || a.skaters.settled);
    },
    populated,
    { timeout: 240000, polling: 250 },
  );
  const settledMs = await page.evaluate(() => Math.round(performance.now()));
  const population = populated ? await page.evaluate(() => {
    const a = window.__atl;
    return { props: Boolean(a.level.props?.loaded), crowd: a.npcs?.count ?? 0,
      pedestrians: a.peds?.count ?? 0, skaters: a.skaters?.count ?? 0,
      skatersLoaded: a.skaters?.loaded ?? 0, movingCars: a.cars?.moving ?? 0,
      parkedCars: a.cars?.parked ?? 0 };
  }) : null;
  if (population && (!population.props || !population.crowd || !population.pedestrians
    || !population.movingCars || !population.parkedCars || !population.skaters
    || population.skatersLoaded !== population.skaters)) {
    runErrors.push(`Populated run failed to load the full scene: ${JSON.stringify(population)}`);
  }
  await page.waitForTimeout(2000);

  if (inspect) {
    const active = await page.evaluate(() => window.__atl.level.roofStudy);
    if (active !== building) throw Error("Expected an OpenCities study build with level.roofStudy = " + building);
    await page.waitForFunction(() => window.glenIrisProbe.ready(), null, { timeout: 90000 });
  }

  // The ride. runScript plays one script tick per fixed step, so a slow frame
  // makes the ride longer in wall time, not shorter in distance.
  // A software GPU can take seconds per frame on the high tier; past
  // --max-wall seconds the ride stops and the row has finished: false.
  const timeoutMs = maxWall * 1000;
  const data = await page.evaluate(
    async ({ script, start, timeoutMs, inspect }) => {
      const a = window.__atl;
      const startPackages = inspect ? window.glenIrisProbe.packages() : null;
      a.perf.reset();
      a.fps.start();
      const t0 = performance.now();
      const done = a.runScript(script, start);
      const end = await Promise.race([done, new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
      const wallMs = performance.now() - t0;
      return { finished: Boolean(end), wallMs, frameMs: a.fps.stop(), perf: a.perf.report(), info: a.rendererInfo, textureMemory: a.textureMemory ?? null, drawSplit: a.drawSplit, render: a.render,
        study: inspect ? { startPackages, ...window.glenIrisProbe.snapshot(end) } : null };
    },
    { script: ride, start: { position: levelJson.spawn.position, yaw: levelJson.spawn.yaw }, timeoutMs, inspect },
  );
  const heap = await cdp.send("Runtime.getHeapUsage");
  // When each file was asked for (ms from the navigation), to split the
  // downloads before and after the first frame (#190).
  const started = new Map(await page.evaluate(() => performance.getEntriesByType("resource").map((e) => [e.name, Math.round(e.startTime)])));
  const bytes = { js: 0, glb: 0, textures: 0, wasm: 0, data: 0, other: 0 };
  let requests = 0;
  for (const r of reqs.values()) {
    if (r.bytes == null || r.url.startsWith("data:")) continue;
    bytes[classifyUrl(r.url, r.mime)] += r.bytes;
    requests += 1;
  }
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  const files = [...reqs.values()]
    .filter((r) => r.bytes != null && !r.url.startsWith("data:"))
    .map((r) => ({ file: r.url.replace(/^https?:\/\/[^/]+/, ""), kB: Math.round(r.bytes / 1024), startMs: started.get(r.url) ?? null }))
    .sort((a, b) => b.kB - a.kB);
  const row = {
    quality,
    look,
    run: n + passOffset,
    ...(inspect ? { study: { ...data.study, tail: frameTail(data.frameMs), transferBytes: total } } : {}),
    load: round(load),
    finished: data.finished,
    ...(population ? { population } : {}),
    wallSeconds: round(data.wallMs / 1000),
    frame: frameStats(data.frameMs),
    calls: data.info.calls,
    triangles: data.info.triangles,
    geometries: data.info.geometries,
    textures: data.info.textures,
    // The estimate of the GPU texture memory of the scene (#246).
    textureMB: data.textureMemory?.MB ?? null,
    textureTop: data.textureMemory?.top ?? null,
    heapMB: round(heap.usedSize / 1048576),
    firstFrameMs: round(firstFrameMs, 0),
    settledMs,
    requests,
    downloadMB: Object.fromEntries(Object.entries({ ...bytes, total }).map(([k, v]) => [k, round(v / 1048576, 2)])),
    stepsPerFrame: data.perf.stepsPerFrame,
    systems: data.perf.systems,
    top: [...reqs.values()].filter((r) => r.bytes != null).sort((a, b) => b.bytes - a.bytes).slice(0, 8).map((r) => ({ file: r.url.replace(/^https?:\/\/[^/]+/, ""), kB: Math.round(r.bytes / 1024) })),
    // Every file (bytes on the wire) and when it started, from the navigation (#190).
    files,
    // The MB asked for before the first frame (#190).
    firstDownloadMB: firstFrameMB(files, firstFrameMs),
    // The late downloads of the game (src/render/late-load.js).
    lateLoads: await page.evaluate(() => window.__atl.lateLoads ?? null),
    perfFrames: data.perf.frames,
    // The last frame's draw calls by pass and object kind (#188).
    drawSplit: data.drawSplit,
    pixelRatio: data.render.pixelRatio,
    post: data.render.post,
    errors: runErrors.slice(0, 5),
  };
  errors.push(...runErrors.map((e) => `${quality}/${look}: ${e}`));
  await ctx.close();
  return row;
}

const passOffset = Math.max(0, ...runs.map((r) => r.run ?? 0));

let studyAbort = null;

// Writes the JSON after each run, so a stopped run keeps the rows so far.
function save() {
  const result = {
    date: new Date().toISOString(),
    level: LEVEL,
    gpu: gpu ? "machine" : "swiftshader (software, CPU)",
    machine: { cpus: cpus().length, model: cpus()[0]?.model ?? null, platform: process.platform },
    viewport: "1280x720 @1",
    rideSeconds: seconds,
    maxWallSeconds: maxWall,
    extra,
    ...(studyAbort && { studyAbort }),
    runs,
  };
  if (out) {
    mkdirSync(dirname(resolve(ROOT, out)), { recursive: true });
    writeFileSync(resolve(ROOT, out), `${JSON.stringify(result, null, 2)}\n`);
  }
  return result;
}

try {
  rides: for (let n = 1; n <= repeat; n += 1) {
    for (const quality of tiers) {
      for (const look of looks) {
        let row;
        try {
          row = await oneRun(quality, look, n);
        } catch (error) {
          if (!study) throw error;
          studyAbort = `${quality}/${look} run ${n}: ${error?.message ?? error}`;
          break rides;
        }
        runs.push(row);
        save();
        const s = row.systems;
        console.log(
          `${quality.padEnd(5)} ${look.padEnd(4)} mean ${row.frame.meanMs} ms, p95 ${row.frame.p95Ms} ms, ${row.calls} calls, ${row.triangles} tris, heap ${row.heapMB} MB, first frame ${row.firstFrameMs} ms, ${row.downloadMB.total} MB (${row.firstDownloadMB} MB before the first frame)` +
            ` | render ${s.render?.meanMs} ms, walkers ${s.walkers?.meanMs}+${s.walkersView?.meanMs}, traffic ${s.traffic?.meanMs}+${s.trafficView?.meanMs}, npc ${s.npcSkaters?.meanMs}+${s.npcSkatersView?.meanMs} (load ${row.load})`,
        );
      }
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

const result = save();
console.log(`wrote ${out}`);
const { mismatch, measured } = study ? studyReport(runs, studyAbort) : { measured: runs };
if (mismatch) {
  console.error("Unmatched Glen Iris study: " + mismatch);
  process.exitCode = 1;
} else if (study) {
  console.log("Matched Glen Iris off/on/on/off rides. See study.tiles, study.tail and drawSplit for each PBR row.");
}
if (md && !mismatch) {
  const mdPath = resolve(ROOT, md);
  const doc = existsSync(mdPath) ? readFileSync(mdPath, "utf8") : "";
  writeFileSync(mdPath, spliceMarkdown(doc, renderMarkdown(result)));
  console.log(`wrote ${md}`);
}
if (budgetPath) {
  // The draw calls and triangles are read at the end of the ride, so the caps
  // hold only for the ride of the baseline (15 s).
  if (seconds !== 15) console.warn(`the budget is for a 15 s ride; this ride is ${seconds} s, so the draw calls and triangles come from another place`);
  const budget = JSON.parse(readFileSync(resolve(ROOT, budgetPath), "utf8"));
  // A ride stopped by --max-wall reads the draw calls and triangles at
  // another place on the trail, so its caps compare with less accuracy.
  for (const r of runs) if (!r.finished) console.warn(`${r.quality}/${r.look} run ${r.run}: the ride stopped after ${r.wallSeconds} s of wall time; the draw calls and triangles come from where it stopped`);
  // Machine load changes the geometry count at the end of the ride: the same
  // build gave 150 phone/toon geometries at a load average of 15 and 169 at a
  // load of 50 (docs/decisions.md, 2026-11-06, the gates of epic/city-look).
  const busy = runs.filter((r) => r.load > cpus().length);
  if (busy.length) console.warn(`the load average was over the CPU count (${cpus().length}) in ${busy.length} run(s), up to ${Math.max(...busy.map((r) => r.load))}; the geometry counts can be too high. Run perf:check again on a quiet machine before you raise a cap.`);
  // Keep absolute overages visible on completed rides even if the study
  // cannot establish a comparison. Never divide by a failed control.
  for (const t of toonRatios(measured, budget)) console.log(`${t.run} ${t.metric} ${t.value} is ${t.ratio}x toon (${t.toon}), cap ${t.cap}x`);
  const over = checkBudget(measured, budget);
  for (const o of over) console.error(`OVER BUDGET ${o}`);
  if (over.length) process.exit(1);
  if (!mismatch) console.log("budget: PASS");
}
