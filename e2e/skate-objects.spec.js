import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { lap, objectRide, world } from "./skate-objects-ride.js";
import { BEDS_OUT, OUT, faults } from "../scripts/place-skate-objects.mjs";

// #14 (M1-04): the skate objects on the mapped features of the first Ponce
// block. The page shows each object, the scripted lap grinds 3 or more of
// them with the positions of the placement script, and the ramp launches
// the skater. The rides are planned in the pure simulation
// (skate-objects-ride.js) and the page replays them tick for tick. The
// pictures are from the follow camera, at skate height: one of each object
// from its run-up, and one of each grind of the lap.

const JPEG = 85;
// SKATE_OBJECTS_SHOTS: a different directory for the pictures, for a run
// that must not change the stored ones (a run on a software GPU, #518).
const shot = (name) => `${process.env.SKATE_OBJECTS_SHOTS ?? "e2e/__screenshots__"}/skate-objects-${name}.jpg`;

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
  await page.goto(`/?level=beltline-eastside&mute=1&governor=0&weather=clear&time=14&teach=0&${query}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.skateObjects?.view && (window.__atl.level.skateObjects.view.loaded || window.__atl.level.skateObjects.view.error), null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.props && (window.__atl.level.props.loaded || window.__atl.level.props.error), null, { timeout: 180000 });
}

// Starts a script in the page. At the first frame with the skater on each
// id of `stops` (a grind id, or "tick:N" for the first frame at script tick
// N or later), in order, the page freezes, so a picture of that frame does
// not depend on the frame rate.
async function start(page, { script, start: from }, stops = []) {
  await page.evaluate(
    ({ script, from, stops }) => {
      const atl = window.__atl;
      const ride = { running: true, stopped: null, stops: [...stops], began: false };
      const watch = () => {
        const s = atl.skater;
        const want = ride.stops[0];
        const atTick = typeof want === "string" && want.startsWith("tick:") && ride.began && s.tick >= Number(want.slice(5));
        if (!ride.stopped && ride.stops.length && (atTick || s.grind?.id === want)) {
          ride.stopped = ride.stops.shift();
          atl.renderPaused = true;
        }
        if (ride.running) requestAnimationFrame(watch);
      };
      // runScript() resets the skater and the event list.
      ride.done = atl.runScript(script, from).then((end) => {
        ride.running = false;
        return { end: { state: end.state, position: end.position, stats: end.stats, speed: end.speed }, events: atl.events.map((e) => ({ ...e })), missed: ride.stops };
      });
      ride.began = true;
      requestAnimationFrame(watch);
      window.__ride = ride;
    },
    { script, from, stops },
  );
}
const finish = (page) => page.evaluate(() => window.__ride.done);

async function shotOn(page, id, path) {
  await page.waitForFunction((want) => window.__ride.stopped === want, id, { timeout: 900000 });
  await page.screenshot({ path, quality: JPEG });
  await page.evaluate(() => {
    window.__ride.stopped = null;
    window.__atl.renderPaused = false;
  });
}

const near = (a, b, tol = 0.01) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;
const name = (id) => id.replace(/[^a-z0-9]+/gi, "-");

test("the first Ponce block has 6 grindable objects and a ramp on mapped features, and the scripted lap grinds 3 or more", async ({ page }) => {
  // Headless Chromium renders on the CPU, so the rides get a small view and
  // a long time limit.
  test.setTimeout(2700000);
  await page.setViewportSize({ width: 960, height: 540 });
  const errors = collectErrors(page);
  // The trim textures of the skate features: each file loads one time (#518).
  const trim = [];
  // The dev server also serves each URL import as a small script (`?import&url`): that is not a texture load.
  page.on("request", (r) => {
    const m = /skate_trim_[a-z]+/.exec(r.url());
    if (m && r.resourceType() !== "script") trim.push(m[0]);
  });
  await open(page, "quality=high&look=pbr");
  const { level } = world();
  const placed = level.skateObjects.placements;

  // The objects: every model in one draw call, at the placements of the file.
  const info = await page.evaluate(() => ({ objects: window.__atl.level.skateObjects, grindables: window.__atl.level.grindables }));
  expect(info.objects.view.error).toBeNull();
  expect(info.objects.view.loaded).toBe(true);
  expect(info.objects.view.drawCalls).toBe(1);
  // The objects use the material of the skatepark view: 3 trim textures for the two views.
  expect(info.objects.view.sharedMaterial).toBe(true);
  expect(trim.toSorted()).toEqual(["skate_trim_color", "skate_trim_normal", "skate_trim_orm"]);
  expect(info.objects.placements.map((p) => [p.id, p.position, p.yaw])).toEqual(placed.map((p) => [p.id, p.position, p.yaw]));
  expect(info.objects.placements.filter((p) => p.kind !== "ramp").length).toBeGreaterThanOrEqual(6);
  expect(info.objects.placements.filter((p) => p.kind === "ramp").length).toBeGreaterThanOrEqual(1);
  for (const p of info.objects.placements) expect(p.source).toMatch(/^[nw]\d+$/);
  expect(info.grindables["rail:object"]).toBeGreaterThanOrEqual(1);
  expect(info.grindables["ledge:object"]).toBeGreaterThanOrEqual(5);
  // No object stands in a planting bed of the trail art (#518).
  expect(faults(JSON.parse(readFileSync(OUT, "utf8")), JSON.parse(readFileSync(BEDS_OUT, "utf8")))).toEqual([]);

  // The lap: the page grinds the same objects as the pure simulation and
  // ends at the same place. A picture at each grind.
  const line = lap();
  const snaps = line.want.grinds.map((g) => g.id);
  expect(new Set(line.want.grinds.map((g) => g.object)).size).toBeGreaterThanOrEqual(3);
  // The run-up picture is 40 ticks (about 4 m) before the snap, and the
  // grind picture is 20 ticks after it.
  const stops = line.want.grinds.flatMap((g) => [`tick:${g.tick - 40}`, `tick:${g.tick + 20}`]);
  await start(page, line, stops);
  for (const g of line.want.grinds) {
    await shotOn(page, `tick:${g.tick - 40}`, shot(name(g.object)));
    await shotOn(page, `tick:${g.tick + 20}`, shot(`lap-${name(g.object)}`));
  }
  const got = await finish(page);
  expect(got.missed).toEqual([]);
  expect(got.events.filter((e) => e.type === "snap").map((e) => e.id)).toEqual(snaps);
  expect(got.events.filter((e) => e.type === "fall" || e.type === "bail" || e.type === "respawn")).toEqual([]);
  expect(got.end.stats).toMatchObject({ snaps: snaps.length, falls: 0, respawns: 0, bonks: 0 });
  expect(near(got.end.position, line.want.end.position), `page ${got.end.position} vs sim ${line.want.end.position}`).toBe(true);
  await page.screenshot({ path: shot("lap-end"), quality: JPEG });

  // The objects that are not on the lap: a short ride to each, with a
  // picture on the object (in the air for the ramp).
  const onLap = new Set(line.want.grinds.map((g) => g.object));
  for (const p of placed.filter((x) => !onLap.has(x.id))) {
    const ride = objectRide(p.id);
    expect(ride.stop, `${p.id}: the ride gets to the object`).toBeGreaterThan(0);
    if (p.kind === "ramp") expect(ride.air, "the ramp launches the skater").toBeGreaterThan(5);
    else expect(ride.snapped, p.id).toContain(p.id);
    expect(ride.approach).toBeGreaterThan(0);
    expect(ride.stop).toBeGreaterThan(ride.approach);
    await start(page, ride, [`tick:${ride.approach}`, `tick:${ride.stop}`]);
    await shotOn(page, `tick:${ride.approach}`, shot(name(p.id)));
    await shotOn(page, `tick:${ride.stop}`, shot(`${p.kind === "ramp" ? "air" : "grind"}-${name(p.id)}`));
    const end = await finish(page);
    expect(near(end.end.position, ride.end.position), `${p.id}: page ${end.end.position} vs sim ${ride.end.position}`).toBe(true);
    expect(end.events.filter((e) => e.type === "fall" || e.type === "bail" || e.type === "respawn"), p.id).toEqual([]);
    if (p.kind !== "ramp") expect(end.events.filter((e) => e.type === "snap").map((e) => e.id)).toEqual([ride.snapped]);
  }

  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
