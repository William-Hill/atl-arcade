import { expect, test } from "@playwright/test";

// Capture mode (?capture=1, src/ui/capture.js): no DOM game UI, the held
// clock, and the portrait framing (sim/camera.js framingFor).

// quality=low: these check the UI and the clock, not the look, and the
// capture default (high) is slow on a software GPU.
async function ready(page, query) {
  await page.goto(`/?level=beltline-eastside&quality=low${query}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 60000 });
}

test("capture mode hides the game UI, keeps the credit, and skips the intro", async ({ page }) => {
  await page.setViewportSize({ width: 405, height: 720 });
  await ready(page, "&capture=1");
  expect(await page.evaluate(() => window.__atl.capture.on)).toBe(true);
  expect(await page.evaluate(() => window.__atl.front.phase)).toBe("play");
  await expect(page.locator("#hud")).toBeHidden();
  await expect(page.locator("#attribution .attr-short")).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.body).cursor)).toBe("none");
});

test("capture mode shows the photo panel and the full map when a key opens them", async ({ page }) => {
  await ready(page, "&capture=1");
  await expect(page.locator("#photo-panel")).toBeHidden();
  await page.keyboard.press("p");
  await expect(page.locator("#photo-panel")).toBeVisible();
  await expect(page.locator("#photo-toggle")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#photo-panel")).toBeHidden();
  await page.keyboard.press("m");
  await expect(page.locator("#fullmap")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#fullmap")).toBeHidden();
  await expect(page.locator("#hud")).toBeHidden();
});

test("the held clock draws exactly the frames that capture.step asks for", async ({ page }) => {
  await ready(page, "&capture=1");
  const out = await page.evaluate(async () => {
    const a = window.__atl;
    a.capture.hold(30);
    await new Promise((r) => setTimeout(r, 50));
    const before = a.frames;
    await new Promise((r) => setTimeout(r, 300));
    const idle = a.frames - before;
    await a.capture.step(5);
    const stepped = a.frames - before;
    const held = a.capture.held;
    a.capture.release();
    return { idle, stepped, held };
  });
  expect(out.idle).toBe(0);
  expect(out.stepped).toBe(5);
  expect(out.held.pending).toBe(0);
});

test("a portrait screen frames the skater in the lower half", async ({ page }) => {
  await page.setViewportSize({ width: 405, height: 720 });
  await ready(page, "&capture=1&camfx=0");
  await page.waitForTimeout(1500); // the follow camera settles
  const y = await page.evaluate(() => window.__atl.projectSkater().y);
  // NDC y: +1 is the top. The skater's hips sit below the middle.
  expect(y).toBeLessThan(-0.15);
  expect(y).toBeGreaterThan(-0.8);
  // A reset starts at the portrait pose (4.5 m behind), not at the
  // landscape pose (5.6 m).
  const behind = await page.evaluate(() => {
    const a = window.__atl;
    a.resetSkater();
    const c = a.cameraState.position;
    const s = a.skater.position;
    return Math.hypot(c[0] - s[0], c[2] - s[2]);
  });
  expect(behind).toBeCloseTo(4.5, 1);
});
