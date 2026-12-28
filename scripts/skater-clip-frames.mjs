// Renders skater clips frame by frame on a stepped clock (30 fps), for
// before and after videos and for the blind clip scorecard (#451). Each
// frame is a PNG; ffmpeg makes the video (see docs/characters/physics-pass/README.md).
//
// Start the dev server first (npm run dev -- --port 5180), then:
//   node scripts/skater-clip-frames.mjs --out <dir> [--skaters nia,marcus]
//     [--clips push,coast,carve_left,carve_right | @scorecard]
//     [--views three-quarter,left,game] [--fps 30]
//     [--glb nia=<file>] [--strip 10] [--close 4] [--metal]
// It writes <dir>/<skater>/<view>/<clip>-<frame>.png and <dir>/frames.json.
//
// Views: a view of skater.html (three-quarter, left, back, ...), or "game":
// the play camera in the game (index.html, greybox level). The game view
// stops the render and draws each frame with __atl.skaterModel.filmClip.
// --clips @scorecard: every trick, grind, manual and dance clip in the GLB
// (air_*, grind_*, manual*, dance_*).
// --glb nia=<file>: serves <file> in place of the skater GLB (an old clip
// version from git history). The GLB in assets/ does not change.
// --strip N: also writes <dir>/strips/<skater>-<clip>.png, one row for each
// view: coast, N frames of the clip from t = 0 to the end, coast.
// --strip-only: capture just the strip samples and any requested close-ups.
// --close N: also writes <dir>/close/<skater>-<clip>.png, N full-size
// frames of the first skater.html view, cropped to the skater (2 columns).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = arg("out", "frames");
const base = arg("base", "http://localhost:5180");
const skaters = arg("skaters", "nia,marcus").split(",");
const clipArg = arg("clips", "push,coast,carve_left,carve_right");
const views = arg("views", "three-quarter,left").split(",");
const W = Number(arg("width", 480));
const H = Number(arg("height", 480));
const FPS = Number(arg("fps", 30));
const GW = Number(arg("game-width", 1280));
const GH = Number(arg("game-height", 720));
const level = arg("level", "greybox");
const stripCells = Number(arg("strip", 0));
const stripOnly = process.argv.includes("--strip-only");
const closeCells = Number(arg("close", 0));
const CLOSE = Number(arg("close-size", 1000));
// A bad number stops the run before the browser starts (#454 review).
const need = (name, v, ok) => {
  if (!ok(v)) throw new Error(`--${name}: bad value ${v}`);
};
need("fps", FPS, (v) => Number.isFinite(v) && v > 0);
need("strip", stripCells, (v) => Number.isInteger(v) && v >= 0);
if (stripOnly && !stripCells) throw Error("--strip-only needs --strip N");
need("close", closeCells, (v) => Number.isInteger(v) && v >= 0);
const glbs = Object.fromEntries(
  (arg("glb", "") || "")
    .split(",")
    .filter(Boolean)
    .map((kv) => kv.split(/=(.*)/s)),
);
for (const [name, file] of Object.entries(glbs)) {
  if (!skaters.includes(name) || !file) throw Error("Expected --glb skater=path for a selected player");
}
const SCORECARD = /^(air_|grind_|manual|dance_)/;
const stripFrame = (i, n) => stripCells === 1 ? 0 : Math.round((i * (n - 1)) / (stripCells - 1));
const pad = (f) => String(f).padStart(4, "0");

const gpu = process.argv.includes("--metal") ? ["--enable-gpu", "--use-angle=metal"] : ["--enable-unsafe-swiftshader"];
const browser = await chromium.launch({ args: [...gpu, "--disable-dev-shm-usage"] });
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const index = {};
let errors = 0;

async function open(skater, viewport, url) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.on("console", (m) => m.type() === "error" && (errors += 1, console.error(m.text())));
  page.on("pageerror", (e) => (errors += 1, console.error(String(e))));
  // Use the exact desktop resource on both cameras. A silent fallback
  // to the compact model would invalidate the trial and its blind score.
  const { request, glb, sha256 } = index[skater];
  let replaced = false;
  if (glbs[skater]) {
    await page.route(url => url.pathname === request, route => {
      replaced = true;
      return route.fulfill({ path: glb, contentType: "model/gltf-binary" });
    });
  }
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === request, { timeout: 60000 }),
    page.goto(url),
  ]);
  if ((glbs[skater] && !replaced) || !response.ok() || digest(await response.body()) !== sha256) {
    throw Error("Unexpected player transfer in " + url);
  }
  return page;
}

async function viewerPage(skater, viewport = { width: W, height: H }) {
  const page = await open(skater, viewport, `${base}/skater.html?skater=${skater}`);
  await page.waitForFunction(() => window.__skater && (window.__skater.ready || window.__skater.error), null, { timeout: 60000 });
  const err = await page.evaluate(() => window.__skater.error);
  if (err) throw new Error(`${skater}: ${err}`);
  return page;
}

async function gamePage(skater) {
  const page = await open(skater, { width: GW, height: GH }, `${base}/?level=${level}&capture=1&quality=high&npcs=0&seed=787&facts=offline&hitstop=0&skater=${skater}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.skaterModel?.loaded && window.__atl.frames > 60, null, { timeout: 120000 });
  await page.evaluate(() => window.__atl.capture.hold(60));
  return page;
}

// The game view puts the skater where a player sees each clip: a grind clip
// on the straight greybox rail, an air clip at the top of a jump, the rest
// at the spawn. The real sim runs there (runScript), then the render stops.
const kindOf = (clip) => (clip.startsWith("grind_") ? "grind" : clip.startsWith("air_") ? "air" : "ground");
async function setup(page, kind) {
  if (page.setup?.kind === kind) return page.setup;
  const plan = {
    ground: { script: [{ frames: 90 }], start: { position: [-24, 0, 0], yaw: 0 } },
    grind: { script: [{ frames: 60, input: { push: true } }, { frames: 600, input: { grind: true } }], start: { position: [-24, 0, -2], yaw: 0 } },
    air: { script: [{ frames: 30, input: { push: true } }, { frames: 1, input: { jump: true } }, { frames: 200 }], start: { position: [-24, 0, 3], yaw: 0 } },
  }[kind];
  // A controller snap starts the visible transfer onto the rail. Wait
  // through its approach before stopping the mixer for the pose strip.
  page.setup = await page.evaluate(async ({ kind, script, start }) => {
    const game = window.__atl;
    game.renderPaused = false;
    game.runScript(script, start);
    const duration = script.reduce((n, entry) => n + entry.frames, 0);
    for (let tick = 1; tick <= duration; tick++) {
      await game.capture.step(1);
      const s = game.skater;
      const ready = kind === "grind" ? s.state === "grind" && s.grind.time >= 0.35 && s.position[0] > -14
        : kind === "air" ? s.state === "air" && s.velocity[1] <= 0 : tick >= 60;
      if (ready) {
        game.renderPaused = true;
        return { kind, tick: game.run.tick, state: s.state, position: s.position, grindTime: s.grind?.time ?? null };
      }
    }
    throw Error("Unable to stage " + kind + " in the supplied level");
  }, { kind, ...plan });
  return page.setup;
}

// Films one clip in one view: a PNG for each frame at FPS, and coast t = 0.
async function film(page, skater, view, clip, dir, firstOnly = false) {
  const pose = view === "game" ? await setup(page, kindOf(clip)) : undefined;
  const draw = view === "game" ? ([c, , t]) => window.__atl.skaterModel.filmClip(c, t) : ([c, v, t]) => window.__skater.sheet(c, 1, v, [t]);
  const info = await page.evaluate(draw, [clip, view, 0]);
  // As before #451: frames 0 to n - 1, so a loop clip does not show its
  // first pose two times in a video.
  const n = firstOnly ? 1 : Math.max(2, Math.round(info.duration * FPS));
  const times = [];
  const selected = stripOnly ? new Set(Array.from({ length: stripCells }, (_, i) => stripFrame(i, n))) : null;
  for (let f = 0; f < n; f += 1) {
    const t = f / FPS;
    times.push(t);
    if (selected && !selected.has(f)) continue;
    await page.evaluate(draw, [clip, view, t]);
    await page.screenshot({ path: join(dir, `${clip}-${pad(f)}.png`) });
  }
  return { duration: info.duration, frames: n, times, pose, savedFrames: selected ? [...selected] : undefined };
}

for (const skater of skaters) {
  const folder = skater === "nia" ? "nia/hero" : skater;
  const request = `/assets/skaters/${folder}/skater-transfer.glb`;
  const glb = glbs[skater] ?? request.slice(1);
  index[skater] = { request, glb, sha256: digest(readFileSync(glb)), views: {} };
  const viewer = await viewerPage(skater);
  const all = await viewer.evaluate(() => window.__skater.clips);
  const clips = clipArg === "@scorecard" ? all.filter((c) => SCORECARD.test(c)) : clipArg.split(",");
  index[skater].clips = clips;
  for (const view of views) {
    const page = view === "game" ? await gamePage(skater) : viewer;
    const dir = join(out, skater, view);
    mkdirSync(dir, { recursive: true });
    index[skater].views[view] = {};
    // The strips start and end with coast t = 0: one frame is enough.
    const coastOnly = stripCells && !clips.includes("coast");
    for (const clip of [...clips, ...(coastOnly ? ["coast"] : [])]) {
      index[skater].views[view][clip] = await film(page, skater, view, clip, dir, coastOnly && clip === "coast");
      if (view === "game") index[skater].views[view][clip].skaterOnScreen = await page.evaluate(() => window.__atl.projectSkater());
      console.log(skater, view, clip, index[skater].views[view][clip].frames, "frames");
    }
    if (page !== viewer) await page.close();
  }
  await viewer.close();
  if (closeCells) {
    // The close-up: full-size frames of the first skater.html view.
    const view = views.find((v) => v !== "game");
    const big = await viewerPage(skater, { width: CLOSE, height: CLOSE });
    const dir = join(out, skater, `${view}-close`);
    mkdirSync(dir, { recursive: true });
    index[skater].close = {};
    for (const clip of clips) {
      const { duration } = await big.evaluate(([c, v]) => window.__skater.sheet(c, 1, v, [0]), [clip, view]);
      const times = [];
      for (let i = 0; i < closeCells; i += 1) {
        const t = (duration * (i + 0.5)) / closeCells;
        times.push(t);
        await big.evaluate(([c, v, tt]) => window.__skater.sheet(c, 1, v, [tt]), [clip, view, t]);
        await big.screenshot({ path: join(dir, `${clip}-${i}.png`) });
      }
      index[skater].close[clip] = times;
    }
    await big.close();
  }
}

// Draws images on a canvas in a blank page and saves it: the contact
// strips and the close-ups. No image library: the browser draws them.
async function compose(path, cells, { cols, cw, ch, labelRows = [] }) {
  const rows = Math.ceil(cells.length / cols);
  const lw = labelRows.length ? 90 : 0;
  const page = await browser.newPage({ viewport: { width: lw + cols * cw, height: rows * ch }, deviceScaleFactor: 1 });
  const data = cells.map((c) => ({ ...c, src: c.file ? `data:image/png;base64,${readFileSync(c.file).toString("base64")}` : null }));
  await page.setContent(`<body style="margin:0;background:#111"><canvas id="c"></canvas></body>`);
  await page.evaluate(
    async ({ data, cols, cw, ch, lw, labelRows }) => {
      const canvas = document.getElementById("c");
      canvas.width = lw + cols * cw;
      canvas.height = Math.ceil(data.length / cols) * ch;
      const g = canvas.getContext("2d");
      g.fillStyle = "#111";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.font = "bold 15px sans-serif";
      for (let r = 0; r < labelRows.length; r += 1) {
        g.fillStyle = "#fff";
        g.fillText(labelRows[r], 6, r * ch + ch / 2);
      }
      for (let i = 0; i < data.length; i += 1) {
        const d = data[i];
        const x = lw + (i % cols) * cw;
        const y = Math.floor(i / cols) * ch;
        if (d.src) {
          const img = new Image();
          img.src = d.src;
          await img.decode();
          const [sx, sy, sw, sh] = d.crop ?? [0, 0, img.width, img.height];
          // Fit the crop in the cell and keep its aspect.
          const k = Math.min(cw / sw, ch / sh);
          g.drawImage(img, sx, sy, sw, sh, x + (cw - sw * k) / 2, y + (ch - sh * k) / 2, sw * k, sh * k);
        }
        g.strokeStyle = d.mark ? "#f5c542" : "#333";
        g.lineWidth = d.mark ? 3 : 1;
        g.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
        g.fillStyle = "rgba(0,0,0,0.6)";
        g.fillRect(x + 2, y + 2, 78, 20);
        g.fillStyle = "#fff";
        g.fillText(d.label, x + 6, y + 17);
      }
    },
    { data, cols, cw, ch, lw, labelRows },
  );
  await page.locator("#c").screenshot({ path });
  await page.close();
}

// A crop box (px) around the skater for each view: the skater fills the
// middle of a skater.html frame; in the game it is near projectSkater().
function cropFor(skater, view, clip) {
  if (view !== "game") return [W * 0.25, H * 0.1, W * 0.5, H * 0.66];
  const p = index[skater].views.game[clip].skaterOnScreen;
  const cx = ((p.x + 1) / 2) * GW;
  const cy = ((1 - p.y) / 2) * GH;
  const h = GH * 0.5;
  const w = h * 0.79;
  return [Math.max(0, cx - w / 2), Math.max(0, cy - h * 0.62), w, h];
}

if (stripCells) {
  mkdirSync(join(out, "strips"), { recursive: true });
  for (const skater of skaters) {
    for (const clip of index[skater].clips) {
      const cells = [];
      for (const view of views) {
        const v = index[skater].views[view];
        const coast = { file: join(out, skater, view, `coast-${pad(0)}.png`), label: "coast", crop: cropFor(skater, view, "coast"), mark: true };
        cells.push(coast);
        const { frames, times } = v[clip];
        for (let i = 0; i < stripCells; i += 1) {
          // One cell shows frame 0; more cells spread from the first frame to the last.
          const f = stripFrame(i, frames);
          cells.push({ file: join(out, skater, view, `${clip}-${pad(f)}.png`), label: `${times[f].toFixed(2)} s`, crop: cropFor(skater, view, clip) });
        }
        cells.push({ ...coast });
      }
      await compose(join(out, "strips", `${skater}-${clip}.png`), cells, { cols: stripCells + 2, cw: 170, ch: 224, labelRows: views.map((v) => (v === "game" ? "play cam" : "fixed")) });
    }
  }
}

if (closeCells) {
  mkdirSync(join(out, "close"), { recursive: true });
  const view = views.find((v) => v !== "game");
  const c = CLOSE;
  for (const skater of skaters) {
    for (const clip of index[skater].clips) {
      const cells = index[skater].close[clip].map((t, i) => ({ file: join(out, skater, `${view}-close`, `${clip}-${i}.png`), label: `${t.toFixed(2)} s`, crop: [c * 0.25, c * 0.1, c * 0.5, c * 0.66] }));
      await compose(join(out, "close", `${skater}-${clip}.png`), cells, { cols: Math.min(2, cells.length), cw: Math.round(c * 0.5), ch: Math.round(c * 0.66) });
    }
  }
}

await browser.close();
writeFileSync(join(out, "frames.json"), JSON.stringify(index, null, 1) + "\n");
console.log("console errors:", errors);
process.exit(errors ? 1 : 0);
