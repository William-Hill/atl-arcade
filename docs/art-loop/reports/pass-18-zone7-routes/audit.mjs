import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plans } from "../../../../scripts/zone7/routes.mjs";
import { level } from "../../../../scripts/zone7/geometry.mjs";
import { edgeFence, fenceDistance } from "../../../../src/level/edge-fence.js";
import { projectOnLine } from "../../../../src/playtest/trail-script.js";

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)));
const qa = read("../../../../reports/zone7/replay.json");
const fence = edgeFence(level.bounds);
assert.deepEqual(Object.keys(qa.rides).sort(), Object.keys(plans).filter(n => n !== "comparison").sort());
for (const [name, build] of Object.entries(plans)) {
  const plan = build();
  const ride = name === "comparison" ? qa.comparison : qa.rides[name];
  const end = ride.end ?? ride.samples.at(-1).position;
  const clearance = fenceDistance(fence, end[0], end[2]);
  const error = Math.hypot(...end.map((v, i) => v - plan.expected[i]));
  const drift = ride.offTrack ?? Math.max(...ride.samples.map(({ position: [x, , z] }) => projectOnLine(plan.line, x, z).d));
  assert.deepEqual(ride.start ?? ride.spawn, plan.spawn, name);
  assert.equal(ride.startSpeed, plan.speed, name);
  // JSON serializes rounded steering values of -0 as 0.
  assert.deepEqual(ride.input, JSON.parse(JSON.stringify(plan.script)), name);
  assert.equal(ride.frames, plan.frames, name);
  assert.equal(ride.meters, plan.station, name);
  assert.ok(error < 0.01 && clearance > 0 && drift <= 1.65, name);
  if (ride.stats) {
    assert.equal(ride.stats.falls, 0);
    assert.equal(ride.stats.respawns, 0);
  }
  console.log(name, { frames: ride.frames, z: end[2], clearance, error, drift });
}

const before = read("before-rides.json"), after = read("after-rides.json");
for (const tier of ["high", "phone"]) {
  const a = before.tiers[tier], b = after.tiers[tier];
  for (const key of ["viewport", "query", "gpu", "poses", "end"]) assert.deepEqual(a[key], b[key], key);
  for (const pose of b.poses) {
    assert.deepEqual(pose.position, qa.comparison.samples[pose.frame - 1].position);
  }
  console.log(tier, "matched", b.poses.length, "poses");
}
