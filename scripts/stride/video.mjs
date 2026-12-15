import { withReplayPage } from "./browser.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = "reports/capture/stride";
const { holdout, weights } = JSON.parse(readFileSync(dir + "/eval.json"));
const scenario = holdout.find(run => run.name === "carve");
const variants = ["original", "manual", "model"];
const frames = mkdtempSync(join(tmpdir(), "stride-"));
const count = scenario.steps.reduce((sum, step) => sum + step[0], 0) / 2;
try {
  await withReplayPage(async page => {
    await page.exposeFunction("saveFrame", (variant, index, data) => {
      if (!variants.includes(variant) || !Number.isInteger(index)) throw Error("Invalid frame");
      writeFileSync(join(frames, variant + "-" + index + ".jpg"), Buffer.from(data, "base64"));
    });
    await page.evaluate(async ({ scenario, weights }) => {
      const { renderComparison } = await import("/scripts/stride/video.js");
      await renderComparison(scenario, weights);
    }, { scenario, weights });
  });

  const inputs = variants.flatMap(name => ["-framerate", "30", "-i", join(frames, name + "-%d.jpg")]);
  const compose = [
    "xstack=inputs=3:layout=0_0|440_0|880_0:fill=white",
    "pad=1376:686:40:106:white",
    "drawtext=text='Before  /  Current gameplay':x=40:y=75:fontsize=18",
    "drawtext=text='After  /  Hand corrections':x=480:y=75:fontsize=18",
    "drawtext=text='After  /  Hand corrections + ML':x=920:y=75:fontsize=18",
    "split[full][slow];[full]trim=end_frame=" + count + ",drawtext=text='Marcus    /    Push into a turn    /    Normal speed':x=40:y=34:fontsize=23[a];" +
    "[slow]trim=start_frame=" + count + ",setpts=2*(PTS-STARTPTS),drawtext=text='Marcus    /    Push into a turn    /    Half speed':x=40:y=34:fontsize=23[b];" +
    "[a][b]concat=n=2:v=1:a=0,fps=30",
  ].join(",");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", compose, "-pix_fmt", "yuv420p",
    "-c:v", "libx264", "-crf", "16", "-movflags", "+faststart", dir + "/marcus.mp4"]);
} finally {
  rmSync(frames, { recursive: true, force: true });
}
