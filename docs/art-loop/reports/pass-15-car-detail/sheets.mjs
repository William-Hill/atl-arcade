// Exercise the same renderer fixture as the spec. Serve the old kit from
// git in memory so the worktree and all other modules stay unchanged.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
const ref = "3dfeb6158cef225435d1859f697983a1a4bf3b9f";
const file = "src/render/car-kit.js";
const port = Number(process.env.E2E_PORT ?? 5405);
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
const results = { chromium: browser.version(), ref };
try {
  for (const label of ["before", "after"]) {
    const server = await createServer({ logLevel: "error", server: { port, strictPort: true, watch: null, hmr: false },
      plugins: label === "before" ? [{
        name: "baseline-car-kit", enforce: "pre",
        load(id) {
          if (id === resolve(file)) return execFileSync("git", ["show", ref + ":" + file], { encoding: "utf8" });
        },
      }] : [] });
    await server.listen();
    try {
      results[label] = {};
      for (const fade of ["cut", "fade"]) {
        const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
        await page.route("**/car-detail?*", route => route.fulfill({ contentType: "text/html", body: '<body style="margin:0"></body>' }));
        await page.goto("http://localhost:" + port + "/car-detail?look=toon&carglb=0" + (fade === "cut" ? "&lodfade=0" : ""));
        const rows = await page.evaluate(async () => (await import("/e2e/car-detail.js")).compareCars());
        results[label][fade] = rows;
        console.log(label, fade, "peak difference", Math.max(...rows.map(r => r.changed)));
        if (fade === "cut") await page.screenshot({ path: resolve(import.meta.dirname, label + ".png") });
        await page.close();
      }
    } finally {
      await server.close();
    }
  }
  writeFileSync(resolve(import.meta.dirname, "sheets.json"), JSON.stringify(results, null, 2) + "\n");
} finally {
  await browser.close();
}
