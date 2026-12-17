import { expect, test } from "@playwright/test";
import { downloadGroupOf } from "../scripts/perf-lib.mjs";

// #561: on desktop, the player skater comes from the packed transfer GLB
// (skater-transfer.glb, #612). The unpacked hero exports (skater.glb, 8 to
// 10 MB on disk) and the phone file (skater-1024.glb) are not asked for.
// With the hero file the first-frame download was 8.1 to 8.9 MiB, over the
// 5.0 MiB cap. The byte table and the cap check come from
// scripts/first-frame-bytes.mjs (--budget docs/perf/budget.json).

const QUERY = "level=beltline-eastside&mute=1&look=pbr&governor=0&npcseed=1&cars=0&peds=0&skaters=0";

for (const skater of ["nia", "marcus"]) {
  test(`high/pbr ${skater}: the desktop skater is the packed transfer GLB, with its clips and face`, async ({ page }) => {
    test.setTimeout(300000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    // Keep an entry for every file (the default buffer keeps 250).
    await page.addInitScript(() => performance.setResourceTimingBufferSize(4000));
    await page.goto(`/?${QUERY}&quality=high&skater=${skater}&run=free`);
    await page.waitForFunction(() => window.__atl?.skaterModel?.loaded || window.__atl?.skaterModel?.error, null, { timeout: 240000, polling: 100 });

    const model = await page.evaluate(() => ({ name: window.__atl.skaterModel.name, small: window.__atl.skaterModel.small, error: window.__atl.skaterModel.error, clip: window.__atl.skaterModel.clip, face: window.__atl.skaterModel.face }));
    expect(model).toMatchObject({ name: skater, small: false, error: null });
    expect(model.clip).toBeTruthy();
    expect(model.face).not.toBe(null);

    // Only the GLB files: the dev server also serves src/render/skater-*.js.
    const files = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname));
    const glbs = files.filter((f) => f.endsWith(".glb") && downloadGroupOf(f) === "skater");
    expect(glbs.filter((f) => f.endsWith("/skater-transfer.glb")), `packed ${skater} GLB in ${glbs.join(", ")}`).toHaveLength(1);
    // Not the unpacked hero export, and not the phone model.
    expect(glbs.filter((f) => /\/skater(-1024)?\.glb$/.test(f))).toEqual([]);
    expect(errors).toEqual([]);
  });
}
