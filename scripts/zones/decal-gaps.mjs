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
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { DECAL_SAMPLES, decalGaps, decalSide, isGroundDecal, isPavement, triangleGrid } from "../../src/render/overlay-depth.js";

const PACKAGES = /eastside-zone|ponce-trial\/(ponce-trail|ralph-mcgill)|freedom-s|highland-steel|painted-park|mcgruder\/|zone7/;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = posix.join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".glb") ? [path] : [];
  });
}

// The triangles of a mesh node in world coordinates (9 numbers for each).
function triangles(node) {
  const m = node.getWorldMatrix();
  const out = [];
  for (const prim of node.getMesh().listPrimitives()) {
    const position = prim.getAttribute("POSITION");
    const index = prim.getIndices();
    const count = index ? index.getCount() : position.getCount();
    for (let i = 0; i < count; i++) {
      const [x, y, z] = position.getElement(index ? index.getScalar(i) : i, []);
      out.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
    }
  }
  return new Float32Array(out);
}

function area(soup) {
  let sum = 0;
  for (let t = 0; t < soup.length; t += 9) sum += Math.abs((soup[t + 3] - soup[t]) * (soup[t + 8] - soup[t + 2]) - (soup[t + 6] - soup[t]) * (soup[t + 5] - soup[t + 2])) / 2;
  return sum;
}

const round = (n, digits = 1) => Number(n.toFixed(digits));
// The same depth probe checks both the authored export and the ride variant.
export async function packageGaps(file) {
  const report = [];
  const doc = await io.read(file);
  const nodes = doc.getRoot().listNodes().filter((node) => node.getMesh());
  const decals = nodes.filter((node) => isGroundDecal(node.getName()));
  if (!decals.length) return report;
  const pavement = nodes.filter((node) => isPavement(node.getName()));
  const grid = triangleGrid(pavement.map(triangles));
  for (const node of decals) {
    const soup = triangles(node);
    const gaps = decalGaps(soup, grid).map((g) => g * 1000);
    const at = (f) => (gaps.length ? round(gaps[Math.floor((gaps.length - 1) * f)]) : null);
    report.push({
      file: file.replace(/^assets\/(landmarks|eastside)\//, ""),
      mesh: node.getName(),
      // The side that the loader gives it. The loader tests a sample of
      // the triangles, so this field uses the same sample. The gap
      // statistics below use all triangles.
      side: decalSide(decalGaps(soup, grid, { limit: DECAL_SAMPLES })),
      triangles: soup.length / 9,
      areaM2: round(area(soup)),
      overPavement: gaps.length,
      below: gaps.filter((g) => g < 0).length,
      above: gaps.filter((g) => g > 0).length,
      gapMm: { min: at(0), p10: at(0.1), median: at(0.5), p90: at(0.9), max: at(1) },
    });
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = [];
  for (const file of files("assets/landmarks").filter((path) => PACKAGES.test(path)).sort()) {
    report.push(...await packageGaps(file));
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
