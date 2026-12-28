// The optional #435 cornice at skater eye height on Bonaventure Avenue.
// Same controls as facade-rules.spec.js, including a fixed sun and no traffic.
import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const out = process.env.HERO_OUT ?? "e2e/.output/hero-facades";
const camera = [207, 1.67, -931, 179, 10, -956];
const query = "level=beltline-eastside&mute=1&governor=0&view=fixed&skater=capsule&npcs=0&cars=0&peds=0&weather=0&wind=0&sky=0&lateload=0&glbtrees=0&kitwait=120000&npcseed=1";

async function shot(browser, quality, look, hero) {
  const viewport = quality === "phone" ? { width: 844, height: 390 } : { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => {
    if (msg.type() === "warning" && /no answer in \d+ ms|not loaded in \d+ ms/.test(msg.text())) errors.push(msg.text());
  });
  const url = `/?${query}&cam=${camera.join(",")}&quality=${quality}&look=${look}${hero ? "&facaderules=hero" : ""}`;
  try {
    await page.goto(url);
    await page.waitForFunction(() => {
      const game = window.__atl, lm = game?.level?.landmarks;
      return game?.ready && game.level.props?.loaded && (!lm || !lm.loading);
    }, null, { timeout: 180000 });
    await page.addStyleTag({ content: "body > :not(#stage) { visibility: hidden !important; }" });
    const data = await page.evaluate(async ([x, , z]) => {
      const a = window.__atl;
      a.capture.hold(60);
      await a.capture.step(120);
      return { gpu: a.gpu, render: a.render, ground: a.level.sample(x, z).height, info: a.rendererInfo, clock: a.capture.held };
    }, camera);
    const file = `${out}/${quality}-${look}-${hero ? "after" : "before"}`;
    const png = await page.locator("#stage").screenshot({ path: file + ".png" });
    writeFileSync(file + ".json", JSON.stringify({ url, viewport, ...data }, null, 2) + "\n");
    expect(errors).toEqual([]);
    expect(data.render).toMatchObject({ quality, look });
    return { ...data, viewport, pixels: await sharp(png).removeAlpha().raw().toBuffer() };
  } finally {
    await page.close();
  }
}

for (const quality of ["high", "phone"]) for (const look of ["pbr", "toon"]) {
  test(`the optional Hotel Clermont cornice at street level on ${quality} ${look}`, async ({ browser }) => {
    test.setTimeout(480000);
    mkdirSync(out, { recursive: true });
    const a = await shot(browser, quality, look, false);
    const b = await shot(browser, quality, look, true);
    expect(b.ground).toBe(a.ground);
    expect(b.info.calls).toBe(a.info.calls);
    expect(b.info.triangles).toBe(a.info.triangles);
    expect(b.pixels.length).toBe(a.pixels.length);
    // A few tree and ground pixels vary between identical control captures.
    // Require the change in the upper facade itself, away from the street.
    const { width, height } = a.viewport;
    let trim = 0, elsewhere = 0;
    for (let i = 0; i < a.pixels.length; i += 3) {
      if (![0, 1, 2].some(c => Math.abs(a.pixels[i + c] - b.pixels[i + c]) > 24)) continue;
      const x = i / 3 % width;
      const y = Math.floor(i / 3 / width);
      if (x > width * 0.45 && x < width * 0.82 && y < height * 0.4) trim++;
      else elsewhere++;
    }
    console.log({ quality, look, trim, elsewhere, calls: a.info.calls, triangles: a.info.triangles });
    // Same 0.1% background tolerance as the empty-file control in facade-rules.spec.js.
    expect(elsewhere / (width * height)).toBeLessThan(0.001);
    if (quality === "phone") expect(trim).toBe(0); // The phone tier omits the kit.
    else expect(trim).toBeGreaterThan(100);
  });
}
