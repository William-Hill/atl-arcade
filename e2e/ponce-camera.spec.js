import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, devices } from "@playwright/test";
import { CASE_NAMES, cameraRide } from "./ponce-camera-rides.js";

// #474: the chase camera on the first Ponce block. Six rides (approach,
// carve, ramp, slow turn, reverse, turn back; ponce-camera-rides.js) on the
// desktop tier and the phone tier. Each tier plays the rides three times:
//
//   base     ?camlead=0: the camera before #474
//   lead     the camera of #474
//   reduced  the camera of #474 with prefers-reduced-motion: a slow lead
//            (0.25 rad/s, owner decision of 2026-12-19)
//
// The page replays the input scripts of the pure simulation tick for tick.
// The test reads `__atl.cameraFeature` on each frame: the next skate feature,
// the lead, and the part of the feature in the frame and clear of the skater.
// The pictures and the numbers go to reports/ponce-camera-474/.
//
// The toon look: on the software GPU the pbr look draws about 1 frame a
// second (docs/decisions.md, 2026-12-09, #519).

const OUT = "reports/ponce-camera-474";
const { defaultBrowserType, ...iphone } = devices["iPhone 15"]; // eslint-disable-line no-unused-vars
const VARIANTS = [
  { name: "base", query: "&camlead=0", reduced: false },
  { name: "lead", query: "", reduced: false },
  { name: "reduced", query: "", reduced: true },
];

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// A clear afternoon, so the pictures do not depend on the clock.
async function open(page, query) {
  await page.goto(`/?level=beltline-eastside&mute=1&governor=0&weather=clear&time=14&teach=0&look=toon&facts=0&callouts=0&${query}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.skateObjects?.view && (window.__atl.level.skateObjects.view.loaded || window.__atl.level.skateObjects.view.error), null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.props && (window.__atl.level.props.loaded || window.__atl.level.props.error), null, { timeout: 180000 });
}

// Plays one ride in the page. The page freezes at the first frame at tick
// `shot` or later for the picture. Returns the end of the ride, the events,
// and one sample for each frame.
async function play(page, ride, path) {
  await page.evaluate(
    ({ script, from, shot }) => {
      const atl = window.__atl;
      const r = { running: true, stopped: false, shot, feature: [], began: false };
      const watch = () => {
        const s = atl.skater;
        if (r.began && r.running) {
          r.feature.push({ tick: s.tick, state: s.state, ...atl.cameraFeature });
          if (r.shot > 0 && s.tick >= r.shot) {
            r.shot = -1;
            r.stopped = true;
            atl.renderPaused = true;
          }
        }
        if (r.running) requestAnimationFrame(watch);
      };
      atl.recorder.start(1);
      r.done = atl.runScript(script, from).then((end) => {
        r.running = false;
        return {
          end: { state: end.state, position: end.position, stats: end.stats, speed: end.speed, combo: end.combo },
          // The page can step a few ticks after the script ends and before
          // this callback runs; those events are not part of the ride.
          events: atl.events.filter((e) => e.tick === undefined || e.tick <= end.tick).map((e) => ({ ...e })),
          camera: atl.recorder.stop(),
          feature: r.feature,
        };
      });
      r.began = true;
      requestAnimationFrame(watch);
      window.__ride = r;
    },
    { script: ride.script, from: ride.start, shot: ride.shot },
  );
  await page.waitForFunction(() => window.__ride.stopped, null, { timeout: 600000 });
  await page.screenshot({ path, quality: 80, scale: "css" });
  await page.evaluate(() => {
    window.__atl.renderPaused = false;
  });
  return page.evaluate(() => window.__ride.done);
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const round = (v, n = 3) => Number(v.toFixed(n));

// The numbers of one ride. The approach window: the frames with the object
// of the ride as the next feature, 2.5 m or more ahead and within 0.6 rad of
// the heading, with the skater on the ground.
// One sample for each tick: while the page holds the frame of the picture,
// the watch loop reads that tick 5 or 6 times, and one frame was then one
// quarter of the window.
function measure(ride, got) {
  const ticks = new Set();
  const once = got.feature.filter((f) => !ticks.has(f.tick) && ticks.add(f.tick));
  const window = once.filter((f) => f.object === ride.object && f.state === "rolling" && f.distance >= 2.5 && Math.abs(f.bearing) < 0.6);
  const share = (key) => (window.length ? window.filter((f) => f[key] >= 0.5).length / window.length : 0);
  // The camera and a blocker on its ray. The ray starts 1 m over the feet
  // (the pivot). The camera is nearer to the pivot than the blocker.
  let inWall = 0;
  let blocked = 0;
  let low = 0;
  let offScreen = 0;
  for (const c of got.camera) {
    const hit = Math.min(c.wallHit ?? Infinity, c.canopyHit ?? Infinity);
    if (Number.isFinite(hit)) {
      blocked += 1;
      if (dist(c.camera, [c.skater[0], c.skater[1] + 1, c.skater[2]]) > hit + 0.15) inWall += 1;
    }
    if (c.camera[1] < c.skater[1] + 0.5) low += 1;
    if (Math.abs(c.x) > 1 || Math.abs(c.y) > 1 || c.z > 1) offScreen += 1;
  }
  return {
    frames: got.feature.length,
    windowFrames: window.length,
    clear: round(share("clear")),
    inFrame: round(share("inFrame")),
    maxLead: round(Math.max(0, ...got.feature.map((f) => Math.abs(f.lead ?? 0)))),
    blockedFrames: blocked,
    cameraPastBlocker: inWall,
    cameraLow: low,
    skaterOffScreen: offScreen,
    end: got.end.position.map((v) => round(v, 4)),
    stats: got.end.stats,
    combo: got.end.combo,
    // The skate events. A landmark event comes one time for each page load.
    events: got.events.filter((e) => !e.type.startsWith("landmark")).map((e) => `${e.type}@${e.tick ?? ""}`),
  };
}

async function tier(page, name, query) {
  test.setTimeout(3600000);
  const errors = collectErrors(page);
  mkdirSync(OUT, { recursive: true });
  const rides = CASE_NAMES.map((n) => cameraRide(n));
  const result = {};
  for (const variant of VARIANTS) {
    await page.emulateMedia({ reducedMotion: variant.reduced ? "reduce" : "no-preference" });
    await open(page, `${query}${variant.query}`);
    result[variant.name] = {};
    // The first reset near Ponce City Market shows its landmark card. One
    // tick at the start of the first ride, and a wait, so no picture has it.
    await page.evaluate((from) => window.__atl.runScript([{ frames: 1, input: {} }], from), rides[0].start);
    await page.waitForTimeout(8000);
    for (const ride of rides) {
      const got = await play(page, ride, `${OUT}/${name}-${ride.name}-${variant.name}.jpg`);
      const m = measure(ride, got);
      result[variant.name][ride.name] = m;
      const label = `${name} ${variant.name} ${ride.name}`;

      // The same movement: the page ends where the pure simulation ends,
      // with the same counts. Not for the ride with a grind: on the page
      // the speed on the rail is 0.14 m/s less than in the pure simulation,
      // with and without the lead. That ride is compared across the three
      // variants below.
      if (!ride.snapped) expect(dist(got.end.position, ride.end.position), `${label}: page ${got.end.position} vs sim ${ride.end.position}`).toBeLessThanOrEqual(0.01);
      expect({ ...got.end.stats, grindTime: 0 }, label).toEqual({ ...ride.stats, grindTime: 0 });
      expect(got.events.filter((e) => e.type === "fall" || e.type === "bail" || e.type === "respawn"), label).toEqual([]);
      // The camera stays out of walls and trees, over the ground, and on the skater.
      expect(m.cameraPastBlocker, `${label}: frames with the camera past a blocker`).toBe(0);
      expect(m.cameraLow, `${label}: frames with the camera under the skater`).toBe(0);
      expect(m.skaterOffScreen, `${label}: frames with the skater off the screen`).toBe(0);
      expect(m.windowFrames, `${label}: frames with the object as the next feature`).toBeGreaterThanOrEqual(10);
      // No lead before #474. The lead has a limit in each variant.
      if (variant.name === "base") expect(m.maxLead, label).toBe(0);
      expect(m.maxLead, label).toBeLessThanOrEqual(0.42 + 1e-6);
    }
  }
  writeFileSync(`${OUT}/metrics-${name}.json`, `${JSON.stringify({ tier: name, query, rides: rides.map((r) => ({ name: r.name, object: r.object, start: r.start, ticks: r.ticks, shot: r.shot })), result }, null, 2)}\n`);

  for (const ride of rides) {
    const { base, lead, reduced } = result;
    const label = `${name} ${ride.name}`;
    // The score does not depend on the camera.
    expect(lead[ride.name].combo, label).toEqual(base[ride.name].combo);
    expect(reduced[ride.name].combo, label).toEqual(base[ride.name].combo);
    for (const other of [lead, reduced]) {
      expect(other[ride.name].events, label).toEqual(base[ride.name].events);
      expect(other[ride.name].end, label).toEqual(base[ride.name].end);
      expect(other[ride.name].stats, label).toEqual(base[ride.name].stats);
    }
    // The lead does not make a ride worse (0.1: the frame times change the samples).
    expect(lead[ride.name].clear, `${label}: clear share with the lead`).toBeGreaterThanOrEqual(base[ride.name].clear - 0.1);
  }
  // The reproduced problem: on the straight approach the skater covers the
  // rail. The lead shows it.
  expect(result.base.approach.clear, `${name}: the base camera hides the rail`).toBeLessThan(0.8);
  expect(result.lead.approach.clear, `${name}: the lead shows the rail`).toBeGreaterThanOrEqual(0.9);
  expect(result.lead.approach.maxLead).toBeGreaterThan(0.1);
  // Reduced motion: the slow lead shows more of the rail than no lead.
  expect(result.reduced.approach.maxLead, `${name}: the reduced-motion lead`).toBeGreaterThan(0.1);
  expect(result.reduced.approach.clear, `${name}: the slow lead shows the rail`).toBeGreaterThanOrEqual(result.base.approach.clear + 0.2);
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
}

test("Ponce chase camera, desktop tier: the next feature stays in view, the camera stays out of walls, the ride does not change", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await tier(page, "desktop", "quality=high");
});

test.describe("phone", () => {
  test.use(iphone);
  test("Ponce chase camera, phone tier: the next feature stays in view, the camera stays out of walls, the ride does not change", async ({ page }) => {
    await tier(page, "phone", "quality=phone");
  });
});
