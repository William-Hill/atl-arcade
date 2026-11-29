import { expect, test, devices } from "@playwright/test";
import { releasedEntries, shownVersion } from "../src/content/changelog.js";

// #453: the version button in the settings menu opens "What is new". The
// list loads on open. The close button, Back and Escape close it, the
// settings stay open, and the focus comes back to the version button.

const strip = ({ defaultBrowserType, ...d }) => d; // eslint-disable-line no-unused-vars
const VIEWS = [
  { name: "desktop", use: {} },
  { name: "phone-portrait", use: strip(devices["Pixel 7"]) },
  { name: "phone-landscape", use: strip(devices["Pixel 7 landscape"]) },
];

const LIST_FILES = /\/(whats-new|changelog)[.-]/;

for (const view of VIEWS) {
  test.describe(view.name, () => {
    test.use(view.use);

    test("open, scroll, and close by each path", async ({ page }) => {
      test.setTimeout(240000);
      const errors = [];
      page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
      page.on("pageerror", (err) => errors.push(String(err)));
      const listRequests = [];
      page.on("request", (r) => LIST_FILES.test(new URL(r.url()).pathname) && listRequests.push(r.url()));

      await page.goto("/?level=beltline-eastside&mute=1&landmarks=0&props=0");
      await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 90000 });
      const touch = Boolean(view.use.hasTouch);
      const press = (loc) => (touch ? loc.tap() : loc.click());

      // The list is not in the first download.
      expect(listRequests).toEqual([]);
      expect(await page.evaluate(() => window.__atl.settings.whatsNew)).toEqual({ version: shownVersion(), loaded: false, open: false });

      await press(page.locator("#settings-toggle"));
      const menu = page.locator("#settings-menu");
      await expect(menu).toBeVisible();
      const button = page.locator("#settings-version");
      await expect(button).toHaveText(`Version ${shownVersion()}`);
      await expect(page.getByRole("button", { name: `Version ${shownVersion()}: what is new` })).toBeVisible();
      await page.waitForTimeout(300);
      expect(listRequests).toEqual([]);

      const dialog = page.getByRole("dialog", { name: "WHAT IS NEW" });
      const list = page.locator("#whats-new-list");
      const open = async () => {
        await button.scrollIntoViewIfNeeded();
        await press(button);
        await expect(dialog).toBeVisible();
        await expect(list).toBeFocused();
      };

      await open();
      expect(listRequests.length).toBeGreaterThan(0);
      // Only the released entries, newest first.
      const shown = await page.locator("#whats-new .wn-entry").evaluateAll((els) => els.map((e) => e.dataset.version));
      expect(shown).toEqual(releasedEntries().map((e) => e.version));
      const newest = releasedEntries()[0];
      await expect(page.locator(`#whats-new-${newest.version.replaceAll(".", "\\.")}`)).toHaveText(`Version ${newest.version}: ${newest.title}`);
      await expect(page.locator("#whats-new .wn-entry").first().locator("li")).toHaveCount(newest.notes.length);
      // The game stays stopped.
      const t0 = await page.evaluate(() => window.__atl.ticks);
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => window.__atl.ticks)).toBe(t0);

      // The dialog fits the screen.
      const vp = page.viewportSize();
      const box = await page.locator("#whats-new").boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
      for (const sel of ["#whats-new-close", "#whats-new-back"]) expect((await page.locator(sel).boundingBox()).height, sel).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: `e2e/__screenshots__/whats-new-${view.name}.png` });

      // Scroll to the last note: the wheel on a desktop, a swipe-length
      // scroll on a phone. The close and Back buttons stay in view.
      const size = await list.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
      if (view.name !== "desktop") expect(size.scroll).toBeGreaterThan(size.client);
      if (touch) await list.evaluate((el) => el.scrollBy(0, el.scrollHeight));
      else {
        const lb = await list.boundingBox();
        await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
        await page.mouse.wheel(0, size.scroll);
      }
      if (size.scroll > size.client) await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      const last = page.locator("#whats-new li").last();
      await expect.poll(async () => {
        const lb = await list.boundingBox();
        const b = await last.boundingBox();
        return b.y >= lb.y - 1 && b.y + b.height <= lb.y + lb.height + 1;
      }).toBe(true);
      await expect(page.locator("#whats-new-close")).toBeInViewport();
      await expect(page.locator("#whats-new-back")).toBeInViewport();
      await page.screenshot({ path: `e2e/__screenshots__/whats-new-${view.name}-end.png` });

      // Each close path: the list closes, the settings stay, the focus is on
      // the version button.
      const closed = async (how) => {
        await expect(dialog, how).toBeHidden();
        await expect(menu, how).toBeVisible();
        await expect(button, how).toBeFocused();
        expect(await page.evaluate(() => window.__atl.settings.isOpen), how).toBe(true);
      };
      await press(page.locator("#whats-new-close"));
      await closed("close button");
      await open();
      // A new open starts at the top.
      expect(await list.evaluate((el) => el.scrollTop)).toBe(0);
      await press(page.locator("#whats-new-back"));
      await closed("Back");
      await open();
      // O is the settings key: in the list it does nothing.
      await page.keyboard.press("KeyO");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await closed("Escape");
      expect(await page.evaluate(() => window.__atl.settings.whatsNew)).toEqual({ version: shownVersion(), loaded: true, open: false });

      // A second Escape closes the settings, as before.
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(page.locator("#settings-toggle")).toBeFocused();
      expect(errors).toEqual([]);
    });
  });
}
