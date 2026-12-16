import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { cameraRide, CASE_NAMES } from "./ponce-camera-rides.js";

// Replay the same #474 inputs on both bodies. Capture every simulation tick,
// including gaps shorter than one render on software WebGL.
test.use({ launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist"] } });
const out = process.env.PASS4_OUT;
const round = (v) => +v.toFixed(4);
const shots = { turnBack: [170, 205], carve: [125, 144], approach: [115], reverse: [115] };

async function replay(page, ride, label) {
  await page.evaluate(({ script, start }) => {
    const a = window.__atl;
    a.recorder.start(1);
    a.runScript(script, start);
    window.samples = [];
  }, ride);
  let at = 0;
  const stops = out ? shots[ride.name] ?? [] : [];
  for (const tick of [...stops, ride.ticks]) {
    await page.evaluate(async (count) => {
      const a = window.__atl;
      for (let i = 0; i < count; i++) {
        await a.capture.step(1);
        const s = a.skater;
        window.samples.push({ tick: s.tick, state: s.state, ...a.cameraFeature });
      }
    }, tick - at);
    if (tick < ride.ticks) await page.screenshot({ path: `${out}/${label}-${ride.name}-${tick}.jpg`, quality: 86 });
    at = tick;
  }
  return page.evaluate((object) => {
    const a = window.__atl;
    const camera = a.recorder.stop();
    const past = camera.filter(({ wallHit, canopyHit, camera: [x, y, z], skater: [u, v, w] }) =>
      Math.hypot(x - u, y - v - 1, z - w) > Math.min(wallHit ?? Infinity, canopyHit ?? Infinity) + 0.15);
    const off = camera.filter(c => Math.abs(c.x) > 1 || Math.abs(c.y) > 1 || c.z > 1);
    const samples = window.samples.filter(f => f.object === object && f.state === "rolling" && f.distance >= 2.5 && Math.abs(f.bearing) < 0.6);
    const s = a.skater;
    return {
      ticks: s.tick, frames: camera.length, past: past.length, off: off.length,
      blocked: camera.filter(c => c.wallHit != null || c.canopyHit != null).length,
      end: { position: s.position, stats: s.stats, score: a.run.combo.score,
        events: a.events.filter(e => !e.type.startsWith("landmark")).map(e => [e.type, e.tick]) },
      maxLead: Math.max(...window.samples.map(f => Math.abs(f.lead))),
      samples,
    };
  }, ride.object);
}

async function benchmark(page, ride) {
  return page.evaluate(async ({ script, start, ticks }) => {
    const a = window.__atl;
    a.runScript(script, start);
    await a.capture.step(ticks);
    a.runScript(script, start);
    const times = [];
    await new Promise(resolve => {
      function measure(t) {
        if (!times.length) a.capture.step(ticks);
        times.push(t);
        if (times.length > ticks) resolve();
        else requestAnimationFrame(measure);
      }
      requestAnimationFrame(measure);
    });
    const ms = times.slice(1).map((t, i) => +(t - times[i]).toFixed(2));
    const sorted = ms.slice().sort((a, b) => a - b);
    const p = q => sorted[Math.ceil(ms.length * q) - 1];
    return { fps: +(1000 * ticks / (times.at(-1) - times[0])).toFixed(2),
      p95: p(.95), p99: p(.99), worst: p(1), over25: ms.filter(t => t > 25).length,
      ticks: a.skater.tick, end: a.skater.position, ms };
  }, ride);
}

for (const quality of ["phone", "high"]) {
  const phone = quality === "phone";
  test.describe(quality, () => {
    test.use({ viewport: phone ? { width: 393, height: 852 } : { width: 1280, height: 720 }, isMobile: phone, hasTouch: phone });
    for (const skater of ["nia", "marcus"]) {
      test(`Ponce camera follows ${skater} through turns and respects reduced motion`, async ({ page }) => {
        test.setTimeout(600000);
        const errors = [];
        page.on("pageerror", e => errors.push(e.message));
        const query = `?level=beltline-eastside&quality=${quality}&skater=${skater}&capture=1&run=free&weather=clear&time=14&npcseed=1`;
        await page.goto("/" + query);
        await page.waitForFunction(() => window.__atl?.frames >= 5, null, { timeout: 120000 });
        const ready = await page.evaluate(() => performance.now());
        await page.waitForFunction(() => {
          const a = window.__atl;
          return a.skaterModel.loaded && a.level.props.loaded && a.level.skateObjects.view.loaded;
        }, null, { timeout: 120000 });
        const meta = await page.evaluate(() => {
          const a = window.__atl;
          a.capture.hold(60);
          return { loaded: performance.now(), gpu: a.gpu, name: a.skaterModel.name, small: a.skaterModel.small };
        });
        expect(meta.name).toBe(skater);
        const rides = (out ? CASE_NAMES : ["turnBack", "carve", "approach"]).map(cameraRide);
        const data = { query, ready, ...meta, normal: {}, reduced: {} };
        if (out) {
          mkdirSync(out, { recursive: true });
          data.timing = await benchmark(page, cameraRide("turnBack"));
          console.log(meta.gpu, data.timing.fps);
        }
        for (const mode of ["normal", "reduced"]) {
          await page.emulateMedia({ reducedMotion: mode === "normal" ? "no-preference" : "reduce" });
          for (const ride of rides) {
            const { samples, ...r } = await replay(page, ride, `${quality}-${skater}-${mode}`);
            const gaps = samples.filter(f => f.clear < 0.5).map(f => f.tick);
            data[mode][ride.name] = { ...r, maxLead: round(r.maxLead), window: samples.length,
              gaps, outside: samples.filter(f => f.inFrame < 0.5).map(f => f.tick),
              lead: samples.map(f => [f.tick, round(f.lead)]) };
            if (out) console.log(mode, ride.name, gaps.length, "/", samples.length, r.past, r.off, r.end.stats.falls);
            expect(r.frames).toBe(ride.ticks);
            expect(r.ticks).toBe(ride.ticks);
            expect(samples.length).toBeGreaterThan(10);
            expect([r.past, r.off, r.end.stats.falls]).toEqual([0, 0, 0]);
            if (mode === "normal") {
              // #474 counted a frame as clear when at least half the rail showed.
              if (ride.name === "approach") {
                expect(r.end.stats.snaps).toBe(1);
                expect(gaps.length / samples.length).toBeLessThan(0.1);
              }
              if (ride.name === "turnBack") {
                expect(gaps.length / samples.length).toBeLessThan(phone ? 0.25 : 0.05);
                expect(gaps.filter(t => t >= ride.shot - 30 && t <= ride.shot)).toEqual([]);
              }
              if (ride.name === "carve") {
                expect(gaps.length).toBeLessThanOrEqual(skater === "nia" ? 6 : 17);
              }
            } else {
              expect(r.maxLead).toBe(0);
              expect(r.end).toEqual(data.normal[ride.name].end);
            }
          }
        }
        if (out) writeFileSync(`${out}/${quality}-${skater}.json`, JSON.stringify(data));
        expect(errors).toEqual([]);
      });
    }
  });
}
