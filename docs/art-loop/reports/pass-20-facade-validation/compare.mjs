// Run after both capture sets. See README for commands.
import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";

const work = process.argv[2];
const read = file => JSON.parse(readFileSync(resolve(work, file)));
const output = file => resolve(import.meta.dirname, file);
const results = { geometry: read("before-geometry.json"), tiers: {}, cameras: {} };
assert.deepEqual(read("after-geometry.json"), results.geometry);

function timing(run) {
  const frames = Object.values(run.rides).flatMap(ride => ride.timing.intervals).sort((a, b) => a - b);
  assert.equal(frames.length, 1260);
  const rank = p => frames[Math.ceil(p * frames.length) - 1];
  return {
    readyMs: Math.round(run.ready), loadedMs: Math.round(run.loaded), frames: frames.length,
    fps: +(1000 * frames.length / frames.reduce((a, b) => a + b, 0)).toFixed(2),
    p95: rank(.95), p99: rank(.99), worst: frames.at(-1), over25: frames.filter(ms => ms > 25).length,
    warnings: run.warnings,
  };
}

for (const tier of ["high-pbr", "phone-pbr"]) {
  const data = results.tiers[tier] = {};
  for (const mode of ["bench", "ride"]) {
    const [a,b] = ["before","after"].map(rev => read(`${rev}/${tier}/${mode}.json`));
    for (const run of [a,b]) {
      assert.deepEqual(run.errors, []);
      assert.equal(run.kit.loaded, tier === "high-pbr");
    }
    for (const k of ["gpu","version","viewport","query","render"]) {
      assert.deepEqual(b[k], a[k]);
      data[k] = a[k];
    }
    for (const [name,ride] of Object.entries(a.rides)) {
      const after = b.rides[name];
      assert.equal(ride.end.tick, 480);
      for (const k of ["cam","pos","tick","kit"]) assert.deepEqual(after.end[k], ride.end[k]);
      if (mode === "bench") for (const k of ["start","cam","kit"]) assert.deepEqual(after.timing[k], ride.timing[k]);
    }
    if (mode === "bench") {
      data.before = timing(a);
      data.after = timing(b);
    } else {
      data.matched = Object.keys(a.shots).length;
      assert.equal(data.matched, 24);
      for (const [key,shot] of Object.entries(a.shots)) {
        for (const k of ["cam","pos","tick","kit","depth"]) assert.deepEqual(b.shots[key][k], shot[k], tier+" "+key+" "+k);
      }
      data.south180 = a.shots.south180;
      for (const rev of ["before","after"]) copyFileSync(resolve(work,rev,tier,"south180.jpg"),output(`${tier}-${rev}.jpg`));
    }
  }
}

function changed(a,b) {
  let pixels = 0;
  assert.equal(a.length,1280 * 720 * 3);
  assert.equal(a.length,b.length);
  for (let i=0; i<a.length; i+=3) {
    if (Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2])) > 24) pixels++;
  }
  return pixels / (a.length / 3);
}

const cameras = ["venkmans-street","signal-house-mid","overline-mid","inman-house-street"];
const tiles = [];
for (const [row,cam] of cameras.entries()) {
  const images = [];
  for (const rev of ["before","after"]) {
    for (const variant of ["default","sample"]) {
      const shot = sharp(resolve(work,rev,"facades",cam+"-"+variant+".png")).removeAlpha();
      images.push(await shot.clone().raw().toBuffer());
      tiles.push({ input: await shot.resize(352,198).png().toBuffer(), left:(images.length-1)*352, top:row*198 });
    }
  }
  const [a,b,c,d] = images;
  const metrics = results.cameras[cam] = {
    liveDelta: changed(a,c), sampleDelta: changed(b,d), effectBefore: changed(a,b), effectAfter: changed(c,d),
  };
  const repeat = resolve(work,"repeat","facades");
  if (existsSync(repeat)) {
    const pixels = variant => sharp(resolve(repeat,cam+"-"+variant+".png")).removeAlpha().raw().toBuffer();
    metrics.repeatLiveDelta = changed(c,await pixels("default"));
    metrics.repeatSampleDelta = changed(d,await pixels("sample"));
    assert.ok(metrics.repeatLiveDelta < 0.001 && metrics.repeatSampleDelta < 0.001, cam + " repeat stability");
  }
  assert.ok(metrics.liveDelta < 0.001, cam + " live parity");
  assert.ok(metrics.effectBefore > 0.01 && metrics.effectAfter > 0.01, cam + " rule effect");
}
await sharp({create:{width:1408,height:792,channels:3,background:"black"}}).composite(tiles).jpeg({quality:88}).toFile(output("facades.jpg"));
// Native resolution at the Inman eaves, before above after.
const eaves = [];
for (const rev of ["before","after"]) {
  const input = await sharp(resolve(work,rev,"facades","inman-house-street-sample.png"))
    .extract({left: 20, top: 195, width: 780, height: 180}).png().toBuffer();
  eaves.push({input, top: eaves.length * 180, left: 0});
}
await sharp({create:{width:780,height:360,channels:3,background:"black"}}).composite(eaves).png().toFile(output("eaves.png"));
writeFileSync(output("measurements.json"),JSON.stringify(results,null,2)+"\n");
console.table(results.cameras);
