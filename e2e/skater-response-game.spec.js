import { expect, test } from "@playwright/test";

// #107: the response clips play in the game page with real key presses.
// The lab sheet (e2e/skater-responses.spec.js) drives the view with the pure
// sim. This spec loads the game (src/main.js) on the greybox level and
// presses the keys: the skater pushes from the spawn to the north side.
// - A turn of about 80 degrees: a bonk at the north building (its face is
//   at z = -10).
// - A turn of about 20 degrees: a slide along the north ledge (0.55 m high,
//   its street face at z = -6.7, x from -16 to -8). The ledge is too low for
//   the hand, so the lean plays (carve_right). Past the ledge, a second turn
//   gives a slide along the building, with the wall on the left.
// The page records each clip of the skater view.

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function start(page, name) {
  await page.goto(`/?level=greybox&mute=1&skater=${name}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.skaterModel.loaded, null, { timeout: 60000 });
  // Record the clip of each frame, and the frame data of the first frame
  // of each clip.
  await page.evaluate(() => {
    window.__clips = {};
    const frame = () => {
      const clip = window.__atl.skaterModel.clip;
      window.__clips[clip] ??= { yaw: window.__atl.skater.yaw, z: window.__atl.skater.position[2], speed: window.__atl.skater.speed };
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

// Push and steer left until the heading is `yaw` rad (0: east, PI / 2: north).
async function turnTo(page, yaw) {
  await page.keyboard.down("KeyW");
  await page.keyboard.down("KeyA");
  await page.waitForFunction((y) => window.__atl.skater.yaw >= y, yaw, { timeout: 30000, polling: 16 });
  await page.keyboard.up("KeyA");
}

for (const name of ["nia", "marcus"]) {
  test(`${name}: a push into the wall plays the bonk clip in the game`, async ({ page }) => {
    test.setTimeout(180000);
    const errors = collectErrors(page);
    await start(page, name);
    await turnTo(page, 1.35);
    await page.waitForFunction(() => window.__clips.bonk, null, { timeout: 60000, polling: 16 });
    await page.screenshot({ path: `e2e/__screenshots__/anim-107-${name}-game-bonk.png` });
    await page.keyboard.up("KeyW");
    const clips = await page.evaluate(() => window.__clips);
    expect(clips.bonk.z).toBeLessThan(-9);
    expect(Object.keys(clips)).toContain("push");
    console.log(`#107 game bonk ${name}`, JSON.stringify(clips));
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test(`${name}: a push along the ledge and the wall plays the lean, then the wall slide clip, in the game`, async ({ page }) => {
    test.setTimeout(180000);
    const errors = collectErrors(page);
    await start(page, name);
    await turnTo(page, 0.35);
    // Past the east end of the ledge, turn to the building.
    await page.waitForFunction(() => window.__atl.skater.position[0] > -7.5, null, { timeout: 60000, polling: 16 });
    const atLedge = await page.evaluate(() => ({ ...window.__clips }));
    await turnTo(page, 0.4);
    await page.waitForFunction(() => window.__clips.wall_slide_left, null, { timeout: 60000, polling: 16 });
    // The fade into the clip is 0.1 s.
    await page.waitForTimeout(150);
    await page.screenshot({ path: `e2e/__screenshots__/anim-107-${name}-game-wall-slide.png` });
    await page.keyboard.up("KeyW");
    const clips = await page.evaluate(() => window.__clips);
    // The ledge: the lean, no hand, and no brake clip from the speed loss.
    expect(Object.keys(atLedge)).toContain("carve_right");
    expect(atLedge.carve_right.z).toBeGreaterThan(-7);
    expect(Object.keys(atLedge)).not.toContain("wall_slide_left");
    expect(Object.keys(atLedge)).not.toContain("brake");
    // The building: the hand to the wall on her left.
    expect(clips.wall_slide_left.z).toBeLessThan(-9);
    expect(clips.wall_slide_right).toBeUndefined();
    expect(clips.brake).toBeUndefined();
    console.log(`#107 game wall slide ${name}`, JSON.stringify(clips));
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });
}
