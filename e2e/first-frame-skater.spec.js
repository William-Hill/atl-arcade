import { expect, test } from "@playwright/test";
import { downloadGroupOf } from "../scripts/perf-lib.mjs";

// #561: the detailed desktop skater GLB (Nia hero, Marcus) starts at the
// first frame, not with the level load, so the first-frame download stays
// under the caps of docs/perf/budget.json. The skater, its clips and its
// face still load after the first frame. The byte table on a Vercel build
// comes from scripts/first-frame-bytes.mjs (with --budget it fails a path
// over its cap). ?skaterfetch=now is the control: the old order.

const QUERY = "level=beltline-eastside&mute=1&look=pbr&governor=0&npcseed=1&cars=0&peds=0&skaters=0";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function open(page, extra) {
  // Keep a start time for every file (the default buffer keeps 250).
  await page.addInitScript(() => performance.setResourceTimingBufferSize(4000));
  await page.goto(`/?${QUERY}&${extra}`);
  await page.waitForFunction(() => performance.getEntriesByName("atl:first-frame").length > 0, null, { timeout: 180000, polling: 50 });
}

// The skater GLB requests, with their start (ms from the navigation), and the first frame.
async function skaterRequests(page) {
  const { ff, files } = await page.evaluate(() => ({
    ff: performance.getEntriesByName("atl:first-frame")[0].startTime,
    files: performance.getEntriesByType("resource").map((e) => ({ url: new URL(e.name).pathname, start: e.startTime })),
  }));
  // Only the GLB files: the dev server also serves src/render/skater-*.js.
  return { ff, files: files.filter((f) => f.url.endsWith(".glb") && downloadGroupOf(f.url) === "skater") };
}

for (const skater of ["nia", "marcus"]) {
  test(`high/pbr ${skater}: the skater GLB starts after the first frame, then loads with its clips and face`, async ({ page }) => {
    test.setTimeout(300000);
    const errors = collectErrors(page);
    await open(page, `quality=high&skater=${skater}&run=free`);
    expect(await page.evaluate(() => window.__atl.skaterModel.fetchPlan)).toBe("first-frame");
    expect(await page.evaluate(() => window.__atl.skaterModel.small)).toBe(false);

    await page.waitForFunction(() => window.__atl.skaterModel.loaded || window.__atl.skaterModel.error, null, { timeout: 240000, polling: 100 });
    const model = await page.evaluate(() => ({ name: window.__atl.skaterModel.name, error: window.__atl.skaterModel.error, clip: window.__atl.skaterModel.clip, face: window.__atl.skaterModel.face }));
    expect(model.error).toBe(null);
    expect(model.name).toBe(skater);
    expect(model.clip).toBeTruthy();
    expect(model.face).not.toBe(null);

    const { ff, files } = await skaterRequests(page);
    expect(files.length, "a skater GLB request").toBeGreaterThan(0);
    const early = files.filter((f) => f.start < ff);
    expect(early, `skater GLBs asked for before the first frame (${Math.round(ff)} ms)`).toEqual([]);
    // The detailed model, not the phone model.
    expect(files.some((f) => /skater-1024/.test(f.url))).toBe(false);
    expect(errors).toEqual([]);
  });
}

test("?skaterfetch=now starts the desktop skater GLB before the first frame (control)", async ({ page }) => {
  test.setTimeout(300000);
  const errors = collectErrors(page);
  await open(page, "quality=high&skater=nia&run=free&skaterfetch=now");
  expect(await page.evaluate(() => window.__atl.skaterModel.fetchPlan)).toBe("now");
  // A Resource Timing entry shows only when its download ends, so wait for
  // the skater GLB entry before the check.
  await page.waitForFunction(() => performance.getEntriesByType("resource").some((e) => /\/skater[-.][^/]*glb$/.test(new URL(e.name).pathname)), null, { timeout: 240000, polling: 100 });
  const { ff, files } = await skaterRequests(page);
  expect(files.filter((f) => f.start < ff).length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
