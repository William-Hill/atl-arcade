import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { withReplayPage } from "./browser.mjs";
import { accents, danceScore } from "./dance-score.mjs";

const training = [{ bpm: 85, speed: 9 }, { bpm: 110, speed: 8 }, { bpm: 135, speed: 7 }];
const holdout = [{ bpm: 90, speed: 9 }, { bpm: 115, speed: 8 }, { bpm: 130, speed: 7.5 }];
const dir = "reports/capture/stride";
mkdirSync(dir, { recursive: true });

await withReplayPage(async page => {
  const run = (small, scenario, variant, fit) => page.evaluate(async args => {
    const { danceReplay } = await import("/scripts/stride/dance.js");
    return danceReplay(args.small, args.scenario, args.variant, args.fit);
  }, { small, scenario, variant, fit });
  const poses = [];
  for (const scenario of training) {
    const frames = await run(false, scenario, "manual");
    for (const { dip } of accents(frames, scenario.bpm)) {
      poses.push(...frames.slice(dip - 3, dip + 4).map(frame => frame.inputs));
    }
  }
  const fit = spawnSync("python3", ["scripts/stride/dance-fit.py"], { input: JSON.stringify(poses), encoding: "utf8" });
  if (fit.status !== 0) throw fit.error ?? Error(fit.stderr);
  const report = { training, holdout, fit: JSON.parse(fit.stdout), runs: [] };
  for (const rig of ["desktop", "phone"]) {
    for (const scenario of holdout) {
      const scores = {};
      let original;
      for (const variant of ["original", "manual", "fixed", "model"]) {
        const frames = await run(rig === "phone", scenario, variant, report.fit);
        original ??= frames;
        scores[variant] = danceScore(frames, original, scenario.bpm);
      }
      const { manual, fixed, model } = scores;
      const candidates = [fixed, model];
      const checks = {
        pose: model.meanErrorCm < fixed.meanErrorCm && fixed.meanErrorCm < manual.meanErrorCm
          && manual.meanErrorCm < scores.original.meanErrorCm,
        timing: candidates.every(s => s.peakOffsetMs <= 100),
        speed: candidates.every(s => s.peakSpeed <= manual.peakSpeed * 1.3),
        acceleration: candidates.every(s => s.peakAcceleration <= manual.peakAcceleration * 1.5),
        skates: Object.values(scores).every(s => s.skateDeltaMm < 0.01 && s.yawDelta < 0.00001),
      };
      const gainOverFixedCm = fixed.meanErrorCm - model.meanErrorCm;
      report.runs.push({ rig, ...scenario, scores, checks, gainOverFixedCm });
      console.log(rig, scenario.bpm, checks, { gainOverFixedCm });
      console.table(scores);
      if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
    }
  }
  writeFileSync(dir + "/dance.json", JSON.stringify(report, null, 2) + "\n");
});
