// Stage a precision change for the preview only. The existing transfer packer
// and all default settings remain untouched. Decode what the browser receives.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { readGlb } from "../skater-clips-splice.mjs";
import { decodeTransfer } from "./decode-skin-transfer.mjs";

const stage = realpathSync(process.argv[2]);
assert(!stage.startsWith(realpathSync(new URL("../../", import.meta.url))), "Use a scratch directory");
const source = new URL("../assets/pack-skater-transfer.mjs", import.meta.url);
execFileSync(process.execPath, [fileURLToPath(source), "--skin-preview"], { cwd: stage, stdio: "inherit" });
for (const player of ["nia/hero", "marcus"]) {
  const dir = join(stage, "assets/skaters", player);
  const transfer = join(dir, "skater-transfer.glb");
  const decoded = join(stage, player.split("/")[0] + "-decoded.glb");
  const clips = await decodeTransfer(transfer, decoded);
  const originalClips = readGlb(join(dir, "skater.glb")).json.animations.map((a) => a.name);
  assert.deepEqual(clips.sort(), originalClips.sort());
}
