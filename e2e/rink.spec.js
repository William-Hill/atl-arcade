import { test, expect } from "@playwright/test";

// Alternate the two neutral dances. Rolling between dances banks each link.
// Use the actual controller, fixed-step loop, combo and results (#19).
const session = Array.from({ length: 5 }, (_, i) => {
  const button = i % 2 ? "style2" : "style1";
  return [
    { frames: 23, input: { push: true } },
    { frames: 1, input: { [button]: true, flick: { [button]: "n" } } },
    { frames: 106, input: {} },
  ];
}).flat();

for (const phone of [false, true]) {
  const id = phone ? "phone" : "desktop";
  test.describe("rink " + id, () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test("the follow camera stays inside the gallery", async ({ page }, info) => {
      test.setTimeout(150000);
      await page.goto("/?level=rink&look=toon&governor=0&mute=1&quality=" + (phone ? "phone" : "low"));
      await page.waitForFunction(() => window.__atl?.ready && window.__atl.skaterModel.loaded && window.__atl.frames > 5);
      await page.evaluate(() => window.__atl.capture.hold(12));
      for (const [x, z, yaw] of [[0, 13.2, Math.PI / 2], [23.2, 0, Math.PI], [0, -13.2, -Math.PI / 2], [-23.2, 0, 0]]) {
        const positions = await page.evaluate(async ({ x, z, yaw }) => {
          const a = window.__atl;
          await a.runScript([], { position: [x, 0, z], yaw });
          const samples = [];
          for (let i = 0; i < 12; i++) {
            await a.capture.step(1);
            samples.push(a.cameraPosition);
          }
          return samples;
        }, { x, z, yaw });
        await page.screenshot({ path: info.outputPath("gallery-" + x + "-" + z + ".png") });
        const radii = positions.map(([cx, , cz]) => Math.hypot(cx / 24, cz / 14));
        expect.soft(Math.max(...radii), "gallery at " + [x, z]).toBeLessThan(1);
      }
    });

    test("a dance run clears the finale and resets on replay", async ({ page }, testInfo) => {
      test.setTimeout(240000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", { value: { writeText: text => { window.copied = text; } } });
      });
      await page.goto("/?level=rink&look=toon&governor=0&mute=1&quality=" + (phone ? "phone" : "low"));
      await page.waitForFunction(() => window.__atl?.ready && window.__atl.skaterModel.loaded && window.__atl.frames > 5, null, { timeout: 90000 });
      expect(await page.evaluate(() => window.__atl.level.name)).toBe("rink");
      const scene = await page.evaluate(() => window.__atl.level.rink);
      expect(scene.people).toBeGreaterThan(100);
      expect(scene.lights).toBeGreaterThan(0);
      await expect(page.locator("#hud-goals .hud-goal-chip")).toHaveCount(3);
      await expect(page.locator("#hud-goal")).toContainText("2× dance points");
      if (phone) {
        const controls = page.locator("#skater-select");
        const chips = await page.locator("#hud-goals").boundingBox();
        const select = await controls.boundingBox();
        expect(chips.y).toBeGreaterThan(select.y + select.height);
        expect(chips.y + chips.height).toBeLessThan(200);
      }
      await page.evaluate(async (script) => {
        const a = window.__atl;
        a.capture.hold(12);
        window.__dance = a.runScript(script);
        await a.capture.step(38);
      }, session);
      await page.screenshot({ path: testInfo.outputPath("rink-" + id + ".png") });
      const results = await page.evaluate(async () => {
        const a = window.__atl;
        await a.capture.step(100);
        await window.__dance;
        const current = a.goals.json;
        // Advance the quiet tail, then let the normal timer expire.
        a.goals.setTimeLeft(0.5);
        a.capture.release();
        return current;
      });
      expect(results).toMatchObject({ dances: 5, variety: 2, dancePoints: 1500, score: 1500 });
      await page.waitForFunction(() => window.__atl.goals.shown, null, { timeout: 60000 });
      expect(await page.evaluate(() => window.__atl.goals.results)).toMatchObject({ completed: 3, total: 3, medal: "bronze" });
      await expect(page.locator("#results")).toContainText("Rink finale");
      await expect(page.locator("#results-rink")).toHaveCount(0);
      await expect(page.locator("#results .results-card")).toHaveCSS("opacity", "1", { timeout: 20000 });
      const copy = page.getByRole("button", { name: "Copy run link" });
      if (phone) await copy.tap();
      else await copy.press("Enter");
      await expect(page.getByText("Run link copied")).toBeVisible();
      expect(await page.evaluate(() => window.copied)).toBe("https://skate-atl.vercel.app/api/run?level=rink&score=1500");
      await page.locator(".results-top").click();
      await expect(page.locator("#results-board")).toBeFocused();
      await expect(page.locator("#results-board li")).toHaveCount(1);
      await expect(page.locator("#results-board [role=status]")).toHaveText("This device · #1");
      await expect(page.locator("#results-board strong")).toHaveText(await page.locator("#results-score").innerText());
      await page.screenshot({ path: testInfo.outputPath("rink-finish.png") });
      await page.locator("#results-replay").click();
      await expect(page.locator("#results")).toBeHidden();
      expect(await page.evaluate(() => window.__atl.goals.json)).toMatchObject({ dances: 0, variety: 0, dancePoints: 0, score: 0 });
      expect(errors).toEqual([]);
    });
  });
}

test("an opt-in Eastside finish leads to the rink", async ({ page }) => {
  test.setTimeout(300000);
  await page.goto("/?level=beltline&rink=1&mute=1&look=toon&quality=low&governor=0");
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  await page.evaluate(() => window.__atl.goals.setTimeLeft(0));
  await expect(page.locator("#results-rink")).toBeVisible({ timeout: 90000 });
  await expect(page.locator("#results .results-card")).toHaveCSS("opacity", "1", { timeout: 20000 });
  for (const id of ["#results-replay", "#results-tour", ".results-copy", ".results-top"]) {
    await expect(page.locator(id)).toBeEnabled();
  }
  await page.locator("#results-rink").press("Enter");
  await page.waitForURL(/level=rink/);
  await page.waitForFunction(() => window.__atl?.level.name === "rink", null, { timeout: 60000 });
});

test("blocked device storage keeps rink scores for the session", async ({ page }) => {
  test.setTimeout(150000);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage blocked", "SecurityError"); },
    });
  });
  await page.goto("/?level=rink&look=toon&quality=low&mute=1");
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 5, null, { timeout: 90000 });
  for (const count of [1, 2]) {
    await page.evaluate(() => window.__atl.goals.setTimeLeft(0));
    await expect(page.locator("#results .results-card")).toHaveCSS("opacity", "1", { timeout: 20000 });
    await expect(page.locator("#results-board [role=status]")).toContainText("This session", { timeout: 20000 });
    await expect(page.locator("#results-board li")).toHaveCount(count);
    await page.locator("#results-replay").click();
    await expect(page.locator("#results")).toBeHidden();
  }
});

test("the default fixed camera sits below the rink ceiling and inside the boards", async ({ page }, info) => {
  await page.goto("/?level=rink&view=fixed&look=toon&mute=1&quality=low");
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.skaterModel.loaded && window.__atl.frames > 5);
  const [x, y, z] = await page.evaluate(() => window.__atl.cameraPosition);
  expect(Math.hypot(x / 24, z / 14)).toBeLessThan(1);
  expect(y).toBeLessThan(9);
  expect(y).toBeGreaterThan(1.3);
  await page.screenshot({ path: info.outputPath("rink-fixed.png") });
});
