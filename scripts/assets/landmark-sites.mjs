// #740. The authored GLBs depend on the November level and terrain code.
// Default: rebuild their recipe using those exact inputs in a temporary folder.
// --check: verify both the published recipe and drift of today's projection.
// --current: print today's candidate to stdout for a coordinated model rebuild.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import fs from "node:fs";

const LEVEL = "levels/beltline-eastside/level.json";
const file = "assets/landmarks/sites.json";
const revision = "7291ad4c6fe6f1fc62defab4516086e2e2f6eb48";
const authored = "5f98eebe34560701811a7b75acb387144d84c74fc0bba220a94be11243197b44";
const projection = "2c422e31b2ae365b5b9bd3556ac076cf7349e330691e11fff49d2444b8476e99";
const digest = (data) => createHash("sha256").update(data).digest("hex");

// Keep the historical rebuild independent of the current game and dependencies.
async function liveProjection() {
  return (await import("./landmark-projection.mjs")).default;
}

// Re-run the archived generator, including the old imports used indirectly
// by landmarkPlacements. A modern terrain.js changes even the PCM anchor.
function rebuild() {
  const dir = fs.mkdtempSync(join(tmpdir(), "atl-sites-"));
  try {
    const script = "scripts/assets/landmark-sites.mjs";
    const sources = ["terrain", "geo-ground", "bridges", "landmarks"].map((name) => `src/level/geo/${name}.js`);
    for (const name of [script, LEVEL, ...sources]) {
      let bytes;
      try {
        bytes = execFileSync("git", ["show", `${revision}:${name}`], { maxBuffer: 64 * 1024 * 1024 });
      } catch (cause) {
        throw new Error(`Cannot read ${name} at ${revision}. The archive rebuild requires local Git history.`, { cause });
      }
      fs.mkdirSync(dirname(join(dir, name)), { recursive: true });
      fs.writeFileSync(join(dir, name), bytes);
    }
    fs.writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    fs.mkdirSync(dirname(join(dir, file)), { recursive: true });
    execFileSync(process.execPath, [script], { cwd: dir });
    const bytes = fs.readFileSync(join(dir, file));
    if (digest(bytes) !== authored) throw Error("Archived recipe changed. Check the model inputs before writing.");
    return bytes;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const mode = process.argv.slice(2).join(" ");
if (mode === "--current") {
  process.stdout.write(await liveProjection());
} else if (mode === "--check") {
  // Supports shallow checkouts. No archive or filesystem writes needed.
  if (digest(fs.readFileSync(file)) !== authored) throw Error(`${file} differs from the authored model recipe at ${revision}`);
  if (digest(await liveProjection()) !== projection) throw Error("Live terrain or landmark inputs changed. Compare --current against sites.json and review model placement.");
  console.log("Authored sites verified. The live level still differs by the recorded #740 projection.");
} else if (!mode) {
  fs.writeFileSync(file, rebuild());
  console.log(`Rebuilt ${file} from ${revision}. Use --current to inspect the live level separately.`);
} else {
  throw Error("Usage: node scripts/assets/landmark-sites.mjs [--check | --current]");
}
