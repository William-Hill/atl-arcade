import { expect, test } from "@playwright/test";

// #451: __atl.skaterModel.filmClip draws one frame of a clip at a time t
// with the game camera (scripts/skater-clip-frames.mjs --views game). Two
// times of one clip give two different frames; the same time gives the same
// frame; the render runs again after the film.

test("filmClip draws a clip frame on a stepped clock", async ({ page }) => {
  test.setTimeout(120000);
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto("/?level=greybox&mute=1&intro=0&npcs=0");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.skaterModel?.loaded && window.__atl.frames > 10, null, { timeout: 90000 });
  await page.evaluate(() => (window.__atl.renderPaused = true));
  const canvas = page.locator("canvas").first();
  const shot = async (clip, t) => {
    const info = await page.evaluate(([c, tt]) => window.__atl.skaterModel.filmClip(c, tt), [clip, t]);
    return { info, png: await canvas.screenshot() };
  };
  const a = await shot("dance_bankhead", 0);
  const b = await shot("dance_bankhead", 0.8);
  const a2 = await shot("dance_bankhead", 0);
  expect(a.info.name).toBe("dance_bankhead");
  expect(a.info.duration).toBeGreaterThan(1);
  expect(Buffer.compare(a.png, b.png)).not.toBe(0);
  expect(Buffer.compare(a.png, a2.png)).toBe(0);
  await expect(page.evaluate(() => window.__atl.skaterModel.filmClip("no_such_clip", 0))).rejects.toThrow(/Unknown clip/);
  const frames = await page.evaluate(() => window.__atl.frames);
  await page.evaluate(() => (window.__atl.renderPaused = false));
  await page.waitForFunction((f) => window.__atl.frames > f + 3, frames, { timeout: 30000 });
  expect(errors).toEqual([]);
});
