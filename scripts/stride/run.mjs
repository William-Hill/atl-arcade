import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { withReplayPage } from "./browser.mjs";
import { gates, score } from "./score.mjs";

// Initial speed (m/s), then [60 Hz ticks, push held, steering].
// Split entire runs, including the glide and recovery, before fitting.
const training = [2, 5, 8].flatMap(speed => [-0.8, 0, 0.8].map((turn, index) => ({
  speed, steps: [[36 + 5 * speed + index * 7, true, 0], [49, false, turn], [40, true, -turn / 2], [48, false, 0]],
})));
const regression = [
  { name: "glide", speed: 2.5, steps: [[91, true, 0], [60, false, 0], [51, true, 0], [50, false, 0]] },
  { name: "left", speed: 4, steps: [[87, true, 0], [52, false, 0.7], [39, true, 0], [62, false, 0]] },
  { name: "right", speed: 7, steps: [[62, true, -0.25], [56, false, -0.9], [51, true, 0], [48, false, 0]] },
  { name: "slalom", speed: 5.5, steps: [[47, true, 0], [36, false, 0.65], [41, false, -0.75], [39, true, 0.15], [42, false, 0.6]] },
  { name: "taps", speed: 3, steps: [[31, true, 0], [10, false, 0], [21, true, 0], [17, false, -0.45], [37, true, 0], [61, false, 0]] },
  { name: "fast", speed: 9, steps: [[43, true, 0], [43, false, -1], [25, true, -0.3], [71, false, 0.5]] },
];
// Fresh confirmation after fixing a heading spike found on the tap run.
const holdout = [
  { name: "push-glide", speed: 3.8, steps: [[98, true, 0], [57, false, 0], [48, true, 0], [53, false, 0]] },
  { name: "carve", speed: 6.3, steps: [[74, true, 0], [47, false, -0.72], [56, true, 0], [63, false, 0.85]] },
  { name: "quick-release", speed: 4.5, steps: [[27, true, 0], [14, false, -0.4], [19, true, 0], [12, false, 0], [46, true, 0], [53, false, 0.68]] },
  { name: "switchback", speed: 8.5, steps: [[38, true, 0.1], [37, false, 0.92], [54, false, -0.83], [42, true, 0], [60, false, 0]] },
];
const output = "reports/capture/stride";
const variants = ["original", "manual", "model"];

await withReplayPage(async page => {
  const run = (small, variant, scenarios, weights) => page.evaluate(async args => {
    const { replay } = await import("/scripts/stride/replay.js");
    const runs = [];
    for (const scenario of args.scenarios) runs.push(await replay(args.small, scenario, args.variant, args.weights));
    return runs;
  }, { small, variant, scenarios, weights });

  const trainingRuns = await run(false, "manual", training);
  const fit = spawnSync("python3", ["scripts/stride/fit.py"], { input: JSON.stringify(trainingRuns), encoding: "utf8" });
  if (fit.status !== 0) throw fit.error ?? Error(fit.stderr);
  const weights = JSON.parse(fit.stdout);
  const report = { trainingRuns: training.length, trainingFrames: trainingRuns.flat().length, weights, regression, holdout, rigs: {} };
  for (const rig of ["desktop", "phone"]) {
    const scenarios = [...holdout, ...regression];
    let original;
    const overall = {};
    const cases = {};
    const stress = {};
    for (const variant of variants) {
      const runs = await run(rig === "phone", variant, scenarios, variant === "model" ? weights : null);
      if (variant === "original") original = runs;
      overall[variant] = score(runs.slice(0, holdout.length), original.slice(0, holdout.length));
      stress[variant] = score(runs.slice(holdout.length), original.slice(holdout.length));
      for (const [i, scenario] of scenarios.entries()) {
        cases[scenario.name] ??= {};
        cases[scenario.name][variant] = score([runs[i]], [original[i]]);
      }
    }
    const checks = gates(overall);
    const stressChecks = gates(stress);
    report.rigs[rig] = { overall, stress, cases, checks, stressChecks };
    console.log(rig, { checks, stressChecks });
    console.table(overall, ["slip", "slip95", "hip95", "peakYaw", "lost", "p95Ms"]);
    if (![...Object.values(checks), ...Object.values(stressChecks)].every(Boolean)) process.exitCode = 1;
  }
  mkdirSync(output, { recursive: true });
  writeFileSync(output + "/eval.json", JSON.stringify(report, null, 2) + "\n");
  console.log(output + "/eval.json");
});
