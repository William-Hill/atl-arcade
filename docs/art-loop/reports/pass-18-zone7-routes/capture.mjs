// Run against a production build. The same Irwin inputs drive both passes,
// even on the baseline where the Zone 7 planner used the generic body.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { plans } from "../../../../scripts/zone7/routes.mjs";
import { level } from "../../../../scripts/zone7/geometry.mjs";
import { createLevelEnv } from "../../../../src/level/ground.js";
import { followLineScript } from "../../../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../../../src/sim/skate/body.js";

const [label, dist] = process.argv.slice(2);
assert.match(label, /^(before|after)$/);
const out = name => resolve(import.meta.dirname, label + "-" + name);
const { line, spawn, speed } = plans.comparison();
const { script, state } = followLineScript(line, spawn, createLevelEnv(level), {
  k: skateFor(bodyFor("nia")), cruise: 8, lookAhead: 7, meters: 75,
  finishPushStrokes: true, startSpeed: speed,
});
const port = Number(process.env.E2E_PORT ?? 5418);
const server = await preview({ build: { outDir: resolve(dist) }, logLevel: "error",
  preview: { host: "127.0.0.1", port, strictPort: true } });
const browser = await chromium.launch({ headless: true, channel: "chromium",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] });
const report = { browser: browser.version(), spawn, speed, tiers: {} };

function stats(ms) {
  const sorted = ms.toSorted((a, b) => a - b);
  const pct = p => sorted[Math.ceil(p * ms.length) - 1];
  return { frames: ms.length, fps: +(1000 * ms.length / ms.reduce((a, b) => a + b)).toFixed(2),
    p95: pct(.95), p99: pct(.99), worst: pct(1), over25: ms.filter(t => t > 25).length };
}

try {
  for (const quality of ["high", "phone"]) {
    const phone = quality === "phone";
    const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 };
    const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const query = new URLSearchParams({ level: "beltline", run: "free", quality, skater: "nia",
      mute: 1, facts: "offline", npcs: 0, cars: 0, skaters: 0, governor: 0, wind: 0, camfx: 0,
      minimap: 0, fullmap: 0, intro: 0, teach: 0, buildin: 0, time: 14, weather: "clear",
      season: "summer", date: "10-15", landmarkload: "all" });
    await page.addInitScript(() => {
      const stamps = window.startup = [];
      requestAnimationFrame(function tick(t) {
        if (window.__atl?.frames) stamps.push(t);
        if (stamps.length <= 120) requestAnimationFrame(tick);
      });
    });
    await page.goto("http://127.0.0.1:" + port + "/?" + query);
    await page.waitForFunction(() => startup.length === 121 && __atl.level.landmarks.loaded &&
      __atl.skaterModel.loaded && __atl.level.props.loaded, null, { timeout: 90000 });
    const data = await page.evaluate(async ({ spawn, script, speed }) => {
      const a = __atl;
      a.capture.hold(60);
      a.runScript([], spawn);
      await a.capture.step(120);
      window.restart = () => {
        a.runScript(script, spawn);
        a.skater.speed = speed;
      };
      restart();
      await a.capture.step(60);
      const samples = [], poses = [];
      const first = a.frames;
      let prev;
      await new Promise(done => requestAnimationFrame(function tick(t) {
        if (prev === undefined) a.capture.step(420);
        else samples.push(+(t - prev).toFixed(2));
        prev = t;
        if ([0, 160, 300, 420].includes(samples.length)) {
          poses.push({ frame: a.frames - first + 60, position: [...a.skater.position], camera: a.cameraPosition });
        }
        if (samples.length === 420) done();
        else requestAnimationFrame(tick);
      }));
      return { gpu: a.gpu, quality: a.quality, look: a.look, readyMs: startup[0],
        startup: startup.slice(1).map((t, i) => +(t - startup[i]).toFixed(2)), samples, poses,
        packageState: a.level.zone7["irwin-krog"] };
    }, { spawn, script, speed });
    assert.equal(data.quality, quality);
    assert.equal(data.packageState, "ready");
    assert.deepEqual(data.poses.map(p => p.frame), [60, 220, 360, 480]);
    data.startup = stats(data.startup);
    data.ride = stats(data.samples);
    delete data.samples;
    const shot = await page.evaluate(async () => {
      restart();
      await __atl.capture.step(220);
      return { camera: __atl.cameraPosition, position: [...__atl.skater.position] };
    });
    assert.deepEqual(shot.camera, data.poses[1].camera);
    await page.screenshot({ path: out(quality + ".jpg"), quality: 85 });
    const end = await page.evaluate(async steps => {
      await __atl.capture.step(steps);
      return [...__atl.skater.position];
    }, script.reduce((n, entry) => n + entry.frames, 0) - 220);
    assert.ok(Math.hypot(...end.map((v, i) => v - state.position[i])) < 0.01);
    assert.deepEqual(errors, []);
    report.tiers[quality] = { viewport, query: String(query), ...data, end };
    console.log(quality, data.gpu, data.startup, data.ride);
    await page.close();
  }
  writeFileSync(out("rides.json"), JSON.stringify(report, null, 2) + "\n");
} finally {
  await browser.close();
  server.httpServer.close();
}
