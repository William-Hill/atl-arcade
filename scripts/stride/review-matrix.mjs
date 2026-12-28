// #510. Run the production controller in Greybox. Trials are optional and
// exist only in the browser route. No generated frames go in the asset tree.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { GRABS, STANCES, MANUALS } from "../../src/sim/skate/tricks.js";
import { checkMotion } from "./review-motion.js";
import { TRICK } from "../../src/sim/skate/constants.js";

const [out, nia, marcus, ...extra] = process.argv.slice(2);
assert(out && !extra.length && Boolean(nia) === Boolean(marcus),
  "Usage: node scripts/stride/review-matrix.mjs NEW_DIRECTORY [NIA_TRANSFER MARCUS_TRANSFER]");
const port = Number(process.env.E2E_PORT || 5873);
const film = process.env.FILM === "1";
const phone = process.env.PHONE === "1";
assert(!(phone && nia), "Trial transfers are desktop only");
const hash = data => createHash("sha256").update(data).digest("hex");
const save = (name, data) => writeFileSync(join(out, name), JSON.stringify(data, null, 2) + "\n");
const segment = (frames, input = {}) => ({ frames, input });
const push = segment(60, { push: true });
const coast = segment(12);
const cases = [];
for (const [dir, { clip }] of Object.entries(STANCES)) {
  cases.push({ clip, z: -2, hold: 29, script: [
    push, segment(43, { grind: true, flick: { grind: dir } }), segment(1, { jump: true }), segment(76),
  ] });
}
for (const [dir, { clip }] of Object.entries(GRABS)) {
  cases.push({ clip, z: 3, hold: 9, script: [
    push, coast, segment(1, { jump: true }), segment(6),
    segment(14, { style1: true, flick: { style1: dir } }), segment(55),
  ] });
}
for (const { clip } of Object.values(MANUALS)) {
  const flick = { grind: clip === "manual" ? "n" : "u" };
  cases.push({ clip, z: 3, hold: 35, script: [
    push, coast, segment(144, { grind: true, flick, balance: TRICK.manualDrift / TRICK.manualCorrect }), segment(33),
  ] });
}

const quality = phone ? "phone" : "high";
const viewport = phone ? { width: 390, height: 844 } : { width: 960, height: 640 };
const query = "?level=greybox&run=free&look=pbr&intro=0&teach=0&governor=0&facts=offline&mute=1&capture=1&hitstop=0&seed=787&quality=" + quality;
const manifest = {
  tool: "scripts/stride/review-matrix.mjs with Playwright Chromium and Vite",
  date: new Date().toISOString(), credits: "Skate ATL player models and Greybox",
  prompt: "Replay the same controller inputs through entry, hold and recovery.",
  query, viewport, tickRate: 60, filmRate: film ? 30 : null, sources: {}, images: {},
};
const checks = {};
const server = await createServer({
  configFile: "e2e/vite-e2e.config.js", server: { host: "127.0.0.1", port, strictPort: true },
});
let browser;

async function replay(player, file) {
  const variant = file ? "trial" : "current";
  const dir = player === "nia" ? "nia/hero" : "marcus";
  const path = "/assets/skaters/" + (phone ? player + "/skater-1024.glb" : dir + "/skater-transfer.glb");
  const bytes = readFileSync(file || "." + path);
  const sha256 = hash(bytes);
  if (file) assert.notEqual(sha256, manifest.sources[player + "-current"].sha256, "Identical trial transfer");
  manifest.sources[player + "-" + variant] = { path, sha256, bytes: bytes.length };
  const page = await browser.newPage({ viewport, hasTouch: phone, isMobile: phone });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  if (file) {
    await page.route(url => url.pathname === path, route =>
      route.fulfill({ body: bytes, contentType: "model/gltf-binary" }));
  }
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === path, { timeout: 60000 }),
    page.goto(server.resolvedUrls.local[0] + query + "&skater=" + player),
  ]);
  assert(response.ok() && hash(await response.body()) === sha256, "Wrong player transfer");
  await page.waitForFunction(() => window.__atl?.ready && __atl.skaterModel.loaded, null, { timeout: 60000 });
  assert.deepEqual(await page.evaluate(() => [__atl.skaterModel.name, __atl.skaterModel.small]), [player, phone]);
  await page.evaluate(() => __atl.capture.hold(60));
  const traces = {};
  for (const test of cases) {
    const { clip, script, z, hold } = test;
    const key = player + "-" + clip;
    const start = { position: [-24, 0, z], yaw: 0 };
    const duration = script.reduce((n, e) => n + e.frames, 0);
    const movie = film && (key === "nia-manual" || key === "marcus-air_tuckknee");
    const stem = key + "-" + variant;
    await page.evaluate(({ script, start }) => { __atl.runScript(script, start); }, { script, start });
    const rows = [];
    let seen = 0;
    let sample = null;
    for (let tick = 1; tick <= duration; tick++) {
      const row = await page.evaluate(async () => {
        const a = window.__atl;
        await a.capture.step(1);
        const s = a.skater;
        const { score, pending, multiplier } = a.run.combo;
        return {
          tick: a.run.tick, position: s.position, speed: s.speed, yaw: s.yaw, state: s.state,
          trick: s.trick?.id ?? null, manualExit: s.manualEnd?.result ?? null, grindTime: s.grind?.time ?? null,
          clip: a.skaterModel.clip, score, pending, multiplier,
        };
      });
      assert.equal(row.tick, tick);
      rows.push(row);
      if (row.clip === clip && ++seen === hold) sample = tick;
      if (sample === tick || (movie && tick % 2 === 0)) {
        const image = await page.screenshot({ type: "jpeg", quality: 94 });
        const write = name => {
          writeFileSync(join(out, name), image);
          manifest.images[name] = { tick, sha256: hash(image) };
        };
        if (sample === tick) write(stem + ".jpg");
        if (movie && tick % 2 === 0) write(stem + "-" + tick / 2 + ".jpg");
      }
    }
    const result = checkMotion(player, test, rows, sample);
    traces[clip] = rows;
    if (!file) checks[key] = { start, script, duration, ...result };
    console.log(stem, result.ticks, "ticks", JSON.stringify(result.transitions));
  }
  assert.deepEqual(errors, []);
  await page.close();
  return traces;
}

try {
  mkdirSync(out);
  await server.listen();
  const renderer = process.env.METAL === "1" ? ["--enable-gpu", "--use-angle=metal"] : ["--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ args: [...renderer, "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
  for (const [player, file] of Object.entries({ nia, marcus })) {
    const current = await replay(player);
    if (file) assert.deepEqual(await replay(player, file), current);
    writeFileSync(join(out, player + "-traces.json"), JSON.stringify(current) + "\n");
  }
  assert.equal(Object.keys(checks).length, 24);
  save("checks.json", { quality, paired: Boolean(nia), checks });
  save("provenance.json", manifest);
} finally {
  await browser?.close();
  await server.close();
}
