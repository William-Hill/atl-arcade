import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { densify, slicePolyline } from "../../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../../src/level/geo/curbs.js";
import { flatPolygon, orientRing, stripMesh } from "../../src/level/geo/extrude.js";
import { createGeoGroundSampler, pointInRings } from "../../src/level/geo/geo-ground.js";
import { buildingSpan, drapeMesh, terrainOf } from "../../src/level/geo/terrain.js";
import { withMcGruderAccess } from "../../src/level/geo/mcgruder-access.js";
import { withDobbsAccess } from "../../src/level/geo/dobbs-access.js";
import { withInmanJunction } from "../../src/level/geo/inman-junction.js";
import { withInmanSouthPaving } from "../../src/level/geo/inman-south-paving.js";
import { IRWIN_CROSSING, JUNCTION_PORCH, KROG_CROSSINGS, MARKET_FORECOURT, ZONE7_BUILDINGS, ZONE7_START, ZONE7_TRAIL, withZone7 } from "../../src/level/geo/zone7.js";
import { chainStrips, pointAt, projectOnLine } from "../../src/playtest/trail-script.js";

const read = name => JSON.parse(readFileSync(new URL(`../../levels/beltline-eastside/${name}.json`, import.meta.url)));
export const base = withMcGruderAccess(withDobbsAccess(withInmanSouthPaving(withInmanJunction({ ...read("level"), canopy: read("canopy") }))));
export const level = withZone7(base);
const terrain = terrainOf(level);
const sample = createGeoGroundSampler(level);
const waterTower = [-292.57, 817.06]; // center read from Esri aerial imagery
const strip = id => level.strips.find(way => way.id === id);
export const trail = chainStrips(ZONE7_TRAIL.map(strip), "trail")[0];
if (trail[0][1] > trail.at(-1)[1]) trail.reverse();

const station = ([x, z]) => projectOnLine(trail, x, z).s;
const start = station([ZONE7_START.position[0], ZONE7_START.position[2]]);
const crossing = strip(IRWIN_CROSSING);
const north = station(crossing.points[0]);
const south = station(crossing.points.at(-1));
const end = station(trail.at(-1));
const half = crossing.width / 2;
const lift = 0.014;
const shapes = { concrete: [], joints: [], shoulders: [], plate: [], paint: [], tactile: [], walks: [], pavers: [] };
const blocks = { west: [], east: [] };

function bake(mesh, extra = 0) {
  const draped = drapeMesh(mesh, terrain);
  return {
    positions: Array.from(draped.positions, (v, i) => i % 3 === 1 ? v + extra : v),
    indices: Array.from(draped.indices),
  };
}

function ribbon(a, b, low, high, y) {
  // Keep the strip joins on the mapped vertices. Offset the normal at each
  // end from the local tangent, including where the trail changes direction.
  const points = densify(slicePolyline(trail, a, b), 1.2);
  function edge(p, offset) {
    const s = station(p);
    const q = pointAt(trail, Math.max(0, s - 0.24));
    const r = pointAt(trail, Math.min(end, s + 0.24));
    const d = Math.hypot(r[0] - q[0], r[1] - q[1]);
    return [p[0] - offset * (r[1] - q[1]) / d, p[1] + offset * (r[0] - q[0]) / d];
  }
  return bake(flatPolygon([...points.map(p => edge(p, low)), ...points.toReversed().map(p => edge(p, high))], [], y));
}

const pavedSpans = [[start, north], [south, end]];
for (const [a, b] of pavedSpans) {
  // The lower underlay lies below the final McGruder slab where both packages
  // overlap. The seam sits over the procedural trail when zone 7 runs alone.
  shapes.joints.push(ribbon(a, b, -half + 0.006, half - 0.006, level.surfaces.trail + 0.014));
  for (let s = a; s + 0.025 < b; s += 4.45) {
    const next = Math.min(b, s + 4.45);
    const show = next - s > 4.39 ? next - 0.010 : next;
    for (const [lo, hi] of [[-half, -0.009], [0.009, half]]) {
      shapes.concrete.push(ribbon(s + 0.010, show, lo, hi, level.surfaces.trail + 0.026));
    }
  }
}

for (const [lo, hi] of [[-half - 0.36, -half], [half, half + 0.36]]) {
  for (const [a, b] of [[start + 2.5, north - 3.5], [south + 12, end - 0.5]]) {
    // Let the paved access paths meet the concrete edge without gravel over
    // the egress. The shoulder material stays at ground height.
    const joins = [815.7, 846.67, 912.98].map(z => station(trail.find(p => p[1] === z)));
    const gaps = joins.filter(s => s > a && s < b);
    let from = a;
    for (const join of [...gaps, b + 2.2]) {
      shapes.shoulders.push(ribbon(from, join - 2.2, lo, hi, 0.022));
      from = join + 2.2;
    }
  }
}

// Irwin's pale raised crossing is on the actual cycleway crossing. Paint
// only the roadway. Use its west/east flow for the seven trail-width bars.
shapes.plate.push(ribbon(north, south, -half, half, level.surfaces.trail + 0.031));
const road = crossing.points[1];
const roadS = station(road);
for (let i = -3; i <= 3; i++) {
  const s = roadS + i * 0.98;
  shapes.paint.push(ribbon(s - 0.17, s + 0.17, -half + 0.19, half - 0.19, level.surfaces.trail + 0.041));
}
for (const s of [roadS - 4.81, roadS + 4.79]) {
  // Both the crossing table and its sidewalk landings are under the plates.
  shapes.tactile.push(ribbon(s - 0.24, s + 0.24, -1.6, 1.6, level.surfaces.trail + 0.054));
}

// On Krog the marked footway ways give the road line and the sidewalk ends.
// Mark the 8 m roadway only, excluding the connective ramp legs.
function crossingBars(c) {
  const a = c.points[0];
  const b = c.points.at(-1);
  const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u = [(b[0] - a[0]) / distance, (b[1] - a[1]) / distance];
  const v = [-u[1], u[0]];
  for (let along = -3.1; along < 3.11; along += 0.90) {
    const point = (s, offset) => [(a[0] + b[0]) / 2 + u[0] * (along + s) + v[0] * offset,
      (a[1] + b[1]) / 2 + u[1] * (along + s) + v[1] * offset];
    const ring = [point(-0.22, -1.12), point(0.22, -1.12), point(0.22, 1.12), point(-0.22, 1.12)];
    shapes.paint.push(bake(flatPolygon(ring, [], level.surfaces.street + 0.027)));
  }
}
for (const c of KROG_CROSSINGS) crossingBars(c);

// Retain the generated curb geometry and use its clipped top surfaces, so
// sidewalk finish never crosses a road, fills a ramp cut, or joins across a
// boundary at a different width.
function inBand(points) {
  const result = [];
  let run = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points.slice(i - 1, i + 1);
    if (a[1] < 760 && b[1] < 760) continue;
    const t = (760 - a[1]) / (b[1] - a[1]);
    const join = [a[0] + (b[0] - a[0]) * t, 760];
    if (!run.length) run.push(a[1] >= 760 ? a : join);
    run.push(b[1] >= 760 ? b : join);
    if (b[1] < 760) {
      result.push(run);
      run = [];
    }
  }
  if (run.length) result.push(run);
  return result;
}

const layout = sidewalkLayout(level);
for (const way of level.strips) {
  if (!["path", "sidewalk"].includes(way.kind) || !way.points.some(p => p[1] >= 760)) continue;
  const plan = layout.get(way.id);
  const ranges = plan ? plan.pieces.map(piece => piecePoints(way.points, piece)) : [way.points];
  const destination = way.points.some(([x, z]) => x >= -245 && x <= 18 && z > 760)
    ? shapes.walks : way.points.some(([x, z]) => x < -245 && z > 760) ? blocks.west : blocks.east;
  for (const points of ranges.flatMap(inBand)) {
    destination.push(bake(stripMesh(points, way.width - 0.035, level.surfaces[way.kind]), lift));
  }
  for (const ramp of plan?.ramps ?? []) {
    if (ramp.a[1] < 760 || ramp.b[1] < 760) continue;
    destination.push(bake(rampMesh(ramp, [1, 1, 1]), lift));
  }
}
for (const area of [MARKET_FORECOURT, JUNCTION_PORCH]) {
  shapes.pavers.push(bake(flatPolygon(area.outer, [], level.surfaces.path), lift));
}

function shell(id) {
  const b = level.buildings.find(({ id: key }) => key === id);
  const outer = orientRing(b.outer, false);
  const holes = (b.holes ?? []).map(ring => orientRing(ring, true));
  const { foot, base, top } = buildingSpan(level, b);
  const walls = outer.map((a, i) => {
    const b = outer[(i + 1) % outer.length];
    const length = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const outward = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
    const bays = Math.max(1, Math.round(length / 4.05));
    const bayGrade = Array.from({ length: bays }, (_, k) => {
      const t = (k + 0.5) / bays;
      return terrain.height(a[0] + (b[0] - a[0]) * t + outward[0] * 0.5,
        a[1] + (b[1] - a[1]) * t + outward[1] * 0.5);
    });
    return { a, b, outward, bayGrade };
  });
  return { walls, foot, base, top, roof: flatPolygon(outer, holes, top - 0.09) };
}

const architecture = Object.fromEntries(Object.entries(ZONE7_BUILDINGS)
  .filter(([name]) => !["market", "studioplex"].includes(name))
  .map(([name, id]) => [name, shell(id)]));

const grass = [];
for (let s = start + 2.8; s < end - 2; s += 0.69) {
  const p = pointAt(trail, s);
  const q = pointAt(trail, s + 0.3);
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
  for (const offset of [-9, -6.6, -4.4, -3.05, 3.05, 4.65, 6.9, 9.2]) {
    const r = offset + 0.42 * Math.sin(s * 5.23 + offset * 2.33);
    const x = p[0] - r * (q[1] - p[1]) / d;
    const z = p[1] + r * (q[0] - p[0]) / d;
    if (Math.sin(s + offset * 3.2) > 0.7 || Math.abs(z - 799.3) < 7) continue;
    if (sample(x, z)?.id === "ground") grass.push([x, terrain.height(x, z) + 0.026, z, 0.53]);
  }
}

const frontage = [
  { outer: [[-151.2, 814.1], [-146.06, 812.5], [-150.3, 841.92], [-156.5, 842.1]], holes: [] },
  { outer: [[-158.25, 851.8], [-156.32, 854.24], [-174.0, 969.2], [-177.4, 967.1]], holes: [] },
];
for (const { outer, holes } of frontage) {
  shapes.pavers.push(bake(flatPolygon(outer, holes, 0.039)));
}

const grade = ([x, z]) => [x, terrain.height(x, z), z];
const stairs = [[-148.71, 847.24], [-143.12, 847.36]].map(grade);
const crossingPosts = [[-155.6, 793.4], [-148.0, 804.0]].map(grade);
const southTrees = [];
for (let z = 857; z < 935; z += 6.1) {
  const x = -156.21 - (z - 852.2) * 21.82 / 143.57 - 0.95;
  if (!level.buildings.some(b => pointInRings(x, z, [b.outer, ...(b.holes ?? [])]))) southTrees.push(grade([x, z]));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(JSON.stringify({ architecture, shapes, blocks, grass, waterTower: grade(waterTower), stairs, crossingPosts, southTrees }));
}
