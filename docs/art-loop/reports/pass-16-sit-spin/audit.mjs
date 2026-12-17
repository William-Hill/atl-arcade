import { replaySitSpin } from "../../../../scripts/stride/sit-spin-replay.js";
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
try {
  for (const skater of ["nia", "marcus"]) for (const small of [false, true]) {
    const page = await browser.newPage();
    await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://127.0.0.1:5416/blank.html");
    const file = out + "/" + skater + (small ? "-phone" : "-high");
    const data = await page.evaluate(replaySitSpin, { skater, small, audit: true });
    console.log(file, data.cases[0].frames.filter(f => f.points).map(f => f.tick));
    writeFileSync(file + "-audit.json", JSON.stringify(data));
    await page.close();
  }
} finally {
  await browser.close();
}
