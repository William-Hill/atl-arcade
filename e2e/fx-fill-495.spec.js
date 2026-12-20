import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { FILL_BUDGET } from "../src/render/effects/fx-fill.js";

// Issue #495: the transparent pixel work of the skate effects and the
// outline cost on the phone tier.
//
// The page plays the busy sequence (src/render/effects/busy-sequence.js)
// with the `__atl.effects.replay` hook: one frame for each tick, with the
// camera at its follow offset. The tests:
// - the fill of each frame from the GPU (each fragment of each effect quad
//   adds 1 to a pixel of an offscreen target) and from the estimate of
//   fx-fill.js, with the quad trim and without it. The 2 numbers must agree,
//   so the Node report (scripts/fx-fill.mjs) is the pixel work of the game;
// - matched pictures of 2 ticks of the sequence: with the trim, without
//   it (the same picture), with the candidate cap of the landing dust, and
//   with prefers-reduced-motion (no effect);
// - the frame times with the effects held, with the trim, without it and
//   with reduced motion;
// - the outline of the skater: the hull meshes, their triangles and draw
//   calls, the pixels of the ink line and of the skater.
//
// Headless Chromium draws on the CPU here (SwiftShader). The counts of
// pixels, quads and draw calls do not depend on the GPU. Each frame time is
// that of the software renderer: it does not show the cost on a phone.
// The walkers, the NPC skaters, the cars and the wind are off, the skater
// pose is held, and capture mode hides the DOM game UI, so the pictures
// match.

const BASE = "/?level=beltline-eastside&mute=1&time=14&weather=clear&governor=0&run=free&peds=0&skaters=0&traffic=0&minimap=0&npcs=0&wind=0&capture=1&quality=phone&look=toon";
// A phone in landscape. The phone tier caps the pixel ratio at 1.5.
test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });

const TICKS = 240;
// The ticks of the pictures: a wall slide with a landmark claim, and the
// frames after a hard landing.
const SHOTS = [75, 108];
const DIR = "reports/fx/495";

async function ready(page) {
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 300000 });
  await page.waitForFunction(() => window.__atl.skaterModel.loaded || window.__atl.skaterModel.error, null, { timeout: 300000 });
  expect(await page.evaluate(() => window.__atl.skaterModel.error ?? null)).toBe(null);
  // The clips stop, so the skater is the same in each picture.
  await page.evaluate(() => window.__atl.skaterModel.freezePose(true));
  const f = await page.evaluate(() => window.__atl.frames);
  await page.waitForFunction((f0) => window.__atl.frames >= f0 + 3, f, { timeout: 300000 });
}

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

function report(name, data) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(`${DIR}/${name}.json`, `${JSON.stringify(data)}\n`);
}

// Draw `n` frames with the capture clock (1/240 s each), so the world is
// the same in 2 pictures.
async function still(page, n = 2) {
  await page.evaluate(async (k) => {
    if (!window.__atl.capture.held) window.__atl.capture.hold(240);
    await window.__atl.capture.step(k);
  }, n);
}

// A picture of the page. With no name, the picture is not kept as a file.
async function shot(page, name = null) {
  await still(page);
  return page.screenshot({ ...(name ? { path: `e2e/__screenshots__/fx-495-${name}.png` } : {}), timeout: 300000 });
}

// The pixels that differ between 2 pictures (a channel step over `limit`),
// as { pixels, part, box }.
async function diff(page, a, b, limit = 16) {
  return page.evaluate(
    async ([pa, pb, lim]) => {
      const load = async (b64) => {
        const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const g = c.getContext("2d");
        g.drawImage(bmp, 0, 0);
        return g.getImageData(0, 0, bmp.width, bmp.height);
      };
      const x = await load(pa);
      const y = await load(pb);
      let pixels = 0;
      for (let i = 0; i < x.data.length; i += 4) {
        if (Math.abs(x.data[i] - y.data[i]) > lim || Math.abs(x.data[i + 1] - y.data[i + 1]) > lim || Math.abs(x.data[i + 2] - y.data[i + 2]) > lim) pixels += 1;
      }
      return { pixels, part: pixels / (x.width * x.height), width: x.width, height: x.height };
    },
    [a.toString("base64"), b.toString("base64"), limit],
  );
}

// The frame times (ms) of `n` rendered frames in real time.
async function frameTimes(page, n = 40) {
  const times = await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        const out = [];
        let last = 0;
        const tick = (now) => {
          if (last) out.push(now - last);
          last = now;
          if (out.length >= count) resolve(out);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    n,
  );
  const sorted = [...times].sort((a, b) => a - b);
  const r = (v) => Number(v.toFixed(1));
  return { frames: n, median: r(sorted[Math.floor(n / 2)]), p95: r(sorted[Math.floor(n * 0.95)]), max: r(sorted[n - 1]), slow: times.filter((t) => t >= 50).length };
}

// The sums of the rows of one replay.
function sums(rows) {
  const n = rows.length;
  const peak = rows.reduce((a, r) => (r.gpu.fill > a.gpu.fill ? r : a), rows[0]);
  const r5 = (v) => Number(v.toFixed(5));
  return {
    ticks: n,
    meanFill: r5(rows.reduce((a, r) => a + r.gpu.fill, 0) / n),
    meanEstimate: r5(rows.reduce((a, r) => a + r.fill, 0) / n),
    peak: { tick: peak.tick, fill: r5(peak.gpu.fill), estimate: r5(peak.fill), covered: peak.gpu.covered, maxLayers: peak.gpu.maxLayers, instances: peak.gpu.instances },
    fragments: rows.reduce((a, r) => a + r.gpu.fragments, 0),
    maxLayers: Math.max(...rows.map((r) => r.gpu.maxLayers)),
    maxInstances: Math.max(...rows.map((r) => r.gpu.instances)),
    // The frames, short: tick, GPU fill, estimate, layers.
    frames: rows.map((r) => [r.tick, r5(r.gpu.fill), r5(r.fill), r.gpu.maxLayers]),
  };
}

test("the busy sequence on the phone tier: the fill of each frame, the quad trim, and matched pictures", async ({ page }) => {
  test.setTimeout(2400000);
  const errors = collectErrors(page);
  await page.goto(BASE);
  await ready(page);
  const render = await page.evaluate(() => ({ ...window.__atl.render, gpu: window.__atl.gpu, buffer: (() => {
    const o = window.__atl.effects.overdraw();
    return o ? [o.width, o.height] : null;
  })() }));
  expect(render.quality).toBe("phone");
  expect(render.pixelRatio).toBe(1.5);

  const replay = (opts) => page.evaluate((o) => window.__atl.effects.replay(o), opts);
  const set = (trim, cap = null) =>
    page.evaluate(
      ([t, c]) => {
        window.__atl.effects.trim(t);
        window.__atl.effects.cap(c);
      },
      [trim, cap],
    );

  // The fill of each frame, from the GPU and from the estimate.
  await set(true);
  const trimRows = await replay({ to: TICKS, measure: "gpu" });
  await set(false);
  const fullRows = await replay({ to: TICKS, measure: "gpu" });
  await set(true, ["dust"]);
  const capRows = await replay({ to: TICKS, measure: "gpu" });
  await set(true);
  const out = { date: new Date().toISOString().slice(0, 10), note: "Headless Chromium with SwiftShader: no GPU. The pixel and quad counts do not depend on the GPU; the frame times do, and are those of the software renderer.", viewport: "844x390, device pixel ratio 2, phone tier pixel ratio 1.5", render, trim: sums(trimRows), full: sums(fullRows), dustCap: sums(capRows) };
  report("browser", out);

  expect(trimRows).toHaveLength(TICKS);
  // The estimate is the GPU count: each frame within 0.4 points of the
  // screen and 6 %. (The rasterizer rounds the edges of small quads.)
  for (const rows of [trimRows, fullRows]) {
    for (const r of rows) expect(Math.abs(r.fill - r.gpu.fill), `tick ${r.tick}: estimate ${r.fill}, GPU ${r.gpu.fill}`).toBeLessThan(0.004 + 0.06 * r.gpu.fill);
  }
  expect(Math.abs(out.trim.meanEstimate - out.trim.meanFill)).toBeLessThan(0.003);
  // The trim: the same quads, a fifth less pixel work or more.
  expect(out.trim.maxInstances).toBe(out.full.maxInstances);
  expect(out.trim.fragments).toBeLessThan(out.full.fragments * 0.8);
  expect(out.trim.maxLayers).toBeLessThanOrEqual(out.full.maxLayers);
  expect(out.dustCap.fragments).toBeLessThan(out.trim.fragments);
  // The budget. The camera of the page is not the camera of the Node
  // report (another aspect), so the limit here is the peak only.
  expect(out.trim.peak.fill).toBeLessThan(FILL_BUDGET.phone.peak * 1.5);

  // Matched pictures of 2 ticks.
  out.pictures = {};
  for (const tick of SHOTS) {
    await set(true);
    await replay({ to: tick });
    const info = await page.evaluate(() => window.__atl.effects.info);
    const withTrim = await shot(page, `t${tick}-phone`);
    await set(false);
    await replay({ to: tick });
    const noTrim = await shot(page, `t${tick}-phone-notrim`);
    await set(true, ["dust"]);
    await replay({ to: tick });
    // Only tick 108 has landing dust: keep the picture of the cap there.
    const capped = await shot(page, tick === 108 ? `t${tick}-phone-dustcap` : null);
    // The same replay 2 times: the noise of 2 pictures of the same state.
    await set(true);
    await replay({ to: tick });
    const again = await shot(page);
    out.pictures[tick] = { instances: info.bursts, lines: info.lines, live: info.burstPool.live, skate: info.skate, noise: await diff(page, withTrim, again), trimDiff: await diff(page, withTrim, noTrim), capDiff: await diff(page, withTrim, capped) };
    expect(info.bursts, `tick ${tick}`).toBeGreaterThan(10);
    expect(info.visible.bursts).toBe(true);
  }
  report("browser", out);
  for (const tick of SHOTS) {
    const p = out.pictures[tick];
    // The trim does not change the picture: no more pixels differ than
    // between 2 pictures of the same state, plus 0.02 % of the picture.
    expect(p.trimDiff.part, `tick ${tick}`).toBeLessThanOrEqual(p.noise.part + 0.0002);
  }
  // The dust cap changes the picture of the landing, and only a small part.
  expect(out.pictures[108].capDiff.part).toBeGreaterThan(out.pictures[108].noise.part);
  expect(out.pictures[108].capDiff.part).toBeLessThan(0.1);

  // The frame times with the effects of tick 108 held: the trim, no trim,
  // and reduced motion. Real time, so the capture clock goes off.
  out.frames = {};
  await page.evaluate(() => window.__atl.capture.release());
  await replay({ to: 108 });
  out.frames.trim = await frameTimes(page);
  await set(false);
  await replay({ to: 108 });
  out.frames.full = await frameTimes(page);
  await set(true);

  // prefers-reduced-motion: the same replay draws nothing.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => window.__atl.effects.info.reducedMotion === true, null, { timeout: 60000 });
  const reducedRows = await replay({ to: TICKS, measure: "gpu" });
  out.reduced = { maxFill: Math.max(...reducedRows.map((r) => r.gpu.fill)), maxEstimate: Math.max(...reducedRows.map((r) => r.fill)), maxInstances: Math.max(...reducedRows.map((r) => r.gpu.instances)) };
  for (const tick of SHOTS) {
    await replay({ to: tick });
    await shot(page, `t${tick}-phone-reduced`);
  }
  await page.evaluate(() => window.__atl.capture.release());
  out.frames.reduced = await frameTimes(page);
  const reducedInfo = await page.evaluate(() => window.__atl.effects.info);
  report("browser", out);

  expect(out.reduced).toEqual({ maxFill: 0, maxEstimate: 0, maxInstances: 0 });
  expect(reducedInfo.enabled).toBe(false);
  expect(reducedInfo.visible).toEqual({ screen: false, bursts: false });
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});

test("the outline of the skater on the phone tier: hull meshes, draw calls and pixels", async ({ page }) => {
  test.setTimeout(1200000);
  const errors = collectErrors(page);
  await page.goto(BASE);
  await ready(page);

  // The hull meshes of the scene, and the root that holds the skater model.
  const hulls = await page.evaluate(() => {
    const list = [];
    window.__atl.scene.traverse((o) => {
      if (o.userData?.outlineOf) list.push(o);
    });
    window.__fx495 = { hulls: list };
    return list.map((h) => {
      const g = h.geometry;
      const triangles = (g.index ? g.index.count : g.attributes.position.count) / 3;
      let shown = true;
      for (let o = h; o; o = o.parent) if (!o.visible) shown = false;
      return { name: h.name, triangles, shown, parts: Array.isArray(h.userData.outlineOf) ? h.userData.outlineOf.length : 1, transparent: Boolean(h.material.transparent), side: h.material.side, depthWrite: h.material.depthWrite };
    });
  });
  const post = await page.evaluate(() => {
    const p = window.__atl.post;
    return p ? { kind: p.kind, ink: Boolean(p.ink), strength: p.ink?.uniforms?.strength?.value ?? null } : null;
  });

  const calls = async () => {
    await still(page, 2);
    return page.evaluate(() => window.__atl.rendererInfo);
  };
  const show = (hull, skater) =>
    page.evaluate(
      ([h, s]) => {
        for (const m of window.__fx495.hulls) {
          m.visible = h;
          for (const part of [m.userData.outlineOf].flat()) part.visible = s;
        }
      },
      [hull, skater],
    );

  const withHull = await shot(page, "outline-phone");
  const infoOn = await calls();
  const again = await shot(page);
  await show(false, true);
  const noHull = await shot(page, "outline-phone-nohull");
  const infoOff = await calls();
  await show(false, false);
  const noSkater = await shot(page, "outline-phone-noskater");
  await show(true, true);

  const out = {
    date: new Date().toISOString().slice(0, 10),
    note: "Headless Chromium with SwiftShader: no GPU. The pixel counts are of the picture (844x390 at device pixel ratio 2). The frame times are those of the software renderer.",
    post,
    hulls,
    drawCalls: { hull: infoOn.calls, noHull: infoOff.calls },
    triangles: { hull: infoOn.triangles, noHull: infoOff.triangles },
    // The pixels that change: the ink line of the hull, and the skater.
    noise: await diff(page, withHull, again),
    inkLine: await diff(page, withHull, noHull),
    skater: await diff(page, withHull, noSkater),
  };
  report("outline", out);

  // The frame times with the hull and without it.
  await page.evaluate(() => window.__atl.capture.release());
  out.frames = { hull: await frameTimes(page) };
  await show(false, true);
  out.frames.noHull = await frameTimes(page);
  await show(true, true);
  report("outline", out);

  // The hull is an opaque mesh: it is not transparent pixel work.
  expect(hulls.length).toBeGreaterThan(0);
  for (const h of hulls) expect(h.transparent, h.name).toBe(false);
  const shown = hulls.filter((h) => h.shown);
  expect(shown.length).toBeGreaterThan(0);
  // One draw call for each hull that shows, and its triangles.
  expect(out.drawCalls.hull - out.drawCalls.noHull).toBe(shown.length);
  // The ink line is a small part of the picture, inside the skater's part.
  expect(out.inkLine.part).toBeGreaterThan(0);
  expect(out.inkLine.part).toBeLessThan(0.02);
  expect(out.skater.part).toBeGreaterThan(out.inkLine.part);
  expect(out.skater.part).toBeLessThan(0.1);
  // The phone tier has the lite chain: one pass over the full screen.
  expect(post.kind).toBe("lite");
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});
