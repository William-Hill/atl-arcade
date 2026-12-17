import { replayQuad } from "../../../../scripts/stride/smooth-quad-replay.js";
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-gpu", "--use-angle=metal"] });
try {
  for (const skater of ["nia", "marcus"])
    for (const small of [false, true]) {
      const page = await browser.newPage();
      await page.route("**/blank.html", (route) =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
      );
      await page.goto("http://127.0.0.1:5390/blank.html");
      const file = out + "/" + skater + (small ? "-phone" : "-high");
      const data = await page.evaluate(replayQuad, { skater, small, audit: true });
      data.controls = createHash("sha256").update(JSON.stringify(data.controls)).digest("hex");
      console.log(
        file,
        data.keys.sort((a, b) => b[1] - a[1])[0],
        data.cases.map((c) => c.frames.filter((f) => f.points).map((f) => f.tick)),
      );
      writeFileSync(file + "-audit.json", JSON.stringify(data));
      await page.close();
    }
} finally {
  await browser.close();
}
