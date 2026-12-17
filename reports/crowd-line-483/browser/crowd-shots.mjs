// Browser screenshots for #483: Nia rides the two crowd lines in the real game.
// Start the dev server (npx vite --port 5199 --strictPort), then:
//   node reports/crowd-line-483/browser/crowd-shots.mjs <out dir> [base URL]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const R = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, "");
const { chromium } = createRequire(`${R}/package.json`)("playwright");
const { createLevelEnv } = await import(`${R}/src/level/ground.js`);
const { withCanopy } = await import(`${R}/src/level/levels.js`);
const { followLineScript, projectOnLine } = await import(`${R}/src/playtest/trail-script.js`);
const { bodyFor, skateFor } = await import(`${R}/src/sim/skate/body.js`);
const { zone3Ways } = await import(`${R}/src/level/geo/zone3/park.js`);
const { crowdLines } = await import(`${R}/src/sim/npc/crowd.js`);
const { joinLines, slicePath } = await import(`${R}/src/sim/npc/line-check.js`);
const { yawFromHeading } = await import(`${R}/src/sim/skate/controller.js`);

const read = (p) => JSON.parse(readFileSync(`${R}/${p}`, "utf8"));
const LEVEL = withCanopy(read("levels/beltline-eastside/level.json"), read("levels/beltline-eastside/canopy.json"));
const env = createLevelEnv(LEVEL);
const NIA = skateFor(bodyFor("nia"));
const ways = zone3Ways(LEVEL);
const trail = crowdLines(LEVEL)[0].path;
const at = ([x, z]) => projectOnLine(trail.points, x, z).s;
const spawnS = at([LEVEL.spawn.position[0], LEVEL.spawn.position[2]]);
const willS = at(ways.willoughby.points[0]);
const conS = at(ways.westConnector.points.at(-1));
const lines = {
  willoughby: joinLines(slicePath(trail, spawnS - 80, willS), ways.willoughby.points),
  connector: joinLines(slicePath(trail, conS + 40, conS), ways.westConnector.points.slice().reverse()),
};
const OUT = process.argv[2];
const BASE = process.argv[3] ?? "http://localhost:5199";
mkdirSync(OUT, { recursive: true });
const QUERY = "level=beltline-eastside&mute=1&look=toon&quality=low&governor=0&run=free&time=14&weather=clear&peds=0&cars=0&skaters=1&wind=0";

// A ride fails when the game stops ticking for STALL ms (a page error can
// stop the frame loop, and then runScript never settles) or when it runs
// for more than RIDE_MAX ms.
const STALL = 60000;
const RIDE_MAX = 20 * 60000;
let failed = 0;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const summary = [];
for (const [name, pts] of Object.entries(lines)) {
  for (const [dir, line] of [["out", pts], ["back", pts.slice().reverse()]]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(`${BASE}/?${QUERY}`);
    await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
    await page.waitForFunction(() => window.__atl.skaters && window.__atl.skaters.loaded + window.__atl.skaters.failed === window.__atl.skaters.count, null, { timeout: 180000 });
    const [x0, z0] = line[0];
    const start = { position: [x0, env.sampleGround(x0, z0)?.height ?? 0, z0], yaw: yawFromHeading(line[3][0] - x0, line[3][1] - z0) };
    let len = 0; for (let i = 1; i < line.length; i += 1) len += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    const plan = followLineScript(line, start, env, { frames: Math.ceil((len / 7) * 60) + 240, k: NIA, cruise: 7, lookAhead: 5, meters: len - 1 });
    await page.evaluate(({ script, start }) => {
      const atl = window.__atl;
      const out = { near: [], closest: Infinity, t0: atl.ticks, bumps0: null, track: [] };
      let running = true;
      const sample = () => {
        if (!running) return;
        const [x, , z] = atl.skater.position;
        if (out.bumps0 === null) out.bumps0 = atl.npcs.bumps;
        for (const n of atl.npcs.list) {
          const d = Math.hypot(n.x - x, n.z - z);
          out.closest = Math.min(out.closest, d);
        }
        if ((atl.ticks - out.t0) % 30 === 0) out.track.push([Math.round(x), Math.round(z)]);
        requestAnimationFrame(sample);
      };
      window.__ride = { out, done: atl.runScript(script, start).then((end) => { running = false; return { ...out, bumps: atl.npcs.bumps - out.bumps0, ticks: atl.ticks - out.t0, end: end.position }; }) };
      requestAnimationFrame(sample);
    }, { script: plan.script, start });
    // A picture each time a crowd NPC is 4 to 10 m ahead of Nia, at most 3, 3 s apart.
    const shots = [];
    let lastTick = -1e9;
    const rideStart = Date.now();
    let seenTick = -1;
    let seenAt = Date.now();
    let timedOut = null;
    for (;;) {
      const state = await page.evaluate(() => {
        const atl = window.__atl;
        const s = atl.skater;
        const [x, , z] = s.position;
        const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw);
        const ahead = atl.npcs.list.filter((n) => { const dx = n.x - x, dz = n.z - z; const a = dx * fx + dz * fz; return a > 4 && a < 10 && Math.abs(-dx * fz + dz * fx) < 4; });
        return { tick: atl.ticks - window.__ride.out.t0, ahead: ahead.map((n) => n.type), speed: s.speed };
      });
      const finished = await page.evaluate(() => Promise.race([window.__ride.done.then(() => true), new Promise((r) => setTimeout(() => r(false), 50))]));
      if (finished) break;
      if (state.tick !== seenTick) {
        seenTick = state.tick;
        seenAt = Date.now();
      }
      if (Date.now() - seenAt > STALL) timedOut = `the game stopped ticking at tick ${state.tick}`;
      else if (Date.now() - rideStart > RIDE_MAX) timedOut = `the ride ran for more than ${RIDE_MAX / 60000} min`;
      if (timedOut) break;
      if (state.ahead.length && state.tick - lastTick > 180 && shots.length < 3) {
        const file = `${name}-${dir}-${shots.length + 1}.jpg`;
        await page.screenshot({ path: `${OUT}/${file}`, type: "jpeg", quality: 85 });
        shots.push({ file, t: Math.round((state.tick / 60) * 100) / 100, ahead: state.ahead });
        lastTick = state.tick;
      }
    }
    if (timedOut) {
      failed += 1;
      summary.push({ line: name, dir, length: Math.round(len * 10) / 10, failed: timedOut, shots, errors });
      console.log(JSON.stringify(summary.at(-1)));
      await page.close();
      continue;
    }
    const ride = await page.evaluate(() => window.__ride.done);
    summary.push({ line: name, dir, length: Math.round(len * 10) / 10, ticks: ride.ticks, bumps: ride.bumps, closestCenter: Math.round(ride.closest * 100) / 100, end: ride.end.map((v) => Math.round(v * 10) / 10), lineEnd: line.at(-1), shots, errors });
    console.log(JSON.stringify(summary.at(-1)));
    await page.close();
  }
}
writeFileSync(`${OUT}/browser.json`, `${JSON.stringify(summary, null, 1)}\n`);
await browser.close();
if (failed) {
  console.error(`${failed} ride(s) failed: see ${OUT}/browser.json`);
  process.exit(1);
}
