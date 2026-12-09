import { readFileSync } from "node:fs";
import { cumulative, slicePolyline } from "../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../src/level/geo/curbs.js";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { highlandBridgePropFilter, HIGHLAND_BRIDGE_METERS, HIGHLAND_BRIDGE_START } from "../src/level/geo/highland-bridge-route.js";
import { streetJunctions } from "../src/level/geo/junctions.js";
import { MARIPOSA_POOL_STRUCTURE, MONTAG_METERS, MONTAG_START, montagTreeFilter } from "../src/level/geo/montag-route.js";
import { levelProps } from "../src/level/geo/props.js";
import { buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { treeKindFor, treeTemplate } from "../src/level/geo/trees.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url)));
const level = { ...read("level"), canopy: read("canopy") };
const way = (id) => level.strips.find((strip) => strip.id === id);
const trail = way(FREEDOM_SOUTH_TRAIL);
const access = way("w1431135522");
const sidewalk = way("w282324122");
const road = way("w9239208");
const terrain = terrainOf(level);
const station = ([x, z]) => projectOnLine(trail.points, x, z).s;
const xz = ([x, , z]) => [x, z];
const start = station(xz(MONTAG_START.position));
const stop = MONTAG_METERS + 2;
const first = station(xz(HIGHLAND_BRIDGE_START.position)) + HIGHLAND_BRIDGE_METERS + 1.10 - start;
const half = trail.width / 2;
const trailY = surfaceTop(level, "trail");
const roadY = surfaceTop(level, "street");
const walkY = surfaceTop(level, "sidewalk");
const pathY = surfaceTop(level, "path");

function along(s, offset) {
  const [x, z] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.12);
  const [bx, bz] = pointAt(trail.points, start + s + 0.12);
  const length = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) * offset / length, z + (bx - ax) * offset / length];
}

function ground([x, z], rise = 0) {
  return [x, terrain.height(x, z) + rise, z];
}

function drape(mesh, lift = 0) {
  const result = drapeMesh(mesh, terrain);
  return { positions: Array.from(result.positions, (n, i) => i % 3 === 1 ? n + lift : n), indices: Array.from(result.indices) };
}

function ribbon(from, to, inner, outer, y) {
  const count = Math.ceil((to - from) / 0.6);
  const a = [], b = [];
  for (let i = 0; i <= count; i++) {
    const s = from + (to - from) * i / count;
    a.push(along(s, inner(s)));
    b.unshift(along(s, outer(s)));
  }
  return drape(flatPolygon(a.concat(b), [], y));
}

function nearTrail(points, maxDistance) {
  const last = cumulative(points).at(-1);
  const ranges = [];
  const step = 0.8;
  let from = null;
  for (let i = 0; i <= Math.ceil(last / step); i++) {
    const current = Math.min(i * step, last);
    const { s, d } = projectOnLine(trail.points, ...pointAt(points, current));
    const keep = s > start - 6 && s < start + stop + 10 && d < maxDistance;
    if (keep && from === null) from = current;
    if ((!keep || current === last) && from !== null) {
      if (current - from > 0.25) ranges.push(slicePolyline(points, from, current));
      from = null;
    }
  }
  return ranges;
}

const slabs = [];
for (let s = first; s < stop; s += 4.45) {
  slabs.push(ribbon(s + 0.008, Math.min(s + 4.442, stop), () => -half, () => half, trailY + 0.040));
}
const seam = ribbon(first, stop, () => -half, () => half, trailY + 0.034);
const sawcut = ribbon(first + 0.01, stop - 0.04, () => -0.005, () => 0.007, trailY + 0.043);

const junction = station(access.points[0]) - start;
const accessLength = cumulative(access.points).at(-1);
const atAccess = (s) => pointAt(access.points, s);
const edgeOfRoad = (p) => projectOnLine(road.points, ...p).d - road.width / 2;
let lo = 0, hi = accessLength;
while (hi - lo > 0.003) {
  const mid = (hi + lo) / 2;
  if (edgeOfRoad(atAccess(mid)) > 0) lo = mid;
  else hi = mid;
}
const roadEdge = (lo + hi) / 2;
const path = drape(stripMesh(slicePolyline(access.points, 0.6, roadEdge), access.width, pathY + 0.025));
const shared = drape(stripMesh(slicePolyline(access.points, roadEdge, accessLength), access.width, pathY + 0.015));

const streets = [];
const sidewalks = [];
const ramps = [];
for (const piece of streetJunctions(level).pieces.filter(({ strip }) => strip === road)) {
  for (const points of nearTrail(piece.points, 32)) streets.push(drape(stripMesh(points, piece.width, roadY + 0.009)));
}
const walkPlan = sidewalkLayout(level).get(sidewalk.id);
for (const piece of walkPlan.pieces) {
  for (const points of nearTrail(piecePoints(sidewalk.points, piece), 29)) {
    sidewalks.push(drape(stripMesh(points, sidewalk.width, walkY + 0.012, { curb: true, bottom: roadY + 0.01 })));
  }
}
for (const ramp of walkPlan.ramps) {
  const { s, d } = projectOnLine(trail.points, ...ramp.a);
  if (s > start - 2 && s < start + stop && d < 31) ramps.push(drape(rampMesh(ramp, [1, 1, 1]), 0.013));
}

const shoulder = [];
const verge = [];
const grass = [];
const shrubs = [];
const clear = (p, margin) => [access, road, sidewalk].every((way) => projectOnLine(way.points, ...p).d >= way.width / 2 + margin);
const nearEdge = (s) => half + 0.35 + 0.23 * Math.sin(s / 8.2) ** 2;
for (const side of [-1, 1]) {
  const bounds = side < 0 ? [[first, junction - 2.6], [junction + 2.6, stop]] : [[first, stop]];
  for (const [a, b] of bounds) shoulder.push(ribbon(a, b, () => side * half, (s) => side * nearEdge(s), 0.050));
  for (const [a, b] of side < 0 ? [[4, junction - 2.7], [junction + 3.2, stop]] : [[4, stop]]) {
    const width = (s) => nearEdge(s) + (side > 0 ? 9.0 : 4.15) * Math.sin(Math.PI * (s - a + 0.15) / (b - a + 0.3)) ** 0.62;
    const strip = ribbon(a, b, (s) => side * (nearEdge(s) - 0.025), (s) => side * width(s), 0.024);
    strip.opacity = [];
    for (let i = 0; i < strip.positions.length; i += 3) {
      const { s, d } = projectOnLine(trail.points, strip.positions[i], strip.positions[i + 2]);
      const m = Math.max(a, Math.min(b, s - start));
      strip.opacity.push(Math.max(0, Math.min(1, (m - a) / 2, (b - m) / 3, (width(m) - d) / 1.9)));
    }
    verge.push(strip);
    for (let s = a + 0.4; s < b - 0.3; s += 0.55) {
      for (const offset of [0.37, 0.89, 1.55, 2.35, 3.5, 4.8, 6.1, 7.3]) {
        const drift = Math.sin(s * 1.21 + offset * 4.8 + side);
        const d = nearEdge(s) + offset + drift * 0.24;
        const p = along(s, d * side);
        if (drift < -0.42 || d > width(s) - 0.18 || !clear(p, 0.51)) continue;
        grass.push([...ground(p, 0.036), 0.50 + 0.13 * offset + 0.15 * drift]);
        if (offset > 1.52 && Math.cos(s * 0.62 + d * 3.8) > 0.88) shrubs.push([...ground(p, 0.012), 0.69 + 0.35 * drift]);
      }
    }
  }
}

const hiddenByBridge = highlandBridgePropFilter(level);
const baseTrees = levelProps(level).filter(montagTreeFilter(trail, start)).filter((p) => !hiddenByBridge(p));
const trees = baseTrees.map((p) => {
  const [, kind, variant] = treeKindFor(p).split(":");
  const template = treeTemplate(kind, Number(variant), 0, "summer", { cards: true });
  let top = 0;
  for (let i = 1; i < template.positions.length; i += 3) top = Math.max(top, template.positions[i]);
  const height = top * (p.scale ?? 1);
  const species = kind === "pine" ? "pine" : kind === "dogwood" || kind === "myrtle" ? kind : "oak";
  const model = species === "pine" ? 10 : species === "oak" ? 7.6 : 5.9;
  return { ...p, species, sourceHeight: height, scale: 0.96 * height / model, along: station([p.x, p.z]) - start };
});
const fence = [];
for (const [from, to, offset] of [[25.0, 76.5, -2.84], [30.5, 73.5, 3.59]]) {
  const steps = Math.ceil((to - from) / 2.5);
  const run = Array.from({ length: steps + 1 }, (_, i) => ground(along(from + (to - from) * i / steps, offset), 0.015));
  fence.push(run);
}
const loft = level.buildings.find(({ id }) => id === "w211062135");
const [near, west, front] = [loft.outer[10], loft.outer[11], loft.outer[9]];
// `top`: the roof of the level building, which stands on its highest ground.
const loftTop = buildingSpan(level, loft).top;
const facades = [[near, west], [front, near]].map(([a, b]) => ({ a: ground(a), b: ground(b), height: loft.height, top: loftTop }));
const roadChecks = {
  road: road.id, sidewalk: sidewalk.id, access: access.id, trail: trail.id,
  accessMeters: junction, accessWidth: access.width, pavedTrailWidth: trail.width,
  roadEdge: atAccess(roadEdge), frontage: loft.id, facadeHeight: loft.height,
  treeReference: trees.map(({ x, z, species, sourceHeight }) => ({ x, z, species, sourceHeight })),
};
const poolStructure = level.buildings.find(({ id }) => id === MARIPOSA_POOL_STRUCTURE).outer.map((p) => ground(p));
console.log(JSON.stringify({ slabs, seam, sawcut, path, shared, streets, sidewalks, ramps, shoulder, verge, grass, shrubs, trees, fence, facades, poolStructure, roadChecks }));
