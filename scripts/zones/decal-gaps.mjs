// Measures each ground decal mesh (saw cuts, joints, crossing paint) of the
// streamed Eastside art against the pavement of the same file (#484):
// its area, and its height above (+) or below (-) the pavement under it.
//
//   node scripts/zones/decal-gaps.mjs > reports/zone-seams/decal-gaps.json
//
// The loader makes the same test on a sample of the triangles
// (src/render/overlay-depth.js): a mesh that lies under its pavement is a
// groove sheet, and a mesh that lies on it is paint. A groove sheet with
// triangles above the pavement shows as dark marks on it: an art fault.
import { readdirSync, statSync } from "node:fs";
import { posix } from "node:path";
import { packageGaps } from "./decal-gaps-lib.mjs";

const PACKAGES = /eastside-zone|ponce-trial\/(ponce-trail|ralph-mcgill)|freedom-s|highland-steel|painted-park|mcgruder\/|zone7/;

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = posix.join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".glb") ? [path] : [];
  });
}

const report = [];
for (const file of files("assets/landmarks").filter((path) => PACKAGES.test(path)).sort()) {
  report.push(...await packageGaps(file));
}
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
