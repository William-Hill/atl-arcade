// From the worktree root, pass a build label and its production output directory.
import { preview } from "vite";
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const [label, dist] = process.argv.slice(2);
assert.match(label, /^(before|after)$/);
const port = Number(process.env.E2E_PORT ?? 5405);
const out = name => resolve(import.meta.dirname, label + "-" + name);
const server = await preview({ build: { outDir: resolve(dist) }, logLevel: "error",
  preview: { port, strictPort: true } });
const browser = await chromium.launch({ headless: true, channel: "chromium",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] });
const results = { version: browser.version(), cases: [], errors: [] };

function stats(samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const pct = p => sorted[Math.ceil(p * samples.length) - 1];
  return { fps: +(1000 * samples.length / samples.reduce((a, b) => a + b)).toFixed(2),
    medianFps: +(1000 / pct(.5)).toFixed(2), p95: pct(.95), p99: pct(.99),
    worst: pct(1), over25: samples.filter(x => x > 25).length, samples };
}

try {
  for (const quality of ["high", "phone", "default"]) {
    const phone = quality === "phone", glb = quality === "default";
    const viewport = phone ? { width: 844, height: 390 } : { width: 1920, height: 1080 };
    const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
    page.on("pageerror", err => results.errors.push(String(err)));
    const query = new URLSearchParams({ level: "beltline-eastside", quality: phone ? "phone" : "high",
      view: "fixed", traffic: 0, mute: 1, npcseed: 1, governor: 0, weather: "clear",
      time: 14, season: "summer", buildin: 0, intro: 0, teach: 0, run: "free",
      ...(glb ? {} : { look: "toon", carglb: 0 }) });
    await page.addInitScript(() => {
      const stamps = window.startup = [];
      function tick(t) {
        if (window.__atl?.frames) stamps.push(t);
        if (stamps.length <= 120) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await page.goto("http://localhost:" + port + "/?" + query);
    await page.waitForFunction(glb => window.startup.length === 121 && __atl.level.props?.loaded &&
      __atl.skaterModel.loaded && (!glb || __atl.cars.models.drawn > 0), glb, { timeout: 90000 });
    const meta = await page.evaluate(async () => {
      const a = __atl, target = a.cars.parkedList[350];
      a.capture.hold(60);
      window.aim = d => {
        const theta = target.yaw + 0.32;
        return a.setFixedCamera(target.x - d * Math.sin(theta), target.y + (d < 25 ? 4 : 10),
          target.z - d * Math.cos(theta), target.x, target.y + 1, target.z);
      };
      window.counts = () => ({ near: a.cars.lod0, drawn: a.cars.drawn, triangles: a.cars.triangles,
        models: a.cars.models, calls: a.cars.drawCalls, camera: a.cameraPosition });
      return { gpu: a.gpu, tier: a.quality, target, readyMs: startup[0],
        startup: startup.slice(1).map((t, i) => +(t - startup[i]).toFixed(2)) };
    });
    assert.equal(meta.target.kind, "pickup");
    assert.match(meta.gpu, /Metal/);
    meta.startup = stats(meta.startup);
    const entry = { quality, viewport, query: String(query), ...meta };
    results.cases.push(entry);
    await page.evaluate(async glb => {
      aim(glb ? 16 : 90);
      await __atl.capture.step(180);
    }, glb);
    if (!glb) {
      entry.ride = await page.evaluate(async () => {
        const a = __atl, samples = [], checks = [];
        const first = a.frames;
        let prev;
        await new Promise(done => {
          function tick(t) {
            if (prev === undefined) a.capture.step(300);
            else samples.push(+(t - prev).toFixed(2));
            prev = t;
            if ([0, 149, 151, 300].includes(samples.length)) checks.push(counts());
            if (samples.length === 300) return done();
            aim(90 - (samples.length + 1) * 40 / 300);
            requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
        return { samples, checks, frames: a.frames - first };
      });
      assert.equal(entry.ride.frames, 300);
      Object.assign(entry.ride, stats(entry.ride.samples));
      assert.ok(entry.ride.checks.every(s => s.calls === 1 && !s.models.drawn));
    }
    entry.shots = [];
    for (const d of glb ? [16, 70.01] : [70.01, 69.99]) {
      const info = await page.evaluate(async d => {
        aim(d);
        await __atl.capture.step(45);
        return counts();
      }, d);
      entry.shots.push({ d, ...info });
      if (glb) assert.ok(info.models.drawn > 0);
      await page.screenshot({ path: out(quality + "-" + d + ".png"),
        clip: glb || phone ? { x: (viewport.width - 640) / 2, y: (viewport.height - 300) / 2, width: 640, height: 300 }
          : { x: 680, y: 418, width: 560, height: 244 } });
    }
    console.log(quality, meta.gpu, entry.ride?.fps, entry.shots);
    await page.close();
  }
  writeFileSync(out("rides.json"), JSON.stringify(results, null, 2) + "\n");
  assert.deepEqual(results.errors, []);
} finally {
  await browser.close();
  server.httpServer.close();
}
