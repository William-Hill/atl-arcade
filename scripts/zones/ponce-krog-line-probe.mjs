// A probe for #477: does a visible object stand on the Eastside trail line?
// The controller has no contact with art that has no collider, so a ride can
// pass through a visible object with no bonk (the ride check does not see it).
//
// The probe moves the skater along the trail line in steps of 20 m, waits for
// the art near that place, and casts rays along the line between points 1 m
// apart, at 0.4 m and at 1.2 m above the ground. It writes each hit as JSON.
// People, cars and NPC skaters are off, so each hit is a part of the world.
//
//   npx vite --config e2e/vite-e2e.config.js --port 5199 --strictPort
//   node scripts/zones/ponce-krog-line-probe.mjs <out.json> [from] [to]
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import baseline from "../../reports/eastside-baseline/replay.json" with { type: "json" };

const [file, from = "0", to = String(Math.floor(baseline.markers.at(-1).distance))] = process.argv.slice(2);
if (!file) throw new Error("usage: node scripts/zones/ponce-krog-line-probe.mjs <out.json> [from] [to]");
const url = process.env.EASTSIDE_URL || "http://localhost:5199/";
const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
await page.goto(`${url}?level=beltline&run=free&quality=phone&look=pbr&skater=nia&mute=1&governor=0&npcs=0&peds=0&skaters=0&cars=0&fx=0`, { timeout: 180000 });
await page.waitForFunction(() => window.__atl?.ready && window.__atl.level.props?.loaded && window.__atl.skaterModel.loaded, null, { timeout: 300000 });
const hits = [];
let y = baseline.rides.south.start.position[1];
for (let s = Number(from); s <= Number(to); s += 20) {
  const part = await page.evaluate(async ({ trail, s, y }) => {
    const { pointAt } = await import("/src/playtest/trail-script.js");
    const { yawFromHeading } = await import("/src/sim/skate/controller.js");
    const THREE = await import("/@id/three");
    const a = window.__atl;
    const ground = (x, z, near) => a.level.sample(x, z, near + 1)?.height ?? near;
    const [cx, cz] = pointAt(trail, s + 10);
    const [nx, nz] = pointAt(trail, s + 11);
    // The height follows the line from the last part, so the ground under a bridge is found.
    const heights = [];
    let h = y;
    for (let m = s; m <= s + 21; m += 1) {
      const [x, z] = pointAt(trail, m);
      h = ground(x, z, h);
      heights.push(h);
    }
    a.capture.hold(12);
    a.resetSkater([cx, heights[10], cz], yawFromHeading(nx - cx, nz - cz));
    const t0 = performance.now();
    const loading = () => [2, 3, 4, 5, 6, 7].some((n) => Object.values(a.level[`zone${n}`] ?? {}).includes("loading"));
    do await a.capture.step(1); while (performance.now() - t0 < 15000 && (performance.now() - t0 < 1500 || loading()));
    const label = (o) => {
      const names = [];
      for (let q = o; q && q !== a.scene; q = q.parent) names.unshift(q.name || q.type);
      return names.join("/");
    };
    const shown = (o) => {
      for (let q = o; q; q = q.parent) if (!q.visible) return false;
      return true;
    };
    const ray = new THREE.Raycaster();
    const out = [];
    for (let i = 0; i < 20; i += 1) {
      const [ax, az] = pointAt(trail, s + i);
      const [bx, bz] = pointAt(trail, s + i + 1);
      for (const up of [0.4, 1.2]) {
        const origin = new THREE.Vector3(ax, heights[i] + up, az);
        const end = new THREE.Vector3(bx, heights[i + 1] + up, bz);
        const dir = end.clone().sub(origin);
        ray.far = dir.length();
        ray.set(origin, dir.normalize());
        const hit = ray.intersectObjects(a.scene.children, true).find((x) => shown(x.object) && x.object.isMesh && !/skater/i.test(label(x.object)));
        if (hit) out.push({ station: s + i, up, object: label(hit.object).slice(0, 140), point: hit.point.toArray().map((v) => +v.toFixed(2)), distance: +hit.distance.toFixed(2) });
      }
    }
    return { out, y: heights[20] };
  }, { trail: baseline.trail, s, y });
  y = part.y;
  hits.push(...part.out);
  if (part.out.length) console.log(s, JSON.stringify(part.out.map((x) => `${x.station} ${x.up} ${x.object.slice(-70)}`)));
}
writeFileSync(file, `${JSON.stringify({ url, from: Number(from), to: Number(to), hits }, null, 1)}\n`);
console.log(`${hits.length} hits`);
await browser.close();
