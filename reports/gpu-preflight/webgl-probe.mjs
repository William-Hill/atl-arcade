// Print the WebGL renderer string of headless Chromium for each set of launch flags.
// Usage: node reports/gpu-preflight/webgl-probe.mjs
import { chromium } from "playwright";

const SETS = {
  default: [],
  "angle-vulkan": ["--use-angle=vulkan", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--enable-gpu"],
  "angle-gl-egl": ["--use-angle=gl-egl", "--ignore-gpu-blocklist", "--enable-gpu"],
  "angle-gl": ["--use-angle=gl", "--ignore-gpu-blocklist", "--enable-gpu"],
  "gl-egl": ["--use-gl=egl", "--ignore-gpu-blocklist", "--enable-gpu"],
};

for (const headless of ["shell", "new"]) {
  for (const [name, args] of Object.entries(SETS)) {
    let out;
    try {
      const browser = await chromium.launch({
        headless: true,
        channel: headless === "new" ? "chromium" : undefined,
        args,
      });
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
    console.log(`${headless}\t${name}\t${args.join(" ") || "(none)"}\t${out}`);
  }
}
