import { withReplayPage } from "./browser.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = "reports/capture/stride";
const bankhead = process.argv.includes("--bankhead");
const dance = bankhead || process.argv.includes("--dance");
const report = bankhead ? "bankhead" : dance ? "dance" : "eval";
const movie = bankhead ? "bankhead" : dance ? "snap-lean" : "marcus";
const { holdout, weights, fit, clip } = JSON.parse(readFileSync(join(dir, report + ".json")));
const scenario = holdout.find(run => dance ? run.bpm === 90 : run.name === "carve");
const variants = ["original", dance ? "fixed" : "manual", "model"];
const takes = bankhead ? ["side", "front"] : dance ? ["front", "back"] : ["back", "front"];
const frames = mkdtempSync(join(tmpdir(), "stride-"));
try {
  await withReplayPage(async page => {
    await page.exposeFunction("saveFrame", (variant, name, index, data) => {
      if (!variants.includes(variant) || !takes.includes(name) || !Number.isInteger(index)) throw Error("Invalid frame");
      writeFileSync(join(frames, variant + "-" + name + "-" + index + ".jpg"), Buffer.from(data, "base64"));
    });
    await page.evaluate(async args => {
      const { renderComparison } = await import("/scripts/stride/video.js");
      await renderComparison(args);
    }, { scenario: { ...scenario, clip }, weights, fit, variants });
  });

  const inputs = takes.flatMap(name => variants.flatMap(variant =>
    ["-framerate", "30", "-i", join(frames, variant + "-" + name + "-%d.jpg")]));
  const danceName = bankhead ? "Bankhead Bounce" : "Snap Lean";
  const titles = dance
    ? takes.map(view => danceName + "    /    90 BPM    /    " + view)
    : ["Push into a turn    /    Normal speed", "Push into a turn    /    Half speed"];
  const labels = bankhead
    ? ["BEFORE  /  Current gameplay", "AFTER  /  Forward and back", "AFTER  /  Forward and back + ML"]
    : dance
    ? ["BEFORE  /  Current gameplay", "AFTER  /  Fixed elbow bend", "AFTER  /  Fixed bend + ML"]
    : ["Before  /  Current gameplay", "After  /  Hand corrections", "After  /  Hand corrections + ML"];
  const compose = titles.map((title, i) => {
    const streams = variants.map((_, j) => "[" + (i * 3 + j) + ":v]").join("");
    return [
      streams + "xstack=inputs=3:layout=0_0|440_0|880_0:fill=white",
      "pad=1376:686:40:106:white",
      ...labels.map((label, j) => `drawtext=text='${label}':x=${40 + 440 * j}:y=75:fontsize=18`),
      `drawtext=text='Marcus    /    ${title}':x=40:y=34:fontsize=23`,
      `setpts=${!dance && i === 1 ? 2 : 1}*(PTS-STARTPTS)[take${i}]`,
    ].join(",");
  });
  compose.push("[take0][take1]concat=n=2:v=1:a=0,fps=30");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", compose.join(";"), "-pix_fmt", "yuv420p",
    "-c:v", "libx264", "-crf", "16", "-movflags", "+faststart", join(dir, movie + ".mp4")]);
} finally {
  rmSync(frames, { recursive: true, force: true });
}
