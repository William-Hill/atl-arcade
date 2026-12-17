import { chromium } from "@playwright/test";

export const viewport = { width: 1280, height: 720 };
export const gameUrl = process.env.ZONE7_GAME_URL ?? "http://127.0.0.1:5377/";
const options = "level=beltline&run=free&quality=high&mute=1&facts=offline&landmarkload=all&npcs=0&cars=0&skaters=0&governor=0&wind=0&camfx=0&minimap=0&fullmap=0";

export async function openCapture(browser, query = "", size = viewport, url = gameUrl) {
  const errors = [];
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
  page.on("pageerror", error => errors.push(error.message));
  page.on("requestfailed", request => errors.push(request.url() + " " + request.failure()?.errorText));
  await page.goto(url + "?" + options + query);
  // PBR uses the Ponce GLB and one template (Krog). Preload the latter
  // before locking the clock, since the initial camera is out of range.
  await page.waitForFunction(() => window.__atl?.skaterModel.loaded && __atl.level.landmarks?.loaded);
  const landmarks = await page.evaluate(() => __atl.level.landmarks);
  if (landmarks.failed || !landmarks.towers || !landmarks.glb?.models) throw new Error("Missing Zone 7 landmarks");
  // Hold only the game loop. Streamed approach art needs native animation
  // frames to finish decoding while the verifier waits between ride steps.
  await page.evaluate(() => __atl.capture.hold(60));
  return { page, errors };
}

export async function startRide(page, script, spawn, speed = 0) {
  await page.evaluate(({ script, spawn, speed }) => {
    window.captureRideResult = null;
    __atl.runScript(script, spawn).then(result => { window.captureRideResult = result; });
    __atl.skater.speed = speed;
  }, { script, spawn, speed });
}

export async function stepRide(page, count = 1) {
  return page.evaluate(async count => {
    await __atl.capture.step(count);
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
