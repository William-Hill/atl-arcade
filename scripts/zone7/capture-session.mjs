import { chromium } from "@playwright/test";

export const viewport = { width: 1280, height: 720 };
export const gameUrl = process.env.ZONE7_GAME_URL ?? "http://127.0.0.1:5377/";
const options = "level=beltline&run=free&quality=high&mute=1&facts=offline&npcs=0&cars=0&skaters=0&governor=0&wind=0&camfx=0&minimap=0&fullmap=0";

export async function openCapture(browser, query = "", size = viewport, url = gameUrl) {
  const errors = [];
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
  page.on("pageerror", error => errors.push(error.message));
  page.on("requestfailed", request => errors.push(request.url() + " " + request.failure()?.errorText));
  await page.addInitScript(() => {
    // Freeze game RAF after startup. Each rendered sample uses one fixed tick
    // and the ordinary follow camera and skater animation.
    const nativeRAF = window.requestAnimationFrame.bind(window);
    const nativeCancel = window.cancelAnimationFrame.bind(window);
    const pending = new Map();
    let next = -1;
    let time;
    const browserNow = performance.now.bind(performance);
    window.requestAnimationFrame = fn => {
      if (time === undefined) return nativeRAF(fn);
      const id = next--;
      pending.set(id, fn);
      return id;
    };
    window.cancelAnimationFrame = id => id < 0 ? pending.delete(id) : nativeCancel(id);
    window.captureClock = {
      lock() {
        time = browserNow();
        performance.now = () => time;
      },
      step() {
        // The epsilon keeps a fractional RAF timestamp from missing a tick.
        time += 1000 / 60 + 1e-7;
        const callbacks = [...pending.values()];
        pending.clear();
        for (const fn of callbacks) fn(time);
      },
    };
  });
  await page.goto(url + "?" + options + query);
  await page.waitForFunction(() => window.__atl?.skaterModel.loaded && __atl.level.landmarks?.towers >= 2);
  await page.evaluate(() => {
    __atl.renderPaused = true;
    captureClock.lock();
  });
  // Let the last native frame hand off to the manual queue before unpausing.
  await page.waitForTimeout(60);
  return { page, errors };
}

export async function startRide(page, script, spawn, speed = 0) {
  await page.evaluate(({ script, spawn, speed }) => {
    __atl.renderPaused = false;
    window.captureRideResult = null;
    __atl.runScript(script, spawn).then(result => { window.captureRideResult = result; });
    __atl.skater.speed = speed;
  }, { script, spawn, speed });
}

export async function stepRide(page, count = 1) {
  return page.evaluate(count => {
    for (let i = 0; i < count; i++) captureClock.step();
    return {
      position: [...__atl.skater.position],
      camera: __atl.cameraPosition,
      cameraLook: __atl.cameraLook,
      fov: __atl.fov,
      yaw: __atl.skater.yaw,
      clip: __atl.skaterModel.clip,
      ground: __atl.skater.groundId,
      ticks: __atl.ticks,
      screen: __atl.projectSkater(),
    };
  }, count);
}

export async function launchBrowser() {
  return chromium.launch({ headless: true, args: ["--use-angle=metal"] });
}
