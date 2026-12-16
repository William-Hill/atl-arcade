// Run after capture.mjs. Check pairs before publishing evidence.
import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.argv[2];
const out = import.meta.dirname;
const raw = {};
const shots = {
  "high-pbr": ["irwin", "market", "lake", "trail", "south180", "west240", "east360",
    "lod29", "lod31", "lod34", "lod36", "tile119", "tile121"],
  "high-toon": ["irwin", "lake"],
  "phone-pbr": ["south180", "west240"],
  "phone-toon": ["irwin"],
};

function stats(intervals) {
  const ms = [...intervals].sort((a,b) => a-b);
  const p = fraction => ms[Math.ceil(fraction * ms.length)-1];
  return {
    frames: ms.length,
    fps: +(1000 * ms.length / ms.reduce((a,b) => a+b, 0)).toFixed(2),
    p95: p(0.95), p99: p(0.99), max: ms.at(-1), over25: ms.filter(t => t>25).length,
  };
}

for (const [tier, keys] of Object.entries(shots)) {
  const pair = raw[tier] = {};
  for (const mode of tier.endsWith("pbr") ? ["fixed","ride","bench"] : ["fixed"]) {
    function read(rev) {
      const run = JSON.parse(readFileSync(resolve(root,rev,tier,mode+".json")));
      assert.deepEqual(run.errors,[]);
      assert.equal(run.kit.loaded,tier==="high-pbr");
      if (mode==="bench") {
        run.stats = stats(Object.values(run.rides).flatMap(r => r.timing.intervals));
        assert.equal(run.stats.frames,1260);
        console.log(tier,rev,run.ready,run.loaded,run.stats);
      }
      return run;
    }
    const a = read("before");
    const b = read("after");
    pair[mode] = {before:a,after:b};
    assert.deepEqual(Object.keys(b.shots), Object.keys(a.shots));
    assert.deepEqual(Object.keys(b.rides), Object.keys(a.rides));
    assert.equal(Object.keys(a.shots).length, mode === "fixed" ? 11 : mode === "ride" ? 24 : 0);
    assert.equal(Object.keys(a.rides).length, mode === "fixed" ? 0 : 3);
    for (const key of ["gpu","version","viewport","query","render"]) assert.deepEqual(b[key],a[key]);
    for (const [key,shot] of Object.entries(a.shots)) {
      const end = b.shots[key];
      for (const k of ["cam","pos","kit"]) assert.deepEqual(end[k],shot[k],tier+" "+key+" "+k);
      if (mode==="ride") assert.equal(end.tick,shot.tick);
      if (tier.startsWith("phone")) assert.deepEqual(end.depth,shot.depth);
      if (mode==="fixed" && tier.startsWith("high")) {
        // Both tiles are in range except at 121 m from Lake.
        const irwin = tier==="high-pbr" ? 1290 : 1560;
        assert.equal(end.depth.nearTriangles-shot.depth.nearTriangles,irwin+(key==="tile121"?0:1440));
      }
    }
    for (const [name,ride] of Object.entries(a.rides)) {
      const after = b.rides[name];
      for(const k of ["start","expected"]) assert.deepEqual(after[k],ride[k]);
      for(const k of ["pos","cam","tick","kit"]) assert.deepEqual(after.end[k],ride.end[k]);
      assert.equal(after.end.tick,480);
      if (mode==="bench") for (const k of ["start","cam","kit"]) assert.deepEqual(after.timing[k],ride.timing[k]);
    }
  }
  for (const key of keys) for (const rev of ["before","after"]) {
    copyFileSync(resolve(root,rev,tier,key+".jpg"),resolve(out,tier+"-"+key+"-"+rev+".jpg"));
  }
}
for (const key of ["irwin","lake"]) {
  const trial = resolve(root,"trial","high-pbr",key+".jpg");
  if (existsSync(trial)) copyFileSync(trial,resolve(out,key+"-first.jpg"));
}
writeFileSync(resolve(out,"measurements.json"), JSON.stringify(raw)+"\n");
