import { expect, test } from "@playwright/test";

// The build-in (src/render/build-in.js): the buildings land one by one when
// the level loads, with a counter. It is off in an automated browser, so
// ?buildin=1 turns it on here. ?buildinhold=<seconds> holds its clock from
// the first frame, so a slow load does not finish the flight first.
// Screenshots: e2e/__screenshots__/build-in-*.png.

const SHOTS = "e2e/__screenshots__";

async function load(page, query) {
  await page.goto(`/?level=beltline-eastside&mute=1${query}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 60000 });
}

// 300 s for each test: with no GPU (SwiftShader) the level draws about 1 frame
// a second, and the default 30 s limit ended tests that pass with more time
// (#519, reports/playwright-519).
test.describe.configure({ timeout: 300000 });

test("is off in an automated browser", async ({ page }) => {
  await load(page, "");
  expect(await page.evaluate(() => window.__atl.buildIn)).toBeNull();
  await expect(page.locator("#build-in-counter")).toHaveCount(0);
});

test("counts every building, then goes away", async ({ page }) => {
  await load(page, "&buildin=1&buildinhold=0");
  const start = await page.evaluate(() => window.__atl.buildIn);
  expect(start.landed).toBe(0);
  expect(start.total).toBeGreaterThan(1000);
  expect(start.meshes).toBeGreaterThan(50);
  expect(start.intro).toMatchObject({ weight: 0, done: false, skipped: false, cut: 1 });
  await expect(page.locator("#build-in-counter")).toContainText(`/ ${start.total.toLocaleString("en-US")} buildings`);
  await page.screenshot({ path: `${SHOTS}/build-in-1-start.png` });

  // The counter must not cover a HUD item.
  const overlaps = await page.evaluate(() => {
    const counter = document.getElementById("build-in-counter").getBoundingClientRect();
    const others = ["#hud-score", ".hud-timer", "#hud-hint", ".hud-style", "#hud-pulse", "#attribution", "#skater-select", "#minimap", "#photo-toggle"];
    return others.filter((sel) => {
      const el = document.querySelector(sel);
      if (!el || getComputedStyle(el).display === "none") return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.left < counter.right && counter.left < r.right && r.top < counter.bottom && counter.top < r.bottom;
    });
  });
  expect(overlaps).toEqual([]);

  await page.evaluate(() => window.__atl.holdBuildIn(1.5));
  await page.waitForFunction(() => window.__atl.buildIn.seconds === 1.5);
  const mid = await page.evaluate(() => window.__atl.buildIn);
  expect(mid.landed).toBeGreaterThan(0);
  expect(mid.landed).toBeLessThan(mid.total);
  await page.screenshot({ path: `${SHOTS}/build-in-2-landing.png` });

  await page.evaluate(() => window.__atl.holdBuildIn(null));
  await page.waitForFunction(() => window.__atl.buildIn.finished, null, { timeout: 30000 });
  const end = await page.evaluate(() => window.__atl.buildIn);
  expect(end.landed).toBe(end.total);
  expect(end.intro.done).toBe(true);
  expect(end.intro.cut).toBe(0);
  await page.screenshot({ path: `${SHOTS}/build-in-3-done.png` });
  await expect(page.locator("#build-in-counter")).toHaveCount(0, { timeout: 5000 });
});

test("a key makes the opening camera fly down fast", async ({ page }) => {
  await load(page, "&buildin=1&buildinhold=2");
  expect((await page.evaluate(() => window.__atl.buildIn.intro)).done).toBe(false);
  await page.keyboard.press("KeyW");
  await page.waitForFunction(() => window.__atl.buildIn.intro.skipped);
  await page.evaluate(() => window.__atl.holdBuildIn(3));
  await page.waitForFunction(() => window.__atl.buildIn.intro.done);
  // The buildings keep landing on their own clock.
  expect((await page.evaluate(() => window.__atl.buildIn)).landed).toBeLessThan(1042);
});

test("reduced motion: the buildings land, but the camera does not fly", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await load(page, "&buildin=1&buildinhold=2");
  const state = await page.evaluate(() => window.__atl.buildIn);
  expect(state.seconds).toBe(2);
  expect(state.intro).toBeNull();
  await page.screenshot({ path: `${SHOTS}/build-in-reduced-motion.png` });
});
