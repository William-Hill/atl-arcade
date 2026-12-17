// Capture clip: films one repeatable shot of Skate ATL in capture mode
// (?capture=1, src/ui/capture.js) on the held clock, one PNG per frame, and
// joins the frames into an MP4 with ffmpeg when it is on the PATH. A slow
// software GPU films the same frames as a fast one.
//
//   node scripts/capture-clip.mjs --shot ride                (9:16, 1080x1920)
//   node scripts/capture-clip.mjs --shot intro --seconds 4
//   node scripts/capture-clip.mjs --shot intro --safe-zone  (burn the portrait guide into a review copy)
//   node scripts/capture-clip.mjs --shot hero --size 1920x1080 --scale 1
//   node scripts/capture-clip.mjs --shot ride --query "look=pbr&quality=high&time=17.5"
//   node scripts/capture-clip.mjs --shot ride --gpu --fps 60     (on a machine with a GPU)
//
// Shots:
//   intro  the intro flight with the logo (?intro=1); the first 3 s of a cut.
//   hero   the title orbit around the skater (?intro=title), no title UI.
//   ride   the follow camera on a scripted ride north on the trail from the
//          spawn (the planned script of npm run playtest:beltline).
//
// --gpu uses the machine's GPU; without it Chromium renders on SwiftShader
// (the VMs have no GPU). --fps 60 runs 1 sim step per frame, 30 runs 2.
//
// --size is the output in px; the viewport is --size / --scale CSS px
// (--scale is the device pixel ratio), so the default 1080x1920 at scale 2
// is a 540x960 phone viewport. Output: --out (default
// reports/capture/<shot>-<stamp>/), frame-00000.png ..., clip.mp4, run.json.

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { showSafeZone } from "./capture-safe-zone.mjs";
import { chainStrips, followLineScript } from "../src/playtest/trail-script.js";
import { createLevelEnv } from "../src/level/ground.js";
import { DEFAULT_LEVEL } from "../src/level/levels.js";

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) throw new Error(`${name} needs a value`);
  return v;
};
// A number flag: finite and at least `min` (above it when `open`).
const numArg = (name, fallback, min, open = false) => {
  const v = Number(argValue(name, fallback));
  if (!Number.isFinite(v) || v < min || (open && v === min)) throw new Error(`${name} must be a number ${open ? ">" : ">="} ${min}`);
  return v;
};
const SHOTS = { intro: "intro=1", hero: "intro=title", ride: "intro=0" };
const SHOT = String(argValue("--shot", "ride"));
if (!SHOTS[SHOT]) throw new Error(`--shot must be one of ${Object.keys(SHOTS).join(", ")}`);
const FPS = numArg("--fps", 30, 12);
const SECONDS = numArg("--seconds", SHOT === "intro" ? 4 : 6, 0, true);
const SCALE = numArg("--scale", 2, 0, true);
const [W, H] = String(argValue("--size", "1080x1920")).split("x").map(Number);
if (!(W > 0 && H > 0)) throw new Error("--size must be <width>x<height>");
const LEVEL = String(argValue("--level", DEFAULT_LEVEL));
const QUERY = String(argValue("--query", ""));
// Seconds of the ride to skip before the first frame, so the skater is at speed.
const LEAD = numArg("--lead", SHOT === "ride" ? 2 : 0, 0);
const PORT = Number(argValue("--port", 5183));
const GPU = process.argv.includes("--gpu");
// A running dev server (for example http://localhost:5173/) instead of a new one.
const BASE = argValue("--url", null);
const ROOT = resolve(import.meta.dirname, "..");
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const OUT = resolve(argValue("--out", resolve(ROOT, "reports", "capture", `${SHOT}-${stamp}`)));
mkdirSync(OUT, { recursive: true });
// A reused --out keeps no frames of an older take.
for (const f of readdirSync(OUT)) if (/^frame-\d{5}\.png$/.test(f)) rmSync(resolve(OUT, f));

function rideScript() {
  const level = JSON.parse(readFileSync(resolve(ROOT, "levels", LEVEL, "level.json"), "utf8"));
  const [trail] = chainStrips(level.strips, "trail");
  const frames = Math.ceil((LEAD + SECONDS) * 60) + 60;
  const planned = followLineScript(trail, level.spawn, createLevelEnv(level), { frames });
  return { script: planned.script, start: { position: level.spawn.position, yaw: level.spawn.yaw } };
}

const server = BASE ? null : await createServer({ root: ROOT, server: { port: PORT, strictPort: true }, logLevel: "silent" });
if (server) await server.listen();
const base = BASE ?? `http://localhost:${PORT}/`;
const browser = await chromium.launch({ headless: true, args: GPU ? ["--ignore-gpu-blocklist", "--enable-gpu"] : ["--no-sandbox", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--use-angle=swiftshader"] });
const errors = [];
let run = null;
try {
  const page = await browser.newPage({ viewport: { width: Math.round(W / SCALE), height: Math.round(H / SCALE) }, deviceScaleFactor: SCALE });
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  const url = `${base}?capture=1&level=${LEVEL}&${SHOTS[SHOT]}${QUERY ? `&${QUERY}` : ""}`;
  await page.goto(url);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 10, null, { timeout: 120000 });
  // Hold first: the intro runs on game time, so it waits at its first frame.
  await page.evaluate((fps) => window.__atl.capture.hold(fps), FPS);
  // Let the late loads (the skater, the walkers, the NPC skaters, the
  // landmarks) finish,
  // so a model does not pop in during the take.
  const settled = await page
    .waitForFunction(() => {
      const a = window.__atl;
      const peds = a.pedModels ? a.pedModels.loaded || a.pedModels.error !== null : true;
      return a.skaterModel.loaded && peds && (a.skaters?.settled ?? true) && (a.level?.landmarks?.loaded ?? true);
    }, null, { timeout: 120000 })
    .then(() => true, () => false);
  // The intro and the title orbit ran on wall time while the page loaded:
  // start them again at their first frame.
  if (SHOT !== "ride") await page.evaluate(() => window.__atl.front.restart());
  if (SHOT === "ride") {
    const { script, start } = rideScript();
    await page.evaluate(({ script, start }) => {
      window.__atl.runScript(script, start);
    }, { script, start });
  }
  if (LEAD > 0) await page.evaluate((n) => window.__atl.capture.step(n), Math.round(LEAD * FPS));
  const safeZone = args.includes("--safe-zone") ? await showSafeZone(page) : null;
  const frames = Math.round(SECONDS * FPS);
  const t0 = Date.now();
  // Sim steps per frame: 60 Hz / fps each (2 at 30 fps); others stutter.
  const stepsPerFrame = {};
  let ticks = await page.evaluate(() => {
    window.__atl.recorder.start(1);
    return window.__atl.ticks;
  });
  for (let i = 0; i < frames; i += 1) {
    const now = await page.evaluate(async () => {
      await window.__atl.capture.step(1);
      return window.__atl.ticks;
    });
    stepsPerFrame[now - ticks] = (stepsPerFrame[now - ticks] ?? 0) + 1;
    ticks = now;
    await page.screenshot({ path: resolve(OUT, `frame-${String(i).padStart(5, "0")}.png`), timeout: 300000 });
  }
  // Per frame: the skater on screen (NDC), the camera and the skater (m).
  const motion = await page.evaluate(() => window.__atl.recorder.stop());
  writeFileSync(resolve(OUT, "motion.json"), `${JSON.stringify(motion)}\n`);
  const state = await page.evaluate(() => ({ renderer: window.__atl.gpu, quality: window.__atl.quality ?? null, phase: window.__atl.front.phase, held: window.__atl.capture.held, skaterScreenHeight: window.__atl.skaterScreenHeight(), skaterOnScreen: window.__atl.projectSkater(), pedModels: window.__atl.pedModels }));
  run = { shot: SHOT, url, gpu: GPU, fps: FPS, seconds: SECONDS, lead: LEAD, size: [W, H], scale: SCALE, safeZone, frames, settled, stepsPerFrame, wallMs: Date.now() - t0, state, errors };
} finally {
  await browser.close();
  if (server) await server.close();
}
const ffmpeg = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", resolve(OUT, "frame-%05d.png"), "-frames:v", String(run.frames), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", resolve(OUT, "clip.mp4")]);
run.mp4 = ffmpeg.status === 0 ? resolve(OUT, "clip.mp4") : null;
writeFileSync(resolve(OUT, "run.json"), `${JSON.stringify(run, null, 2)}\n`);
console.log(JSON.stringify({ out: OUT, frames: run.frames, settled: run.settled, stepsPerFrame: run.stepsPerFrame, mp4: run.mp4, errors: errors.length }, null, 2));
if (errors.length) process.exitCode = 1;
