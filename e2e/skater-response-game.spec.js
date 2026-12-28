import { expect, test } from "@playwright/test";

// #107: the response clips play in the game page with real key presses.
// The lab sheet (e2e/skater-responses.spec.js) drives the view with the pure
// sim. This spec loads the game (src/main.js) on the greybox level and
// presses the keys: the skater pushes from the spawn to the north side.
// - A turn of about 80 degrees: a bonk at the north building (its face is
//   at z = -10).
// - A turn of about 24 degrees: a slide along the north ledge (0.55 m high,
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
      const { yaw, position: [x, , z], speed, wallSlide } = window.__atl.skater;
      window.__clips[clip] ??= { yaw, x, z, speed, sliding: Boolean(wallSlide) };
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

// #766: a release at 0.35 rad can miss the end of the ledge. Drive the
// real keys at 60 Hz, stopping the game clock between key events. The
// browser's polling delay cannot extend a turn by another simulation tick.
async function ledgeRide(page) {
  await page.evaluate(() => window.__atl.capture.hold(60));
  await page.keyboard.down("KeyW");
  const turn = async () => {
    await page.keyboard.down("KeyA");
    await page.evaluate(async () => {
      const a = window.__atl;
      for (let i = 0; i < 60 && a.skater.yaw < 0.4; i++) await a.capture.step();
      if (a.skater.yaw < 0.4) throw new Error("Turn did not reach 0.4 rad");
    });
    await page.keyboard.up("KeyA");
  };
  await turn();
  const atLedge = await page.evaluate(async () => {
    const a = window.__atl;
    for (let i = 0; i < 240 && a.skater.position[0] <= -7.5; i++) await a.capture.step();
    if (a.skater.position[0] <= -7.5) throw new Error("Did not pass the ledge");
    return window.__clips;
  });
  await turn();
  await page.evaluate(async () => {
    const a = window.__atl;
    for (let i = 0; i < 120 && !window.__clips.wall_slide_left; i++) await a.capture.step();
    if (!window.__clips.wall_slide_left) throw new Error("Missing wall slide");
    await a.capture.step(9); // 150 ms, past the 0.1 s fade.
  });
  await page.keyboard.up("KeyW");
  return atLedge;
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
    const atLedge = await ledgeRide(page);
    await page.screenshot({ path: `e2e/__screenshots__/anim-107-${name}-game-wall-slide.png` });
    const clips = await page.evaluate(() => window.__clips);
    // The ledge: the lean, no hand, and no brake clip from the speed loss.
    expect(Object.keys(atLedge)).toContain("carve_right");
    expect(atLedge.carve_right.sliding).toBe(true);
    expect(atLedge.carve_right.x).toBeGreaterThanOrEqual(-16);
    expect(atLedge.carve_right.z).toBeLessThan(-6);
    expect(atLedge.carve_right.x).toBeLessThan(-8);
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
