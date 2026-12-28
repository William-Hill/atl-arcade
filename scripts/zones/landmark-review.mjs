// #18. Five isolated, independently fitted views per landmark. Run after npm run build.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const out = process.argv[2];
assert.ok(out, "Supply a fresh output folder");
const hash = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const built = readdirSync("dist/assets");
const models = readdirSync("assets/landmark-ride").filter(s => s.endsWith(".glb")).sort();
assert.equal(models.length, 8);
const sources = models.map(name => {
  const file = "assets/landmark-ride/" + name;
  const sha256 = hash(file);
  const match = built.filter(f => f.endsWith(".glb") && f.startsWith(name.slice(0, -4) + "-") && hash("dist/assets/" + f) === sha256);
  assert.equal(match.length, 1, "Rebuild dist for " + name);
  return { file, sha256, bundle: "dist/assets/" + match[0] };
});
for (const name of ["ponce-city-market-tower", "krog-street-market-front"]) {
  const file = "assets/landmarks/" + name + ".json";
  sources.push({ file, sha256: hash(file) });
}
mkdirSync(out);
const angles = [[0, 12], [90, 12], [180, 12], [270, 12], [45, 38]];
const server = await createServer({ server: { host: "127.0.0.1", port: Number(process.env.E2E_PORT ?? 5914), strictPort: true, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.route("**/review.html", r => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>Eastside</title>" }));
  await page.goto(server.resolvedUrls.local[0] + "review.html");
  const outputs = await page.evaluate(async ({ models, angles }) => {
    const { sheets } = await import("/scripts/zones/landmark-sheets.js");
    return sheets(models, angles);
  }, { models, angles });
  assert.deepEqual(errors, []);
  for (const [file, data] of Object.entries(outputs)) writeFileSync(out + "/" + file, Buffer.from(data, "base64"));
  const provenance = { date: new Date().toISOString(), tool: "Playwright Chromium " + browser.version() + ", Three.js, scripts/zones/landmark-review.mjs",
    prompt: "Five isolated LOD0 views per landmark for #18. Columns give azimuth and elevation in degrees.",
    credits: "ATL Arcade. See assets/landmark-ride/provenance.json and assets/landmarks/provenance.json. Map data © OpenStreetMap contributors, ODbL.",
    angles, sources, outputs: Object.keys(outputs) };
  writeFileSync(out + "/provenance.json", JSON.stringify(provenance, null, 2) + "\n");
} finally {
  await browser?.close();
  await server.close();
}
