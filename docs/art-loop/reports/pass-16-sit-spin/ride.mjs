import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(process.cwd() + "/package.json")("@playwright/test");
const [out, quality, skater, shots] = process.argv.slice(2);
if (!out || !["phone", "high"].includes(quality) || !["nia", "marcus"].includes(skater)) {
  throw Error("Usage: node ride.mjs OUT high|phone nia|marcus [film]");
}
const phone = quality === "phone";
const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 };
const query = new URLSearchParams({
  quality,
  skater,
  level: "beltline-eastside",
  look: "pbr",
  governor: 0,
  intro: 0,
  buildin: 0,
  teach: 0,
  capture: 1,
  npcseed: 1,
  run: "free",
  music: 0,
  time: 14,
  weather: "clear",
  traffic: 0,
  peds: 0,
  skaters: 0,
});
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const errors = [];
const file = out + "/" + skater + "-" + quality;
mkdirSync(out, { recursive: true });
try {
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  await page.goto("http://127.0.0.1:5416/?" + query);
  await page.waitForFunction(
    () =>
      window.__atl?.frames >= 5 &&
      __atl.skaterModel.loaded &&
      __atl.level.props.loaded &&
      (__atl.level.landmarks?.loaded ?? true),
    null,
    { timeout: 90000 },
  );
  const load = await page.evaluate(() => ({
    ready: performance.now(),
    gpu: __atl.gpu,
    small: __atl.skaterModel.small,
  }));
  console.log(load);
  const setup = () => {
    const a = window.__atl;
    a.capture.hold(60);
    const script = Array.from({ length: 390 }, (_, i) => {
      const t = i + 1;
      return {
        frames: 1,
        input: {
          push: t <= 86 || (t >= 112 && t < 177),
          style2: (t >= 87 && t < 190) || (t >= 228 && t < 245),
          jump: t === 245,
          flick: t === 87 || t === 228 ? { style2: "d" } : null,
        },
      };
    });
    a.runScript(script, { position: [338, 24.26, -1.3], yaw: Math.PI / 2 });
  };
  await page.evaluate(setup);
  await page.evaluate(() => __atl.capture.step(390));
  await page.evaluate(setup);
  const ride = await page.evaluate(async () => {
    const a = __atl,
      dt = [],
      trace = [],
      clips = [];
    let last;
    await new Promise((resolve) => {
      function sample(t) {
        if (last !== undefined) {
          dt.push(+(t - last).toFixed(2));
          const s = a.skater,
            m = a.skaterModel;
          trace.push([
            s.tick,
            ...s.position,
            s.yaw,
            a.combo.score,
            m.clip,
            +a.skaterRotation.y.toFixed(4),
            m.weights.dance_sitspin ?? 0, s.justStyled?.points,
          ]);
          if (m.clip !== clips.at(-1)?.[1]) clips.push([s.tick, m.clip]);
        } else a.capture.step(390);
        last = t;
        if (dt.length === 390) resolve();
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    const sorted = dt.slice().sort((x, y) => x - y);
    const stats = [
      (1000 * dt.length) / dt.reduce((a, b) => a + b),
      ...[0.95, 0.99, 1].map((p) => sorted[Math.ceil(dt.length * p) - 1]),
      dt.filter((t) => t > 25).length,
    ];
    return { dt, stats, trace, clips };
  });
  console.log(ride.stats, ride.clips, errors);
  writeFileSync(file + ".json", JSON.stringify({ query: String(query), viewport, ...load, ...ride, errors }));
  if (shots) {
    await page.evaluate(setup);
    await page.evaluate(async () => {
      const { replayStudio } = await import("/scripts/stride/video.js");
      window.studio = replayStudio(720);
      await __atl.capture.step(60);
    });
    for (let i = 0; i < 115; i++) {
      const frame = await page.evaluate(async () => {
        const a = __atl;
        await a.capture.step(2);
        const group = a.scene.getObjectByName("skater-facing").parent;
        const parent = group.parent;
        const origin = group.position.clone().fromArray(a.skater.position);
        const offset = origin.clone().set(2.85, 0.60, 1.66).applyAxisAngle(studio.scene.up, a.skater.yaw);
        origin.y += 0.80;
        studio.scene.add(group);
        const jpg = studio.capture(origin, offset);
        parent.add(group);
        return jpg;
      });
      writeFileSync(file + "-foot-" + i + ".jpg", Buffer.from(frame, "base64"));
      await page.screenshot({ path: file + "-play-" + i + ".jpg", quality: 88 });
    }
  }
  if (errors.length || phone !== load.small) throw Error("Check playback");
} finally {
  await browser.close();
}
