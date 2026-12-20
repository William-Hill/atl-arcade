// Print the WebGL renderer string of the Playwright Chromium on a Mac for each set of launch flags.
// Usage: node reports/playwright-519/metal-probe.mjs
import { chromium } from "playwright";

const BASE = ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"];
const SETS = {
  "config (swiftshader)": [...BASE, "--enable-unsafe-swiftshader"],
  "metal": [...BASE, "--use-angle=metal", "--enable-gpu"],
  "metal + swiftshader flag": [...BASE, "--enable-unsafe-swiftshader", "--use-angle=metal", "--enable-gpu"],
};

for (const headless of ["shell", "new"]) {
  for (const [name, args] of Object.entries(SETS)) {
    let out;
    try {
      const browser = await chromium.launch({ headless: true, channel: headless === "new" ? "chromium" : undefined, args });
      const page = await browser.newPage();
      out = await page.evaluate(() => {
        const gl = document.createElement("canvas").getContext("webgl2");
        if (!gl) return "no webgl2";
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      });
      await browser.close();
    } catch (e) {
      out = "ERROR " + String(e.message).split("\n")[0];
    }
    console.log(`${headless}\t${name}\t${out}`);
  }
}
