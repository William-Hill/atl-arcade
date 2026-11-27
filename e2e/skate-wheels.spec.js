import { expect, test } from "@playwright/test";

// The realistic Nia has 8 wheel bones (scripts/blender/skates.py). The game
// turns them at speed / radius (src/render/skate-wheels.js).
test("Nia's wheels roll with her speed and stay on level axles", async ({ page }) => {
  test.setTimeout(90000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto("/?skater=nia&mute=1&npcs=0&skaters=0");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.skaterModel.loaded, null, { timeout: 30000 });

  const still = await page.evaluate(() => window.__atl.skaterModel.wheels);
  expect(still.count).toBe(8);
  expect(still.rate).toBeCloseTo(0, 6);

  // The idle pose: every axle is level, and the 4 axles of one skate are
  // parallel (a rigid skate). The idle stance turns the feet out, so the
  // axles are not square to the heading.
  const axles = await page.evaluate(() => window.__atl.skaterModel.wheelAxles());
  expect(axles).toHaveLength(8);
  for (const a of axles) expect(Math.abs(a.up), `${a.name} level`).toBeLessThan(0.05);
  for (const side of ["_L_", "_R_"]) {
    const f = axles.filter((a) => a.name.includes(side)).map((a) => a.forward);
    expect(Math.max(...f) - Math.min(...f), `${side} parallel`).toBeLessThan(0.01);
  }

  const samples = await page.evaluate(async () => {
    const atl = window.__atl;
    const out = [];
    let finished = false;
    atl.runScript([{ frames: 90, input: { push: true } }, { frames: 30, input: {} }], { position: [-24, 0, 0], yaw: 0 }).then(() => {
      finished = true;
    });
    while (!finished) {
      await new Promise((r) => setTimeout(r, 100));
      out.push({ ...atl.skaterModel.wheels, speed: atl.skater.speed, state: atl.skater.state });
    }
    return out;
  });
  const rolling = samples.filter((s) => s.state === "rolling" && s.speed > 1);
  expect(rolling.length).toBeGreaterThan(3);
  for (const s of rolling) {
    // A forward roll turns the wheels the negative way about the axle.
    expect(s.rate).toBeLessThan(0);
    expect(Math.abs(s.rate) * 0.036).toBeCloseTo(s.speed, 0);
  }
  expect(new Set(rolling.map((s) => s.angle.toFixed(3))).size).toBeGreaterThan(3);
  await page.screenshot({ path: "e2e/__screenshots__/skate-wheels-ride.png" });
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});
