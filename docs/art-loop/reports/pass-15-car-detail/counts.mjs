// prop-perf reports total frame triangles. Read the car-only counter in a
// separate pass with the same cameras, flags and headless browser.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage",
  "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const rows = [];
try {
  for (const [index, build] of ["before", "after"].entries()) {
    const port = 5780 + index;
    const server = await preview({ build: { outDir: resolve(process.argv[2 + index]) },
      preview: { port, strictPort: true }, logLevel: "error" });
    try {
      for (const [cam, pose] of Object.entries({
        street: "-125,9.5,-706,20,16.5,-700", storefront: "-296.7,4,-769,-317.9,4.5,-780.7",
      })) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
        const query = "level=beltline-eastside&quality=high&mute=1&npcseed=1&view=fixed&cam=" + pose +
          "&look=toon&carglb=0&traffic=0&time=14&weather=clear&governor=0&intro=0&buildin=0&teach=0";
        await page.goto("http://localhost:" + port + "/?" + query);
        await page.waitForFunction(() => window.__atl?.level.props?.loaded && __atl.frames > 30, null, { timeout: 90000 });
        await page.waitForTimeout(1500);
        const data = await page.evaluate(() => {
          const { cars, gpu, quality, cameraPosition } = __atl;
          return { gpu, quality, cameraPosition, calls: cars.drawCalls, near: cars.lod0, drawn: cars.drawn,
            triangles: cars.triangles, models: cars.modelCalls };
        });
        rows.push({ build, cam, query, ...data });
        console.log(build, cam, data);
        assert.equal(data.models, 0);
        assert.equal(data.calls, 1);
        await page.close();
      }
    } finally {
      server.httpServer.close();
    }
  }
  writeFileSync(resolve(import.meta.dirname, "counts.json"), JSON.stringify(rows, null, 2) + "\n");
} finally {
  await browser.close();
}
