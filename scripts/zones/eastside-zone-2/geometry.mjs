import { readFileSync } from "node:fs";
import { ANGIER_WAYS, GATEWAY_CROSSING, GATEWAY_WAYS, LAKE_BANK, LAKE_ID, PARK_WAYS, WATER_Y, ZONE_2_BOUNDS } from "../../../src/level/geo/eastside-zone-2.js";
import { cumulative, densify, project, ribbonEdges, slicePolyline } from "../../../src/level/geo/bridges.js";
import { piecePoints, sidewalkLayout } from "../../../src/level/geo/curbs.js";
import { flatPolygon, stripMesh } from "../../../src/level/geo/extrude.js";
import { pointInRings } from "../../../src/level/geo/geo-ground.js";
import { createProjection } from "../../../src/level/geo/projection.js";
import { bridgeDeck, buildingSpan, drapeMesh, terrainOf } from "../../../src/level/geo/terrain.js";
import { pointAt } from "../../../src/playtest/trail-script.js";
import { level } from "./replay.mjs";

const terrain = terrainOf(level);
const walks = sidewalkLayout(level);
const byId = new Map(level.strips.map((way) => [way.id, way]));
const selectedPaths = new Set([...ANGIER_WAYS, ...GATEWAY_WAYS, ...PARK_WAYS, `${GATEWAY_CROSSING}:landing`,
  "w1376878305", "w1389749877", "w1389749878", "w801457669", "w182527941", "w182527942", "w496236678",
  "w1434487774", "w1434487775", "w1434487770", "w741961714", "w496236683", "w496233319",
]);
const previousWalks = new Set(["w1353860784", "w184819885", "w1229184080"]);
const previousStage = ["w83294499", "w83291376", "w83291377"].map((id) => byId.get(id));
const channels = () => ({ concrete: blank(), joint: blank(), brick: blank(), tactile: blank(), paint: blank() });
const blank = () => ({ positions: [], indices: [] });
const west = { bounds: [-485.31, -220, ...ZONE_2_BOUNDS], channels: channels() };
const park = { bounds: [-220, -84, ...ZONE_2_BOUNDS], channels: channels() };
const gateway = { bounds: [-84, 175, ...ZONE_2_BOUNDS], channels: channels() };
const east = { bounds: [175, 485.31, ...ZONE_2_BOUNDS], channels: channels() };
const packages = { west, park, gateway, east };

// Clip individual triangles at package joins. The paved path stays on the
// same triangles as the terrain in both the browser and the Blender export.
function clip(mesh, stops) {
  if (mesh.positions.every((v, i) => i % 3 === 1 ||
      (i % 3 === 0 ? (v >= stops[0] && v <= stops[1]) : (v >= stops[2] && v <= stops[3])))) return mesh;
  const out = blank();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    let poly = mesh.indices.slice(i, i + 3).map((index) => mesh.positions.slice(index * 3, index * 3 + 3));
    for (const [axis, edge, sign] of [[0, stops[0], 1], [0, stops[1], -1], [2, stops[2], 1], [2, stops[3], -1]]) {
      const cut = [];
      for (let j = 0; j < poly.length; j++) {
        const p = poly[j];
        const q = poly[(j + 1) % poly.length];
        const inside = (p[axis] - edge) * sign >= 0;
        if (inside) cut.push(p);
        if (inside === ((q[axis] - edge) * sign >= 0)) continue;
        const at = (edge - p[axis]) / (q[axis] - p[axis]);
        cut.push(p.map((v, k) => v + at * (q[k] - v)));
      }
      poly = cut;
    }
    if (poly.length < 3) continue;
    const n = out.positions.length / 3;
    out.positions.push(...poly.flat());
    for (let j = 1; j < poly.length - 1; j++) out.indices.push(n, n + j, n + j + 1);
  }
  return out;
}

function append(out, { positions, indices }) {
  const n = out.positions.length / 3;
  for (const value of positions) out.positions.push(value);
  for (const index of indices) out.indices.push(index + n);
}

function surface(mesh, kind, { height = terrain.height, bounds = null } = {}) {
  for (const group of Object.values(packages)) {
    if (bounds && group !== bounds) continue;
    const cropped = clip(mesh, group.bounds);
    if (cropped.indices.length) append(group.channels[kind], drapeMesh(cropped, { ...terrain, height }));
  }
}

function rectangle(x, z, dx, dz, length, width, y) {
  const a = length / 2;
  const b = width / 2;
  return flatPolygon([
    [x - dx * a - dz * b, z - dz * a + dx * b],
    [x + dx * a - dz * b, z + dz * a + dx * b],
    [x + dx * a + dz * b, z + dz * a - dx * b],
    [x - dx * a + dz * b, z - dz * a - dx * b],
  ], [], y);
}

function paving(points, width, top, kind, { height = terrain.height, joints = true } = {}) {
  surface(stripMesh(points, width - 0.04, top + 0.012), kind, { height });
  const total = cumulative(points).at(-1);
  if (!joints) return;
  for (let s = 1.45; s < total - 0.4; s += 2.85) {
    const [x, z] = pointAt(points, s);
    const [nx, nz] = pointAt(points, s + 0.05);
    const step = Math.hypot(nx - x, nz - z);
    if (step > 0.01) surface(rectangle(x, z, (nx - x) / step, (nz - z) / step,
      0.025, width - 0.10, top + 0.021), "joint", { height });
  }
}

for (const way of level.strips) {
  const { id, points, width } = way;
  if (!points.some(([, z]) => z >= ZONE_2_BOUNDS[0] - 45 && z <= ZONE_2_BOUNDS[1] + 45)) continue;
  if (way.kind === "sidewalk" && walks.has(id)) {
    const { pieces, ramps } = walks.get(id);
    for (const range of pieces) paving(piecePoints(points, range), width, level.surfaces.sidewalk, "concrete");
    for (const ramp of ramps) {
      if (ramp.source !== GATEWAY_CROSSING && !["w496236746", "w496236718", "w1390019837", "w1443848518"].includes(ramp.source)) continue;
      const [ax, az] = ramp.a;
      const [bx, bz] = ramp.b;
      const run = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / run;
      const dz = (bz - az) / run;
      const height = (x, z) => terrain.height(x, z) + (ramp.h1 - ramp.h0) * (((x - ax) * dx + (z - az) * dz) / run);
      surface(rectangle(bx - dx * 0.31, bz - dz * 0.31, dx, dz, 0.55,
        Math.min(ramp.r * 2 - 0.12, 1.50), ramp.h0 + 0.021), "tactile", { height });
    }
    continue;
  }
  if (!selectedPaths.has(id) || previousWalks.has(id)) continue;
  // Bridge tops and their fallback walls use the original shared bridge kit.
  if (way.bridge) continue;
  paving(points, width, level.surfaces.path, way.surface === "brick" ? "brick" : "concrete", { joints: way.surface !== "brick" });
}

const crossing = level.crossings.find(({ id }) => id === GATEWAY_CROSSING);
const road = byId.get("w9276186");
const roadS = cumulative(road.points);
const [a, , b] = crossing.points;
const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
const dx = (b[0] - a[0]) / run;
const dz = (b[1] - a[1]) / run;
for (let s = 0.55; s < run - 0.30; s += 0.84) {
  const x = a[0] + s * dx;
  const z = a[1] + s * dz;
  // Feet and the stripes meet the road at the same edge. A stripe must fit
  // entirely inside the modeled carriageway, including its four corners.
  const stripe = rectangle(x, z, dx, dz, 0.44, 2.38, level.surfaces.street + 0.026);
  const inside = stripe.positions.every((n, i, values) => i % 3 !== 0 ||
    project(road.points, roadS, n, values[i + 2]).d < road.width / 2 - 0.09);
  if (inside) surface(stripe, "paint");
}
const shore = [...LAKE_BANK, LAKE_BANK[0]];
const oldCoping = level.skateSurfaces.find(({ id }) => id === `${LAKE_ID}:coping`).mesh;
const shoreStations = cumulative(shore);
park.water = flatPolygon(LAKE_BANK, [], WATER_Y + 0.026);
const wetBank = level.skateSurfaces.find(({ id }) => id === `${LAKE_ID}:bank`).mesh;
park.wetBank = {
  positions: Array.from(wetBank.positions, (p, i) => i % 3 === 1 ? p + 0.014 : p),
  indices: Array.from(wetBank.indices),
};
park.reeds = [];
for (const [index, [x, z]] of densify(shore, 1.3).entries()) {
  if (Math.sin(index * 1.93) < -0.21) continue;
  const top = Math.max(terrain.height(x, z), WATER_Y + 0.1);
  const along = index * 3.84;
  const px = x + 0.56 * Math.sin(along);
  const pz = z + 0.56 * Math.cos(along);
  if (!pointInRings(px, pz, [LAKE_BANK])) continue;
  park.reeds.push([px, top - 0.26, pz, 0.7 + 0.54 * Math.sin(x + z) ** 2]);
}
park.coping = {
  positions: oldCoping.positions.map((p, i) => i % 3 === 1 ? p + 0.014 : p),
  indices: oldCoping.indices,
};
park.coping.positions = Array.from(park.coping.positions);
park.coping.indices = Array.from(park.coping.indices);
park.bank = densify(shore, 2.3).map(([x, z]) => [x, terrain.height(x, z), z]);
park.deckRails = ["w182470306", "w182470293", "w741961713"].map((id) => {
  const way = byId.get(id);
  const height = bridgeDeck(level, way);
  const line = densify(slicePolyline(way.points, 1.1, cumulative(way.points).at(-1) - 1.1), 1.65);
  const edges = ribbonEdges(line, way.width / 2 - 0.15);
  return [edges.left, edges.right].map((edge) => edge.map(([x, z]) => [x, height(x, z) + level.surfaces.path, z]));
});

const references = JSON.parse(readFileSync(new URL("../../../levels/beltline-eastside/raw/overpass.json", import.meta.url)));
const projection = createProjection(level.origin);
const stairs = (id, width, count, landing = 0) => {
  const map = references.elements.find((way) => way.type === "way" && way.id === id);
  const line = map.geometry.map(({ lat, lon }) => projection.toLocal(lat, lon));
  const span = cumulative(line).at(-1) - landing;
  const first = terrain.height(...line[0]);
  const last = terrain.height(...line.at(-1));
  return { id, width, stations: Array.from({ length: count + 1 }, (_, i) => {
    const [x, z] = pointAt(line, span * (i / count));
    return [x, first + (last - first) * (i / count), z];
  }) };
};
park.stairs = [[496236710, 2.0, 23], [496236712, 2.0, 23], [496236716, 2.4, 35],
  [182470298, 2.95, 24], [496236706, 1.8, 13]].map((args) => stairs(...args));
gateway.stairs = [[1229184083, 6.2, 56], [1409591698, 2.4, 16]].map((args) => stairs(...args));
// The mapped Beltline Access Line ends on the trail centerline for routing.
// Finish all 40 steps at trail height on the shoulder. Allow 0.6 m for the
// skew of the top tread and rails relative to the edge of the concrete.
const landing = byId.get("w83294499").width / 2 + 0.6;
east.stairs = [stairs(496238155, 2.2, 40, landing)];

const plantWays = [...GATEWAY_WAYS.slice(1), "w182470303", "w496236708", "w496236682", "w824056110", "w1229184089"].map((id) => byId.get(id));
const nearby = level.strips.filter(({ points }) => points.some(([x, z]) => x > -230 && x < 190 && z > -670 && z < -275))
  .map((way) => ({ ...way, stations: cumulative(way.points) }));
const footprints = level.buildings.filter(({ outer }) => outer.some(([x, z]) => x > -230 && x < 190 && z > -670 && z < -275));
for (const group of [park, gateway]) {
  group.plants = [];
  group.lamps = [];
  for (const [index, way] of plantWays.entries()) {
    const stations = cumulative(way.points);
    for (let s = 2; s < stations.at(-1) - 2; s += 1.85) {
      const [cx, cz] = pointAt(way.points, s);
      const [nx, nz] = pointAt(way.points, s + 0.25);
      const d = Math.hypot(nx - cx, nz - cz);
      for (const side of [-1, 1]) {
        const r = side * (way.width / 2 + 0.95 + 0.57 * Math.sin(s * 0.7 + side + index) ** 2);
        const x = cx - (nz - cz) * r / d;
        const z = cz + (nx - cx) * r / d;
        const [x0, x1, z0, z1] = group.bounds;
        if (x < x0 || x > x1 || z < z0 + 4 || z > z1 - 4) continue;
        if (pointInRings(x, z, [LAKE_BANK]) || project(shore, shoreStations, x, z).d < 0.85) continue;
        if (nearby.some(({ points, stations, width }) => project(points, stations, x, z).d < width / 2 + 0.60)) continue;
        if (footprints.some(({ outer }) => pointInRings(x, z, [outer]))) continue;
        if (previousStage.some(({ points }) => project(points, cumulative(points), x, z).d < 11.0)) continue;
        if (group.plants.some(([px, , pz]) => Math.hypot(px - x, pz - z) < 0.82)) continue;
        group.plants.push([x, terrain.height(x, z), z, 0.56 + 0.56 * Math.sin(s * 0.73 + index + side) ** 2]);
        if (side === 1 && Math.round((s - 2) / 1.85) % 13 === 5 && group.lamps.every(([px, , pz]) => Math.hypot(px - x, pz - z) > 14)) {
          group.lamps.push([x, terrain.height(x, z), z]);
        }
      }
    }
  }
}

function building(id, faces) {
  const feature = level.buildings.find((b) => b.id === id);
  const facade = faces.map(([a, b]) => {
    const A = feature.outer[a];
    const B = feature.outer[b];
    return { a: A, b: B, contact: densify([A, B], 2.0).map(([x, z]) => [x, terrain.height(x, z), z]) };
  });
  return { id, ...buildingSpan(level, feature), facade };
}
// Exterior edges use the existing footprints. The original study owns the
// trail-facing returns (brewery 0→3, factory 4→5→6→0).
gateway.signY = terrain.height(12.1, -494.95);
gateway.brewery = building("w961282227", [[3, 2], [2, 1], [1, 0]]);
east.factory = building("w185605331", [[0, 1], [1, 2], [2, 3], [3, 4]]);
gateway.offices = [building("w1139043888", [[0, 1]]), building("w1139043887", [[4, 0]])];
process.stdout.write(JSON.stringify(packages));
