// Usage and baseline reconstruction in README.md. Derived from Pass 17.
import { preview } from "vite";
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { rideIntoGap, startAt } from "../../../../e2e/landmark-rides.js";

const [label, dist] = process.argv.slice(2);
assert.match(label, /^(before|after)$/);
const port = Number(process.env.E2E_PORT ?? 5421);
const out = name => resolve(import.meta.dirname, label + "-" + name);
const ride = rideIntoGap("freedom-parkway-bridge", startAt(336, 45, Math.PI / 2));
const server = await preview({ build: { outDir: resolve(dist) }, logLevel: "error", preview: { port, strictPort: true } });
const browser = await chromium.launch({ headless: true, channel: "chromium",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] });
const results = { version: browser.version(), cases: [], errors: [] };

function stats(samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const pct = p => sorted[Math.ceil(p * samples.length) - 1];
  return { fps: +(1000 * samples.length / samples.reduce((a, b) => a + b)).toFixed(2),
    p95: pct(.95), p99: pct(.99), worst: pct(1), over25: samples.filter(x => x > 25).length, samples };
}

try {
  for (const quality of ["high", "phone"]) {
    const phone = quality === "phone";
    const viewport = phone ? { width: 360, height: 640 } : { width: 1920, height: 1080 };
    const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
    page.on("pageerror", err => results.errors.push(String(err)));
    const shot = name => page.screenshot({ path: out(quality + "-" + name + ".jpg"), quality: 82 });
    const query = new URLSearchParams({ level: "beltline-eastside", quality, cars: 0, npcs: 0, peds: 0,
      mute: 1, governor: 0, weather: "clear", time: 14, date: "06-21", buildin: 0, intro: 0, teach: 0 });
    await page.addInitScript(() => {
      const claimed = ["ponce-city-market", "ford-factory-lofts", "new-realm-brewing", "studioplex"];
      localStorage.setItem("atl.landmarks", JSON.stringify({ v: 1, levels: { "beltline-eastside": { claimed, found: claimed, outfits: 0 } } }));
      const stamps = window.startup = [];
      function tick(t) {
        if (window.__atl?.frames) stamps.push(t);
        if (stamps.length <= 120) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await page.goto("http://localhost:" + port + "/?" + query);
    await page.waitForFunction(() => window.startup.length === 121 && __atl.level.props?.loaded && __atl.skaterModel.loaded, null, { timeout: 90000 });
    const meta = await page.evaluate(async ({ start, script }) => {
      const a = __atl;
      a.capture.hold(60);
      a.resetSkater(start.position, start.yaw);
      await a.capture.step(180);
      const samples = [], poses = [];
      let prev;
      const first = a.frames;
      await new Promise(done => {
        function tick(t) {
          if (prev === undefined) {
            a.runScript(script, start);
            a.combo.score = 5800;
            a.capture.step(300);
          } else samples.push(+(t - prev).toFixed(2));
          prev = t;
          if ([0, 120, 211, 300].includes(samples.length)) poses.push({ tick: a.run.tick, camera: a.cameraPosition, skater: a.skater.position });
          if (samples.length === 300) return done();
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      return { gpu: a.gpu, tier: a.quality, readyMs: startup[0], frames: a.frames - first,
        startup: startup.slice(1).map((t, i) => +(t - startup[i]).toFixed(2)), ride: samples, poses,
        events: a.events.filter(e => ["bank","landmark-claimed"].includes(e.type)),
        styleGap: document.querySelector(".co-card").getBoundingClientRect().top - document.querySelector(".hud-style").getBoundingClientRect().bottom,
        hud: document.querySelector("#hud-score").textContent, goal: document.querySelector('[data-goal="score"]').textContent,
        callout: document.querySelector("#callout").innerText, json: a.goals.json };
    }, ride);
    assert.equal(meta.frames, 300);
    assert.ok(meta.events.some(e => e.type === "landmark-claimed" && e.points === 200));
    meta.startup = stats(meta.startup);
    meta.ride = stats(meta.ride);
    const entry = { quality, viewport, query: String(query), ...meta };
    results.cases.push(entry);
    await shot("claim");
    entry.results = await page.evaluate(async () => {
      __atl.goals.setTimeLeft(0);
      await __atl.capture.step(330);
      return { ...__atl.goals.results, text: document.querySelector("#results").innerText };
    });
    assert.ok(entry.results.text.includes("Skate again"));
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".results-card")).opacity === "1");
    entry.results.layout = await page.evaluate(() => {
      const score = document.querySelector("#results-score");
      const box = score.getBoundingClientRect();
      const panel = document.querySelector(".results-card");
      const over = document.elementsFromPoint(box.right - 8, box.top + 3);
      return { scoreTop: box.top, covering: over.slice(0, over.indexOf(score)).map(e => e.id || e.className),
        overflowX: panel.scrollWidth - panel.clientWidth, overflowY: panel.scrollHeight - panel.clientHeight };
    });
    if (label === "after") {
      assert.deepEqual(entry.results.layout.covering, []);
      assert.equal(entry.results.layout.overflowX, 0);
      assert.equal(entry.hud, "6,050");
      assert.equal(entry.results.score, 6050);
      assert.equal(entry.results.medalScore, 6050);
      assert.equal(entry.results.medal, "silver");
      assert.ok(entry.results.goals.find(g => g.type === "score").done);
    }
    await shot("results");
    await page.evaluate(async () => {
      __atl.goals.replay();
      __atl.resetSkater(__atl.facts.cards[0].position, 0);
      await __atl.capture.step(150);
    });
    assert.equal(await page.evaluate(() => __atl.facts.collected), 1);
    await page.keyboard.press("m");
    await page.locator("#fullmap-tab-guide").click();
    await page.evaluate(() => __atl.capture.step(3));
    await shot("guide");
    if (label === "after") {
      assert.equal(await page.locator(".guide-prints button").count(), 1);
      assert.equal(await page.locator(".guide-trail .trail-check").count(), 1);
    }
    await page.keyboard.press("Escape");
    await page.evaluate(async () => {
      __atl.goals.setTimeLeft(0);
      await __atl.capture.step(330);
    });
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".results-card")).opacity === "1");
    await shot("finds");
    entry.pickup = await page.evaluate(() => {
      const panel = document.querySelector(".results-card");
      const found = panel.querySelector(".results-finds [data-trail]");
      return { score: __atl.goals.results.score, cards: __atl.goals.json.cards,
        text: found?.innerText, source: found?.querySelector("a")?.href,
        overflowX: panel.scrollWidth - panel.clientWidth, overflowY: panel.scrollHeight - panel.clientHeight };
    });
    if (label === "after") {
      assert.equal(entry.pickup.cards, 1);
      assert.equal(entry.pickup.score, 250);
      assert.ok(entry.pickup.text.includes(await page.evaluate(() => __atl.facts.cards[0].text)));
      assert.equal(entry.pickup.source, await page.evaluate(() => __atl.facts.cards[0].sourceUrl));
      assert.equal(entry.pickup.overflowX, 0);
    }
    console.log(quality, meta.gpu, meta.ride.fps, meta.hud, meta.goal, meta.callout, entry.results.text);
    await page.close();
  }
  if (label === "after") {
    const baseline = JSON.parse(readFileSync(resolve(import.meta.dirname, "before-rides.json")));
    for (const [i, entry] of results.cases.entries()) {
      const before = baseline.cases[i];
      for (const key of ["gpu", "query", "viewport", "poses", "events", "json"]) assert.deepEqual(entry[key], before[key]);
      assert.equal(entry.results.score, before.results.score);
      assert.equal(entry.results.medal, before.results.medal);
    }
  }
  writeFileSync(out("rides.json"), JSON.stringify(results, null, 2) + "\n");
  assert.deepEqual(results.errors, []);
} finally {
  await browser.close();
  server.httpServer.close();
}
