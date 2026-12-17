import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

const [out, mode = "default", pan] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const phone = mode === "phone";
const viewport = phone ? { width: 844, height: 390 } : { width: 1920, height: 1080 };
const query = new URLSearchParams({
  level: "beltline", view: "fixed", quality: phone ? "phone" : "high", look: "pbr",
  time: 14, weather: "clear", season: mode === "spring" ? "spring" : "summer",
  skater: "nia", npcseed: 1, capture: 1, buildin: 0, wind: 0, run: "free",
});
if (mode === "off") query.set("farTrees", "0");
const browser = await chromium.launch({ headless: true, channel: "chromium",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] });
const errors = [];
const shots = [];
const ridge = (angle) => {
  const a = angle * Math.PI / 180;
  return [420, 63, -170, 420 + 100 * Math.sin(a), 52, -170 - 100 * Math.cos(a)];
};
try {
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:" + process.env.E2E_PORT + "/?" + query, { timeout: 120000 });
  await page.waitForFunction(() => window.__atl?.level.props?.loaded && __atl.skaterModel.loaded,
    null, { timeout: 120000 });
  const meta = await page.evaluate(async () => {
    const a = window.__atl;
    a.capture.hold(60);
    await a.capture.step(60);
    return { gpu: a.gpu, trees: a.trees, fog: [a.scene.fog.near, a.scene.fog.far],
      credit: document.querySelector("#attr-full").textContent };
  });
  console.log(mode, meta.gpu, meta.fog);
  async function shot(id, camera, steps = 30) {
    const data = await page.evaluate(async ({ camera, steps }) => {
      const a = window.__atl;
      if (!a.setFixedCamera(...camera)) throw Error("Fixed camera unavailable");
      await a.capture.step(steps);
      const mesh = a.scene.getObjectByName("far-trees");
      const colors = new Map();
      let myrtle;
      let whiteMyrtle;
      if (mesh && steps > 2) {
        for (let i = 0; i < mesh.count; ++i) {
          const leaf = Array.from(mesh.geometry.attributes.aLeaf.array.slice(i*3, i*3+3), n => +n.toFixed(4));
          const m = mesh.instanceMatrix.array;
          if (Math.abs(m[i*16+12] - 173.39) < 0.01 && Math.abs(m[i*16+14] + 5.9) < 0.01) {
            myrtle = { x: 173.39, z: -5.9, leaf };
          }
          if (Math.abs(m[i*16+12] - 175.95) < 0.01 && Math.abs(m[i*16+14] + 1.76) < 0.01) {
            whiteMyrtle = { x: 175.95, z: -1.76, leaf };
          }
          colors.set(leaf.join(","), (colors.get(leaf.join(",")) ?? 0) + 1);
        }
      }
      return { pos: a.cameraPosition, myrtle, whiteMyrtle, layer: a.level.props.farTrees ?? null,
        fade: mesh?.material.uniforms.uFade.value.toArray(), colors: Object.fromEntries(colors) };
    }, { camera, steps });
    assert.deepEqual(data.pos, camera.slice(0, 3));
    assert.equal(data.layer === null, mode === "off");
    shots.push({ id, camera, ...data });
    await page.screenshot({ path: out + "/" + id + ".jpg", quality: steps === 2 ? 85 : 96 });
  }
  if (mode === "trial") {
    const sample = await page.evaluate(() => {
      const mesh = __atl.scene.getObjectByName("far-trees");
      mesh.material.uniforms.uFade.value.z = 649;
      return mesh.material.uniforms.uFade.value.toArray();
    });
    console.log("Short fade trial", sample);
  }
  await shot("slope", [338.6, 25.6, -6, 342, 25.45, -16]);
  await shot("overview", [126.4, 75, -271.7, 124.6, 59, -120]);
  for (let i = 0; i < 360; i += 45) await shot("ridge-" + i, ridge(i), i ? 3 : 30);
  if (pan) {
    if (!phone) await page.setViewportSize({ width: 1280, height: 720 });
    for (let i = 0; i < 180; ++i) {
      await shot("pan-" + String(i).padStart(3, "0"), ridge(i * 2), i ? 2 : 30);
    }
    await page.setViewportSize(viewport);
  }
  if (!phone && mode !== "off") {
    // Diagnostic only. Leave the rest of the scene and the camera unchanged.
    await page.evaluate(() => {
      const m = __atl.scene.getObjectByName("far-trees").material;
      m.fog = false;
      m.needsUpdate = true;
    });
    await shot("clear-overview", [126.4, 75, -271.7, 124.6, 59, -120]);
    for (const i of [225, 270, 315]) await shot("clear-" + i, ridge(i));
  }
  writeFileSync(out + "/shots.json", JSON.stringify({ query: String(query), viewport, ...meta,
    version: browser.version(), errors, shots }, null, 2));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
