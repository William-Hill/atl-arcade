import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { plans } from "./routes.mjs";
import { gameUrl, launchBrowser, openCapture, startRide, stepRide } from "./capture-session.mjs";

const outDir = process.argv[2];
const production = process.env.ZONE7_PREVIEW_URL ?? "http://127.0.0.1:5378/";
if (!outDir) throw new Error("Usage: node scripts/zone7/verify-package.mjs <report-dir>");
mkdirSync(outDir, { recursive: true });

const browser = await launchBrowser();
const evidence = { browser: browser.version(), runs: [] };
try {
  for (const [mode, url, query] of [["production", production, ""], ["compoundSeam", gameUrl, "&mcgruder=after"]]) {
    const { page, errors } = await openCapture(browser, query, undefined, url);
    if (mode === "production") assert.ok(await page.locator('script[src^="/assets/main-"]').count());
    else {
      await page.waitForFunction(() => document.querySelector("[data-variant=after]")?.getAttribute("aria-pressed") === "true",
        null, { polling: 50 });
    }

    const plan = plans.seamToKrog();
    await startRide(page, plan.script, plan.spawn, plan.speed);
    await stepRide(page, 1);
    await page.waitForFunction(() => __atl.level.zone7["irwin-krog"] === "ready", null, { polling: 50 });
    const seam = await stepRide(page, 18);
    if (mode === "compoundSeam") await page.screenshot({ path: join(outDir, "mcgruder-join.jpg"), quality: 92 });
    // Use the game harness's completed script state. Any following idle tick
    // can keep rolling and is outside the script.
    await stepRide(page, plan.frames - 17);
    const end = await page.evaluate(() => window.captureRideResult);
    assert.deepEqual(end.position, plan.expected);
    assert.equal(end.stats.respawns, 0);
    assert.equal(end.stats.falls, 0);
    assert.deepEqual(errors, []);
    evidence.runs.push({ mode, url, seam: seam.position, end: end.position, stats: end.stats });
    console.log(mode, end.position);
    await page.close();
  }
  writeFileSync(join(outDir, "packaging-smoke.json"), JSON.stringify(evidence, null, 2) + "\n");
} finally {
  await browser.close();
}
