// Isolate steady play after the Ponce overlay has arrived on High.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { cameraRide } from "../../../../e2e/ponce-camera-rides.js";

const ride = cameraRide("turnBack");
const url = "http://localhost:5224/?level=beltline-eastside&quality=high&skater=marcus&capture=1&run=free&weather=clear&time=14&npcseed=1";
const browser = await chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
const data = { url };
try {
  for (const phase of ["after", "before"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    // Keep Vite's resolved import URLs. Only this camera module changed.
    const path = "src/render/follow-camera.js";
    const source = execFileSync("git", ["show", (phase === "before" ? "93640ede" : "HEAD") + ":" + path], { encoding: "utf8" });
    const marker = "export function createFollowCamera(";
    assert.ok(source.includes(marker));
    let served = false;
    await page.route("**/src/render/follow-camera.js*", async route => {
      const response = await route.fetch();
      const current = await response.text();
      assert.ok(current.includes(marker));
      await route.fulfill({ response, body: current.slice(0, current.indexOf(marker)) + source.slice(source.indexOf(marker)) });
      served = true;
    });
    await page.goto(url);
    await page.waitForFunction(() => {
      const a = window.__atl;
      return a?.frames > 5 && a.skaterModel.loaded && a.level.props.loaded && a.level.skateObjects.view.loaded;
    }, null, { timeout: 120000 });
    assert.ok(served);
    data[phase] = await page.evaluate(async ({ script, start, ticks }) => {
      const a = window.__atl;
      const readyMs = performance.now();
      a.capture.hold(60);
      const startRide = () => a.runScript(script, start);
      const mark = () => performance.getEntriesByName("atl:eastside-zone-1-art")[0]?.startTime;
      for (let i = 0; i < 5; i++) {
        startRide();
        await a.capture.step(ticks);
        if (mark() && i >= 1) break;
      }
      if (!mark()) throw Error("Ponce art did not finish loading");
      const runs = [];
      for (let i = 0; i < 3; i++) {
        startRide();
        const times = [];
        await new Promise(resolve => {
          function frame(t) {
            if (!times.length) a.capture.step(ticks);
            times.push(t);
            if (times.length > ticks) resolve();
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
        runs.push({ end: a.skater.position, ticks: a.skater.tick, ms: times.slice(1).map((t, i) => +(t - times[i]).toFixed(2)) });
      }
      return { gpu: a.gpu, readyMs, zoneMs: mark(), runs };
    }, ride);
    assert.deepEqual(errors, []);
    for (const r of data[phase].runs) {
      assert.equal(r.ticks, ride.ticks);
      assert.deepEqual(r.end, data.after.runs[0].end);
    }
    console.log(phase, data[phase].gpu, data[phase].runs.map(r => Math.max(...r.ms)));
    await page.close();
  }
  writeFileSync(process.argv[2] + "/repeat.json", JSON.stringify(data));
} finally {
  await browser.close();
}
