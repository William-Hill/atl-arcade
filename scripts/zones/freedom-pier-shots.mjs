// Pictures for #724: the Eastside trail under the Freedom Parkway bridge.
//
// The tool puts the skater on the trail line at each 2 m from station
// 1,056 m to station 1,082 m, southbound and then northbound, lets the follow
// camera settle, and writes one picture of the game canvas for each place.
// For each picture it casts a ray from the camera to the chest of the skater
// and records the world object that is between them, if there is one.
// It also writes 2 overview pictures from a fixed camera.
// People, cars and NPC skaters are off, so each object is a part of the world.
//
//   npx vite --config e2e/vite-e2e.config.js --port 5199 --strictPort
//   node scripts/zones/freedom-pier-shots.mjs <out folder>
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import baseline from "../../reports/eastside-baseline/replay.json" with { type: "json" };

const [folder] = process.argv.slice(2);
if (!folder) throw new Error("usage: node scripts/zones/freedom-pier-shots.mjs <out folder>");
mkdirSync(folder, { recursive: true });
const url = process.env.EASTSIDE_URL || "http://localhost:5199/";
const FROM = 1056;
const TO = 1082;
const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const QUERY = "level=beltline&run=free&quality=phone&look=pbr&skater=nia&mute=1&governor=0&npcs=0&peds=0&skaters=0&cars=0&fx=0";
const open = async (more = "") => {
  await page.goto(`${url}?${QUERY}${more}`, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.level.props?.loaded && window.__atl.skaterModel.loaded, null, { timeout: 300000 });
};
// The canvas is read in the task that draws it (the drawing buffer is not kept).
const shot = async (name) => {
  const jpeg = await page.evaluate(async () => {
    await window.__atl.capture.step(1);
    return document.querySelector("#stage").toDataURL("image/jpeg", 0.85).split(",")[1];
  });
  writeFileSync(`${folder}/${name}.jpg`, Buffer.from(jpeg, "base64"));
};
await open();

const frames = [];
for (const dir of process.env.OVERVIEW_ONLY ? [] : ["south", "north"]) {
  const stations = [];
  for (let s = FROM; s <= TO; s += 2) stations.push(s);
  if (dir === "north") stations.reverse();
  let y = null;
  for (const s of stations) {
    const at = await page.evaluate(async ({ trail, s, sign, first, y0 }) => {
      const { pointAt } = await import("/src/playtest/trail-script.js");
      const { yawFromHeading } = await import("/src/sim/skate/controller.js");
      const THREE = await import("/@id/three");
      const a = window.__atl;
      const [x, z] = pointAt(trail, s);
      const [nx, nz] = pointAt(trail, s + sign);
      // The ground under the bridge, not the deck: the height follows the last place.
      const y = a.level.sample(x, z, (y0 ?? a.level.sample(x, z, 26).height) + 1).height;
      a.capture.hold(12);
      a.resetSkater([x, y, z], yawFromHeading(nx - x, nz - z));
      const t0 = performance.now();
      const loading = () => [2, 3, 4, 5, 6, 7].some((n) => Object.values(a.level[`zone${n}`] ?? {}).includes("loading"));
      // The first place waits for the art. Each place lets the camera settle.
      if (first) do await a.capture.step(1); while (performance.now() - t0 < 20000 && (performance.now() - t0 < 3000 || loading()));
      await a.capture.step(24);
      const label = (o) => {
        const names = [];
        for (let q = o; q && q !== a.scene; q = q.parent) names.unshift(q.name || q.type);
        return names.join("/");
      };
      const shown = (o) => {
        for (let q = o; q; q = q.parent) if (!q.visible) return false;
        return true;
      };
      const camera = new THREE.Vector3(...a.cameraPosition);
      const chest = new THREE.Vector3(x, y + 1.1, z);
      const ray = new THREE.Raycaster();
      const to = chest.clone().sub(camera);
      ray.far = to.length() - 0.3;
      ray.set(camera, to.normalize());
      const hit = ray.intersectObjects(a.scene.children, true).find((h) => shown(h.object) && h.object.isMesh && !/skater/i.test(label(h.object)));
      return { position: [x, y, z].map((v) => +v.toFixed(2)), camera: camera.toArray().map((v) => +v.toFixed(2)), between: hit ? label(hit.object).slice(0, 140) : null };
    }, { trail: baseline.trail, s, sign: dir === "south" ? 1 : -1, first: y === null, y0: y });
    y = at.position[1];
    const name = `${dir}-${s}`;
    await shot(name);
    frames.push({ file: `${name}.jpg`, direction: dir, station: s, ...at });
    console.log(name, at.between ?? "skater in view");
  }
}

// Two fixed views of the bridge supports and the trail, from 2.6 m above the
// ground and 3 m to the side of the trail line: from the north and from the south.
await open("&view=fixed&cam=338,6,18,335,0,48");
for (const [name, from, to] of [
  ["overview-from-north", 1052, 1070],
  ["overview-from-south", 1086, 1068],
]) {
  await page.evaluate(async ({ trail, from, to }) => {
    const { pointAt } = await import("/src/playtest/trail-script.js");
    const a = window.__atl;
    const [ex, ez] = pointAt(trail, from);
    const [lx, lz] = pointAt(trail, to);
    const ground = (x, z) => a.level.sample(x, z, 26).height;
    const d = Math.hypot(lx - ex, lz - ez);
    // To the right of the line of view.
    const side = [(-(lz - ez) / d) * 3, ((lx - ex) / d) * 3];
    a.capture.hold(12);
    a.resetSkater([lx, ground(lx, lz), lz], 0);
    const t0 = performance.now();
    const loading = () => [2, 3, 4, 5, 6, 7].some((n) => Object.values(a.level[`zone${n}`] ?? {}).includes("loading"));
    do await a.capture.step(1); while (performance.now() - t0 < 20000 && (performance.now() - t0 < 3000 || loading()));
    if (!a.setFixedCamera(ex + side[0], ground(ex, ez) + 2.6, ez + side[1], lx, ground(lx, lz) + 1.5, lz)) throw new Error("no fixed camera");
    await a.capture.step(2);
  }, { trail: baseline.trail, from, to });
  await shot(name);
}
writeFileSync(`${folder}/frames.json`, `${JSON.stringify({ url, frames }, null, 1)}\n`);
console.log(`${frames.filter((f) => f.between).length} of ${frames.length} pictures have a world object between the camera and the skater`);
await browser.close();
