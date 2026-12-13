import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import sharp from "sharp";

// #450: the wet ground. It saves pictures of a street, a gutter, and the
// BeltLine trail, dry and in rain, by day and at dusk, on the high tier of
// the pbr look, and a short camera move at a low angle over a wet gutter.
// It writes the frame time, the draw calls, and a shimmer number of the
// camera move to reports/wet-ground-450/<set>/metrics.json
// (WET_SHOTS=before|after). The spec runs only with WET_SHOTS set: it takes
// a long time on the software GPU and it writes over the evidence in
// reports/. The views are fixed coordinates and the spec only reads
// window.__atl hooks that are older than #450, so the same spec runs on the
// build before the change. WET_CUTS adds ?groundcuts (for example
// noPuddles) to every address.

const SET = process.env.WET_SHOTS;
const CUTS = process.env.WET_CUTS ? `&groundcuts=${process.env.WET_CUTS}` : "";
const DIR = `reports/wet-ground-450/${SET}`;

// name, camera (x, z), height over the ground (m), look at (x, z).
const VIEWS = [
  // Ralph McGill Boulevard, on the road (as e2e/ground-pbr.spec.js).
  { name: "street", camera: [380, -367.5], up: 1.7, look: [356.5, -357] },
  // The same street, 1.1 m from the south edge, along the gutter.
  { name: "gutter", camera: [369.26, -368.04], up: 1.2, look: [356.45, -362.4] },
  // On the trail at skating height (as e2e/ground-pbr.spec.js).
  { name: "trail", camera: [233, -294], up: 1.7, look: [262, -256] },
];

// The date is fixed, so dusk is the same on each run (sunset in Atlanta on
// November 29 is near 17:31).
const CONFIGS = [
  { name: "dry-day", time: 14, weather: "clear" },
  { name: "rain-day", time: 14, weather: "rain" },
  { name: "rain-dusk", time: 17.6, weather: "rain" },
];

const BASE = "level=beltline-eastside&mute=1&quality=high&look=pbr&governor=0&view=fixed&minimap=0&skater=capsule&cars=0&traffic=0&peds=0&npcs=0&skaters=0&date=11-29";

const metrics = {};
const save = () => writeFileSync(`${DIR}/metrics.json`, `${JSON.stringify(metrics, null, 2)}\n`);

test.skip(!SET, "set WET_SHOTS=before|after to take the wet ground pictures");

async function open(page, time, weather) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto(`/?${BASE}&time=${time}&weather=${weather}${CUTS}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 150000 });
  await page.waitForFunction(() => window.__atl.level.props && (window.__atl.level.props.loaded || window.__atl.level.props.error), null, { timeout: 150000 });
  await page.waitForLoadState("networkidle");
  // Hide the HUD, so the pictures show the ground.
  await page.evaluate(() => {
    const main = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    for (const el of document.querySelectorAll("body *")) if (el !== main && !el.contains(main)) el.style.visibility = "hidden";
  });
  return errors;
}

// Puts the fixed camera at a view, `ahead` m along the look line.
async function place(page, v, ahead = 0) {
  const placed = await page.evaluate(
    ({ view, ahead }) => {
      const ground = (x, z) => window.__atl.level.sample(x, z)?.height;
      // The camera and the look point move together: a pure translation.
      const [x0, z0] = view.camera;
      const [x1, z1] = view.look;
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ox = ((x1 - x0) / len) * ahead;
      const oz = ((z1 - z0) / len) * ahead;
      const cy = ground(x0, z0);
      const ly = ground(x1, z1);
      if (!Number.isFinite(cy) || !Number.isFinite(ly)) return null;
      window.__atl.setFixedCamera(x0 + ox, cy + view.up, z0 + oz, x1 + ox, ly + 0.2, z1 + oz);
      return { frames: window.__atl.frames };
    },
    { view: v, ahead },
  );
  expect(placed, v.name).not.toBeNull();
  await page.waitForFunction((f) => window.__atl.frames > f + 3, placed.frames, { timeout: 300000 });
}

// The mean time of a frame (ms) over `n` frames.
async function frameTime(page, n = 20) {
  return page.evaluate(async (count) => {
    const f0 = window.__atl.frames;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => (window.__atl.frames >= f0 + count ? resolve() : requestAnimationFrame(tick));
      requestAnimationFrame(tick);
    });
    return (performance.now() - t0) / (window.__atl.frames - f0);
  }, n);
}

for (const cfg of CONFIGS) {
  test(`wet ground pictures: ${cfg.name}`, async ({ page }) => {
    test.setTimeout(1200000);
    mkdirSync(DIR, { recursive: true });
    const errors = await open(page, cfg.time, cfg.weather);
    const out = { time: cfg.time, weather: cfg.weather, cuts: process.env.WET_CUTS ?? null, views: {} };
    for (const v of VIEWS) {
      await place(page, v);
      await page.waitForTimeout(500);
      const info = await page.evaluate(() => window.__atl.rendererInfo);
      out.views[v.name] = { ...info, frameMs: Math.round(await frameTime(page)) };
      await page.screenshot({ path: `${DIR}/${cfg.name}-${v.name}.png` });
    }
    out.weather = await page.evaluate(() => window.__atl.weather);
    out.wetMap = await page.evaluate(() => window.__atl.level.props?.wetMap ?? null);
    metrics[cfg.name] = out;
    save();
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });
}

// A camera move at a low angle (0.5 m) over the wet gutter: 12 frames, 3 cm
// apart. The shimmer number is the mean change of a pixel (0..255) from one
// frame to the next in the lower half (the near ground). Puddles that stay
// in the world move smoothly with the ground; a puddle that is not
// anchored, or that aliases, adds to the number.
test("wet ground camera move at a low angle", async ({ page }) => {
  test.setTimeout(1200000);
  mkdirSync(DIR, { recursive: true });
  const errors = await open(page, 14, "rain");
  const v = { ...VIEWS[1], up: 0.5, name: "gutter-low" };
  const frames = [];
  for (let k = 0; k < 12; k += 1) {
    await place(page, v, k * 0.03);
    await page.waitForTimeout(200);
    const png = await page.screenshot();
    if (k === 0 || k === 11) writeFileSync(`${DIR}/move-${String(k).padStart(2, "0")}.png`, png);
    frames.push(await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true }));
  }
  const { width, height } = frames[0].info;
  const diffs = [];
  for (let k = 1; k < frames.length; k += 1) {
    const a = frames[k - 1].data;
    const b = frames[k].data;
    let sum = 0;
    for (let i = Math.floor(height / 2) * width; i < width * height; i += 1) sum += Math.abs(a[i] - b[i]);
    diffs.push(sum / (width * Math.ceil(height / 2)));
  }
  metrics.move = { step: 0.03, up: v.up, meanDiff: diffs.reduce((s, d) => s + d, 0) / diffs.length, maxDiff: Math.max(...diffs), diffs };
  save();
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
