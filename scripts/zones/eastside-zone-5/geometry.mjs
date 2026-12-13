import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";
import { loadLevel } from "../../../src/level/levels.js";
import { slicePolyline } from "../../../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../../../src/level/geo/curbs.js";
import { DOBBS_APPROACH, DOBBS_CONNECTORS } from "../../../src/level/geo/dobbs-access.js";
import { COTTON_DOCKS_BUILDINGS, DOBBS_METERS, DOBBS_START } from "../../../src/level/geo/dobbs-route.js";
import { DOBBS_SAMPSON_CROSSING, DOBBS_SAMPSON_EAST_CROSSING, ZONE_5_BAND } from "../../../src/level/geo/eastside-zone-5.js";
import { flatPolygon, signedArea, stripMesh } from "../../../src/level/geo/extrude.js";
import { createGeoGroundSampler } from "../../../src/level/geo/geo-ground.js";
import { MCGRUDER_DRIVE, MCGRUDER_LINK, MCGRUDER_WALK } from "../../../src/level/geo/mcgruder-access.js";
import { streetJunctions } from "../../../src/level/geo/junctions.js";
import { buildingSpan, drapeMesh, terrainOf } from "../../../src/level/geo/terrain.js";
import { ZONE7_START } from "../../../src/level/geo/zone7.js";
import { pointAt, projectOnLine } from "../../../src/playtest/trail-script.js";

// Vite handles the level loader's JSON imports in the game. Let Node load
// the same catalog for baking, including all of its terrain transforms.
const json = registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    return resolved.format === "json" ? { ...resolved, importAttributes: { type: "json" } } : resolved;
  },
});
export const level = await loadLevel("beltline");
json.deregister();
export const strip = id => level.strips.find(way => way.id === id);
export const trail = strip("w83291377");
const terrain = terrainOf(level);
const sample = createGeoGroundSampler(level);
const { north, south, east } = ZONE_5_BAND;
export const partition = -246;
const boxes = {
  dobbs: [partition, east, north, south],
  west: [level.bounds.minX, partition, north, south],
};
const surfaces = level.surfaces;
const lift = 0.014;
const half = trail.width / 2;

function clipFace(points, axis, boundary, direction) {
  if (!points.length) return points;
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const previous = points.at(i - 1);
    const delta = (point[axis] - boundary) * direction;
    const lastDelta = (previous[axis] - boundary) * direction;
    if ((delta < 0) !== (lastDelta < 0)) {
      const t = lastDelta / (lastDelta - delta);
      result.push(point.map((v, k) => k === axis ? boundary : previous[k] + (v - previous[k]) * t));
    }
    if (delta >= 0) result.push(point);
  }
  return result;
}

// Clip source triangles, including the slab width at every ownership line.
// Drape only the clipped result so both tiles share the same terrain grid.
function clipMesh({ positions, indices }, [minX, maxX, minZ, maxZ]) {
  const planes = [[0, minX, 1], [0, maxX, -1], [2, minZ, 1], [2, maxZ, -1]];
  const result = { positions: [], indices: [] };
  for (let i = 0; i < indices.length; i += 3) {
    const vertices = Array.from(indices.slice(i, i + 3), v => positions.slice(v * 3, v * 3 + 3));
    const face = planes.reduce((points, args) => clipFace(points, ...args), vertices);
    if (face.length < 3) continue;
    const first = result.positions.length / 3;
    result.positions.push(...face.flatMap(p => Array.from(p)));
    for (let j = 1; j + 1 < face.length; j++) result.indices.push(first, first + j, first + j + 1);
  }
  return result;
}

function add(batch, mesh, bounds, offset = 0) {
  const clipped = clipMesh(mesh, bounds);
  if (!clipped.indices.length) return;
  const draped = drapeMesh(clipped, terrain);
  if (!draped.indices.length) return;
  batch.push({
    indices: Array.from(draped.indices),
    positions: Array.from(draped.positions, (v, i) => i % 3 === 1 ? v + offset : v),
  });
}

const layout = sidewalkLayout(level);
const legacyPaths = new Set([MCGRUDER_LINK, MCGRUDER_WALK, "w742982447"]);
function walkMeshes(box) {
  const walks = [], ramps = [];
  const [minX, maxX, minZ, maxZ] = box;
  const inside = (values, min, max) => Math.min(...values) < max + 3 && Math.max(...values) > min - 3;
  for (const way of level.strips) {
    if (!["path", "sidewalk"].includes(way.kind) || way.bridge || legacyPaths.has(way.id)) continue;
    if (!inside(way.points.map(p => p[0]), minX, maxX) || !inside(way.points.map(p => p[1]), minZ, maxZ)) continue;
    const plan = layout.get(way.id);
    const pieces = plan ? plan.pieces.map(piece => piecePoints(way.points, piece)) : [way.points];
    for (const points of pieces) {
      add(walks, stripMesh(points, way.width - 0.035, surfaces[way.kind]), box, lift);
    }
    for (const ramp of plan?.ramps ?? []) {
      const mesh = rampMesh(ramp, [1, 1, 1]);
      // The base render keeps the curb and ramp sides. Use only the sloped top.
      add(ramps, { positions: mesh.positions, indices: mesh.indices.slice(0, 6) }, box, lift);
    }
  }
  return { walks, ramps };
}

const station = ([x, z]) => projectOnLine(trail.points, x, z).s;
const from = station([-52.37, 565.48]) - 6;
const dobbsStart = station([DOBBS_START.position[0], DOBBS_START.position[2]]);
// The preserved McGruder underlay starts 17 mm after the original Dobbs
// art stopped. Close that gap on the new side using its exact start station.
const finish = dobbsStart + DOBBS_METERS + 2.017;
const access = station(strip(DOBBS_CONNECTORS[0]).points.at(-1));

function along(s, offset) {
  const [x, z] = pointAt(trail.points, s);
  const [ax, az] = pointAt(trail.points, s - 0.15);
  const [bx, bz] = pointAt(trail.points, s + 0.15);
  const length = Math.hypot(bx - ax, bz - az);
  return [x - offset * (bz - az) / length, z + offset * (bx - ax) / length];
}

function ribbon(a, b, low, high, y) {
  const points = slicePolyline(trail.points, a, b);
  const stops = points.map(station);
  const stations = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const length = stops[i + 1] - stops[i];
    const count = Math.ceil(length / 1.1);
    for (let j = 0; j < count; j++) stations.push(stops[i] + length * j / count);
  }
  stations.push(b);
  return flatPolygon([
    ...stations.map(s => along(s, low)), ...stations.toReversed().map(s => along(s, high)),
  ], [], y);
}

const slabs = [], joints = [], gravel = [], grass = [];
add(joints, ribbon(from, finish, -half, half, surfaces.trail + 0.034), boxes.dobbs);
for (let s = from; s + 0.025 < finish; s += 4.44) {
  const end = Math.min(finish, s + 4.43);
  const halves = Math.abs((s + end) / 2 - access) < 3 ? [[-half, half]] : [[-half, -0.007], [0.007, half]];
  for (const [lo, hi] of halves) add(slabs, ribbon(s + 0.01, end, lo, hi, surfaces.trail + 0.041), boxes.dobbs);
}
for (const [a, b] of [[from, access - 3.5], [access + 3.5, finish]]) {
  for (const [lo, hi] of [[-half - 0.38, -half], [half, half + 0.38]]) {
    add(gravel, ribbon(a, b, lo, hi, 0.022), boxes.dobbs);
  }
}
for (let s = from + 1; s < finish - 0.5; s += 0.89) {
  for (const offset of [-6.1, -3.9, -2.8, 2.8, 4.3, 6.5, 8.2]) {
    const [x, z] = along(s, offset + 0.23 * Math.sin(s + offset));
    if (x > east - 1.25 || sample(x, z)?.id !== "ground" || Math.abs(s - access) < 3.6) continue;
    if (Math.sin(s + offset * 2.1) > 0.58) continue;
    grass.push([x, terrain.height(x, z) + 0.018, z, 0.44 + 0.11 * Math.sin(s * 3.4 - offset)]);
  }
}

// Keep the raised sidewalk and shared street paint above this asphalt finish.
// The McGruder access drive and north walk already have their own PBR art.
const roads = { dobbs: [], west: [] };
const roadIds = new Set(["w668178470", DOBBS_APPROACH, "w562393050", "w9267764", "w334283213",
  "w9276139", "w668178471", "w9277810", "w629238266", "w629238267"]);
const streetPlan = streetJunctions(level);
for (const piece of streetPlan.pieces) {
  if (!roadIds.has(piece.strip.id)) continue;
  const mesh = stripMesh(piece.points, piece.width, surfaces.street + 0.006);
  for (const [id, box] of Object.entries(boxes)) add(roads[id], mesh, box);
}
// Fill only junction polygons touched by one of the public approach streets;
// use the shared footprint rather than inferring a new road edge.
const roadNodes = new Set(level.strips.filter(s => roadIds.has(s.id)).flatMap(s => s.points.map(p => p.join(","))));
for (const node of [...streetPlan.junctions, ...streetPlan.joints]) {
  if (!roadNodes.has([node.x, node.z].join(","))) continue;
  const ring = node.ring ?? Array.from({ length: 16 }, (_, i) => [
    node.x + node.r * Math.cos(i * Math.PI / 8), node.z + node.r * Math.sin(i * Math.PI / 8),
  ]);
  const mesh = flatPolygon(ring, [], surfaces.street + 0.007);
  for (const [id, box] of Object.entries(boxes)) add(roads[id], mesh, box);
}

// Extra paint at the mapped crossing north of the Randolph dogleg and the
// mapped crossing across Sampson at Dobbs. The existing procedural crosses
// cover the marked arms at Bishop, the west dogleg, and McGruder/Randolph.
const crossingSpecs = [
  ["w1384420770", "west", null, ["w9267764"]],
  [DOBBS_SAMPSON_CROSSING, "dobbs", DOBBS_SAMPSON_EAST_CROSSING, ["w9277810", "junction:-216.22,588.89"]],
];
const paint = { dobbs: [], west: [] };
const paintChecks = [];
for (const [id, chunk, continuation, pavement] of crossingSpecs) {
  const crossing = level.crossings.find(c => c.id === id);
  const [ax, az] = crossing.points[0];
  const [bx, bz] = level.crossings.find(c => c.id === continuation)?.points.at(-1) ?? crossing.points.at(-1);
  const distance = Math.hypot(bx - ax, bz - az);
  const u = [(bx - ax) / distance, (bz - az) / distance];
  const at = (s, t) => [ax + s * u[0] - t * u[1], az + s * u[1] + t * u[0]];
  const isPaved = ([x, z]) => pavement.includes(sample(x, z)?.id) &&
    Math.abs(sample(x, z).height - terrain.height(x, z) - surfaces.street) < 0.002;
  const bars = [];
  for (let i = 0; 0.16 + i * 0.12 <= distance - 0.12; i++) {
    if (i % 7 >= 3) continue;
    const s = 0.16 + i * 0.12;
    const ring = [at(s, -0.94), at(s + 0.12, -0.94), at(s + 0.12, 0.94), at(s, 0.94)];
    if (![...ring, at(s + 0.06, 0), at(s, 0), at(s + 0.12, 0)].every(isPaved)) continue;
    bars.push(ring);
    add(paint[chunk], flatPolygon(ring, [], surfaces.street + 0.034), boxes[chunk]);
  }
  if (continuation) {
    // The shared lane stripe reaches this mapped crossing. Clear just the
    // centerline under the crosswalk, using the same asphalt as the approach.
    const [cx, cz] = crossing.points.at(-1);
    const [nx, nz] = strip("w9277810").points.at(-1);
    const length = Math.hypot(nx - cx, nz - cz);
    const dx = (nx - cx) / length, dz = (nz - cz) / length;
    const patch = (a, b) => [cx + a * dx - b * dz, cz + a * dz + b * dx];
    const ring = [patch(-1.2, -0.33), patch(1.2, -0.33), patch(1.2, 0.33), patch(-1.2, 0.33)];
    if (ring.every(isPaved)) add(roads[chunk], flatPolygon(ring, [], surfaces.street + 0.027), boxes[chunk]);
  }
  paintChecks.push({ id, endpoints: [[ax, az], [bx, bz]], untrimmedWidth: distance,
    depth: 1.88, testedPavementPatches: bars.length, bars });
}

const cotton = COTTON_DOCKS_BUILDINGS.map(id => {
  const b = level.buildings.find(building => building.id === id);
  const ring = signedArea(b.outer) > 0 ? b.outer.toReversed() : b.outer;
  return { ring, ...buildingSpan(level, b) };
});

function heightAt([x, z]) {
  return [x, sample(x, z).height, z];
}
const joins = {
  north: level.strips.filter(s => ["sidewalk", "path"].includes(s.kind) && !s.bridge),
  south: level.strips.filter(s => ["sidewalk", "path"].includes(s.kind) && !s.bridge),
  east: [trail, ...DOBBS_CONNECTORS.map(strip), strip("w217605907"), strip("w9268781")],
};
for (const [key, ways] of Object.entries(joins)) {
  const axis = key === "east" ? 0 : 1;
  const boundary = ZONE_5_BAND[key];
  joins[key] = ways.flatMap(way => way.points.slice(1).flatMap((b, i) => {
    const a = way.points[i];
    if ((a[axis] < boundary) === (b[axis] < boundary)) return [];
    const t = (boundary - a[axis]) / (b[axis] - a[axis]);
    const point = a.map((v, j) => v + (b[j] - v) * t);
    if (point[0] > east || point[1] < north || point[1] > south) return [];
    return [{ id: way.id, width: way.width, xyz: heightAt(point), sampled: sample(...point).id }];
  }));
}

export const checks = {
  joins, dobbsAccess: [...DOBBS_CONNECTORS.map(strip), strip(DOBBS_APPROACH)].map(({ id, points, width }) =>
    ({ id, width, first: heightAt(points[0]), last: heightAt(points.at(-1)) })),
  mcGruderAccess: [MCGRUDER_LINK, MCGRUDER_DRIVE, MCGRUDER_WALK].map(strip).map(({ id, points, width }) =>
    ({ id, width, first: heightAt(points[0]), last: heightAt(points.at(-1)) })),
  mcGruderArtStart: heightAt(pointAt(trail.points, finish)),
  zone7Start: ZONE7_START.position,
  width: trail.width,
  mapEdge: ["w1386528069", "w1386528071", "w1390903619", "w44851091", "w334283213"].map(strip).map(way =>
    ({ id: way.id, width: way.width, xyz: heightAt(way.points.find(([x]) => x === level.bounds.minX)) })),
  ramps: [...layout.values()].flatMap(({ ramps }) => ramps.filter(r =>
    [DOBBS_SAMPSON_CROSSING, DOBBS_SAMPSON_EAST_CROSSING, DOBBS_CONNECTORS[0]].includes(r.source))).map(ramp => ({
      id: ramp.id, source: ramp.source, width: 2 * ramp.r,
      from: heightAt(ramp.a), to: heightAt(ramp.b), surfaceRise: ramp.h0 - ramp.h1,
    })),
  paint: paintChecks,
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const payload = Object.fromEntries(Object.entries(boxes).map(([id, box]) => [id, {
    ...walkMeshes(box), roads: roads[id], paint: paint[id],
  }]));
  console.log(JSON.stringify({ ...payload, cotton, slabs, joints, gravel, grass, checks }));
}
