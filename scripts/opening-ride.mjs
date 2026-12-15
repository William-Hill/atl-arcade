// #613: node scripts/opening-ride.mjs <production build URL> [repeats] [--trace]
// A fresh Chromium process for each ride. Keep every game frame, including
// the gap that straddles W, and use wall time independent of simulation ticks.
import { chromium } from "playwright";

const trace = process.argv.includes("--trace");
const [base, repeats = "3"] = process.argv.slice(2).filter((arg) => arg !== "--trace");
if (!base || !Number.isInteger(Number(repeats)) || Number(repeats) < 1) {
  throw new Error("Expected a build URL and optional positive repeat count");
}

function observe() {
  const ride = window.ride = { frames: [] };
  const now = () => Math.round(performance.now() * 10) / 10;
  new MutationObserver(() => {
    if (ride.first && !document.getElementById("loader")) ride.removed ??= now();
  }).observe(document, { subtree: true, childList: true });
  addEventListener("keydown", (event) => {
    if (event.code === "KeyW") ride.key ??= now();
  });
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (callback) => raf((time) => {
    const before = window.__atl?.frames;
    callback(time);
    const game = window.__atl;
    if (!game?.frames || before === game.frames) return;
    const end = now();
    performance.mark("ride" + game.frames);
    if (!ride.first) {
      const gl = document.querySelector("#stage").getContext("webgl2");
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      ride.gpu = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
      ride.first = end;
      ride.initial = game.skater.position.slice();
      ride.detailed = game.skaterModel.loaded && !game.skaterModel.small;
      ride.phase = game.front.phase;
    }
    if (ride.removed && game.skaterModel.loaded) ride.visible ??= end;
    if (game.level.props.loaded) ride.props ??= end;
    if (game.level.landmarks?.glb?.models) ride.landmarks ??= end;
    if (game.pedModels?.loaded) ride.walkers ??= end;
    const [x, , z] = game.skater.position;
    const travel = Math.hypot(x - ride.initial[0], z - ride.initial[2]);
    if (ride.key && travel > 0.001) ride.movement ??= end;
    if (ride.key && travel > 0.05) ride.push ??= end;
    ride.frames.push(end);
  });
}

function stats(gaps) {
  const sorted = gaps.map(({ ms }) => ms).sort((a, b) => a - b);
  const slow = gaps.filter(({ ms }) => ms > 100);
  return { frames: sorted.length, p95: sorted[Math.ceil(sorted.length * 0.95) - 1], worst: sorted.at(-1), count: slow.length, slow };
}

function intervals(frames, key) {
  const gaps = frames.slice(1).map((end, i) => ({
    time: Math.round((end - key) * 10) / 10,
    ms: Math.round((end - frames[i]) * 10) / 10,
  }));
  return {
    opening: stats(gaps.filter(({ time }) => time > 0 && time <= 6000)),
    following: stats(gaps.filter(({ time }) => time > 6000 && time <= 16000)),
  };
}

// Match each game draw to Chrome's presentation of that animation frame.
// The ride mark gives us both clocks (trace microseconds and page ms).
function presentations(events, draws, times) {
  const presented = new Map();
  for (const event of events) {
    if (event.name === "AnimationFrame::Presentation") presented.set(event.args.id, event.ts / 1000);
  }
  const frames = [];
  const milestones = {};
  let current;
  for (const event of events.sort((a, b) => a.ts - b.ts)) {
    if (event.name === "AnimationFrame") {
      if (event.ph === "b") current = event.args.id;
      if (event.ph === "e") current = null;
    }
    if (/^ride\d+$/.test(event.name) && presented.has(current)) {
      // Tracing.end can collect one more frame after the page snapshot.
      const draw = draws[Number(event.name.slice(4)) - 1];
      if (draw === undefined) continue;
      const offset = event.ts / 1000 - event.args.data.startTime;
      const time = presented.get(current) - offset;
      frames.push(time);
      for (const name of ["visible", "movement", "push", "props", "landmarks", "walkers"]) {
        if (draw >= times[name]) milestones[name] ??= Math.round(time * 10) / 10;
      }
    }
  }
  if (!frames.length) throw new Error("No Chrome presentation events matched the game draws");
  return { ...milestones, matched: frames.length, total: draws.length, ...intervals(frames, times.key) };
}

async function measure(skater) {
  const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--use-angle=d3d11"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(observe);
    const events = [];
    if (trace) {
      cdp.on("Tracing.dataCollected", ({ value }) => {
        for (const event of value) {
          if (event.name.startsWith("AnimationFrame") || event.name.startsWith("ride")) events.push(event);
        }
      });
      await cdp.send("Tracing.start", { categories: "devtools.timeline,blink.user_timing", options: "recordContinuously" });
    }
    const url = new URL("/?level=beltline-eastside&look=pbr&mute=1&quality=high&run=free", base);
    url.searchParams.set("skater", skater);
    await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForFunction(() => window.ride.visible, null, { timeout: 120000 });
    await page.keyboard.down("w");
    await page.waitForFunction(() => window.ride.frames.at(-1) > window.ride.key + 16000, null, { timeout: 60000 });
    const { frames, ...times } = await page.evaluate(() => window.ride);
    if (times.phase !== "play" || !times.detailed || !times.push || !times.walkers || !times.landmarks || !times.props || errors.length) {
      throw new Error(JSON.stringify({ skater, ...times, errors }));
    }
    if (trace) {
      const complete = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
      await cdp.send("Tracing.end");
      await complete;
      times.presentation = presentations(events, frames, times);
    }
    console.log(JSON.stringify({ skater, version: browser.version(), ...times, ...intervals(frames, times.key), errors }));
  } finally {
    await browser.close();
  }
}

for (let i = 0; i < Number(repeats); i++) {
  for (const name of ["nia", "marcus"]) await measure(name);
}
