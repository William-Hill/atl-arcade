import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withReplayPage } from "./browser.mjs";
import { stompScore } from "./dance-score.mjs";

const render = process.argv.includes("--video");
const dir = "reports/capture/stride";
mkdirSync(dir, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), "stomp-"));
try {
  await withReplayPage(async page => {
    await page.exposeFunction("saveFrame", (view, tick, jpeg) => {
      if (!["front", "angle"].includes(view) || !Number.isInteger(tick)) throw Error("Invalid frame");
      writeFileSync(join(scratch, view + tick + ".jpg"), Buffer.from(jpeg, "base64"));
    });
    for (const small of [false, true]) {
      for (const bpm of [90, 100, 115, 130]) {
        const frames = await page.evaluate(async args => {
          const { stompReplay } = await import("/scripts/stride/stomp-replay.js");
          return stompReplay(args.small, args.bpm, args.render);
        }, { small, bpm, render: render && !small && bpm === 100 });
        const checks = stompScore(frames);
        console.log(small ? "phone" : "desktop", bpm, checks);
        if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
      }
    }
  });
  if (render) {
    const inputs = ["front", "angle"].flatMap(view =>
      ["-stream_loop", "3", "-framerate", "60", "-i", join(scratch, view + "%d.jpg")]);
    const compose = [
      "xstack=inputs=2:layout=0_0|576_0:fill=white",
      "pad=1208:682:40:102:white",
      "drawtext=text='Marcus    /    A-Town Stomp    /    100 BPM':x=40:y=32:fontsize=22",
      "drawtext=text='Front':x=40:y=72:fontsize=16",
      "drawtext=text='Three-quarter view':x=616:y=72:fontsize=16",
    ].join(",");
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", compose,
      "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "15", "-movflags", "+faststart", join(dir, "a-town-stomp.mp4")]);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
