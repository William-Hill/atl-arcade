import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const [dir, quality, look, view = "follow"] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const phone = quality === "phone";
const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 };
const query = new URLSearchParams({ level: "beltline-eastside", run: "free", quality, look, view,
  skater: "nia", capture: 1, date: "10-15", time: 14, weather: "clear", season: "summer",
  buildin: 0, peds: 0, traffic: 0, skaters: 0, minimap: 0, fxtime: "smooth" });
const script = [
  { frames: 170, input: { push: true } },
  { frames: 30, input: { push: true, steer: 1 } },
  { frames: 1, input: { jump: true, push: true } },
  { frames: 99, input: { push: true } },
];
const prefix = dir + "/" + quality + "-" + look + "-" + view;
if (existsSync(prefix + ".json")) {
  console.log("Already captured", prefix);
  process.exit(0);
}
const browser = await chromium.launch({ headless: true, channel: "chromium",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] });
const errors = [], warnings = new Set(), frames = [];
try {
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (m.type() === "error") errors.push(m.text().slice(0, 250));
    if (m.type() === "warning") warnings.add(m.text().slice(0, 160));
  });
  await page.goto("http://localhost:" + process.env.E2E_PORT + "/?" + query, { timeout: 120000 });
  await page.waitForFunction(() => window.__atl?.frames >= 5, null, { timeout: 120000 });
  const ready = await page.evaluate(() => performance.now());
  await page.waitForFunction(() => __atl.skaterModel.loaded && (__atl.level.props?.loaded ?? true)
    && (__atl.level.landmarks?.loaded ?? true), null, { timeout: 90000 });
  const meta = await page.evaluate(() => {
    __atl.capture.hold(60);
    return { gpu: __atl.gpu, loaded: performance.now(), credits: document.querySelector("#attr-full").textContent };
  });
  console.log(prefix, meta.gpu, ready, meta.loaded);
  if (view === "fixed") await page.evaluate(() => __atl.setFixedCamera(338.4, 26.4, -26.2, 337.9, 24, -27.3));
  await page.evaluate(script => { __atl.runScript(script); }, script);
  let last = 0;
  for (const tick of [170, 190, 197, 200, 201, 207, 214, 229, 246, 300]) {
    const data = await page.evaluate(async dt => {
      const a = __atl;
      await a.capture.step(dt);
      const s = a.skater;
      const g = a.scene.getObjectByName("fx-bursts").geometry;
      const ribbons = [];
      for (let i = 0; i < g.instanceCount; i++) {
        if (g.attributes.params.getZ(i) !== 6) continue;
        const row = {};
        for (const [key, attr] of Object.entries(g.attributes)) {
          if (key !== "position") row[key] = Array.from(attr.array.slice(i * attr.itemSize, (i + 1) * attr.itemSize));
        }
        ribbons.push(row);
      }
      return { pos: s.position, yaw: s.yaw, speed: s.speed, state: s.state, cam: a.cameraPosition,
        tick: s.tick, ribbons, draws: a.effects.info.draws, clipped: a.effects.info.pool.clipped };
    }, tick - last);
    last = tick;
    frames.push(data);
    console.log(tick, data.tick, data.state, data.speed.toFixed(1), data.pos.map(x => x.toFixed(2)), data.ribbons.length);
    if ([197, 200, 207, 214].includes(tick)) await page.screenshot({ path: prefix + "-" + tick + ".jpg", quality: 97 });
  }
  let timing;
  if (view === "follow") {
    timing = await page.evaluate(async script => {
      const a = __atl;
      a.runScript(script);
      await a.capture.step(60);
      const samples = [];
      const start = a.skater.position.slice();
      let last;
      await new Promise(resolve => {
        function frame(t) {
          if (last === undefined) a.capture.step(240);
          else samples.push(+(t - last).toFixed(2));
          last = t;
          if (samples.length === 240) resolve();
          else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
      return { start, end: a.skater.position, cam: a.cameraPosition, tick: a.skater.tick, samples };
    }, script);
    console.log(timing.tick, Math.max(...timing.samples));
  }
  writeFileSync(prefix + ".json", JSON.stringify({ query: String(query), viewport, ready, ...meta, version: browser.version(),
    errors, warnings: [...warnings], frames, timing }));
  console.log([...warnings], errors);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
