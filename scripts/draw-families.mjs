// The draw calls and triangles of each mesh family on one fixed ride (#494).
// It serves a build, opens the BeltLine Eastside in headless Chromium for
// each quality tier, rides the same trail path as scripts/perf.mjs, and reads
// the draw split of every rendered frame (?perf=1, src/perf/draw-split.js).
// For each pass and family it records the mean and the maximum draw calls
// and triangles for each frame, and the frame time of the ride.
//
// Headless Chromium draws with SwiftShader, a software GPU on the CPU. The
// frame time is relative only: compare two runs on the same machine.
//
// Usage:
//   node scripts/draw-families.mjs --out reports/perf/draw-families.json
//   node scripts/draw-families.mjs --no-build --tiers high,low --seconds 15 --extra "&farbatch=0"
//   node scripts/draw-families.mjs --no-build --variants "before:&farbatch=0,after:" --repeat 2 --viewport 320x180
// --variants runs each tier one time for each "name:query" pair, in turn, so
// two variants of one build see the same machine state. --viewport sets the
// page size: a small page takes most of the pixel cost of the software GPU
// out of the frame time, so the draw submission shows.

import { execSync } from "node:child_process";
import { cpus, loadavg } from "node:os";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { preview } from "vite";
import { chromium } from "@playwright/test";
import { chainStrips, followLineScript } from "../src/playtest/trail-script.js";
import { createLevelEnv } from "../src/level/ground.js";
import { frameStats } from "./perf-lib.mjs";
import { familyTable } from "../src/perf/draw-families.js";

const ROOT = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const LEVEL = "beltline-eastside";
const tiers = arg("tiers", "high,low").split(",");
const look = arg("look", "pbr");
const seconds = Number(arg("seconds", "15"));
const port = Number(arg("port", "5794"));
const dist = resolve(arg("dist", "dist"));
const out = arg("out", "reports/perf/draw-families.json");
const maxWall = Number(arg("max-wall", "600"));
// Extra URL parameters for every run, for example "&kitbatch=0".
const extra = arg("extra", "");
const repeat = Number(arg("repeat", "1"));
const [width, height] = arg("viewport", "1280x720").split("x").map(Number);
const variants = arg("variants", "default:").split(",").map((v) => ({ name: v.slice(0, v.indexOf(":")), query: v.slice(v.indexOf(":") + 1) }));

if (!args.includes("--no-build") && !args.includes("--dist")) {
  console.log("building dist/ ...");
  execSync("npx vite build", { cwd: ROOT, stdio: "ignore" });
}
if (!existsSync(dist)) throw new Error(`no build at ${dist}`);

const levelJson = JSON.parse(readFileSync(resolve(ROOT, "levels", LEVEL, "level.json"), "utf8"));
const [trail] = chainStrips(levelJson.strips, "trail");
const ride = followLineScript(trail, levelJson.spawn, createLevelEnv(levelJson), { frames: Math.round(seconds * 60) }).script;

const server = await preview({ build: { outDir: dist }, preview: { host: "127.0.0.1", port, strictPort: true }, logLevel: "error" });
const base = `http://127.0.0.1:${port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", "--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
} catch (e) {
  await new Promise((r) => server.httpServer.close(r));
  throw e;
}

async function oneRun(quality, variant, n) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const load = loadavg()[0];
  await page.goto(`${base}/?level=${LEVEL}&quality=${quality}&look=${look}&perf=1&mute=1&npcseed=1&governor=0&run=free${extra}${variant.query}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 0, null, { timeout: 240000, polling: 100 });
  await page.waitForFunction(() => {
    const a = window.__atl;
    return (a.level.props?.loaded || a.level.props?.error) && (a.skaterModel?.loaded || a.skaterModel?.error) && a.frames > 30;
  }, null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(4000);
  const data = await page.evaluate(
    async ({ script, start, timeoutMs }) => {
      const a = window.__atl;
      const frames = [];
      let on = true;
      let last = -1;
      const sample = () => {
        if (!on) return;
        if (a.frames !== last) {
          last = a.frames;
          const s = a.drawSplit;
          frames.push({ total: s.total, rows: s.rows.map((r) => ({ ...r })) });
        }
        requestAnimationFrame(sample);
      };
      a.perf.reset();
      a.fps.start();
      const done = a.runScript(script, start);
      requestAnimationFrame(sample);
      const end = await Promise.race([done, new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
      on = false;
      return { finished: Boolean(end), frameMs: a.fps.stop(), perf: a.perf.report(), frames, end: a.drawSplit, info: a.rendererInfo };
    },
    { script: ride, start: { position: levelJson.spawn.position, yaw: levelJson.spawn.yaw }, timeoutMs: maxWall * 1000 },
  );
  await ctx.close();
  return {
    quality,
    variant: variant.name,
    run: n,
    look,
    load: Math.round(load * 10) / 10,
    finished: data.finished,
    frames: data.frames.length,
    frame: frameStats(data.frameMs),
    renderMs: data.perf.systems.render ?? null,
    endOfRide: { calls: data.info.calls, triangles: data.info.triangles, geometries: data.info.geometries, families: familyTable([data.end]) },
    ride: familyTable(data.frames),
    errors: errors.slice(0, 5),
  };
}

const runs = [];
try {
  for (let n = 1; n <= repeat; n += 1) {
    for (const quality of tiers) {
      for (const variant of variants) {
        const row = await oneRun(quality, variant, n);
        runs.push(row);
        console.log(`${quality} ${look} ${variant.name} run ${n}: ${row.frames} frames, mean ${row.ride.total.meanCalls} calls, ${row.ride.total.meanTriangles} triangles, frame mean ${row.frame.meanMs} ms, p95 ${row.frame.p95Ms} ms, render call mean ${row.renderMs?.meanMs} ms, p95 ${row.renderMs?.p95Ms} ms (load ${row.load})${row.finished ? "" : " NOT FINISHED"}`);
        for (const f of row.ride.families.slice(0, 14)) console.log(`  ${f.pass.padEnd(12)} ${f.kind.padEnd(34)} calls mean ${String(f.meanCalls).padStart(7)} max ${String(f.maxCalls).padStart(5)}  triangles mean ${String(f.meanTriangles).padStart(9)}`);
        if (row.errors.length) console.log(`  errors: ${row.errors.join(" | ")}`);
      }
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
const result = {
  date: new Date().toISOString(),
  level: LEVEL,
  gpu: "swiftshader (software, CPU)",
  machine: { cpus: cpus().length, model: cpus()[0]?.model ?? null, platform: process.platform },
  viewport: `${width}x${height} @1`,
  rideSeconds: seconds,
  extra,
  runs,
};
mkdirSync(dirname(resolve(ROOT, out)), { recursive: true });
writeFileSync(resolve(ROOT, out), `${JSON.stringify(result, null, 2)}\n`);
console.log(`wrote ${out}`);
