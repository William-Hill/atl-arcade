// Captures the Ponce prototype and compares identical rides using the live game.
// node scripts/ponce-trial-check.mjs [--software] [--shots-only]
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { createLevelEnv } from "../src/level/ground.js";
import { ponceTrialRoute, ponceTrialSpawn } from "../src/level/geo/ponce-trial-route.js";
import { followLineScript, projectOnLine } from "../src/playtest/trail-script.js";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "reports/ponce-trial");
const level = JSON.parse(readFileSync(resolve(root, "levels/beltline-eastside/level.json"), "utf8"));
const env = createLevelEnv(level);
const { strip, start: startDistance } = ponceTrialRoute(level);
const start = ponceTrialSpawn(level, env);
const ride = (frames) => followLineScript(strip.points, start, env, { frames, cruise: 8 }).script;
const route = ride(774);
const software = process.argv.includes("--software");
const shotsOnly = process.argv.includes("--shots-only");
mkdirSync(out, { recursive: true });

const server = await createServer({ root, server: { host: "127.0.0.1", port: 5191, strictPort: true }, logLevel: "silent" });
await server.listen();
let browser;

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * fraction) - 1];
}

async function preview(quality, contextOptions) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  const url = `http://127.0.0.1:5191/?level=beltline&ponce=before&quality=${quality}&governor=0&mute=1`;
  await page.goto(url);
  await page.getByRole("button", { name: "After", exact: true }).waitFor();
  await page.waitForFunction(() => {
    const game = window.__atl;
    return game?.frames > 30 && game.skaterModel.loaded && game.level.props.loaded && game.level.landmarks.towers === 2
      && !document.querySelector('[data-variant="after"]').disabled;
  }, null, { timeout: 60000 });
  await page.mouse.click(10, 600);
  return {
    context, page, errors,
    device: await page.evaluate(() => ({ gpu: __atl.gpu, viewport: [innerWidth, innerHeight], render: __atl.render, look: __atl.look })),
  };
}

async function variant(page, label) {
  const button = page.getByRole("button", { name: label, exact: true });
  await button.click();
  assert.equal(await button.getAttribute("aria-pressed"), "true");
  assert.equal(new URL(page.url()).searchParams.get("ponce"), label.toLowerCase());
  await page.evaluate(() => document.activeElement.blur());
}

async function measure(page, label) {
  await variant(page, label);
  await page.waitForTimeout(400);
  const load = loadavg()[0];
  const sample = await page.evaluate(async ({ route, start }) => {
    const stats = [];
    let request;
    function collect() {
      stats.push(__atl.rendererInfo);
      request = requestAnimationFrame(collect);
    }
    __atl.fps.start();
    request = requestAnimationFrame(collect);
    const end = await __atl.runScript(route, start);
    const frameMs = __atl.fps.stop();
    cancelAnimationFrame(request);
    return { position: end.position, colliders: __atl.physics.colliderCount, frameMs, stats };
  }, { route, start });
  const distance = projectOnLine(strip.points, sample.position[0], sample.position[2]).s - startDistance;
  assert.ok(distance > 97 && distance < 104, `The game must ride roughly 100 m. Rode ${distance.toFixed(2)} m.`);
  return {
    variant: label.toLowerCase(), load, position: sample.position, colliders: sample.colliders, distance,
    frames: sample.frameMs.length, medianFps: 1000 / percentile(sample.frameMs, 0.5), p95Ms: percentile(sample.frameMs, 0.95),
    medianDraws: percentile(sample.stats.map((value) => value.calls), 0.5),
    medianTriangles: percentile(sample.stats.map((value) => value.triangles), 0.5),
  };
}

async function checkControls(page) {
  await page.getByRole("button", { name: "Restart stretch" }).click();
  await page.keyboard.down("w");
  try {
    await page.waitForFunction((z) => __atl.skater.position[2] > z + 3, start.position[2]);
    const tick = await page.evaluate(() => __atl.skater.tick);
    await page.keyboard.press("v");
    await page.waitForFunction((beforeTick) => __atl.skater.tick > beforeTick + 5, tick);
    assert.equal(await page.getByRole("button", { name: "After", exact: true }).getAttribute("aria-pressed"), "true");
    assert.ok(await page.evaluate((z) => __atl.skater.position[2] > z + 3, start.position[2]));
  } finally {
    await page.keyboard.up("w");
  }
  await page.getByRole("button", { name: "Restart stretch" }).click();
  assert.ok(await page.evaluate((z) => Math.abs(__atl.skater.position[2] - z) < 0.1, start.position[2]));
}

async function capture(page, label) {
  await variant(page, label);
  await page.getByRole("button", { name: "Restart stretch" }).click();
  await page.locator(".ponce-trial output").filter({ hasText: "FPS" }).waitFor();
  await page.screenshot({ path: resolve(out, `approach-${label.toLowerCase()}.png`) });
  // Use the normal chase camera's drag to look right toward the market.
  await page.mouse.move(585, 365);
  await page.mouse.down();
  await page.mouse.move(706, 345);
  await page.mouse.up();
  await page.waitForTimeout(325);
  await page.screenshot({ path: resolve(out, `market-${label.toLowerCase()}.png`) });
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage",
    ...(software ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]),
  ] });
  const configurations = [
    ["high", { viewport: { width: 1280, height: 720 } }],
    ["phone", { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ];
  const report = { browser: browser.version(), governor: false, rides: {} };
  for (const [quality, contextOptions] of configurations) {
    const { context, page, errors, device } = await preview(quality, contextOptions);
    try {
      if (quality === "high") {
        await checkControls(page);
        await capture(page, "Before");
        await capture(page, "After");
      } else {
        const after = page.getByRole("button", { name: "After", exact: true });
        await after.tap({ timeout: 6000 });
        assert.equal(await after.getAttribute("aria-pressed"), "true");
        await page.locator(".ponce-trial output").filter({ hasText: "FPS" }).waitFor();
        await page.screenshot({ path: resolve(out, "phone-after.png") });
      }
      console.log(`${quality}: ${device.gpu}`);
      const rows = [];
      for (const label of shotsOnly ? [] : ["Before", "After", "After", "Before"]) {
        const sample = await measure(page, label);
        if (rows.length) {
          assert.equal(sample.colliders, rows[0].colliders);
          assert.ok(Math.hypot(...sample.position.map((n, i) => n - rows[0].position[i])) < 0.01);
        }
        rows.push(sample);
        console.log(`${label}: ${sample.distance.toFixed(1)} m, ${sample.medianFps.toFixed(1)} FPS, ${sample.p95Ms.toFixed(1)} ms p95`);
      }
      assert.deepEqual(errors, []);
      report.rides[quality] = { device, rows };
    } finally {
      await context.close();
    }
  }
  if (!shotsOnly) writeFileSync(resolve(out, "performance.json"), `${JSON.stringify(report, null, 2)}\n`);
} finally {
  await browser?.close();
  await server.close();
}
