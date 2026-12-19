import { expect, test } from "@playwright/test";
import { world } from "./skate-objects-ride.js";
import { replayCase } from "../src/playtest/replay-cases.js";
import { bodyFor, skateFor } from "../src/sim/skate/body.js";

// #485: a seeded replay in the page. The page plays the first 480 ticks of
// the Ponce case (src/playtest/replay-cases.js) two times with
// __atl.runScript(script, { seed }). The camera and the render frames are
// not the same in the two runs, and the records must be the same.
// The pure tests are in src/sim/replay.test.js.

const TICKS = 480;

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// The first `ticks` ticks of a script.
function head(script, ticks) {
  const out = [];
  let left = ticks;
  for (const entry of script) {
    if (left <= 0) break;
    out.push({ frames: Math.min(entry.frames, left), input: entry.input });
    left -= entry.frames;
  }
  return out;
}

async function replay(page, script, from) {
  return page.evaluate(
    async ({ script, from }) => {
      const atl = window.__atl;
      await atl.runScript(script, from);
      const r = atl.replay;
      const moved = (part) => JSON.stringify(r.initial[part]) !== JSON.stringify(r.final[part]);
      return {
        v: r.v,
        build: r.build,
        location: r.location,
        seed: r.seed,
        dt: r.dt,
        start: r.start,
        ticks: r.trace.reduce((n, e) => n + e.frames, 0),
        digest: r.digest,
        events: r.events,
        skater: r.final.skater,
        counts: { crowd: r.final.crowd.length, traffic: r.final.traffic.length, peds: r.final.peds.length, props: r.final.props.length },
        moved: { crowd: moved("crowd"), traffic: moved("traffic"), peds: moved("peds"), skater: moved("skater") },
      };
    },
    { script, from },
  );
}

test("a seeded replay gives the same record two times in the page (#485)", async ({ page }) => {
  test.setTimeout(600000);
  const errors = collectErrors(page);
  const { level, env } = world();
  const ponce = replayCase(level, env, "ponce", { k: skateFor(bodyFor("nia")) });
  const script = head(ponce.script, TICKS);
  const from = { ...ponce.start, seed: 3, location: "ponce" };

  await page.goto("/?level=beltline-eastside&quality=low&mute=1&governor=0&weather=clear&time=14&teach=0&facts=0&run=free&seed=3");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  expect(await page.evaluate(() => window.__atl.seeds)).toEqual({ seed: 3, crowd: 3, peds: 3, traffic: 3, props: 0 });

  const a = await replay(page, script, from);
  await page.screenshot({ path: "e2e/__screenshots__/replay-seed-ponce.jpg", type: "jpeg", quality: 80 });
  // The camera stands at another place when the second run starts: turn it
  // away from the skater first, so the two runs do not share the camera path.
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await page.mouse.move(900, 300, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  const b = await replay(page, script, from);

  // The record: build, location, seed, start and trace.
  expect(a.v).toBe(1);
  expect(typeof a.build).toBe("string");
  expect(a.location).toEqual({ level: "beltline-eastside", case: "ponce", name: null });
  expect(a.seed).toEqual({ seed: 3, crowd: 3, peds: 3, traffic: 3, props: 0 });
  expect(a.ticks).toBe(TICKS);
  expect(a.start.position[0]).toBeCloseTo(ponce.start.position[0], 2);
  expect(a.start.position[2]).toBeCloseTo(ponce.start.position[2], 2);
  expect(a.counts.crowd).toBeGreaterThan(10);
  expect(a.counts.traffic).toBeGreaterThan(10);
  expect(a.counts.peds).toBeGreaterThan(10);
  expect(a.counts.props).toBeGreaterThan(1000);
  // The world and the skater moved, and the jump at tick 240 scored.
  expect(a.moved).toEqual({ crowd: true, traffic: true, peds: true, skater: true });
  expect(a.events.some((e) => e.type === "move")).toBe(true);
  expect(a.skater.state).not.toBe("fallen");

  // The same seed and script: the same record.
  expect(b.digest).toEqual(a.digest);
  expect(b.events).toEqual(a.events);
  expect(b.skater).toEqual(a.skater);

  // Another seed is refused: the views of the page are made for its seed.
  const refused = await page.evaluate((s) => window.__atl.runScript(s, { seed: 4 }).then(() => null, (err) => String(err.message)), script);
  expect(refused).toContain("?seed=4");

  // A second call while a script plays ends the first one: its promise
  // resolves, and the first seeded replay keeps a record of its ticks.
  const cut = await page.evaluate(
    async ({ script, from }) => {
      const atl = window.__atl;
      const first = atl.runScript(script, from);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const second = atl.runScript([{ frames: 5, input: {} }], from);
      const end = await first;
      const firstTick = end.tick;
      await second;
      return { firstTick, ticks: atl.replay.trace.reduce((n, e) => n + e.frames, 0) };
    },
    { script, from },
  );
  expect(cut.firstTick).toBeGreaterThan(0);
  expect(cut.firstTick).toBeLessThan(TICKS);
  expect(cut.ticks).toBe(5);

  expect(errors).toEqual([]);
});

// The NPC skaters have no seed and are not in the record (review of #707).
test("a seeded replay is refused on a page with NPC skaters (#485)", async ({ page }) => {
  test.setTimeout(400000);
  await page.goto("/?level=beltline-eastside&quality=low&mute=1&governor=0&weather=clear&time=14&teach=0&facts=0&run=free&seed=3&skaters=1");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  const short = [{ frames: 5, input: {} }];
  const refused = await page.evaluate((s) => window.__atl.runScript(s, { seed: 3 }).then(() => null, (err) => String(err.message)), short);
  expect(refused).toContain("?skaters=1");
  // A script with no seed plays as before.
  const state = await page.evaluate((s) => window.__atl.runScript(s).then((end) => end.state), short);
  expect(typeof state).toBe("string");
});
