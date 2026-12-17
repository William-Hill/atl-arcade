// Run from the worktree root. Optional second argument selects a clean baseline Vite root.
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { showSafeZone } from "../../../../scripts/capture-safe-zone.mjs";

const [label, source = ".", ...only] = process.argv.slice(2);
assert.match(label, /^[a-z0-9-]+$/i, "Supply a simple capture label such as before or after");
const root = resolve(source);
const port = Number(process.env.E2E_PORT ?? 5392);
const out = name => resolve(import.meta.dirname, label + "-" + name);
const server = await createServer({
  root, logLevel: "error", cacheDir: resolve(".cache/pass12/film"),
  server: { port, strictPort: true, hmr: false, watch: null, fs: { allow: [root, process.cwd()] } },
});
await server.listen();
const browser = await chromium.launch({ channel: "chromium", headless: true,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--autoplay-policy=no-user-gesture-required"] });
const results = { chromium: browser.version(), cases: [] };

function timing(dt) {
  const sorted = dt.slice().sort((a, b) => a - b);
  const pct = p => +sorted[Math.ceil(p * dt.length) - 1].toFixed(2);
  const longFrames = dt.flatMap((ms, i) => ms > 25 ? [{ frame: i + 1, ms }] : []);
  return { longFrames, intervals: dt.length, fps: +(1000 * dt.length / dt.reduce((a, b) => a + b)).toFixed(2),
    p95: pct(.95), p99: pct(.99), worst: pct(1), over25: dt.filter(t => t > 25).length };
}

// Each sample starts its work on one animation frame and ends on the last draw.
async function measure({ intro, frames }) {
  const a = window.__atl;
  const dt = [];
  if (intro) a.front.restart();
  else a.runScript([{ frames, input: { push: true } }]);
  const start = a.frames;
  let previous;
  await new Promise(resolve => {
    function tick(now) {
      if (previous === undefined) a.capture.step(frames);
      else dt.push(now - previous);
      previous = now;
      if (a.frames - start === frames) resolve();
      else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
  return { dt, position: a.skater.position, camera: a.cameraPosition };
}

async function run(name, width, height, deviceScaleFactor, quality, capture) {
  const touch = quality === "phone";
  const viewport = { width, height };
  const page = await browser.newPage({ viewport, deviceScaleFactor, isMobile: touch, hasTouch: touch });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  const query = new URLSearchParams({ level: "beltline-eastside", intro: 1, quality, mute: 1, governor: 0,
    weather: "clear", date: "10-15", time: 14, skater: "nia", npcseed: 1, capture: +capture });
  await page.goto("http://localhost:" + port + "/?" + query, { timeout: 120000 });
  await page.waitForFunction(() => window.__atl?.frames > 10 && window.__atl.skaterModel.loaded &&
    !window.__atl.front.held, null, { timeout: 120000 });
  const meta = await page.evaluate(() => {
    window.__atl.capture.hold(60);
    return { gpu: window.__atl.gpu, readyMs: Math.round(performance.now()) };
  });
  await page.waitForFunction(() => {
    const a = window.__atl;
    return a.level.props.loaded && (a.skaters?.settled ?? true) && (a.level.landmarks?.loaded ?? true) &&
      (!a.pedModels || a.pedModels.loaded);
  }, null, { timeout: 120000 });
  const entry = { name, viewport, deviceScaleFactor, query: String(query), ...meta, errors };
  results.cases.push(entry);
  const shot = id => page.screenshot({ path: out(name + "-" + id + ".jpg"), quality: 90 });
  if (!capture) {
    const { dt, ...end } = await page.evaluate(measure, { intro: true, frames: 120 });
    entry.intro = { ...timing(dt), ...end };
  } else entry.safe = await showSafeZone(page);
  await page.evaluate(() => window.__atl.front.restart());
  entry.frames = [];
  let prev = 0;
  for (const frame of [1, 30, 45, 60, 75, 90, 105, 120]) {
    const sample = await page.evaluate(async n => {
      const a = window.__atl;
      await a.capture.step(n);
      const logo = document.querySelector("#front .front-logo");
      const b = logo.getBoundingClientRect();
      const p = a.projectSkater();
      const h = a.skaterScreenHeight() * innerHeight;
      const x = (1 + p.x) * innerWidth / 2;
      const y = (1 - p.y) * innerHeight / 2;
      const top = y - 0.6 * h;
      return { seconds: a.front.state.t, opacity: Number(logo.style.opacity), left: b.left, bottom: b.bottom,
        right: b.right, top: b.top, skaterX: x, skaterY: y, skaterHeight: h, gap: top - b.bottom, camera: a.cameraPosition };
    }, frame - prev);
    prev = frame;
    assert.ok(Math.abs(sample.seconds - frame / 60) < 1e-6);
    entry.frames.push(sample);
    if (frame === 60 || (name === "native" && [45, 90, 120].includes(frame))) await shot(frame);
  }
  if (!capture) {
    const advance = () => touch ? page.touchscreen.tap(width / 2, height / 2) : page.keyboard.press("Space");
    await advance();
    await page.evaluate(() => window.__atl.capture.step(12));
    assert.equal(await page.evaluate(() => window.__atl.front.phase), "title");
    entry.title = await page.locator(".front-logo").boundingBox();
    await shot("title");
    await advance();
    await page.evaluate(() => window.__atl.capture.step(240));
    assert.equal(await page.evaluate(() => window.__atl.front.phase), "play");
    const { dt, ...end } = await page.evaluate(measure, { intro: false, frames: 360 });
    entry.ride = { ...timing(dt), ...end };
    await shot("ride");
  }
  await page.close();
  console.log(name, meta, entry.frames.map(s => Math.round(s.gap)), entry.ride, errors);
  writeFileSync(out("measurements.json"), JSON.stringify(results, (k, v) =>
    typeof v === "number" ? +v.toFixed(4) : v, 2) + "\n");
  assert.deepEqual(errors, []);
}

try {
  for (const view of [
    ["native", 1080, 1920, 1, "high", true], ["double", 540, 960, 2, "high", true],
    ["portrait", 390, 844, 1, "phone", false], ["landscape", 844, 390, 1, "phone", false],
    ["desktop", 1280, 720, 1, "high", false],
  ]) if (!only.length || only.includes(view[0])) await run(...view);
} finally {
  await browser.close();
  await server.close();
}
