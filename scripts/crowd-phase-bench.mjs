// Times the phases of the crowd step and the walker step in Node (#496):
// the decisions, the proximity checks and the movement, as separate numbers
// for each tick. It plays the seeded replay cases (src/playtest/
// replay-cases.js) with the pure replay (src/sim/replay.js), so each run is
// the same world.
//   node scripts/crowd-phase-bench.mjs [--runs 7] [--seed 1] [--json]
// For each tier, case and system it gives two rows: the far-step of #189
// (what the game does) and no far-step (the baseline of #189). The numbers
// are microseconds for each tick:
//   total   the step with a probe that reads the clock two times a step
//   decide, proximity, move, other   the step with the phase probe
//           (src/sim/phase-cost.js); the clock reads add to these
// Each number is the median over the runs of the mean (and of the 95th
// percentile) over the ticks of one run. The first 120 ticks are a warm-up.
// "same record": each run of a row gave the same replay digest.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createLevelEnv } from "../src/level/ground.js";
import { REPLAY_CASES, REPLAY_LEVEL, replayCase } from "../src/playtest/replay-cases.js";
import { PHASES, createPhaseCost, phaseSummary } from "../src/sim/phase-cost.js";
import { PED_COUNT, PED_RADIUS } from "../src/sim/peds.js";
import { createReplayWorld, runReplay } from "../src/sim/replay.js";

const args = process.argv.slice(2);
const arg = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f);
const runs = Number(arg("runs", "7"));
const seed = Number(arg("seed", "1"));
const WARM = 120;
const ROOT = resolve(import.meta.dirname, "..");
const level = JSON.parse(readFileSync(resolve(ROOT, `levels/${REPLAY_LEVEL}/level.json`), "utf8"));
const env = createLevelEnv(level);
const now = () => performance.now();
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const us = (ms) => Math.round(ms * 10000) / 10;

// A probe that takes only the total of a step: begin() opens it and the
// afterStep() of the replay closes it.
function totalProbe() {
  const rows = [];
  let t0 = 0;
  return {
    begin() {
      t0 = now();
    },
    mark() {},
    end() {
      rows.push({ decide: 0, proximity: 0, move: 0, other: now() - t0 });
    },
    rows: () => rows,
  };
}

const out = [];
for (const tier of ["phone", "low", "high"]) {
  for (const id of Object.keys(REPLAY_CASES)) {
    const c = replayCase(level, env, id);
    // The crowd world has no walkers, so the walker step is not in the time
    // of the crowd step. The traffic is off: it is not a part of #496.
    const worlds = {
      crowd: createReplayWorld(level, { seed, parts: { peds: false, traffic: false } }),
      peds: createReplayWorld(level, { seed, pedCount: PED_COUNT[tier], pedRadius: PED_RADIUS[tier], parts: { traffic: false } }),
    };
    for (const system of ["crowd", "peds"]) {
      // The crowd does not change with the tier: one set of rows.
      if (system === "crowd" && tier !== "phone") continue;
      const world = worlds[system];
      for (const farStep of [true, false]) {
        const far = farStep ? {} : { [system]: [] };
        const perRun = { total: [], totalP95: [] };
        for (const phase of PHASES) {
          perRun[phase] = [];
          perRun[`${phase}P95`] = [];
        }
        const digests = new Set();
        for (let r = 0; r < runs; r += 1) {
          const total = totalProbe();
          // The crowd steps before the walkers, so afterStep() would add the
          // walker step to a crowd total; the crowd world has no walkers.
          const a = runReplay(world, { script: c.script, start: c.start, far, probes: { [system]: total }, afterStep: () => total.end() });
          const probe = createPhaseCost(now);
          const b = runReplay(world, { script: c.script, start: c.start, far, probes: { [system]: probe } });
          digests.add(a.record.digest.all).add(b.record.digest.all);
          const t = phaseSummary(total.rows(), WARM);
          perRun.total.push(t.sum.mean);
          perRun.totalP95.push(t.sum.p95);
          const s = phaseSummary(probe.rows(), WARM);
          for (const phase of PHASES) {
            perRun[phase].push(s[phase].mean);
            perRun[`${phase}P95`].push(s[phase].p95);
          }
        }
        const row = { tier: system === "crowd" ? "all" : tier, case: id, system, agents: system === "crowd" ? world.crowd.npcs.length : PED_COUNT[tier], farStep, ticks: c.frames - WARM, sameRecord: digests.size === 1, digest: [...digests][0] };
        for (const [key, values] of Object.entries(perRun)) row[key] = us(median(values));
        const sum = PHASES.reduce((acc, phase) => acc + median(perRun[phase]), 0);
        row.decideShare = Math.round((median(perRun.decide) / sum) * 100);
        out.push(row);
      }
    }
  }
}

if (args.includes("--json")) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`node ${process.version}, ${runs} runs, seed ${seed}; microseconds for each tick: mean (p95)`);
  console.log("| Tier | Case | System | Agents | Far-step | Total | Decide | Proximity | Move | Other | Decide share | Same record | Digest |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  const cell = (row, key) => `${row[key]} (${row[`${key}P95`]})`;
  for (const row of out) {
    console.log(`| ${row.tier} | ${row.case} | ${row.system} | ${row.agents} | ${row.farStep ? "on" : "off"} | ${cell(row, "total")} | ${PHASES.map((phase) => cell(row, phase)).join(" | ")} | ${row.decideShare} % | ${row.sameRecord ? "yes" : "NO"} | ${row.digest} |`);
  }
}
