// Run from the checkout with Vite on 5213. See README for review commands.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const root = process.cwd();
const { chromium } = createRequire(root + "/package.json")("@playwright/test");
const { chainStrips, followLineScript } = await import(root + "/src/playtest/trail-script.js");
const { createLevelEnv } = await import(root + "/src/level/ground.js");
const level = JSON.parse(readFileSync("levels/beltline-eastside/level.json"));
const [trail] = chainStrips(level.strips, "trail");
const { script } = followLineScript(trail, level.spawn, createLevelEnv(level), { frames: 600 });
const [out, quality, light, ...shots] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const phone = quality === "phone";
const cameras = {
  trail: [338.6, 25.6, -6, 342, 25.45, -16],
  oak: [335.8, 26, -6.8, 342.7, 28.45, -10.12],
  myrtle: [337.9, 26, -19.5, 343.93, 27, -22.69],
  ponce: [-98, 16, -812, -190, 35, -858],
};
const browser = await chromium.launch({ headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  for (const shot of shots) {
    const portrait = shot === "candidates";
    const title = shot === "title" || portrait;
    const fixed = shot === "fixed" || shot === "off";
    const viewport = portrait ? {width: 405, height: 720} : phone ? {width: 844, height: 390} : {width: 1280, height: 720};
    const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 500)); });
    const query = new URLSearchParams({
      level: "beltline-eastside", quality, look: "pbr", intro: title ? "title" : "0", mute: "1",
      governor: "0", buildin: "0", season: "summer", date: "10-15", weather: "clear",
      ...(light === "golden" ? {light} : {time: light}),
      ...(fixed ? {view: "fixed", wind: "0"} : {}),
      ...(shot === "off" ? {gardens: "0"} : {}),
      ...(portrait || fixed ? {capture: "1"} : {}),
    });
    const name = out + "/" + quality + "-" + light + "-";
    const save = label => page.screenshot({ path: name + label + ".jpg", quality: 88 });
    console.log("start", quality, light, shot);
    await page.goto("http://localhost:5213/?" + query);
    await page.waitForFunction(() => window.__atl?.frames >= 5, null, {timeout: 90000});
    const readyMs = await page.evaluate(() => performance.now());
    await page.waitForFunction(() => {
      const a = window.__atl;
      return a.skaterModel.loaded && a.level.props.loaded && (!a.pedModels || a.pedModels.loaded || a.pedModels.error)
        && (a.skaters?.settled ?? true) && (a.level.landmarks?.loaded ?? true);
    }, null, {timeout: 90000});
    const data = await page.evaluate(() => {
      const a = window.__atl;
      a.capture.hold(60);
      return {gpu: a.gpu, render: a.render, weather: a.weather, props: a.level.props, trees: a.trees, loadedMs: performance.now()};
    });
    console.log(data.gpu, data.weather.hour, data.loadedMs, data.props.beds, errors);
    if (fixed) {
      for (const [key, pose] of Object.entries(cameras)) {
        await page.evaluate(async pose => {
          if (!__atl.setFixedCamera(...pose)) throw Error("Camera");
          await __atl.capture.step(25);
        }, pose);
        if (key === "ponce") await page.evaluate(() => __atl.capture.step(80));
        await save(shot === "off" ? shot : key);
        if (shot === "off") break;
      }
    } else {
      if (title) {
        await page.evaluate(async () => { __atl.front.restart(); await __atl.capture.step(5); });
        await save(portrait ? "hero" : "title");
        await page.evaluate(() => { __atl.front.press(); });
      }
      if (shot !== "title") {
        await page.evaluate(async ({script, spawn}) => {
          __atl.runScript(script, spawn);
          await __atl.capture.step(120);
        }, {script, spawn: level.spawn});
        if (portrait) await save("ride");
        else {
          data.ride = await page.evaluate(async () => {
            const a = __atl;
            const samples = [];
            const start = a.skater.position.slice();
            await new Promise(resolve => {
              let last;
              function record(t) {
                if (last !== undefined) samples.push({dt: +(t - last).toFixed(2), ...a.rendererInfo});
                else a.capture.step(240);
                last = t;
                if (samples.length === 240) resolve();
                else requestAnimationFrame(record);
              }
              requestAnimationFrame(record);
            });
            return {start, end: a.skater.position, camera: a.cameraPosition, samples};
          });
          await save("chase");
          console.log(data.ride.start, data.ride.end, data.ride.samples.at(-1));
        }
      }
    }
    writeFileSync(name + shot + ".json", JSON.stringify({query: String(query), viewport, readyMs, ...data, errors}));
    await page.close();
    if (errors.length) throw Error(errors.join("\n"));
  }
} finally { await browser.close(); }
