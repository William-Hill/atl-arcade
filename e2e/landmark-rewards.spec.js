import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.setTimeout(180000);
const query = "/?level=beltline&intro=0&teach=0&mute=1&quality=phone&callouts=0&cars=0&npcs=0&peds=0&touch=1";
const ready = page => page.waitForFunction(() => window.__atl?.ready && __atl.frames > 4);
const score = page => page.evaluate(() => ({
  run: __atl.run.combo.score, hud: document.querySelector("#hud-score").textContent,
  json: __atl.goals.json.score, result: __atl.goals.results.score, medal: __atl.goals.results.medalScore,
  goal: __atl.goals.results.goals.find(g => g.type === "score").value, claims: __atl.goals.results.claimPoints,
}));
const totals = (value, claims) => ({ run: value, hud: value.toLocaleString("en-US"), json: value, result: value, medal: value, goal: value, claims });

for (const viewport of [{ width: 360, height: 640 }, { width: 667, height: 375 }]) {
  test.describe(`claim rewards at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });
    test("the fifth claim crosses silver once, the print survives replay, reset and reload", async ({ page }) => {
      await page.goto(query);
      await ready(page);
      const first = await page.evaluate(async () => {
        const a = __atl;
        a.capture.hold(60);
        const ids = a.landmarks.view().spots.filter(s => s.challenge).map(s => s.id);
        const fresh = a.landmarks.view().unlocks;
        for (const id of ids.slice(0, 4)) a.landmarks.claim(id);
        a.resetSkater();
        a.combo.score = 5800;
        a.landmarks.claim("freedom-parkway-bridge");
        a.landmarks.claim("freedom-parkway-bridge");
        await a.capture.step(1);
        return { fresh, claims: a.landmarks.run().claimed, score: a.goals.json.score };
      });
      expect(first).toEqual({ fresh: { at: [5, 10, 13], unlocked: 0 }, claims: [{ id: "freedom-parkway-bridge", points: 200, first: true }], score: 6000 });
      // Goal confirmation holds the banner. Advance through the queue.
      await page.evaluate(async () => { __atl.capture.hold(15); await __atl.capture.step(48); });
      await expect(page.locator("#landmark-banner")).toContainText("+200 · Print in Guide");
      await expect(page.locator("#landmark-banner")).toBeInViewport({ ratio: 1 });
      const banner = await page.locator("#landmark-banner").boundingBox();
      const style = await page.locator(".hud-style").boundingBox();
      expect(banner.x >= style.x + style.width || banner.y >= style.y + style.height).toBe(true);
      expect(await score(page)).toEqual(totals(6000, 200));
      await expect(page.locator("#hud-goals [data-goal=score]")).toHaveAttribute("data-done", "1");
      await page.evaluate(async () => { __atl.goals.setTimeLeft(0); await __atl.capture.step(26); });
      expect(await score(page)).toEqual(totals(6000, 200));
      expect(await page.evaluate(() => __atl.events.filter(e => e.type === "run-end").map(e => e.score))).toEqual([6000]);
      await expect(page.locator("#results-score")).toHaveText("6,000");
      await expect(page.locator("#results-medal")).toContainText("Silver medal");
      await expect(page.locator(".results-claim-credit")).toHaveText("200 pts included · 1/3 prints in Guide");
      await expect(page.locator("#settings-toggle")).toBeHidden();
      expect(await page.evaluate(() => {
        const panel = document.querySelector(".results-card");
        const score = document.querySelector("#results-score");
        const r = score.getBoundingClientRect();
        return panel.scrollWidth === panel.clientWidth && document.elementFromPoint(r.right - 10, r.top + r.height / 2) === score;
      })).toBe(true);
      await page.locator("#results-replay").tap();
      await page.evaluate(async () => { __atl.landmarks.claim("freedom-parkway-bridge"); await __atl.capture.step(); });
      expect(await score(page)).toEqual(totals(0, 0));
      await expect(page.locator("#settings-toggle")).toBeVisible();
      await page.evaluate(async () => {
        __atl.combo.score = 100;
        for (const s of __atl.landmarks.view().spots) __atl.landmarks.claim(s.id);
        await __atl.capture.step(2);
      });
      expect(await score(page)).toEqual(totals(1100, 1000));
      await page.locator("#settings-toggle").tap();
      await page.locator("#settings-reset").tap();
      await page.locator("#settings-reset-yes").tap();
      await expect(page.locator("#settings-status")).toHaveText("Progress reset.");
      await page.keyboard.press("Escape");
      await page.evaluate(() => __atl.capture.step());
      expect(await score(page)).toEqual(totals(100, 0));
      await page.reload();
      await ready(page);
      await page.keyboard.press("m");
      await page.locator("#fullmap-tab-guide").tap();
      await expect(page.locator(".fullmap-guide-claimed")).toHaveText("0 of 13 claimed");
      const prints = page.locator(".guide-prints button");
      await expect(prints).toHaveCount(3);
      const files = [];
      for (const button of await prints.all()) {
        const pending = page.waitForEvent("download");
        await button.tap();
        const download = await pending;
        const data = await readFile(await download.path());
        expect(data.subarray(0, 3).toString("hex")).toBe("ffd8ff");
        expect(data.length).toBeGreaterThan(10000);
        files.push(download.suggestedFilename());
      }
      expect(files).toEqual(["skate-atl-mural.jpg", "rink-mural.jpg", "shine-mural.jpg"]);
    });
  });
}

test("Tour pays all thirteen first claims without the timed cap", async ({ page }) => {
  await page.goto(query + "&run=tour");
  await ready(page);
  await page.evaluate(async () => {
    __atl.capture.hold(60);
    for (const s of __atl.landmarks.view().spots) __atl.landmarks.claim(s.id);
    await __atl.capture.step(2);
  });
  await expect(page.locator("#hud-score")).toHaveText("4,000");
  expect(await page.evaluate(() => __atl.goals)).toBeNull();
});
