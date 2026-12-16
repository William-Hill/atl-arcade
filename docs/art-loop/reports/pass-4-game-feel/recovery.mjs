// Replay the continuous #596 ride from pass 2 on the current checkout.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

const start = { position: [244.334995068193, 25.009935844132333, 6.405732938705925], yaw: 0.32681059976184845 };
const script = Array.from({ length: 390 }, (_, i) => {
  const t = i + 1;
  return { frames: 1, input: {
    push: t <= 74, grind: t >= 60 && t <= 109, steer: t >= 110 && t <= 153 ? -1 : 0,
    jump: [106, 188, 268].includes(t), style1: t >= 279 && t <= 310,
  } };
});
const browser = await chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
const out = process.argv[2];
const query = "?level=beltline-eastside&capture=1&quality=high&skater=marcus&npcseed=1&run=free&music=0&time=14&weather=clear&traffic=0&peds=0&skaters=0";
const results = {};
try {
  for (const [id, reducedMotion] of [["A", "no-preference"], ["B", "reduce"]]) {
    const page = await browser.newPage({ viewport: { width: 768, height: 432 }, reducedMotion });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("http://localhost:5224/" + query);
    await page.waitForFunction(() => window.__atl?.frames > 5 && window.__atl.skaterModel.loaded && window.__atl.level.props.loaded, null, { timeout: 120000 });
    await page.evaluate(({ start, script }) => {
      const a = window.__atl;
      a.capture.hold(60);
      a.runScript(script, start);
    }, { start, script });
    const trace = [];
    for (const tick of [100, 145, 223, 303, 390]) {
      const rows = await page.evaluate(async tick => {
        const a = window.__atl;
        const rows = [];
        while (a.skater.tick < tick) {
          await a.capture.step(1);
          const s = a.skater;
          if (s.justLanded || s.justSnapped || s.justExited || s.tick === tick || a.run.banked) {
            rows.push({ tick: s.tick, speed: s.speed, state: s.state, result: s.landing?.result, from: s.landing?.airFrom,
              cue: s.justLanded ? a.feel.info.sfx.lastCue : undefined, clip: a.skaterModel.clip, bank: a.run.banked });
          }
        }
        return rows;
      }, tick);
      trace.push(...rows);
      if (tick !== 390) await page.screenshot({ path: `${out}/${id}-${tick}.jpg`, quality: 88 });
    }
    results[id] = trace;
    console.log(id, trace.map(t => [t.tick, t.result, t.clip, t.cue?.kind]));
    assert.deepEqual(errors, []);
    await page.close();
  }
  writeFileSync(out + "/recovery.json", JSON.stringify({ query, ...results }, null, 2));
  assert.deepEqual(results.A, results.B);
  assert.deepEqual(results.A.filter(row => row.result).map(row => [row.tick, row.from, row.result, row.cue.kind, row.clip]), [
    [62, "edge", "clean", "clean", "land"],
    [139, "grind", "clean", "clean", "land"],
    [217, "jump", "clean", "clean", "land"],
    [297, "jump", "stumble", "hard", "land_stumble"],
  ]);
} finally {
  await browser.close();
}
