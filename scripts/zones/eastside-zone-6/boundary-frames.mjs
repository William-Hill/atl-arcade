// Frame times when the Zone 6 art streams in (#514). The fixed camera waits
// at the spawn, then jumps next to the Inman Village and Lake Avenue mid
// packages. The script records each frame from the jump until both packages
// are ready, plus 2 s, and prints the frame-time spread.
//
//   node scripts/zones/eastside-zone-6/boundary-frames.mjs [--gpu] [--runs 3]
//
// --gpu uses a hardware GPU (reports/gpu-preflight/README.md).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const args = process.argv.slice(2);
const runs = Number(args[args.indexOf("--runs") + 1]) || (args.includes("--runs") ? 1 : 3);
const ROOT = resolve(import.meta.dirname, "../../..");
const level = JSON.parse(readFileSync(resolve(ROOT, "levels/beltline-eastside/level.json"), "utf8"));
const [sx, sy, sz] = level.spawn.position;
const gpu = args.includes("--gpu")
  ? ["--use-angle=vulkan", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--enable-gpu"]
  : ["--enable-unsafe-swiftshader"];
const PORT = 5186;

const server = await createServer({ root: ROOT, server: { port: PORT, strictPort: true }, logLevel: "silent" });
await server.listen();
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", ...gpu] });
const cam = [sx, 4, sz - 6, sx, 1, sz].join(",");
const query = `level=beltline-eastside&mute=1&quality=high&look=pbr&governor=0&view=fixed&npcs=0&cars=0&peds=0&cam=${cam}`;

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const results = [];
for (let run = 1; run <= runs; run += 1) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`http://localhost:${PORT}/?${query}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 10 && window.__atl.level.props?.loaded, null, { timeout: 300000 });
  await page.waitForTimeout(10000);
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";
  });
  const out = await page.evaluate(async () => {
    const atl = window.__atl;
    const ready = () => ["village", "mid"].every((id) => ["ready", "failed"].includes(atl.level.zone6?.[id]));
    atl.fps.start();
    const t0 = performance.now();
    atl.setFixedCamera(200, 45, 600, 60, 30, 620);
    while (!ready() && performance.now() - t0 < 120000) await new Promise((r) => setTimeout(r, 50));
    const readyMs = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 2000));
    return { readyMs, frameMs: atl.fps.stop(), status: atl.level.zone6 };
  });
  await page.close();
  const sorted = [...out.frameMs].sort((a, b) => a - b);
  const r = {
    run, renderer, status: out.status, readyMs: Math.round(out.readyMs), frames: sorted.length,
    medianMs: +pct(sorted, 0.5).toFixed(1), p99Ms: +pct(sorted, 0.99).toFixed(1), maxMs: +sorted.at(-1).toFixed(1),
    over50: sorted.filter((ms) => ms > 50).length, over100: sorted.filter((ms) => ms > 100).length,
  };
  results.push(r);
  console.log(JSON.stringify(r));
}
await browser.close();
await server.close();
