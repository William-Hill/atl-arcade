// Offline delivery copy for #437. The source capture directory stays intact.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [source, out, ...rest] = process.argv.slice(2);
assert.ok(source && out && !rest.length, "Usage: node scripts/eastside-preview.mjs MASTER NEW_FOLDER");
const details = JSON.parse(readFileSync(join(source, "provenance.json"), "utf8"));
const file = "made-on-the-eastside.mp4";
const master = resolve(source, file);
const preview = resolve(out, file);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const count = 900;
assert.equal(details.video.file, file);
assert.equal(details.video.sha256, digest(readFileSync(master)), "Master hash mismatch");
assert.equal(details.video.width, 1920);
assert.equal(details.video.height, 1080);
assert.equal(details.checks.distinctFrames, count);
assert.equal(details.frames.length, 9);
assert.equal(new Set(details.frames.map(f => f.file)).size, 9);
assert.ok(!details.preview, "Use a master recording as input");

mkdirSync(out); // Exclusive, even if a prior run was interrupted.
for (const frame of details.frames) {
  assert.match(frame.file, /^shot-[123]-(0|5|10)\.jpg$/);
  const bytes = readFileSync(join(source, frame.file));
  const actual = digest(bytes);
  if (frame.sha256 !== undefined) assert.equal(actual, frame.sha256);
  frame.sha256 = actual; // The original master predated still-image hashes.
  writeFileSync(join(out, frame.file), bytes, { flag: "wx" });
}
const tmp = mkdtempSync(join(tmpdir(), "eastside-preview-"));
const run = (bin, args) => execFileSync(bin, ["-v", "error", ...args], { cwd: tmp, encoding: "utf8" });
try {
  run("ffmpeg", ["-nostdin", "-n", "-i", master, "-vf", "scale=1280:720:flags=lanczos",
      "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", preview]);
  const { streams } = JSON.parse(run("ffprobe", ["-count_frames", "-show_entries",
    "stream=codec_type,codec_name,width,height,nb_read_frames,duration,avg_frame_rate", "-of", "json", preview]));
  assert.equal(streams.length, 1);
  const { codec_name, codec_type, width, height, nb_read_frames, duration, avg_frame_rate } = streams[0];
  assert.deepEqual([codec_name, codec_type, width, height, Number(nb_read_frames), Number(duration), avg_frame_rate],
    ["h264", "video", 1280, 720, count, 30, "30/1"]);
  const md5 = run("ffmpeg", ["-i", preview, "-f", "framemd5", "-"]);
  const distinctFrames = new Set(md5.split("\n").filter(l => l.startsWith("0,")).map(l => l.split(",").at(-1))).size;
  assert.equal(distinctFrames, count);
  run("ffmpeg", ["-i", preview, "-i", master, "-filter_complex",
    "[1:v]scale=1280:720:flags=lanczos[ref];[0:v][ref]ssim=stats_file=quality.log", "-f", "null", "-"]);
  const scores = [...readFileSync(join(tmp, "quality.log"), "utf8").matchAll(/All:([.0-9]+)/g)].map(m => Number(m[1]));
  assert.equal(scores.length, count);
  const minSSIM = Math.min(...scores);
  assert.ok(minSSIM > 0.9, "Inspect preview alignment");
  details.preview = {
    tool: "scripts/eastside-preview.mjs",
    checks: { distinctFrames, minSSIM, meanSSIM: scores.reduce((sum, x) => sum + x, 0) / count,
      reference: "Lanczos reduction of each 1080p master frame to 720p" },
    video: { file, sha256: digest(readFileSync(preview)), codec_name, codec_type, width, height, nb_read_frames, duration, avg_frame_rate },
  };
  // The master lives in the source directory. Only the preview travels with this record.
  delete details.video.file;
  details.preview.video.encoder = "libx264, slow, CRF 23, yuv420p, faststart";
  writeFileSync(join(out, "provenance.json"), JSON.stringify(details, null, 2) + "\n", { flag: "wx" });
  console.log(details.preview);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
