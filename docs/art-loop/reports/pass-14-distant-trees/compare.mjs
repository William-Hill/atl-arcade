// From the worktree root, pass the absolute scratch directory last.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const out = fileURLToPath(new URL(".", import.meta.url));
const input = process.argv[2];
const read = name => JSON.parse(readFileSync(input + "/" + name + ".json"));
const save = (name, data) => writeFileSync(out + name + ".json", JSON.stringify(data));
const rides = {};
const views = {};
const pans = {};
for (const tier of ["high", "phone"]) {
  const mode = tier === "high" ? "default" : "phone";
  const paired = [];
  for (const version of ["before", "after"]) {
    const key = version + "-" + tier;
    const ride = read(key + "/bench");
    const frames = ride.rides.flatMap(stop => stop.timing.samples);
    const ms = frames.map(f => f[0]).sort((a,b) => a-b);
    const mean = i => frames.reduce((sum, f) => sum + f[i], 0) / frames.length;
    const percentile = q => ms[Math.ceil(q * ms.length) - 1];
    ride.summary = {
      fps: 1000 / mean(0), p95: percentile(.95), p99: percentile(.99),
      worst: ms.at(-1), over25: ms.filter(m => m > 25).length, calls: mean(1), triangles: mean(2),
    };
    console.log(key, ride.ready, ride.loaded, ride.summary);
    assert.deepEqual(ride.errors, []);
    assert.equal(ms.length, 1260);
    if (version === "after") {
      const path = run => run.rides.map(({ s, timing }) => [s, timing.start, timing.end, timing.cam]);
      assert.deepEqual(path(ride), path(rides["before-" + tier]));
    }
    rides[key] = ride;
    const dir = version + "-" + mode;
    const { shots, ...meta } = read(dir + "/shots");
    assert.deepEqual(meta.errors, []);
    const motion = existsSync(input + "/" + dir + "/pan.json") ? read(dir + "/pan").shots : shots;
    const pan = motion.filter(s => s.id.startsWith("pan-"));
    assert.equal(pan.length, 180);
    for (const frame of pan) {
      assert.deepEqual(frame.layer, pan[0].layer);
      assert.deepEqual(frame.fade, pan[0].fade);
    }
    paired.push(pan);
    const selected = shots.filter(s => ["overview", "slope", "ridge-225"].includes(s.id));
    views[key] = { ...meta, shots: selected };
    for (const { id } of selected) {
      if (tier === "phone" && id !== "overview") continue;
      copyFileSync(input + "/" + dir + "/" + id + ".jpg", out + key + "-" + id + ".jpg");
    }
  }
  assert.deepEqual(paired[0].map(f => f.camera), paired[1].map(f => f.camera));
  const high = tier === "high";
  const rect = high ? { left: 0, top: 270, width: 1280, height: 144 }
    : { left: 0, top: 146, width: 844, height: 78 };
  const changes = [];
  for (const { id } of paired[0]) {
    const [a,b] = await Promise.all(["before", "after"].map(v =>
      sharp(input + "/" + v + "-" + mode + "/" + id + ".jpg").extract(rect).greyscale().raw().toBuffer()));
    let count = 0;
    for (let i = 0; i < a.length; ++i) if (Math.abs(a[i] - b[i]) > 20) count++;
    changes.push(count);
  }
  pans[tier] = { rect, changes, before: paired[0][0].layer, after: paired[1][0].layer };
  const files = ["before", "after"].flatMap(v => ["-framerate", "30", "-i", input + "/" + v + "-" + mode + "/pan-%03d.jpg"]);
  const filter = high ? "[0:v]crop=1280:320:0:178[a];[1:v]crop=1280:320:0:178[b];[a][b]vstack" : "vstack";
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...files, "-filter_complex", filter,
    "-c:v", "libx264", "-threads", "3", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out + tier + ".mp4"]);
}
for (const [dir, ids] of [["after-off", ["overview", "slope", "ridge-225"]],
  ["after-trial", ["ridge-225"]], ["after-default", ["clear-overview"]], ["after-spring", ["overview"]]]) {
  const { shots, ...meta } = read(dir + "/shots");
  assert.deepEqual(meta.errors, []);
  views[dir] = { ...meta, shots: shots.filter(s => ids.includes(s.id)) };
  for (const id of ids) copyFileSync(input + "/" + dir + "/" + id + ".jpg", out + dir + "-" + id + ".jpg");
}
for (const version of ["before", "after"]) {
  const key = "repeat-" + version;
  const ride = read(key + "/bench");
  assert.deepEqual(ride.errors, []);
  assert.equal(ride.props.farTrees.far, version === "before" ? 450 : 650);
  const { samples, ...pose } = ride.rides[0].timing;
  const { samples: first, ...original } = rides[version + "-high"].rides[0].timing;
  assert.deepEqual(pose, original);
  assert.equal(samples.length, first.length);
  rides[key] = ride;
}
save("rides", rides);
save("views", { views, pans });
