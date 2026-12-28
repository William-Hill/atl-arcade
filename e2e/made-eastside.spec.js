import { expect, test } from "@playwright/test";
import { startAt } from "./landmark-rides.js";
import { SAVE } from "../src/landmarks/eastside.js";

// Start outside each find zone. Only the travel between neighborhoods is cut.
const legs = [
  ["ford-factory-lofts", -139, -933, .19],
  ["telephone-factory-lofts", 166.9, -371, -.86],
  ["krog-street-market", -105, 857, -1.43],
];
const demo = Boolean(process.env.MISSION_DEMO);
const url = (process.env.MISSION_URL ?? "") + "/?level=beltline&intro=0&teach=0&buildin=0&facts=offline&mute=1&seed=123&governor=0&cars=0&skaters=0&weather=clear&time=14&look=pbr&travel=0";
const ready = page => page.waitForFunction(() => window.__atl?.ready && __atl.skaterModel.loaded && __atl.frames > 25, null, { timeout: 90000 });

if (demo) test.use({
  launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] },
  video: { mode: "on", size: process.env.PHONE_DEMO ? { width: 394, height: 852 } : { width: 1280, height: 720 } },
});
for (const phone of [false, true]) {
  const device = phone ? "phone" : "desktop";
  const viewport = phone ? { width: 393, height: 852 } : { width: 1280, height: 720 };
  test.describe(device, () => {
    test.use({ viewport, hasTouch: phone, isMobile: phone, deviceScaleFactor: phone ? 2 : 1 });

    test("skate the three approaches and earn Eastside Explorer", async ({ page }) => {
      test.setTimeout(180000);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
      const panel = page.locator("#eastside");
      const snap = async name => {
        if (!demo) return;
        await page.waitForTimeout(350);
        await page.screenshot({ path: "reports/made-eastside/" + device + "-" + name + ".jpg", quality: 91, scale: "css" });
      };
      const pause = async ms => { if (demo) await page.waitForTimeout(ms); };
      const press = async loc => {
        if (phone) await loc.tap();
        else await loc.press("Enter");
      };
      const map = async () => {
        if (phone) await page.locator(".minimap-expand").tap();
        else await page.keyboard.press("m");
        await expect(panel).toBeVisible();
        expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      };
      const progress = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), SAVE);
      const cdp = phone && await page.context().newCDPSession(page);
      const action = text => press(panel.getByRole("button", { name: text }));
      await page.goto(url + "&run=tour&mission=made-eastside&quality=" + (demo ? phone ? "phone" : "high" : "low"));
      await ready(page);
      if (phone && await page.locator("#turn-hint button").isVisible()) await page.locator("#turn-hint button").tap();
      await expect(page.locator("#hud-goal")).toContainText("Made on the Eastside");
      await map();
      await snap("start");
      await pause(1500);
      await action("Show on map");
      await expect(panel).toBeHidden();
      await pause(900);
      await press(page.locator("#fullmap-tab-mission"));
      await action("Start mission");
      await expect(panel).toBeHidden();
      expect((await progress()).visits).toEqual([]);
      for (const [index, [id, x, z, yaw]] of legs.entries()) {
        const start = startAt(x, z, yaw);
        expect((await progress()).visits).toHaveLength(index);
        if (phone) {
          const box = await page.locator(".touch-stick-zone").boundingBox();
          const p = { id: 1, x: box.x + box.width * .4, y: box.y + box.height * .6 };
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...p, y: p.y - 50 }] });
        } else await page.keyboard.down("w");
        // Hold push on the first tick so an idle roll on the slope cannot reverse the skater.
        await page.evaluate(s => __atl.resetSkater(s.position, s.yaw), start);
        await page.waitForFunction(([key, id]) => JSON.parse(localStorage.getItem(key)).visits.includes(id), [SAVE, id], { timeout: 40000 });
        if (phone) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        else await page.keyboard.up("w");
        await snap("ride-" + index);
        await pause(850);
        expect((await progress()).visits).toEqual(legs.slice(0, index+1).map(l => l[0]));
        await map();
        await expect(panel.locator(".visited")).toHaveCount(index+1);
        await expect(panel.locator(".es-choice")).toHaveCount(2);
        await snap("stop-" + index);
        await pause(1650);
        if (!index) {
          await press(panel.locator(".es-choice").last());
          await expect(panel.locator(".es-hint")).toBeVisible();
          await pause(1450);
          await press(panel.locator(".es-choice").first());
        } else if (index === 1) {
          await expect(panel.locator("strong")).toContainText("plan to");
          await page.screenshot({ path: test.info().outputPath("telephone-plan.png"), scale: "css" });
          await press(panel.locator(".es-choice").first());
          await expect(panel.locator(".es-hint")).toContainText("classroom");
          await action("Skip question");
        } else await press(panel.locator(".es-choice").last());
        if (index !== 1) {
          const links = panel.getByRole("link");
          await expect(links).toHaveCount(index === 2 ? 2 : 1);
          for (const link of await links.all()) {
            await expect(link).toHaveAttribute("href", /^https:/);
            await expect(link).toHaveAttribute("rel", "noopener noreferrer");
            await expect(link).toHaveAccessibleName(/opens in a new tab/);
          }
          if (index === 2) {
            await expect(links.first()).toHaveAccessibleName(/Krog Street Market.*Atlanta BeltLine/);
            await expect(links.last()).toHaveAccessibleName(/Telephone Factory.*National Park Service/);
            await expect(links.first()).toHaveAttribute("href", /^https:\/\/beltline\.org\//);
            await expect(links.last()).toHaveAttribute("href", /^https:\/\/npgallery\.nps\.gov\/GetAsset\//);
            expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
            await page.screenshot({ path: test.info().outputPath("krog-sources.png"), scale: "css" });
          }
          await pause(1500);
          await action(index === 2 ? "See my stamp" : "Next stop");
        }
        if (index !== 2) {
          await pause(1100);
          await action("Keep skating");
        }
      }
      await expect(panel.locator(".es-badge")).toBeVisible();
      await snap("finish");
      await pause(2300);
      expect(Object.values((await progress()).answers)).toEqual(["solved", "skipped", "solved"]);
      await action("Keep skating");
      await expect(panel).toBeHidden();
      await expect(page.locator("#hud-goal")).not.toContainText("Eastside Explorer");
      // Settings resets the landmark game only. The player chooses when
      // to start a fresh itinerary from the completed mission itself.
      const earned = await progress();
      await press(page.locator("#settings-toggle"));
      await press(page.locator("#settings-reset"));
      await press(page.locator("#settings-reset-yes"));
      await expect(page.locator("#settings-status")).toHaveText("Progress reset.");
      expect(await progress()).toEqual(earned);
      await page.reload();
      await ready(page);
      await map();
      await expect(panel.locator(".es-badge")).toBeVisible();
      expect(await progress()).toEqual(earned);
      await page.waitForFunction(() => __atl.fullmap.state.draws > 0 && !__atl.fullmap.state.pulsing);
      const draws = await page.evaluate(() => __atl.fullmap.state.draws);
      await action("Ride the mission again");
      expect(await progress()).toBeNull();
      await press(page.locator("#fullmap-tab-map"));
      await expect.poll(() => page.evaluate(() => __atl.fullmap.state.draws)).toBeGreaterThan(draws);
      await press(page.locator("#fullmap-tab-mission"));
      await action("Start mission");
      expect((await progress()).visits).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}

test("ordinary Tour and other run modes never mount the itinerary", async ({ page }) => {
  test.setTimeout(180000);
  for (const params of ["run=tour", "run=free&mission=made-eastside", "run=timed&mission=made-eastside"]) {
    await page.goto(url + "&quality=low&" + params);
    await ready(page);
    await expect(page.locator("#fullmap-tab-mission")).toHaveCount(0);
    expect(await page.evaluate(key => localStorage.getItem(key), SAVE)).toBeNull();
  }
});
