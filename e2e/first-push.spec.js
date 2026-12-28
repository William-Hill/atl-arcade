import { expect, test } from "@playwright/test";

// Keep the launch moment fixed while the browser rotates. The resize events
// and the real phone controls still run, including the portrait turn hint.
async function checkLayout(page, info, label) {
  const boxes = await page.evaluate(() => {
    const selectors = [
      "#teach", "#landmark-banner", "#minimap", "#photo-toggle", "#settings-toggle", "#fullscreen-toggle",
      "#tricks-toggle", "#turn-hint", "#hud-goal", "#hud-goals", ".hud-style", "#skater-select button[data-skater=nia]",
      ".touch-switch", ".touch-stick-base",
    ];
    // Project the middle of the idle skater from head to wheels. A HUD
    // can clear every other panel and still hide the player at launch.
    const p = __atl.projectSkater();
    const x = (1 + p.x) * innerWidth / 2;
    const y = (1 - p.y) * innerHeight / 2;
    const h = __atl.skaterScreenHeight() * innerHeight;
    // projectSkater uses 0.8 m above the ground in a 1.7 m span.
    const bottom = y + h * (0.8 / 1.7);
    const skater = { left: x - h / 10, right: x + h / 10, top: bottom - h, bottom };
    const ui = Object.fromEntries(selectors.flatMap((selector) => {
      const el = document.querySelector(selector);
      if (!el || el.hidden || !el.offsetWidth || getComputedStyle(el).visibility === "hidden") return [];
      return [[selector, el.getBoundingClientRect().toJSON()]];
    }));
    return { ...ui, skater };
  });
  await page.screenshot({ path: info.outputPath(label + ".jpg"), type: "jpeg", quality: 90 });
  await info.attach(label, { body: JSON.stringify(boxes), contentType: "application/json" });
  const hits = [];
  for (const [name, b] of Object.entries(boxes)) {
    for (const [other, a] of Object.entries(boxes)) {
      if (name < other && b.left < a.right && a.left < b.right && b.top < a.bottom && a.top < b.bottom) hits.push(name + " vs " + other);
    }
  }
  expect(boxes["#teach"]).toBeTruthy();
  if (label !== "settled") {
    expect(boxes["#landmark-banner"]).toBeTruthy();
    const clipped = await page.locator("#landmark-banner .lb-text").evaluate((el) => el.scrollHeight > el.clientHeight);
    expect.soft(clipped, label).toBe(false);
  }
  const { width, height } = page.viewportSize();
  if (width < height) {
    expect.soft(boxes["#hud-goal"].top - boxes["#skater-select button[data-skater=nia]"].bottom, label).toBeGreaterThanOrEqual(4);
    if (label === "return") expect.soft(boxes["#turn-hint"]).toBeTruthy();
  }
  for (const id of ["#photo-toggle", "#settings-toggle", "#tricks-toggle", "#fullscreen-toggle", ".touch-switch"]) {
    const box = boxes[id];
    expect.soft(Math.min(box.width, box.height), id).toBeGreaterThanOrEqual(44);
    expect.soft(box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height, id).toBe(true);
  }
  expect.soft(hits, label).toEqual([]);
}

for (const [width, height, title] of [[390, 844, true], [360, 640], [844, 390, true], [393, 659], [734, 343], [412, 839]]) {
  test(`#298 first push reads alongside the spawn landmark at ${width}x${height}`, async ({ browser }, info) => {
    test.setTimeout(120000);
    const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      // A tap on the title removes the beat hint and moves the first goal up.
      // Keep the phone governor, but prevent the slow-renderer fallback
      // from navigating to a new page in the middle of a rotation.
      await page.goto(`/?level=beltline-eastside&intro=${title ? "title" : "0"}&quality=phone&mute=1&teach=1&lookdown=0`, { waitUntil: "commit" });
      if (title) {
        await page.waitForFunction(() => window.__atl?.ready && __atl.front.phase === "title" && __atl.skaterModel.loaded);
        await page.touchscreen.tap(width / 2, height / 2);
      }
      await page.waitForFunction(() => {
        if (!window.__atl?.ready || __atl.teach.step !== "push" || !(__atl.landmarkFx.banner.opacity > 0.95)) return false;
        __atl.capture.hold(60);
        return true;
      });
      await checkLayout(page, info, "launch");
      for (const [label, viewport] of [["turn", { width: height, height: width }], ["return", { width, height }]]) {
        await page.setViewportSize(viewport);
        await page.waitForFunction(({ width, height }) => innerWidth === width && innerHeight === height, viewport);
        await page.evaluate(() => __atl.capture.step(2));
        await checkLayout(page, info, label);
      }
      // Keep the action row in place while the first lesson continues
      // after the discovery banner fades.
      await page.evaluate(() => __atl.capture.release());
      await expect(page.locator("#landmark-banner")).toBeHidden({ timeout: 30000 });
      await checkLayout(page, info, "settled");
      if (width === 734) {
        // The knob can travel 56 px above its resting centre. Check the
        // active drag as well as the idle base on a short landscape screen.
        const base = await page.locator(".touch-stick-base").boundingBox();
        const x = base.x + base.width / 2, y = base.y + base.height / 2;
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 75 }] });
        try {
          await expect(page.locator(".touch-stick-base")).toHaveAttribute("data-active", "1");
          await expect.poll(async () => (await page.locator(".touch-stick-knob").boundingBox()).y).toBeLessThan(y - 80);
          const knob = await page.locator(".touch-stick-knob").boundingBox();
          const lesson = await page.locator("#teach").boundingBox();
          await page.screenshot({ path: info.outputPath("pushing.jpg") });
          expect(knob.y).toBeGreaterThanOrEqual(lesson.y + lesson.height);
        } finally {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        }
      }
      if (width === 360) {
        // Scripted input displays keyboard keys. Touch shows a wider
        // two-arrow icon and an instruction that used to wrap under PHOTO.
        const cdp = await page.context().newCDPSession(page);
        const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 76, y }] : [] });
        await touch("touchStart", height - 112);
        await touch("touchMove", height - 187);
        await expect(page.locator("#teach")).toHaveAttribute("data-step", "steer", { timeout: 30000 });
        await touch("touchEnd");
        await expect(page.locator(".teach-hint")).toBeVisible();
        const prompt = await page.locator("#teach").boundingBox();
        const actions = await page.locator("#photo-toggle").boundingBox();
        expect(prompt.y + prompt.height).toBeLessThanOrEqual(actions.y);
      }
      if (width === 390) {
        // When the lesson moves on, TRICKS returns beside SETTINGS. A
        // viewport listener alone keeps the compact row's cached position.
        await page.evaluate(() => __atl.runScript([{ frames: 90, input: { push: true, steer: 0.5 } }]));
        await expect(page.locator("#teach")).toHaveAttribute("data-step", "jump");
        await expect.poll(() => page.evaluate(() => {
          const settings = document.querySelector("#settings-toggle").getBoundingClientRect();
          const tricks = document.querySelector("#tricks-toggle").getBoundingClientRect();
          return Math.round(settings.left - tricks.right);
        })).toBe(8);
      }
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  });
}
