// Compare simulation samples before rounding for the human review tables.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

const raw = process.env.CONTINUITY_OUT || "reports/capture/continuity";
const report = "reports/eastside-continuity";
const read = path => JSON.parse(readFileSync(raw + "/" + path + ".json"));
const routes = ["player,run,ride,hz,seconds,metres,replayErrorM,targetXZErrorM,bonks,slides,falls,respawns,bumps,outOfView,nearestM,nearSamples,stills,maxPathErrorM"];
const observations = ["player,run,ride,kind,seconds,metres,x,y,z,surface,agent,gapM"];
const stations = ["player,ride,file,stationM,actualM,seconds,x,y,z,surface,readyZ2to7"];
const round = v => typeof v === "number" && !Number.isInteger(v) ? v.toFixed(3) : v;
const outside = ({ screen: p }) => Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1;

function review(player, mode, ride) {
  const { name, fps, total, travelled, error, end, closest, close, shots, worst } = ride;
  const samples = read(player + "-" + mode + "/" + name);
  assert.equal(samples.length, total, name);
  for (const { file } of shots) {
    assert.ok(statSync(raw + "/" + player + "-" + mode + "/" + file).size > 10000, file);
  }
  const prefix = [player, mode, name];
  const { bonks, slides, falls, respawns } = end.stats;
  // A simulation can agree with the browser and still miss the mapped
  // destination, e.g. at the original skatepark entrance.
  const target = ride.target ?? ride.expected;
  const miss = Math.hypot(target[0] - ride.finish[0], target[2] - ride.finish[2]);
  routes.push([...prefix, fps, total / fps, travelled, error, miss, bonks, slides, falls, respawns, end.bumps,
    ride.outside, closest.nearest?.gap, close, shots.length, worst.drift].map(round).join(","));
  const record = (kind, s, agent) => {
    const row = [...prefix, kind, s.t, s.m, ...s.position, s.groundId];
    row.push(agent ? agent.group + "-" + agent.id : "", agent?.gap);
    observations.push(row.map(round).join(","));
  };
  // One minimum per encounter. Centre distances are review leads, not
  // collision events. A person on another level is excluded at capture.
  let near = null;
  for (const [i, s] of samples.entries()) {
    const last = samples[i - 1];
    if (outside(s) && (!last || !outside(last))) record("offscreen", s);
    for (const key of ["bonks", "slides", "falls", "respawns"]) {
      // Report the start of a sustained contact once. The route row
      // retains the complete tick counter.
      if (s.stats[key] > (last?.stats[key] ?? 0) &&
          (last?.stats[key] ?? 0) === (samples[i - 2]?.stats[key] ?? 0)) record(key, s);
    }
    if (s.bumps > (last?.bumps ?? 0)) record("bump", s);
    const agent = s.nearest;
    if (near && (agent?.id !== near.nearest.id || agent.group !== near.nearest.group || agent.gap >= 0.55)) {
      record("proximity", near, near.nearest);
      near = null;
    }
    if (agent?.gap < 0.55 && (!near || agent.gap < near.nearest.gap)) near = s;
  }
  if (near) record("proximity", near, near.nearest);
  if (error > 0.5 || miss > 1) record("endpoint", end);
  return samples;
}

for (const [player, mode, fallback] of [
  ["nia", "loaded", "fallback"],
  ["nia", "sides", "sides-fallback"],
  ["marcus", "loaded"],
]) {
  const run = read(player + "-" + mode);
  assert.deepEqual(run.errors, []);
  assert.equal(run.results.length, mode === "sides" ? 68 : 8);
  assert.ok(run.files.every(f => f.status < 400));
  const comparison = fallback && read(player + "-" + fallback);
  if (comparison) {
    assert.deepEqual(comparison.errors, []);
    const loaded = new Set(run.files.map(f => f.path));
    assert.ok(comparison.blocked.length >= (mode === "sides" ? 35 : 30));
    for (const path of comparison.blocked) assert.ok(loaded.has(path), path);
    // Zone 1 reports via network requests only. The main trail leaves
    // five off-trail packages idle until the side-path sweep.
    const states = manifest => manifest.results.at(-1).shots.at(-1).zones.flatMap(Object.values);
    const active = states(run).filter(state => state !== "idle");
    assert.ok(active.length >= (mode === "sides" ? 32 : 27));
    assert.ok(active.every(state => state === "ready"));
    assert.deepEqual(states(comparison), states(run).map(s => s === "ready" ? "failed" : s));
    assert.deepEqual(run.results.map(r => r.name), comparison.results.map(r => r.name));
  }
  for (const [i, ride] of run.results.entries()) {
    const samples = review(player, mode, ride);
    assert.equal(ride.end.stats.falls + ride.end.stats.respawns, 0, ride.name);
    if (ride.name !== "turn--275") assert.ok(ride.error < 1, ride.name);
    if (ride.name.startsWith("turn-") || ride.name === "ralph-deck") {
      const z = ride.name === "ralph-deck" ? -275 : Number(ride.name.slice(5));
      const start = ride.start.position[2] - z;
      assert.ok(samples.some(s => (s.position[2] - z) * start < 0), ride.name);
      if (ride.name !== "turn--275") assert.ok((ride.finish[2] - z) * start > 0, ride.name);
    }
    if (ride.name === "north" || ride.name === "south") {
      assert.equal(ride.shots.length, 29);
      assert.ok(ride.error < 0.5);
      for (const shot of ride.shots) {
        assert.ok(Math.abs(shot.mark - shot.m) < 0.5);
        const ready = shot.zones.flatMap(Object.values).filter(s => s === "ready").length;
        stations.push([player, ride.name, shot.file, shot.mark, shot.m, shot.t,
          ...shot.position, shot.groundId, ready].map(round).join(","));
      }
    }
    if (!comparison) continue;
    const other = review(player, fallback, comparison.results[i]);
    assert.deepEqual(ride.shots.map(s => s.file), comparison.results[i].shots.map(s => s.file));
    assert.equal(samples.length, other.length);
    for (const [j, sample] of samples.entries()) {
      assert.equal(sample.groundId, other[j].groundId, ride.name + " ground at " + j);
      assert.deepEqual(sample.position, other[j].position, ride.name + " position at " + j);
      assert.deepEqual(sample.camera, other[j].camera, ride.name + " camera at " + j);
    }
  }
}

mkdirSync(report, { recursive: true });
assert.deepEqual(read("nia-bench").errors, []);
copyFileSync(raw + "/nia-bench.json", report + "/benchmark.json");
for (const [name, rows] of Object.entries({ routes, observations, stations })) {
  writeFileSync(report + "/" + name + ".csv", rows.join("\n") + "\n");
}
