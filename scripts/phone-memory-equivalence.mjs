// Validate the deployed representations and all Eastside ground samples.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { level } from "./zones/eastside-zone-6/geometry.mjs";
import { createGeoGroundSampler, createSurfaceIndex, GEO_CELL } from "../src/level/geo/geo-ground.js";
import { pedRoutes } from "../src/sim/peds.js";
import { streetsOnly } from "../src/sim/traffic/traffic.js";
import { createLevelEnv } from "../src/level/ground.js";

const models = [];
for (const name of readdirSync("dist/assets").filter((n) => n.endsWith(".glb.gz.bin"))) {
  const wire = readFileSync("dist/assets/" + name),
    original = readFileSync("dist/assets/" + name.slice(0, -7));
  assert.ok(gunzipSync(wire).equals(original), name);
  assert.ok(wire.length < original.length);
  models.push({ name, wire: wire.length, original: original.length });
}
assert.equal(models.length, 9);
const index = createSurfaceIndex(level);
assert.ok(index.count > 0);
const points = [];
for (const {
  mesh: { indices, positions: p },
} of level.skateSurfaces) {
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i],
      b = 3 * indices[i + 1],
      c = 3 * indices[i + 2];
    points.push(
      [p[a], p[a + 2], p[a + 1]],
      [(p[a] + p[b] + p[c]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3],
    );
  }
}
const { minX, maxX, minZ, maxZ } = level.bounds;
for (let x = Math.floor(minX / GEO_CELL) * GEO_CELL; x <= maxX; x += GEO_CELL)
  for (let z = Math.floor(minZ / GEO_CELL) * GEO_CELL; z <= maxZ; z += GEO_CELL) points.push([x, z, Infinity]);
const results = [];
for (const [name, make] of [
  ["player", (surfaceIndex) => createLevelEnv(level, { surfaceIndex }).sampleGround],
  ["traffic", (surfaceIndex) => createGeoGroundSampler(streetsOnly(level), GEO_CELL, { surfaceIndex })],
  ["walkers", (surfaceIndex) => createGeoGroundSampler({ ...level, buildings: [] }, GEO_CELL, { surfaceIndex })],
]) {
  const before = make(null),
    after = make(index);
  let tested = 0;
  for (const [x, z, y] of points) {
    assert.deepStrictEqual(after(x, z, y), before(x, z, y), name + " " + x + "," + z);
    tested++;
  }
  results.push({ name, tested });
}
// Route data are cached by level identity. Force two independent builds.
const originalRoutes = pedRoutes({ ...level });
const sharedRoutes = pedRoutes({ ...level }, { surfaceIndex: index });
assert.deepStrictEqual(sharedRoutes.stops, originalRoutes.stops);
assert.deepStrictEqual(sharedRoutes.candidates.points, originalRoutes.candidates.points);
for (const [x, z, y] of points) assert.equal(sharedRoutes.walkable(x, z, y), originalRoutes.walkable(x, z, y));
results.push({
  name: "pedestrian routing",
  tested: points.length,
  stops: sharedRoutes.stops.length,
  candidates: sharedRoutes.candidates.points.length,
});
console.log(models.length, "identical GLBs", index.count, "upward triangles", results);
const root = process.env.RESIDENCY_OUT ?? "reports/phone-memory";
mkdirSync(root, { recursive: true });
writeFileSync(
  root + "/equivalence.json",
  JSON.stringify({ models, triangles: index.count, results }, null, 2) + "\n",
);
