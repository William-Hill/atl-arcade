import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { eventDiff, TRACE_TYPES } from "../src/sim/skate/event-trace.js";
import { eventOrderRides, eventTypes } from "./event-order-ride.js";

// #479: the order of the grind, air, landing and style events in the browser,
// at each render cadence. The rides are planned in the pure simulation
// (event-order-ride.js): the line (push, grind, hop off, land, dance) and the
// bail branch (hop, grind, fall), on a grind edge of the first Ponce block.
// The page replays each input script, one entry for each simulation tick:
// - on the held clock (__atl.capture.hold) at 60, 30, 20 and 12 frames a
//   second: 1, 2, 3 and 5 simulation steps for each frame;
// - in real time, with one render stall of 400 ms in the grind.
// Each replay must give the event list of the pure simulation.
//
// EVIDENCE=1 also writes reports/event-order/ (the matched trace, the replay
// input, and a clip of the line at 30 frames a second when ffmpeg is there).
// The spec uses the toon look: on the software GPU of the cloud container
// the pbr look draws about 1 frame a second (docs/decisions.md, 2026-12-09).

const EVIDENCE = process.env.EVIDENCE === "1";
const OUT = "reports/event-order";
const shot = (name) => `e2e/__screenshots__/event-order-${name}.jpg`;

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

// The page events of the trace types, in the shape of tickEvents(), up to the last script tick.
const pageEvents = (events, ticks) =>
  events
    .filter((e) => TRACE_TYPES.includes(e.type) && e.tick <= ticks)
    .map((e) => {
      if (e.type === "move") return { tick: e.tick, type: e.type, move: e.move, name: e.name, points: e.points, earned: e.earned, landing: e.landing };
      if (e.type === "bank") return { tick: e.tick, type: e.type, points: e.points };
      if (e.type === "snap") return { tick: e.tick, type: e.type, id: e.id, s: e.s };
      if (e.type === "exit") return { tick: e.tick, type: e.type, reason: e.reason };
      if (e.type === "land") return { tick: e.tick, type: e.type, speed: e.speed };
      return { tick: e.tick, type: e.type };
    });

// Starts the script on the held clock at `fps`. The frames wait for stepTo().
async function startHeld(page, ride, fps) {
  await page.evaluate(
    ({ script, from, fps }) => {
      const atl = window.__atl;
      atl.capture.hold(fps);
      const ride = { done: false, steps: [], states: [], last: 0 };
      ride.end = atl.runScript(script, from).then(() => {
        ride.done = true;
      });
      ride.last = atl.ticks;
      window.__ride = ride;
    },
    { script: ride.script, from: ride.start, fps },
  );
}

// Draws frames until the skater is at `tick` or later (or the script ends).
// Returns the skater tick.
const stepTo = (page, tick) =>
  page.evaluate(async (tick) => {
    const atl = window.__atl;
    const ride = window.__ride;
    while (!ride.done && atl.skater.tick < tick) {
      await atl.capture.step(1);
      ride.steps.push(atl.ticks - ride.last);
      ride.last = atl.ticks;
      const s = atl.skater;
      ride.states.push([s.tick, s.state, ...s.position]);
      await new Promise((r) => setTimeout(r, 0));
    }
    return atl.skater.tick;
  }, tick);

async function finishHeld(page) {
  return page.evaluate(() => {
    const atl = window.__atl;
    const ride = window.__ride;
    atl.capture.release();
    return { events: atl.events.map((e) => ({ ...e })), steps: ride.steps, states: ride.states };
  });
}

// Replays the script in real time. At the first frame at or after `stallTick`
// the page stops for `stallMs` (a render stall).
const replayRealTime = (page, ride, stallTick, stallMs) =>
  page.evaluate(
    async ({ script, from, stallTick, stallMs }) => {
      const atl = window.__atl;
      const steps = [];
      const frameMs = [];
      let done = false;
      let stalled = -1;
      const end = atl.runScript(script, from).then(() => {
        done = true;
      });
      let last = atl.ticks;
      let at = performance.now();
      const watch = (now) => {
        steps.push(atl.ticks - last);
        frameMs.push(Math.round(now - at));
        last = atl.ticks;
        at = now;
        if (stalled < 0 && atl.skater.tick >= stallTick) {
          stalled = steps.length;
          const until = performance.now() + stallMs;
          while (performance.now() < until);
        }
        if (!done) requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
      await end;
      return { events: atl.events.map((e) => ({ ...e })), steps, frameMs, stalled };
    },
    { script: ride.script, from: ride.start, stallTick, stallMs },
  );

const histogram = (steps) => steps.reduce((h, n) => ({ ...h, [n]: (h[n] ?? 0) + 1 }), {});
const compact = (events) => events.map((e) => ({ ...e, ...(e.s === undefined ? {} : { s: Number(e.s.toFixed(4)) }), ...(e.speed === undefined ? {} : { speed: Number(e.speed.toFixed(4)) }) }));

test("the line and the bail branch give the event order of the pure simulation at each render cadence", async ({ page }) => {
  test.setTimeout(1800000);
  await page.setViewportSize({ width: 960, height: 540 });
  const errors = collectErrors(page);
  const rides = eventOrderRides();

  // The plan: three links and a bank on the line; a bail with a reset on the bail branch.
  expect(eventTypes(rides.line.trace.events)).toBe("snap move:grind exit move:air land move:style bank");
  expect(eventTypes(rides.bail.trace.events)).toBe("jump move:air land snap bail fall land");
  expect(rides.line.trace.faults).toEqual([]);
  expect(rides.bail.trace.faults).toEqual([]);
  expect(rides.bail.trace.run.combo).toMatchObject({ active: false, links: [], pending: 0, multiplier: 1, bails: 1 });

  await open(page);
  const report = { level: "beltline-eastside", query: "look=toon&quality=low&cars=0&npcs=0", rides: {} };
  const frameDir = "e2e/.output/event-order-frames";

  for (const [name, ride] of Object.entries(rides)) {
    const want = ride.trace.events;
    const stateAt = new Map(ride.trace.states.map((s) => [s[0], s]));
    const cadences = {};

    for (const fps of [60, 30, 20, 12]) {
      await startHeld(page, ride, fps);
      if (fps === 60) {
        // The pictures: the page holds the frame of each mark.
        for (const [mark, tick] of Object.entries(ride.marks)) {
          expect(await stepTo(page, tick), `${name} ${mark}`).toBe(tick);
          await page.screenshot({ path: shot(`${name}-${mark}`), quality: 85 });
        }
      }
      if (fps === 30 && name === "line" && EVIDENCE) {
        // One picture for each frame, for the clip.
        rmSync(frameDir, { recursive: true, force: true });
        mkdirSync(frameDir, { recursive: true });
        for (let tick = 2, i = 0; tick <= ride.ticks; tick += 2, i += 1) {
          await stepTo(page, tick);
          await page.screenshot({ path: `${frameDir}/f-${String(i).padStart(4, "0")}.jpg`, quality: 80 });
        }
      }
      await stepTo(page, Infinity);
      const got = await finishHeld(page);
      const events = pageEvents(got.events, ride.ticks);
      expect(eventDiff(want, events, 1e-6), `${name} at ${fps} frames a second`).toBeNull();
      // Each frame ran 60 / fps simulation steps (the frame that ends the script can run fewer).
      expect(new Set(got.steps.slice(0, -2)), `${name} at ${fps}: steps of a frame`).toEqual(new Set([60 / fps]));
      // The skater of each frame is the skater of the pure simulation at that tick.
      for (const [tick, state, x, y, z] of got.states) {
        const pure = stateAt.get(tick);
        if (!pure) continue; // past the last script tick
        expect(state, `${name} at ${fps}, tick ${tick}`).toBe(pure[1]);
        expect(Math.hypot(x - pure[2], y - pure[3], z - pure[4]), `${name} at ${fps}, tick ${tick}`).toBeLessThan(1e-6);
      }
      cadences[`held-${fps}`] = { frames: got.steps.length, stepsPerFrame: histogram(got.steps), sameEvents: true };
    }

    // Real time, with a stall of 400 ms in the grind.
    const stallTick = ride.trace.events.find((e) => e.type === "snap").tick + 4;
    const live = await replayRealTime(page, ride, stallTick, 400);
    expect(eventDiff(want, pageEvents(live.events, ride.ticks), 1e-6), `${name} in real time with a stall`).toBeNull();
    expect(live.stalled, "the stall was in the ride").toBeGreaterThan(0);
    // The frame loop runs 5 steps or fewer in a frame, also after the stall.
    expect(Math.max(...live.steps)).toBeLessThanOrEqual(5);
    expect(live.frameMs[live.stalled]).toBeGreaterThanOrEqual(400);
    cadences["real-time-stall"] = { frames: live.steps.length, stepsPerFrame: histogram(live.steps), medianFrameMs: [...live.frameMs].sort((a, b) => a - b)[Math.floor(live.frameMs.length / 2)], stallFrameMs: live.frameMs[live.stalled], sameEvents: true };

    report.rides[name] = { edge: ride.id, start: ride.start, ticks: ride.ticks, script: ride.script, events: compact(want), transitions: ride.trace.transitions, combo: { score: ride.trace.run.combo.score, bails: ride.trace.run.combo.bails }, cadences };
  }

  if (EVIDENCE) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/trace.json`, `${JSON.stringify(report, null, 1)}\n`);
    const ffmpeg = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", `${frameDir}/f-%04d.jpg`, "-vf", "scale=640:-2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "30", `${OUT}/line-30fps.mp4`]);
    if (ffmpeg.status !== 0) console.warn(`event-order: no clip (${ffmpeg.error?.message ?? ffmpeg.stderr})`);
  }
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
