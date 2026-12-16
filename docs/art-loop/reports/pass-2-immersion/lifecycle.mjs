// From the repo root, start Vite on 127.0.0.1:5212 and run this file with Node.
// Count actual Web Audio loop starts and endings, excluding beat one-shots.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    window.loops = { live: 0, peak: 0, started: 0 };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) {
        loops.started++;
        loops.peak = Math.max(loops.peak, ++loops.live);
        this.addEventListener("ended", () => loops.live--, { once: true });
      }
      return start.apply(this, args);
    };
  });
  for (const mute of [1, 0]) {
    console.log("Loading practice park with mute =", mute);
    await page.goto("http://127.0.0.1:5212/?level=greybox&run=free&quality=low&intro=0&music=0&mute=" + mute);
    await page.waitForFunction(() => window.__atl?.ready && __atl.frames > 5);
    assert.equal(await page.evaluate(() => loops.started), 0);
    await page.keyboard.press("Shift");
    await page.waitForFunction(() => __atl.beat.running);
    const count = n => page.waitForFunction(n => loops.live === n, n);
    await page.evaluate(() => { window.scriptDone = false; __atl.runScript([{ frames: 30, input: { push: true } }]).then(() => { window.scriptDone = true; }); });
    await page.waitForFunction(() => window.scriptDone);
    if (mute) {
      assert.equal(await page.evaluate(() => loops.started), 0);
      continue;
    }
    await count(3);
    await page.evaluate(() => {
      for (let i = 0; i < 50; i++) __atl.resetSkater();
    });
    await count(3);
    await page.evaluate(() => __atl.settings.open());
    await count(0);
    await page.evaluate(() => __atl.settings.close());
    await count(3);
    // A synthetic visibility event also exercises the handler in headless mode.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await count(0);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await count(3);
    await page.evaluate(() => { __atl.beat.muted = true; });
    await count(0);
    const graph = await page.evaluate(() => loops);
    console.log(graph);
    assert.equal(graph.peak, 3);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
