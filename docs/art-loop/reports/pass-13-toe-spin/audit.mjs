import { replayToeSpin } from "../../../../scripts/stride/toe-spin-replay.js";
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
try {
  for (const skater of ["nia", "marcus"]) for (const small of [false, true]) {
    const page = await browser.newPage();
    await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://127.0.0.1:5403/blank.html");
    const file = out + "/" + skater + (small ? "-phone" : "-high");
    const data = await page.evaluate(replayToeSpin, { skater, small, audit: true });
    data.controls = createHash("sha256").update(JSON.stringify(data.controls)).digest("hex");
    console.log(file, data.cases[0].frames.filter(f => f.points).map(f => f.tick));
    writeFileSync(file + "-audit.json", JSON.stringify(data));
    await page.close();
  }
} finally {
  await browser.close();
}
