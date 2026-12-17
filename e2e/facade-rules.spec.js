// The facade rule file (issue #318).
//
// 1. The empty rule file: the default shots match the stored baseline
//    (STORE/<name>-default.webp, lossless), which comes from `main`. The
//    check runs on every run. To make the baseline again, copy this spec to
//    a checkout of `main` and run it there with FACADE_UPDATE=baseline; it
//    writes the default shots to STORE and does no other check. Copy the 4
//    WebP files and baseline.json to this checkout. baseline.json records the
//    WebGL renderer of the baseline (the cloud T4, decision 2026-12-09). On
//    another renderer the check is skipped: the GPUs draw different pixels.
// 2. The sample rule file (?facaderules=sample): each camera looks at a
//    building that a sample rule or override restyles, and the shot changes.
//    With FACADE_UPDATE=evidence the sample shots and the diffs go to STORE
//    as JPEG, with the reports.
// The shots and the diffs of a run go to OUT (not in git).
//
// Each shot is a fresh page (a high pbr frame takes seconds on SwiftShader).
// The facade kit GLB gets 120 s (kitwait), so it is in every shot. Cars,
// walkers, NPCs, the weather, the wind, and the sky dome (its clouds drift
// with the time) are off, the late art loads at once (lateload=0), and the
// trees are procedural (the tree GLBs have a 15 s limit and fall back on a
// busy computer), so only the buildings can change a shot. A shot with a
// load that got no answer in its time limit is taken again.

import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

// [name, cam ([x, y, z, lookX, lookY, lookZ], heights over the terrain), what
// the sample does there]. The cameras are the lab views (src/level/geo/lab.js
// labCamera()) of the buildings.
const CAMS = [
  ["venkmans-street", [23.93, 1.7, -190.27, 11.83, 3.42, -212.95], "restaurants-brick: Venkman's, storefront -> brick-loft"],
  ["signal-house-mid", [-217.62, 18, -733.04, -146.27, 34.1, -747.51], "tall-apartments-glass: Signal House, modern-apartment -> glass-office"],
  ["overline-mid", [-186.39, 18, -369.25, -115.99, 29.3, -387.78], "override w1139043886: Overline Residences, modern-apartment -> stucco-apartment"],
  ["inman-house-street", [308.85, 1.7, 727.36, 302.87, 2.66, 691.63], "low-houses-shotgun: Inman Park houses under 6 m, victorian-house -> shotgun-house, 45 degree gable"],
];
const BASE = "level=beltline-eastside&mute=1&quality=high&look=pbr&governor=0&view=fixed&skater=capsule&npcs=0&cars=0&peds=0&weather=0&wind=0&sky=0&lateload=0&glbtrees=0&kitwait=120000";
const STORE = "e2e/__screenshots__/facade-rules";
const OUT = process.env.FACADE_OUT ?? "e2e/.output/facade-rules";
const UPDATE = process.env.FACADE_UPDATE ?? "";
const jpeg = (png, path) => sharp(png).jpeg({ quality: 82, mozjpeg: true }).toFile(path);
// A pixel counts as changed when a channel moves more than this (0..255).
const PIXEL_DELTA = 24;

test.setTimeout(1800000);

// The WebGL renderer of the browser, for example "ANGLE (NVIDIA, Vulkan ...)".
async function rendererOf(browser) {
  const page = await browser.newPage();
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl && gl.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";
  });
  await page.close();
  return renderer;
}

// The default shots of this run, by camera, so the sample test does not
// take them again.
const defaults = new Map();

async function shotOnce(browser, cam, extra, path) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  // The facade timer can log after the GLB won its race. Use the actual
  // kit state below and keep the warning check for other timed loads.
  let fallback = null;
  page.on("console", (msg) => {
    if (msg.type() !== "warning" || msg.text().startsWith("facade kit GLB")) return;
    if (/no answer in \d+ ms|not loaded in \d+ ms/.test(msg.text())) fallback ??= msg.text();
  });
  await page.goto(`/?${BASE}&cam=${cam.join(",")}${extra}`, { waitUntil: "commit", timeout: 300000 });
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 300000 });
  await page.waitForFunction(() => window.__atl.level.props && (window.__atl.level.props.loaded || window.__atl.level.props.error), null, { timeout: 300000 });
  // loaded includes both the in-range roof templates and the landmark GLBs.
  await page.waitForFunction(() => window.__atl.level.landmarks?.loaded, null, { timeout: 300000 });
  const { kit, failed, propsError } = await page.evaluate(() => {
    const { facadeGlb, landmarks, props } = window.__atl.level;
    return { kit: facadeGlb?.loaded, failed: landmarks.failed, propsError: props.error };
  });
  if (!kit || failed || propsError || fallback) {
    await page.close();
    expect(errors).toEqual([]);
    return { fallback: fallback ?? `facade kit loaded=${kit}, failed landmarks=${failed}, props error=${propsError}` };
  }
  await page.addStyleTag({ content: "body > :not(#stage) { visibility: hidden !important; }" });
  const start = await page.evaluate(() => window.__atl.frames);
  await page.waitForFunction((n) => window.__atl.frames > n + 6, start, { timeout: 300000 });
  // The shadows and the streamed art can settle some seconds after the
  // first frames: take the shot when 2 shots 2 s apart are the same.
  let png = await page.locator("#stage").screenshot({ timeout: 300000 });
  for (let i = 0; i < 10; i += 1) {
    await page.waitForTimeout(2000);
    const next = await page.locator("#stage").screenshot({ timeout: 300000 });
    const same = (await changedShare(png, next)) < 0.00005;
    png = next;
    if (same) break;
  }
  const ready = await page.evaluate(() => {
    const { facadeGlb, landmarks } = window.__atl.level;
    return facadeGlb?.loaded && landmarks.loaded && !landmarks.failed;
  });
  if (!ready) fallback ??= "facade kit or landmarks unavailable at capture";
  if (!fallback) writeFileSync(path, png);
  await page.close();
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
  return { png, fallback };
}

async function shot(browser, cam, extra, path) {
  let last = null;
  for (let i = 0; i < 3; i += 1) {
    last = await shotOnce(browser, cam, extra, path);
    if (!last.fallback) return last.png;
  }
  throw new Error(`a load fell back in 3 shots: ${last.fallback}`);
}

// The share of changed pixels between two images of the same size.
async function changedShare(a, b) {
  const A = await sharp(a).removeAlpha().raw().toBuffer();
  const B = await sharp(b).removeAlpha().raw().toBuffer();
  let changed = 0;
  for (let i = 0; i < A.length; i += 3) if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > PIXEL_DELTA) changed += 1;
  return changed / (A.length / 3);
}

// The share of changed pixels between two PNGs, and a diff PNG (changed
// pixels red over a dim copy of `a`).
async function diff(a, b, path) {
  const A = await sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const B = await sharp(b).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  expect([B.info.width, B.info.height]).toEqual([A.info.width, A.info.height]);
  const out = Buffer.alloc(A.data.length);
  let changed = 0;
  for (let i = 0; i < A.data.length; i += 3) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d > PIXEL_DELTA) {
      changed += 1;
      out[i] = 255;
    } else {
      const g = (A.data[i] + A.data[i + 1] + A.data[i + 2]) / 9;
      out[i] = out[i + 1] = out[i + 2] = g;
    }
  }
  await sharp(out, { raw: { width: A.info.width, height: A.info.height, channels: 3 } }).png().toFile(path);
  return changed / (A.info.width * A.info.height);
}

test("the empty rule file renders the level as before", async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(STORE, { recursive: true });
  const renderer = await rendererOf(browser);
  console.log("Facade renderer", renderer);
  // A baseline run takes all 4 shots first, then writes the WebP files and
  // then baseline.json, so a failed shot leaves the old baseline as it was.
  if (UPDATE === "baseline") {
    const shots = [];
    for (const [name, cam] of CAMS) shots.push([name, await shot(browser, cam, "", `${OUT}/${name}-default.png`)]);
    for (const [name, png] of shots) await sharp(png).webp({ lossless: true, effort: 6 }).toFile(`${STORE}/${name}-default.webp`);
    writeFileSync(`${STORE}/baseline.json`, `${JSON.stringify({ renderer }, null, 2)}\n`);
    return;
  }
  const stored = JSON.parse(readFileSync(`${STORE}/baseline.json`, "utf8")).renderer;
  test.skip(renderer !== stored, `the baseline is from ${stored}, this browser is ${renderer}`);
  const report = {};
  for (const [name, cam] of CAMS) {
    const png = await shot(browser, cam, "", `${OUT}/${name}-default.png`);
    defaults.set(name, png);
    report[name] = await diff(readFileSync(`${STORE}/${name}-default.webp`), png, `${OUT}/${name}-empty-vs-baseline.png`);
  }
  if (UPDATE === "evidence") writeFileSync(`${STORE}/empty-vs-baseline.json`, `${JSON.stringify(report, null, 2)}\n`);
  for (const [name, share] of Object.entries(report)) expect(share, `${name}: changed share`).toBeLessThan(0.001);
});

test("the sample rule file restyles the picked buildings", async ({ browser }) => {
  test.skip(UPDATE === "baseline", "baseline run");
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [name, cam, what] of CAMS) {
    const a = defaults.get(name) ?? (await shot(browser, cam, "", `${OUT}/${name}-default.png`));
    const b = await shot(browser, cam, "&facaderules=sample", `${OUT}/${name}-sample.png`);
    report[name] = { what, changed: await diff(a, b, `${OUT}/${name}-sample-diff.png`) };
    if (UPDATE === "evidence") {
      await jpeg(b, `${STORE}/${name}-sample.jpg`);
      await jpeg(readFileSync(`${OUT}/${name}-sample-diff.png`), `${STORE}/${name}-sample-diff.jpg`);
    }
  }
  if (UPDATE === "evidence") writeFileSync(`${STORE}/sample.json`, `${JSON.stringify(report, null, 2)}\n`);
  for (const [name, r] of Object.entries(report)) expect(r.changed, `${name}: changed share`).toBeGreaterThan(0.01);
});
