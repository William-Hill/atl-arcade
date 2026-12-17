import { expect, test } from "@playwright/test";
import { CAR_KINDS } from "../src/sim/traffic/traffic.js";

test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });

for (const fade of [false, true]) {
  test(`toon fallback at 70 m, fade ${fade ? "on" : "off"}`, async ({ page }, testInfo) => {
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.route("**/car-detail?*", (route) =>
      route.fulfill({ contentType: "text/html", body: '<body style="margin:0"></body>' }),
    );
    await page.goto(`/car-detail?look=toon&carglb=0${fade ? "" : "&lodfade=0"}`);
    const rows = await page.evaluate(async () => {
      const { compareCars } = await import("/e2e/car-detail.js");
      return compareCars();
    });
    const name = fade ? "fade" : "cut";
    await page.screenshot({ path: testInfo.outputPath(name + ".png") });
    await testInfo.attach(name, { body: JSON.stringify(rows), contentType: "application/json" });
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(3 * CAR_KINDS.length);
    for (const row of rows) {
      const label = row.kind + " " + row.yaw;
      expect(row.lods, label).toEqual([1, 0, 0]);
      expect(row.copies, label).toEqual([0, Number(fade), 0]);
      expect(row.pixels, label).toBeGreaterThan(250);
      // Compare the rendered car only, so a blank background cannot hide a pop.
      expect(row.changed, label).toBeLessThan(0.08);
      expect(row.midChanged, label).toBeLessThan(0.08);
      expect(row.outline, label).toBeLessThan(0.03);
      // With enough differing pixels to sample the 4×4 Bayer pattern, the
      // midpoint must actually include contributions from both levels.
      if (!fade) expect(row.midChanged, label).toBe(row.changed);
      else if (row.changed * row.pixels > 20) {
        expect(row.midChanged, label).toBeGreaterThan(0);
        expect(row.midChanged, label).toBeLessThan(row.changed);
      }
    }
  });
}
