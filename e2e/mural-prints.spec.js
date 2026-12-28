// #223. Use the real save field and actual browser downloads, including
// the case where the rider has reset all spots but kept the prints.
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

for (const phone of [false, true]) {
  test.describe(phone ? "touch" : "keyboard", () => {
    test.use({ isMobile: phone, hasTouch: phone, viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 } });
    test("Guide prints unlock at 5/10/13 and download after reset", async ({page}, info) => {
      test.setTimeout(160000);
      const ready = () => page.waitForFunction(() => window.__atl?.ready && __atl.frames > 5);
      const activate = loc => phone ? loc.tap() : loc.press("Enter");
      const guide = async () => {
        await page.keyboard.press("m");
        const tab = page.locator("#fullmap-tab-guide");
        await expect(tab).toBeVisible();
        // Reopening the map preserves the active tab. Activating it twice closes the Guide.
        if (await tab.getAttribute("aria-selected") !== "true") await activate(tab);
        await expect(tab).toHaveAttribute("aria-selected", "true");
        await expect(page.locator(".guide-prints")).toBeVisible();
      };
      await page.goto("/?level=beltline&run=tour&quality=" + (phone ? "phone" : "high") +
        "&intro=0&teach=0&mute=1&governor=0&facts=offline&seed=123");
      await ready();
      const prints = page.locator(".guide-prints button");
      for (const [claims, count] of [[4, 0], [5, 1], [9, 1], [10, 2], [12, 2], [13, 3]]) {
        await page.evaluate(n => {
          const a = __atl.landmarks;
          for (const s of a.view().spots.filter(s => s.challenge).slice(0,n)) a.claim(s.id);
        }, claims);
        await guide();
        await expect(prints).toHaveCount(count);
        await expect(page.locator(".fullmap-guide-claimed")).toHaveText(claims + " of 13 claimed");
        await page.keyboard.press("Escape");
        await expect(page.locator("#fullmap-tab-guide")).toBeHidden();
      }
      await activate(page.locator("#settings-toggle"));
      await activate(page.locator("#settings-reset"));
      await activate(page.locator("#settings-reset-yes"));
      await expect(page.locator("#settings-status")).toHaveText("Progress reset.");
      await page.reload();
      await ready();
      await guide();
      await expect(page.locator(".fullmap-guide-claimed")).toHaveText("0 of 13 claimed");
      await expect(prints).toHaveCount(3);
      await expect(page.locator(".guide-prints")).toContainText("Set complete");
      await page.screenshot({path:info.outputPath("prints.jpg"), quality:92});
      // Fail only the two export decodes, including when the atlas is cached.
      await page.evaluate(() => {
        const decode = HTMLImageElement.prototype.decode;
        window.exportFailures = 0;
        HTMLImageElement.prototype.decode = function () {
          if (this.src.includes("mural-atlas.webp") && window.exportFailures < 2) {
            window.exportFailures++;
            return Promise.reject(new Error("Test decode failure"));
          }
          return decode.call(this);
        };
      });
      for (const n of [1, 2]) {
        await activate(prints.first());
        await expect.poll(() => page.evaluate(() => window.exportFailures)).toBe(n);
        await expect(page.locator(".guide-prints")).toContainText("Download failed. Try again.");
      }
      for (const [i, name] of ["skate-atl", "rink", "shine"].entries()) {
        const pending = page.waitForEvent("download");
        await activate(prints.nth(i));
        const download = await pending;
        await expect(page.locator(".guide-prints")).toContainText("Set complete");
        expect(download.suggestedFilename()).toBe(name + "-mural.jpg");
        const bytes = await readFile(await download.path());
        expect(bytes.subarray(0,3).toString("hex")).toBe("ffd8ff");
        const dims = await page.evaluate(async data => {
          const img = new Image();
          img.src = "data:image/jpeg;base64," + data;
          await img.decode();
          return [img.naturalWidth, img.naturalHeight];
        },bytes.toString("base64"));
        expect(dims[0]).toBe(dims[1] * 3);
        expect(dims[1]).toBeGreaterThanOrEqual(512);
      }
    });
  });
}
