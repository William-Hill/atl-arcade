import { expect, test } from "@playwright/test";

// #21. End a real timed run with a banked hop. The deployment adapter is
// tested in isolation with a mock. These game-page tests never contact it.
for (const [device, width, height] of [["desktop", 1280, 720], ["portrait", 390, 844], ["landscape", 844, 390]]) {
  test.describe(device, () => {
    const touch = device !== "desktop";
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    test("results save the score once, show ten rankings and keep replay accessible", async ({ page }, testInfo) => {
      test.setTimeout(120000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/api/leaderboard**", (route) => {
        errors.push("Unexpected score upload");
        return route.abort();
      });
      await page.goto("/?level=greybox&skater=nia&mute=1&look=toon");
      await page.waitForFunction(() => window.__atl?.ready && window.__atl.skaterModel.loaded);
      const key = "atl.leaderboard.greybox";
      await page.evaluate(async (key) => {
        const rows = Array.from({ length: 10 }, (_, i) => ({
          score: (9 - i) * 10, initials: "MAR", createdAt: "2026-01-01T00:00:00Z",
        }));
        localStorage.setItem(key, JSON.stringify(rows));
        const a = window.__atl;
        a.capture.hold(60);
        const ride = a.runScript([{ frames: 45, input: { push: true } }, { frames: 1, input: { jump: true } }, { frames: 80, input: {} }]);
        await a.capture.step(130);
        await ride;
        a.goals.setTimeLeft(0);
        await a.capture.step(2);
      }, key);
      // Leaving during ROUND OVER must not lose the run. The panel has
      // not opened yet, and opening it later must not submit a second time.
      const finish = await page.evaluate((key) => {
        const g = window.__atl.goals;
        const saved = JSON.parse(localStorage.getItem(key));
        return { phase: g.phase, shown: g.shown, saved: saved.filter(row => row.initials === "NIA").map(row => row.score), score: g.results.score };
      }, key);
      expect(finish).toMatchObject({ phase: "stopping", shown: null, saved: [finish.score] });
      await page.evaluate(() => window.__atl.capture.step(168));
      const board = page.locator("#results-board");
      const replay = page.locator("#results-replay");
      await expect(replay).toBeFocused();
      await expect(replay).toBeInViewport({ ratio: 1 });
      await expect(board.locator("li")).toHaveCount(10);
      await expect(board.getByRole("status")).toHaveText("This device · #6");
      await expect(board.locator("[aria-current] strong")).toHaveText(await page.locator("#results-score").innerText());
      const jump = page.locator(".results-top");
      if (touch) {
        await expect(page.locator("#turn-hint")).toBeHidden();
        await expect(page.locator("#photo-toggle")).toBeHidden();
        await jump.tap();
      } else await jump.press("Enter");
      await expect(board).toBeFocused();
      await expect(board).toBeInViewport({ ratio: 1 });
      expect(await board.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("leaderboard.png") });
      if (touch) await replay.tap();
      else await replay.press("Enter");
      await expect(page.locator("#results")).toBeHidden();
      await page.reload();
      const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
      expect(saved).toHaveLength(10);
      expect(saved.filter((row) => row.initials === "NIA")).toHaveLength(1);
      expect(errors).toEqual([]);
    });
  });
}
