// Matched screenshots along the Eastside route for a package change (#477).
//   EASTSIDE_URL=http://127.0.0.1:4173/ node scripts/zones/transfer-shots.mjs <folder>
// The skater stands at each station with the clock held, and no crowd, cars
// or wind, so two builds draw the same frame but for the changed files.
// A software renderer is slow but its pixels are valid for this comparison.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import baseline from "../../reports/eastside-baseline/replay.json" with { type: "json" };
import { createLevelEnv } from "../../src/level/ground.js";
import { level } from "./eastside-zone-6/geometry.mjs";

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const env = createLevelEnv(level);
const SPACING = 150;
// A point each SPACING metres of the trail, with the yaw of its segment.
const stations = [];
let walked = 0;
let next = 0;
for (let i = 1; i < baseline.trail.length; i++) {
  const [ax, az] = baseline.trail[i - 1];
  const [bx, bz] = baseline.trail[i];
  const length = Math.hypot(bx - ax, bz - az);
  while (next <= walked + length) {
    const t = (next - walked) / length;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    stations.push({ m: next, position: [x, env.sampleGround(x, z).height, z], yaw: -Math.atan2(bz - az, bx - ax) });
    next += SPACING;
  }
  walked += length;
}
const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const url = process.env.EASTSIDE_URL || "http://127.0.0.1:4173/";
await page.goto(url + "?level=beltline&run=free&quality=high&look=pbr&governor=0&mute=1&time=14&weather=clear&npcs=0&peds=0&cars=0&skaters=0&wind=0&hud=0&skater=nia", { timeout: 300000 });
await page.waitForFunction(() => window.__atl?.level.props?.loaded && __atl.skaterModel.loaded && __atl.frames > 5, null, { timeout: 900000 });
const states = () => page.evaluate(() => JSON.stringify([2, 3, 4, 5, 6, 7].map(n => __atl.level["zone" + n])));
// A package in a download or a decode, or the landmark models not all in.
const busy = async () => /loading|fetch|decod|prepar|queued|pending/i.test(await states())
  || !(await page.evaluate(() => __atl.level.landmarks == null || __atl.level.landmarks.loaded));
const log = [];
for (const station of stations) {
  await page.evaluate(({ position, yaw }) => {
    __atl.capture.hold(30);
    __atl.resetSkater(position, yaw);
    return __atl.capture.step(3);
  }, station);
  // Step until no package and no landmark model is in a load, then settle.
  for (let i = 0; i < 80; i++) {
    await page.evaluate(() => __atl.capture.step(2));
    if (!(await busy())) break;
  }
  await page.evaluate(() => __atl.capture.step(12));
  // A picture of a station that is not complete is not a matched picture.
  if (await busy()) {
    throw new Error(`Station ${station.m} m did not finish its load: zones ${await states()}, landmarks ${await page.evaluate(() => JSON.stringify(__atl.level.landmarks))}`);
  }
  // A landmark model that failed is not in the picture.
  const failed = await page.evaluate(() => __atl.level.landmarks?.failed ?? 0);
  if (failed) throw new Error(`Station ${station.m} m: ${failed} landmark loads failed`);
  const file = String(Math.round(station.m)).padStart(4, "0") + ".png";
  await page.screenshot({ path: out + "/" + file });
  log.push({ ...station, file, zones: JSON.parse(await states()) });
  console.log(file, log.at(-1).zones.map(z => JSON.stringify(z)).join(" ").slice(0, 200));
  writeFileSync(out + "/stations.json", JSON.stringify(log, null, 2) + "\n");
}
await browser.close();
