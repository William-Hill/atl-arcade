// #477. Repeat both riders' planned inputs against the run logic and parked
// cars. Browser visibility and crowd checks are separate.
// Usage: node scripts/zones/verify-v1-rides.mjs [output-directory]
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { plans, planEnv, TRAIL_METERS } from "./ponce-krog-plans.mjs";
import { sideRides } from "./continuity-routes.mjs";
import { level } from "./eastside-zone-6/geometry.mjs";
import { createSkaterEnv } from "../../src/sim/skate/skater.js";
import { createRun, stepRun } from "../../src/sim/skate/run.js";
import { bodyFor, skateFor } from "../../src/sim/skate/body.js";

const env = planEnv();
const round = x => Math.round(x * 1000) / 1000;
// Retain the original 30 cm comparison to the unguided side rides as
// well as checking replay accuracy against each rider's actual plan.
const originalEnds = new Map(sideRides().map(r => [r.name, r.expected.map(round)]));
const rows = [];
for (const skater of ["nia", "marcus"]) {
  const skaterEnv = { ...createSkaterEnv(level), skater, skate: skateFor(bodyFor(skater)) };
  const rides = plans(skater);
  assert.equal(new Set(rides.map(r => r.name)).size, 81, skater);
  for (const r of rides) {
    let run = createRun(level, r.start);
    run.skater.speed = r.speed ?? 0;
    let meters = 0;
    const hits = [];
    for (const entry of r.script) for (let t = 0; t < entry.frames; t++) {
      const [x, , z] = run.skater.position;
      run = stepRun(run, entry.input ?? {}, 1 / 60, env, skaterEnv);
      const s = run.skater;
      meters += Math.hypot(s.position[0] - x, s.position[2] - z);
      if (s.bonked || s.respawned || s.justFell) {
        hits.push({ t: round(run.tick / 60), position: s.position.map(round) });
      }
    }
    const end = run.skater.position;
    const error = Math.hypot(...end.map((x, i) => x - r.expected[i]));
    const reference = r.group === "side" ? originalEnds.get(r.name) : r.expected;
    const referenceError = Math.hypot(...end.map((x, i) => x - reference[i]));
    rows.push({
      skater, name: r.name, group: r.group, meters: round(meters), ticks: run.tick,
      end: end.map(round), error, referenceError, stats: run.skater.stats, hits: hits.slice(0, 5),
    });
  }
}
const out = process.argv[2] || "e2e/.output/verify-v1-rides";
mkdirSync(out, { recursive: true });
writeFileSync(out + "/routes.json", JSON.stringify(rows, null, 2) + "\n");
assert.equal(rows.length, 162);
for (const r of rows) {
  const ride = r.skater + " " + r.name;
  if (r.group === "main") assert.ok(r.meters > TRAIL_METERS - 10, ride + " ended early");
  assert.ok(r.error <= 0.3, ride + " missed by " + r.error + " m");
  assert.ok(r.referenceError <= 0.3, ride + " missed its original finish by " + r.referenceError + " m");
  assert.ok(!r.hits.length && !r.stats.bonks && !r.stats.falls && !r.stats.respawns, ride);
}
console.log(rows.length, "runs within 30 cm without bonks, falls or respawns");
