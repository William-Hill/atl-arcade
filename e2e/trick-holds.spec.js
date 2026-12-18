import { expect, test } from "@playwright/test";

// The generated air, grind and manual holds (#510): each grabbing hand
// reaches its skate, and each ground hold keeps its wheels on the ground.
// The Rocket Grab stays the source clip: the generated one scored lower.
const air = ["air_mute", "air_japan", "air_liukang", "air_tuckknee"];
const ground = {
  nia: ["grind_frontside", "grind_makio", "grind_royale", "grind_soul", "manual", "manual_toe"],
  marcus: ["grind_frontside", "grind_unity"],
};

for (const skater of ["nia", "marcus"]) for (const small of [0, 1]) {
  test(`${skater} trick holds on ${small ? "compact" : "desktop"}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    await page.goto(`/skater.html?skater=${skater}&small=${small}`);
    await page.waitForFunction(() => window.__skater?.ready || window.__skater?.error, null, { timeout: 90_000 });
    const key = `${skater}-${small ? "compact" : "desktop"}`;
    const gaps = await page.evaluate(rig => window.__skater.holdGaps[rig], key);
    expect(Object.keys(gaps).sort()).toEqual([...air, ...ground[skater]].sort());
    for (const clip of air) expect(gaps[clip], `${clip} hand gap`).toBeLessThan(0.012);
    // The grabbing hand closes: the last index joint comes toward the wrist.
    const curls = await page.evaluate(rig => window.__skater.holdCurls[rig], key);
    for (const clip of air) expect(curls[clip], `${clip} finger curl`).toBeLessThan(0.95);
    for (const clip of ground[skater]) {
      const low = await page.evaluate(name => window.__skater.lowest(name, [0, 0.2, 0.4, 0.6]), clip);
      for (const height of low) expect(Math.abs(height), `${clip} lowest point`).toBeLessThan(0.006);
    }
    expect(errors).toEqual([]);
  });
}
