// #437. Offline local production. No external image or video provider.
// Serve an existing build and run with --film to encode the full piece.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const film = process.argv.includes("--film");
const root = process.env.STORYBOARD_OUT ?? "reports/capture/eastside-" + Date.now();
const fps = 30;
const duration = 10;
const count = duration * fps;
const viewport = { width: 1920, height: 1080 };
// World-space metres, [eye X,Y,Z, target X,Y,Z]. Heights are absolute.
// A shallow bowed dolly lets the side streets move against the skyline.
const shots = [
  ["Ponce City Market", [-110, -925], [-111, 125, -1009, -204, 44, -856], [-176, 96, -987, -213, 47, -863], [1, 3, -6]],
  ["Telephone Factory Lofts", [167, -371], [126, 82, -420, 222, 30, -367], [148, 47, -339, 224, 30, -365], [-8, 0, 1]],
  ["Krog Street Market", [-104, 857], [38, 79, 889, -57, 35, 861], [-21, 39, 847, -49, 35, 857], [4, -3, -8]],
];
function pose(from, to, bow, n) {
  const t = n / (count - 1);
  const u = t - 0.27 * Math.sin(2 * Math.PI * t) / (2 * Math.PI);
  return from.map((v, j) => v + (to[j] - v) * u + (bow[j] ?? 0) * 4 * u * (1 - u));
}
function run(program, args, cwd) {
  const result = spawnSync(program, args, { cwd, encoding: "utf8" });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}
const url = new URL(process.env.DETAIL_URL ?? "http://127.0.0.1:5837/");
assert.ok(["http:", "https:"].includes(url.protocol) && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), "Use a local game server");
url.search = "level=beltline&run=free&capture=1&quality=high&look=pbr&view=fixed&buildin=0&date=06-21&time=16.5&weather=clear&seed=123&facts=offline&wind=0&cars=0&traffic=0&skaters=0";
const product = "made-on-the-eastside.mp4";
const frames = [];
const details = {
  tool: "scripts/eastside-storyboard.mjs, Skate ATL Three.js renderer, Playwright Chromium",
  date: new Date().toISOString().slice(0, 10),
  prompt: "Three ten-second aerial camera moves in the actual Eastside level for #437. No AI generation or music.",
  credits: "Skate ATL assets. Map data © OpenStreetMap contributors, ODbL. Heights from Overture Maps Foundation. See docs/sources.md.",
  externalCostUSD: 0,
  viewport, fps, query: url.search, shots, frames,
};
if (film) {
  details.encoder = run("ffmpeg", ["-version"]).split("\n")[0];
  run("ffprobe", ["-version"]);
}
const temp = mkdtempSync(join(tmpdir(), "eastside-"));
// Remove only this run’s temporary JPEGs, including on validation failure.
process.once("exit", () => rmSync(temp, { recursive: true, force: true }));
mkdirSync(root, { recursive: true });
assert.equal(readdirSync(root).length, 0, "Use an empty capture directory");
console.log("Writing Eastside capture to", root);
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: process.platform === "darwin"
    ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
    : ["--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()]);
  });
  await page.route("**/*", (r) => {
    const target = new URL(r.request().url());
    if (["http:", "https:"].includes(target.protocol) && target.origin !== url.origin) {
      errors.push(target.origin);
      return r.abort();
    }
    return r.continue();
  });
  for (const [i, [title, start, from, to, bow]] of shots.entries()) {
    url.searchParams.set("cam", from.join(","));
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__atl?.ready && __atl.frames > 15, null, { timeout: 120000 });
    await page.evaluate(({ start: [x, z], from, title, i }) => {
      __atl.resetSkater([x, __atl.level.sample(x, z).height, z], 0);
      if (!__atl.setFixedCamera(...from)) throw Error("Fixed view disabled");
      const caption = document.createElement("aside");
      caption.id = "shot-title";
      caption.style.cssText = "visibility:visible!important;position:fixed;inset:60% 0 0;display:flex!important;flex-direction:column;justify-content:flex-end;padding:0 5% 4%;z-index:500;pointer-events:none;color:white;background:linear-gradient(transparent,rgba(10,19,27,.8));font:700 62px/1.15 Helvetica,Arial,sans-serif;letter-spacing:-2px";
      const label = document.createElement("div");
      label.style.cssText = "font:700 23px/1 Helvetica,Arial,sans-serif;letter-spacing:4px;color:#ffda85;margin-bottom:15px";
      label.textContent = "SKATE ATL    /    EASTSIDE    0" + (i + 1);
      caption.append(label, title);
      document.body.append(caption);
      if (getComputedStyle(caption).visibility !== "visible") throw Error("Missing location title");
    }, { start, from, title, i });
    await page.waitForFunction((isPonce) => {
      const { frames, level } = __atl;
      // Distant packages may stay idle. Ponce needs all three local models.
      if (isPonce && !["legacy", "north", "ponce"].every(id => level.zone1?.[id] === "ready")) return false;
      const states = [1, 2, 3, 4, 5, 6, 7].flatMap(j => Object.values(level["zone" + j] ?? {}));
      return frames > 60 && level.props.loaded && level.landmarks.loaded &&
        !states.includes("loading") && !states.includes("failed");
    }, i === 0, { timeout: 120000 });
    assert.equal(await page.evaluate(() => __atl.level.landmarks.failed), 0, "Landmark load failed");
    details.renderer = await page.evaluate(async fps => {
      __atl.capture.hold(fps);
      await __atl.capture.step(15);
      return __atl.gpu;
    }, fps);
    const keyframes = new Map([[0, 0], [count / 2, 5], [count - 1, 10]]);
    let last = null;
    for (let n = 0; n < count; n++) {
      if (!film && !keyframes.has(n)) continue;
      const cam = pose(from, to, bow, n);
      if (last) assert.notDeepEqual(last.slice(0, 3), cam.slice(0, 3));
      last = cam;
      const state = await page.evaluate(async ({ cam, fade }) => {
        document.getElementById("shot-title").style.opacity = fade;
        __atl.setFixedCamera(...cam);
        const step = await __atl.capture.step();
        return { eye: __atl.cameraPosition, step };
      }, { cam, fade: Math.max(0, Math.min(1, (6 - n / fps) * 1.5)) });
      assert.deepEqual(state.eye, cam.slice(0, 3));
      if (film) assert.equal(state.step, 16 + n);
      const image = await page.screenshot({ type: "jpeg", quality: 97 });
      const frame = i * count + n;
      if (film) writeFileSync(join(temp, String(frame) + ".jpg"), image);
      if (keyframes.has(n)) {
        const file = "shot-" + (i + 1) + "-" + keyframes.get(n) + ".jpg";
        writeFileSync(join(root, file), image, { flag: "wx" });
        frames.push({ title, file, sha256: createHash("sha256").update(image).digest("hex"), frame, seconds: frame / fps, cam });
        console.log(title, file);
      }
      assert.deepEqual(errors, []);
    }
  }
} finally {
  await browser.close();
}
if (film) {
  const path = resolve(root, product);
  run("ffmpeg", ["-nostdin", "-n", "-loglevel", "error", "-framerate", String(fps), "-i", join(temp, "%d.jpg"), "-an",
    "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709", "-c:v", "libx264", "-preset", "medium",
    "-crf", "18", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", path]);
  const probe = JSON.parse(run("ffprobe", ["-v", "error", "-count_frames", "-show_entries",
    "stream=codec_type,codec_name,width,height,nb_read_frames,duration,avg_frame_rate", "-of", "json", path]));
  assert.equal(probe.streams.length, 1);
  const [stream] = probe.streams;
  assert.equal(stream.codec_type, "video");
  assert.equal(stream.codec_name, "h264");
  assert.equal(Number(stream.nb_read_frames), shots.length * count);
  assert.equal(Number(stream.duration), shots.length * duration);
  assert.equal(stream.avg_frame_rate, fps + "/1");
  assert.equal(stream.width, viewport.width);
  assert.equal(stream.height, viewport.height);
  // Compare every encoded frame to its matching source at identical size.
  const stats = join(temp, "layout.log");
  run("ffmpeg", ["-v", "error", "-i", path, "-framerate", String(fps), "-i", join(temp, "%d.jpg"),
    "-filter_complex", "[1:v]scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[src];[0:v][src]ssim=stats_file=layout.log",
    "-f", "null", "-"], temp);
  const scores = [...readFileSync(stats, "utf8").matchAll(/All:([.0-9]+)/g)].map(m => Number(m[1]));
  assert.equal(scores.length, shots.length * count);
  const minSSIM = Math.min(...scores);
  assert.ok(minSSIM > 0.9, "Inspect scene alignment before publishing: " + minSSIM);
  const decoded = run("ffmpeg", ["-v", "error", "-i", path, "-f", "framemd5", "-"]);
  const distinct = new Set(decoded.split("\n").filter(line => line.startsWith("0,")).map(line => line.split(",").at(-1)));
  assert.equal(distinct.size, scores.length, "Repeated video frame");
  details.checks = { distinctFrames: distinct.size, minSSIM, meanSSIM: scores.reduce((sum, x) => sum + x, 0) / scores.length };
  details.video = { file: product, sha256: createHash("sha256").update(readFileSync(path)).digest("hex"), ...stream };
}
writeFileSync(join(root, "provenance.json"), JSON.stringify(details, null, 2) + "\n", { flag: "wx" });
