import { expect, test } from "@playwright/test";
import { SAVE } from "../src/landmarks/eastside.js";

const ford = "ford-factory-lofts";
const ponce = "ponce-city-market";
const url = "/?level=beltline&run=tour&mission=made-eastside&intro=0&teach=0&buildin=0&facts=offline&mute=1&seed=123&governor=0&cars=0&skaters=0&weather=clear&time=14&travel=0&quality=low";

async function bounds(page) {
  return page.evaluate(() => {
    const box = el => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const issues = [];
    const selectors = "#hud-goal,#landmark-banner,#minimap,#settings-toggle,#photo-toggle,#tricks-toggle,#fullscreen-toggle,.touch-btn";
    const nodes = [...document.querySelectorAll(selectors)].filter(el => el.offsetWidth);
    for (const el of nodes.filter(n => n.matches("#hud-goal,#landmark-banner"))) {
      const a = box(el);
      if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) issues.push(el.id + " outside");
      if (getComputedStyle(el).pointerEvents !== "none") issues.push(el.id + " takes input");
      for (const other of nodes) {
        if (other === el) continue;
        const b = box(other);
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
          issues.push(el.id + " covers " + (other.id || other.className));
        }
      }
    }
    return { issues, boxes: nodes.map(el => [el.id || el.className, box(el)]) };
  });
}

for (const phone of [true, false]) test.describe(phone ? "touch" : "keyboard", () => {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 720 };
  test.use({ viewport, hasTouch: phone, isMobile: phone, deviceScaleFactor: 1 });

  for (const focus of [true, false]) test(focus ? "focused" : "default", async ({ page }, info) => {
    test.setTimeout(420000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const press = loc => phone ? loc.tap() : loc.press("Enter");
    const panel = page.locator("#eastside");
    const goal = page.locator("#hud-goal");
    const banner = page.locator("#landmark-banner");
    const progress = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), SAVE);
    const ready = async () => {
      await page.waitForFunction(() => window.__atl?.ready && __atl.frames > 4, null, { timeout: 150000 });
      const turn = page.locator("#turn-hint button");
      if (phone && await turn.isVisible()) await turn.tap();
    };
    const map = async () => {
      if (phone) await page.locator(".minimap-expand").tap();
      else await page.keyboard.press("m");
      await expect(panel).toBeVisible();
    };
    const sample = async name => {
      if (focus) {
        for (const notice of [goal, banner]) {
          await expect(notice).toBeVisible();
          const rect = await notice.boundingBox();
          expect(rect?.width).toBeGreaterThan(0);
          expect(rect?.height).toBeGreaterThan(0);
        }
      }
      const result = await bounds(page);
      await info.attach(name, { body: JSON.stringify(result), contentType: "application/json" });
      await page.screenshot({ path: info.outputPath(name + ".jpg"), scale: "css", quality: 90 });
      if (focus) expect(result.issues).toEqual([]);
    };
    await page.goto(url + (focus ? "&tourfocus=1" : ""));
    await ready();
    await expect(page.locator(".tour-focus")).toHaveCount(0);
    await map();
    await press(panel.getByText("Start mission"));
    await expect(panel).toBeHidden();
    // Real stamp on the first tick. Isolate the second discovery with
    // the dev hook exactly 145 ticks later, without resetting the queue.
    const elapsed = await page.evaluate(async id => {
      __atl.capture.hold(60);
      __atl.landmarks.reset();
      __atl.resetSkater([-111, 12.81, -926], 0);
      await __atl.capture.step();
      const first = __atl.ticks;
      if (__atl.landmarks.banner().current?.id !== "ford-factory-lofts") throw Error("Missing Ford");
      __atl.capture.hold(12);
      await __atl.capture.step(29);
      __atl.landmarks.find(id);
      return [__atl.ticks - first, __atl.landmarks.banner().waiting];
    }, ponce);
    expect(elapsed).toEqual([145, 1]);
    await expect(goal).toContainText("Ford");
    await sample("ford");
    await page.evaluate(() => __atl.capture.step(13));
    await expect(banner).toHaveAttribute("data-spot", ponce);
    await expect(banner).toContainText("Ponce City Market");
    await expect(goal).toContainText(phone ? "Map clue" : "M for clue");
    await expect(page.locator("#hud > #landmark-banner")).toHaveCount(focus ? 1 : 0);
    expect(await progress()).toEqual({ visits: [ford], answers: {} });
    expect(await page.evaluate(() => __atl.landmarks.run())).toMatchObject({ found: [ford, ponce], claimSum: 0 });
    await sample("ponce");
    if (phone) {
      for (const size of [{ width: 320, height: 568 }, { width: 844, height: 390 }, viewport]) {
        await page.setViewportSize(size);
        await page.evaluate(() => __atl.capture.step());
        await sample("width-" + size.width);
      }
    }
    await page.evaluate(() => __atl.capture.release());
    await map();
    await press(panel.locator(".es-choice").last());
    expect((await progress()).answers[ford]).toBe("hint");
    await press(panel.locator(".es-choice").first());
    const solved = { visits: [ford], answers: { [ford]: "solved" } };
    expect(await progress()).toEqual(solved);
    await page.reload();
    await ready();
    await page.evaluate(() => __atl.resetSkater([-111, 12.81, -911], 0));
    await expect(goal).toContainText("Eastside 1/3");
    await expect(banner).toBeHidden();
    expect(await progress()).toEqual(solved);
    expect(await page.evaluate(() => __atl.landmarks.run().found)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
