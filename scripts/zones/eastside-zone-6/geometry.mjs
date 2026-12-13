import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";
import { loadLevel } from "../../../src/level/levels.js";
import { slicePolyline } from "../../../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../../../src/level/geo/curbs.js";
import { ZONE_6_BAND, ZONE_6_OWNERSHIP } from "../../../src/level/geo/eastside-zone-6.js";
import { flatPolygon, stripMesh } from "../../../src/level/geo/extrude.js";
import { createGeoGroundSampler } from "../../../src/level/geo/geo-ground.js";
import { INMAN_CURVE_TOWNHOMES } from "../../../src/level/geo/inman-curve-route.js";
import { INMAN_PARKING_ID } from "../../../src/level/geo/inman-south-paving.js";
import { LADYBIRD_BUILDING } from "../../../src/level/geo/inman-south-route.js";
import { INMAN_WAY_TOWNHOMES } from "../../../src/level/geo/inman-way-route.js";
import { streetJunctions } from "../../../src/level/geo/junctions.js";
import { buildingSpan, drapeMesh, terrainOf } from "../../../src/level/geo/terrain.js";
import { pointAt, projectOnLine } from "../../../src/playtest/trail-script.js";

// Vite handles the JSON imports of the level loader in the game. Let Node
// load the same catalog for the bake, with all of its terrain transforms.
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
export const sample = createGeoGroundSampler(level);
const { north, south, west } = ZONE_6_BAND;
// Three packages share the band. The x lines sit on open blocks, clear of
// the Inman Village townhomes and the Hale Street houses.
export const boxes = {
  village: [west, 130, north, south],
  mid: [130, 310, north, south],
  east: [310, level.bounds.maxX, north, south],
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

// Clip the source triangles at each ownership line. Drape only the clipped
// result, so the packages on the two sides share the same terrain grid.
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

const near = (values, min, max) => Math.min(...values) < max + 3 && Math.max(...values) > min - 3;
const touches = (points, [minX, maxX, minZ, maxZ]) =>
  near(points.map(p => p[0]), minX, maxX) && near(points.map(p => p[1]), minZ, maxZ);

const layout = sidewalkLayout(level);
const otherOwners = new Set(ZONE_6_OWNERSHIP.neighbors.flatMap(({ ids }) => ids));
function walkMeshes(box) {
  const walks = [], ramps = [];
  for (const way of level.strips) {
    if (!["path", "sidewalk"].includes(way.kind) || way.bridge || otherOwners.has(way.id)) continue;
    if (!touches(way.points, box)) continue;
    const plan = layout.get(way.id);
    const pieces = plan ? plan.pieces.map(piece => piecePoints(way.points, piece)) : [way.points];
    for (const points of pieces) {
      add(walks, stripMesh(points, way.width - 0.035, surfaces[way.kind]), box, lift);
    }
    for (const ramp of plan?.ramps ?? []) {
      const mesh = rampMesh(ramp, [1, 1, 1]);
      // The base render keeps the curb and the ramp sides. Use only the sloped top.
      add(ramps, { positions: mesh.positions, indices: mesh.indices.slice(0, 6) }, box, lift);
    }
  }
  return { walks, ramps };
}

// The trail runs from the Zone 4 line at z = 470 m to the Zone 5 line at
// x = -50 m. The clip gives the exact end on each ownership line.
const station = ([x, z]) => projectOnLine(trail.points, x, z).s;
function crossing(axis, boundary, from = 0) {
  for (let i = 1; i < trail.points.length; i++) {
    const a = trail.points[i - 1], b = trail.points[i];
    if ((a[axis] - boundary) * (b[axis] - boundary) > 0 || station(b) < from) continue;
    const t = (boundary - a[axis]) / (b[axis] - a[axis]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  throw new Error("The trail does not cross the zone line");
}
const trailNorth = crossing(1, north, station([143.68, 387.55]));
const trailWest = crossing(0, west, station(trailNorth));
const from = station(trailNorth) - 1.5;
const finish = station(trailWest) + 1.5;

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

const isGround = ([x, z]) => sample(x, z)?.id === "ground";
const slabs = [], joints = [], gravel = [], grass = [];
add(joints, ribbon(from, finish, -half, half, surfaces.trail + 0.034), boxes.village);
for (let s = from; s + 0.025 < finish; s += 4.44) {
  const end = Math.min(finish, s + 4.43);
  for (const [lo, hi] of [[-half, -0.007], [0.007, half]]) {
    add(slabs, ribbon(s + 0.01, end, lo, hi, surfaces.trail + 0.041), boxes.village);
  }
}
// The aggregate shoulder stops where a walk, a drive, or a landing meets the trail.
for (let s = from; s < finish; s += 1.1) {
  const end = Math.min(finish, s + 1.1);
  for (const [lo, hi] of [[-half - 0.38, -half], [half, half + 0.38]]) {
    const middle = along((s + end) / 2, (lo + hi) / 2);
    const outside = along((s + end) / 2, lo < 0 ? lo - 0.4 : hi + 0.4);
    if (isGround(middle) && isGround(outside)) add(gravel, ribbon(s, end, lo, hi, 0.022), boxes.village);
  }
}
for (let s = from + 1; s < finish - 0.5; s += 0.89) {
  for (const offset of [-6.1, -3.9, -2.8, 2.8, 4.3, 6.5, 8.2]) {
    const [x, z] = along(s, offset + 0.23 * Math.sin(s + offset));
    if (x < west + 1.25 || z < north + 1 || !isGround([x, z])) continue;
    if (![[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([dx, dz]) => isGround([x + dx, z + dz]))) continue;
    if (Math.sin(s + offset * 2.1) > 0.58) continue;
    grass.push([x, terrain.height(x, z) + 0.018, z, 0.44 + 0.11 * Math.sin(s * 3.4 - offset)]);
  }
}

// Keep the raised sidewalk and the shared street paint above this asphalt.
const roads = { village: [], mid: [], east: [] };
const streetPlan = streetJunctions(level);
const roadIds = new Set(level.strips.filter(way => way.kind === "street" && !way.bridge &&
  !otherOwners.has(way.id) && Object.values(boxes).some(box => touches(way.points, box))).map(way => way.id));
for (const piece of streetPlan.pieces) {
  if (!roadIds.has(piece.strip.id)) continue;
  const mesh = stripMesh(piece.points, piece.width, surfaces.street + 0.006);
  for (const [id, box] of Object.entries(boxes)) add(roads[id], mesh, box);
}
// Fill the junction polygons of those streets from the shared footprint.
const roadNodes = new Set(level.strips.filter(s => roadIds.has(s.id)).flatMap(s => s.points.map(p => p.join(","))));
for (const node of [...streetPlan.junctions, ...streetPlan.joints]) {
  if (!roadNodes.has([node.x, node.z].join(","))) continue;
  const ring = node.ring ?? Array.from({ length: 16 }, (_, i) => [
    node.x + node.r * Math.cos(i * Math.PI / 8), node.z + node.r * Math.sin(i * Math.PI / 8),
  ]);
  const mesh = flatPolygon(ring, [], surfaces.street + 0.007);
  for (const [id, box] of Object.entries(boxes)) add(roads[id], mesh, box);
}
// The parking court at the Inman Village Curve is one paved area in the level.
const court = level.areas.find(area => area.id === INMAN_PARKING_ID);
add(roads.village, flatPolygon(court.outer, court.holes ?? [], surfaces.street + 0.006), boxes.village);

function shell(id) {
  const building = level.buildings.find(b => b.id === id);
  const { base, foot, top } = buildingSpan(level, building);
  const xs = building.outer.map(p => p[0]), zs = building.outer.map(p => p[1]);
  return { id, base, foot, top, bounds: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
}

function heightAt([x, z]) {
  return [x, sample(x, z).height, z];
}
// Every way that crosses a zone line, with the width and the sampled height
// at the line. The neighbor zone uses the same point for its side.
function joins(axis, boundary, keep) {
  return level.strips.filter(way => ["sidewalk", "path", "street", "trail"].includes(way.kind) && !way.bridge)
    .flatMap(way => way.points.slice(1).flatMap((b, i) => {
      const a = way.points[i];
      if ((a[axis] < boundary) === (b[axis] < boundary)) return [];
      const t = (boundary - a[axis]) / (b[axis] - a[axis]);
      const point = a.map((v, j) => v + (b[j] - v) * t);
      if (!keep(point)) return [];
      return [{ id: way.id, kind: way.kind, name: way.name, width: way.width, xyz: heightAt(point),
        sampled: sample(...point).id, owner: otherOwners.has(way.id) ? "neighbor" : "zone 6 to the line" }];
    }));
}

export const checks = {
  band: ZONE_6_BAND,
  packages: boxes,
  ownership: ZONE_6_OWNERSHIP,
  trail: {
    id: trail.id, width: trail.width,
    zone4Line: heightAt(trailNorth), zone5Line: heightAt(trailWest),
    meters: station(trailWest) - station(trailNorth),
    recipe: "4.43 m slabs in two halves, joints at trail + 0.034 m, slabs at trail + 0.041 m (the Zone 5 recipe)",
  },
  joins: {
    north: joins(1, north, ([x]) => x > west),
    south: joins(1, south, ([x]) => x > west),
    west: joins(0, west, ([, z]) => z > north && z < south),
  },
  buildings: [INMAN_WAY_TOWNHOMES, INMAN_CURVE_TOWNHOMES, LADYBIRD_BUILDING].map(shell),
  ramps: [...layout.values()].flatMap(({ ramps }) => ramps).filter(ramp =>
    ramp.a[0] > west && ramp.a[1] > north && ramp.a[1] < south).map(ramp => ({
      id: ramp.id, source: ramp.source, width: 2 * ramp.r,
      from: heightAt(ramp.a), to: heightAt(ramp.b), surfaceRise: ramp.h0 - ramp.h1,
    })),
  crossings: level.crossings.filter(c => c.points.some(([x, z]) => x > west && z > north && z < south))
    .map(c => ({ id: c.id, points: c.points.map(heightAt) })),
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const payload = Object.fromEntries(Object.entries(boxes).map(([id, box]) => [id, {
    ...walkMeshes(box), roads: roads[id],
  }]));
  console.log(JSON.stringify({ ...payload, slabs, joints, gravel, grass, checks }));
}
