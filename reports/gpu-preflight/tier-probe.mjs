// Load /?level=beltline-eastside with no ?quality and print the tier that
// src/render/quality.js selects, for the default flags and the Vulkan flags.
// Needs a dev server on E2E_PORT (default 5180).
import { chromium } from "playwright";

const PORT = Number(process.env.E2E_PORT ?? 5180);
const BASE = ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"];
const SETS = {
  "default (playwright.config.js)": [...BASE, "--enable-unsafe-swiftshader"],
  "hardware (ANGLE Vulkan)": [...BASE, "--use-angle=vulkan", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--enable-gpu"],
};

const only = process.argv[2];
for (const [name, args] of Object.entries(SETS)) {
  if (only && !name.startsWith(only)) continue;
  const browser = await chromium.launch({ headless: true, args });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const t0 = Date.now();
  await page.goto(`http://localhost:${PORT}/?level=beltline-eastside&mute=1`, { waitUntil: "commit", timeout: 300000 });
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 300000, polling: 500 });
  const loadS = (Date.now() - t0) / 1000;
  const info = await page.evaluate(async () => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    const times = [];
    let last = performance.now();
    await new Promise((done) => {
      const step = (t) => { times.push(t - last); last = t; times.length < 300 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    });
    times.sort((a, b) => a - b);
    return { renderer, quality: window.__atl.render.quality, cores: navigator.hardwareConcurrency, medianFps: 1000 / times[150] };
  });
  console.log(JSON.stringify({ flags: name, args, loadS, ...info }));
  await browser.close();
}
