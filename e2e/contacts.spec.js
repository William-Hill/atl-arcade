import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { FAST, TYPES, contactRides, kinds } from "./contacts-ride.js";

// #471: rail and ramp contacts at high speed, in the browser. The rides are
// planned in the pure simulation (contacts-ride.js) on the first Ponce block:
// - a top speed approach on one grind edge in each direction, to the end of
//   the edge and on (grind to air to roll);
// - a pass across a bar with GRIND down (the skater stays free);
// - a parallel line outside the snap radius (free);
// - a jump off an edge with GRIND down (the snap again after the cooldown);
// - the kicker at top speed from 4 start points 5 cm apart.
// The page replays each input script in real time (the normal render rate of
// the browser) and on the held clock at 20 frames a second (3 simulation
// steps for each frame). Each replay must give the events and the end
// position of the pure simulation.
//
// EVIDENCE=1 writes reports/contacts-471/ (the tick data, and clips of the
// fast approach and the kicker when ffmpeg is there). EVIDENCE_LABEL names
// the data file ("after" when not set).
// The spec uses the toon look: on the software GPU of the cloud container
// the pbr look draws about 1 frame a second (docs/decisions.md, 2026-12-09).

const EVIDENCE = process.env.EVIDENCE === "1";
const LABEL = process.env.EVIDENCE_LABEL ?? "after";
const OUT = "reports/contacts-471";
const shot = (name) => `e2e/__screenshots__/contacts-${name}.jpg`;

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function open(page) {
  await page.goto("/?level=beltline-eastside&look=toon&quality=low&mute=1&governor=0&weather=clear&time=14&teach=0&cars=0&npcs=0");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.skateObjects?.view && (window.__atl.level.skateObjects.view.loaded || window.__atl.level.skateObjects.view.error), null, { timeout: 180000 });
}

const pageEvents = (events, ticks) =>
  events
    .filter((e) => TYPES.includes(e.type) && e.tick <= ticks)
    .map((e) => (e.type === "snap" ? { tick: e.tick, type: e.type, id: e.id } : e.type === "exit" ? { tick: e.tick, type: e.type, reason: e.reason } : { tick: e.tick, type: e.type }));

const near = (a, b, tol = 0.01) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;

// Replays the script in real time. Returns the events, the steps of each frame, and the skater at the last script tick or after it.
const replayRealTime = (page, ride) =>
  page.evaluate(
    async ({ script, from }) => {
      const atl = window.__atl;
      const steps = [];
      const frameMs = [];
      let done = false;
      const end = atl.runScript(script, from).then((s) => {
        done = true;
        return { tick: s.tick, position: s.position, state: s.state };
      });
      let last = atl.ticks;
      let at = performance.now();
      const watch = (now) => {
        steps.push(atl.ticks - last);
        frameMs.push(Math.round(now - at));
        last = atl.ticks;
        at = now;
        if (!done) requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
      return { end: await end, events: atl.events.map((e) => ({ ...e })), steps, frameMs };
    },
    { script: ride.script, from: ride.start },
  );

async function startHeld(page, ride, fps) {
  await page.evaluate(
    ({ script, from, fps }) => {
      const atl = window.__atl;
      atl.capture.hold(fps);
      const ride = { done: false, steps: [], states: [], last: 0, end: null };
      atl.runScript(script, from).then((s) => {
        ride.done = true;
        ride.end = { tick: s.tick, position: s.position, state: s.state };
      });
      ride.last = atl.ticks;
      window.__ride = ride;
    },
    { script: ride.script, from: ride.start, fps },
  );
}

// Draws frames until the skater is at `tick` or later (or the script ends).
const stepTo = (page, tick) =>
  page.evaluate(async (tick) => {
    const atl = window.__atl;
    const ride = window.__ride;
    while (!ride.done && atl.skater.tick < tick) {
      await atl.capture.step(1);
      ride.steps.push(atl.ticks - ride.last);
      ride.last = atl.ticks;
      const s = atl.skater;
      ride.states.push({ tick: s.tick, state: s.state, position: [...s.position], velocity: [...s.velocity] });
      await new Promise((r) => setTimeout(r, 0));
    }
    return atl.skater.tick;
  }, tick);

const finishHeld = (page) =>
  page.evaluate(() => {
    const atl = window.__atl;
    const ride = window.__ride;
    atl.capture.release();
    return { end: ride.end, events: atl.events.map((e) => ({ ...e })), steps: ride.steps, states: ride.states };
  });

const histogram = (steps) => steps.reduce((h, n) => ({ ...h, [n]: (h[n] ?? 0) + 1 }), {});
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const round = (v, n = 3) => Number(v.toFixed(n));

function clip(frameDir, file) {
  const ffmpeg = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", `${frameDir}/f-%04d.jpg`, "-vf", "scale=640:-2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "30", file]);
  if (ffmpeg.status !== 0) console.warn(`contacts: no clip ${file} (${ffmpeg.error?.message ?? ffmpeg.stderr})`);
}

test("fast rail and ramp contacts on the first Ponce block match the pure simulation at two render cadences", async ({ page }) => {
  test.setTimeout(2700000);
  await page.setViewportSize({ width: 960, height: 540 });
  const errors = collectErrors(page);
  const rides = contactRides();

  // The plan, in the pure simulation.
  expect(rides.fastForward.snapSpeed).toBeGreaterThanOrEqual(FAST);
  expect(rides.fastBack.snapSpeed).toBeGreaterThanOrEqual(FAST);
  expect(rides.fastBack.edge).toBe(rides.fastForward.edge);
  expect(kinds(rides.cross.events)).toBe("");
  expect(kinds(rides.parallelOutside.events)).toBe("");
  expect(rides.resnap.resnapSeconds).toBeGreaterThanOrEqual(0.4);
  // The kicker: the launch is the launch of the lip from each start point.
  // (EVIDENCE_LABEL=before records the code before the lip sweep, where this is not true.)
  if (LABEL !== "before") {
    const ups = rides.ramps.map((r) => r.launch.up);
    expect((Math.max(...ups) - Math.min(...ups)) / Math.max(...ups)).toBeLessThan(0.04);
    for (const r of rides.ramps) expect(Math.abs(r.launch.degrees - rides.ramps[0].launch.degrees)).toBeLessThan(0.5);
  }

  await open(page);
  const list = [
    ["fast-forward", rides.fastForward],
    ["fast-back", rides.fastBack],
    ["cross", rides.cross],
    ["parallel-outside", rides.parallelOutside],
    ["resnap", rides.resnap],
    ...rides.ramps.map((r, i) => [`ramp-${i}`, r]),
  ];
  const report = { label: LABEL, level: "beltline-eastside", query: "look=toon&quality=low&cars=0&npcs=0", rides: {} };
  const frameDir = "e2e/.output/contacts-frames";

  for (const [name, ride] of list) {
    const tickOf = (type, n = 0) => ride.events.filter((e) => e.type === type)[n]?.tick ?? -1;
    const stateAt = new Map(ride.states.map((s) => [s.tick, s]));

    // The normal render rate of the browser.
    const live = await replayRealTime(page, ride);
    expect(pageEvents(live.events, ride.ticks), `${name} in real time`).toEqual(ride.events);
    expect(Math.max(...live.steps)).toBeLessThanOrEqual(5);

    // The slower cadence: 3 steps for each frame. The pictures are from this replay.
    await startHeld(page, ride, 20);
    const marks = name.startsWith("fast")
      ? { approach: tickOf("snap") - 30, grind: tickOf("snap") + 6, air: tickOf("exit") + 6, roll: tickOf("land") + 12 }
      : name === "cross"
        ? { at: ride.ticks - 30 }
        : name === "ramp-0"
          ? { approach: ride.launchTick - 30, air: ride.launchTick + 18, roll: tickOf("land") + 12 }
          : name === "resnap"
            ? { jump: tickOf("exit") + 9, again: tickOf("snap", 1) + 3 }
            : {};
    for (const [mark, tick] of Object.entries(marks)) {
      await stepTo(page, tick);
      await page.screenshot({ path: shot(`${name}-${mark}`), quality: 85 });
    }
    await stepTo(page, Infinity);
    const held = await finishHeld(page);
    expect(pageEvents(held.events, ride.ticks), `${name} at 20 frames a second`).toEqual(ride.events);
    expect(new Set(held.steps.slice(0, -2)), `${name}: steps of a frame`).toEqual(new Set([3]));
    for (const s of held.states) {
      const pure = stateAt.get(s.tick);
      if (!pure) continue; // past the last script tick
      expect(s.state, `${name}, tick ${s.tick}`).toBe(pure.state);
      expect(near(s.position, pure.position, 1e-6), `${name}, tick ${s.tick}: page ${s.position} vs sim ${pure.position}`).toBe(true);
    }

    const entry = { start: ride.start, ticks: ride.ticks, script: ride.script, events: ride.events, realTime: { frames: live.steps.length, stepsPerFrame: histogram(live.steps), medianFrameMs: median(live.frameMs), sameEvents: true }, held20: { frames: held.steps.length, stepsPerFrame: histogram(held.steps), sameEvents: true, samePositions: true } };
    if (ride.edge) entry.edge = ride.edge;
    if (ride.snapSpeed) entry.snapSpeed = round(ride.snapSpeed);
    if (ride.resnapSeconds) entry.resnapSeconds = round(ride.resnapSeconds);
    if (ride.ticksInRadius) entry.ticksInRadius = ride.ticksInRadius;

    if (ride.launch) {
      // The launch on the page: the velocity of the launch tick, on the held clock at 60 frames a second.
      await startHeld(page, ride, 60);
      await stepTo(page, ride.launchTick);
      const at = (await page.evaluate(() => window.__ride.states.at(-1))) ?? {};
      expect(at.tick).toBe(ride.launchTick);
      expect(at.state).toBe("air");
      expect(at.velocity[1]).toBeCloseTo(ride.launch.up, 6);
      await stepTo(page, Infinity);
      const run = await finishHeld(page);
      expect(pageEvents(run.events, ride.ticks), `${name} at 60 frames a second`).toEqual(ride.events);
      Object.assign(entry, { ramp: ride.ramp, startShift: ride.shift, launchTick: ride.launchTick, launch: { speed: round(ride.launch.speed), up: round(ride.launch.up), degrees: round(ride.launch.degrees, 2) }, airSeconds: round(ride.airSeconds), pageLaunchUp: round(at.velocity[1]) });
    }

    if (EVIDENCE && (name === "fast-forward" || name === "ramp-0")) {
      // One picture for each frame of the held clock at 30 frames a second, for the clip.
      rmSync(frameDir, { recursive: true, force: true });
      mkdirSync(frameDir, { recursive: true });
      await startHeld(page, ride, 30);
      const from = (name === "ramp-0" ? ride.launchTick : tickOf("snap")) - 90;
      await stepTo(page, from);
      for (let tick = from + 2, i = 0; tick <= ride.ticks; tick += 2, i += 1) {
        await stepTo(page, tick);
        await page.screenshot({ path: `${frameDir}/f-${String(i).padStart(4, "0")}.jpg`, quality: 80 });
      }
      await stepTo(page, Infinity);
      await finishHeld(page);
      mkdirSync(OUT, { recursive: true });
      clip(frameDir, `${OUT}/${name}-${LABEL}.mp4`);
    }
    report.rides[name] = entry;
  }

  if (EVIDENCE) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/ticks-${LABEL}.json`, `${JSON.stringify(report, null, 1)}\n`);
  }
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
