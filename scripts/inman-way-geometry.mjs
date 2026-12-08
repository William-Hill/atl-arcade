import { readFileSync } from "node:fs";
import { cumulative, densify, slicePolyline } from "../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../src/level/geo/curbs.js";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { INMAN_JUNCTION_ROADS, INMAN_JUNCTION_WALKS, withInmanJunction } from "../src/level/geo/inman-junction.js";
import { INMAN_WAY_METERS, INMAN_WAY_START, INMAN_WAY_TOWNHOMES, inmanWayTreeFilter } from "../src/level/geo/inman-way-route.js";
import { streetJunctions } from "../src/level/geo/junctions.js";
import { MONTAG_METERS, MONTAG_START, montagTreeFilter } from "../src/level/geo/montag-route.js";
import { levelProps } from "../src/level/geo/props.js";
import { buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { treeKindFor, treeTemplate } from "../src/level/geo/trees.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url)));
const level = withInmanJunction({ ...read("level"), canopy: read("canopy") });
const way = (id) => level.strips.find((strip) => strip.id === id);
const trail = way(FREEDOM_SOUTH_TRAIL);
const connector = way("w554592639");
const upperPath = way("w554592637");
const roads = [way("w211062141"), way("w9239208"), way("w693754585")];
const walks = [way("w282324122"), way("w1384938389")];
const terrain = terrainOf(level);
const xz = ([x, , z]) => [x, z];
const station = ([x, z]) => projectOnLine(trail.points, x, z).s;
const start = station(xz(INMAN_WAY_START.position));
const stop = INMAN_WAY_METERS + 1;
const first = station(xz(MONTAG_START.position)) + MONTAG_METERS + 1.10 - start;
const half = trail.width / 2;
const trailY = surfaceTop(level, "trail");
const roadY = surfaceTop(level, "street");
const walkY = surfaceTop(level, "sidewalk");
const pathY = surfaceTop(level, "path");
const branch = connector.points.slice().reverse();
const branchLength = cumulative(branch).at(-1);
const junction = station(branch[0]) - start;
const [ax, az] = branch[0];
const [bx, bz] = branch.at(-1);

function branchPoint(s, lateral) {
  const [x, z] = pointAt(branch, s);
  return [x - (bz - az) / branchLength * lateral, z + (bx - ax) / branchLength * lateral];
}

function along(s, lateral) {
  const [x, z] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.12);
  const [bx, bz] = pointAt(trail.points, start + s + 0.12);
  const length = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) * lateral / length, z + (bx - ax) * lateral / length];
}

function ground([x, z], rise = 0) {
  return [x, terrain.height(x, z) + rise, z];
}

function drape(mesh, rise = 0) {
  const result = drapeMesh(mesh, terrain);
  return { positions: Array.from(result.positions, (n, i) => i % 3 === 1 ? n + rise : n), indices: Array.from(result.indices) };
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
  const total = cumulative(points).at(-1);
  const ranges = [];
  let from = null;
  for (let i = 0; i <= Math.ceil(total / 0.8); i++) {
    const current = Math.min(i * 0.8, total);
    const { s, d } = projectOnLine(trail.points, ...pointAt(points, current));
    const keep = s >= start - 4 && s <= start + stop + 9 && d < maxDistance;
    if (keep && from === null) from = current;
    if ((!keep || current === total) && from !== null) {
      if (current - from > 0.25) ranges.push(slicePolyline(points, from, current));
      from = null;
    }
  }
  return ranges;
}

const seam = ribbon(first, stop, () => -half, () => half, trailY + 0.034);
const sawcut = ribbon(first + 0.02, stop - 0.01, () => -0.007, () => 0.006, trailY + 0.044);
const slabs = [];
for (let s = first; s < stop; s += 4.36) {
  slabs.push(ribbon(s + 0.009, Math.min(s + 4.35, stop), () => -half, () => half, trailY + 0.040));
}
const street = streetJunctions(level);
const asphalt = [];
for (const piece of street.pieces.filter(({ strip }) => roads.includes(strip))) {
  for (const run of nearTrail(piece.points, 33)) asphalt.push(drape(stripMesh(run, piece.width, roadY + 0.008)));
}
for (const joint of [...street.junctions, ...street.joints]) {
  const p = [joint.x, joint.z];
  if (!roads.some((way) => way.points.some((point) => Math.hypot(point[0] - p[0], point[1] - p[1]) < 0.021))) continue;
  if (station(p) < start - 2 || station(p) > start + stop + 8 || projectOnLine(trail.points, ...p).d > 33) continue;
  const ring = joint.ring ?? Array.from({ length: 16 }, (_, i) => [
    p[0] + joint.r * Math.cos(i * Math.PI / 8), p[1] + joint.r * Math.sin(i * Math.PI / 8),
  ]);
  asphalt.push(drape(flatPolygon(ring, [], roadY + 0.013)));
}

const sidewalks = [];
const ramps = [];
const walkPlan = sidewalkLayout(level);
for (const way of walks) {
  const layout = walkPlan.get(way.id);
  for (const piece of layout.pieces) {
    for (const run of nearTrail(piecePoints(way.points, piece), 39)) {
      sidewalks.push(drape(stripMesh(run, way.width, walkY + 0.013, { curb: true, bottom: roadY + 0.01 })));
    }
  }
  for (const ramp of layout.ramps) {
    const { s, d } = projectOnLine(trail.points, ...ramp.b);
    if (s >= start - 2 && s <= start + stop + 8 && d < 40) ramps.push(drape(rampMesh(ramp, [1, 1, 1]), 0.013));
  }
}
const link = drape(stripMesh(slicePolyline(branch, 0.46, branchLength), connector.width, pathY + 0.026));
// Keep the upper landing continuous over the short gap between mapped ways.
const upperWalk = drape(stripMesh([...upperPath.points, branch.at(-1)], upperPath.width, pathY + 0.013));
const stone = [];
const azimuth = Math.atan2(bz - az, bx - ax);
const boardwalk = [];
for (let s = 2.75; s < 7.18; s += 0.148) boardwalk.push(ground(branchPoint(s, 0), pathY + 0.064));
const steps = [];
const cheek = [];
for (const [from, to] of [[12.80, 17.93], [19.20, 23.99]]) {
  const flights = Math.ceil((to - from) / 0.355);
  for (let i = 0; i < flights; i++) {
    const a = from + (to - from) * i / flights;
    const b = from + (to - from) * (i + 1) / flights;
    const corners = [branchPoint(a, -1.36), branchPoint(a, 1.36), branchPoint(b, 1.36), branchPoint(b, -1.36)];
    const elevation = Math.max(...corners.map((p) => ground(p, pathY + 0.034)[1]));
    const [x, z] = branchPoint((a + b) * 0.5, 0);
    steps.push({ position: [x, elevation, z], depth: b - a });
  }
  for (const side of [-1, 1]) {
    cheek.push(densify([branchPoint(from, side * 1.45), branchPoint(to, side * 1.45)], 0.8).map((p) => ground(p, pathY)));
  }
}
for (const side of [-1, 1]) {
  for (let s = 3.05; s < 23; s += 0.34) {
    const beds = s < 8.0 ? 1.26 : side > 0 && s > 12 && s < 21 ? 1.85 : 0.46;
    for (let n = 0.14; n < beds; n += 0.36) {
      if (Math.sin(s * 6.82 + n * 4.6 * side) < -0.55) continue;
      const p = branchPoint(s, side * (connector.width / 2 + 0.14 + n));
      if (projectOnLine(trail.points, ...p).d < half + 0.45) continue;
      stone.push([...ground(p, -0.03), 0.19 + 0.29 * Math.sin(s * 3.22 + n * 8.3) ** 2]);
    }
  }
}

const paved = [...new Set([connector, ...roads, ...walks, ...[...INMAN_JUNCTION_ROADS, ...INMAN_JUNCTION_WALKS].map(way)])];
const keepClear = (p, margin) => paved.every((way) => projectOnLine(way.points, ...p).d >= way.width / 2 + margin);
const shoulder = [];
const banks = [];
const grass = [];
const fence = [];
for (const side of [-1, 1]) {
  const ranges = side > 0 ? [[first, junction - 2.65], [junction + 2.65, stop]] : [[first, 54.6], [68.1, stop]];
  for (const [a,b] of ranges) {
    const wide = (s) => half + 0.45 + 0.16 * Math.sin(s / 5.6) ** 2;
    shoulder.push(ribbon(a, b, () => side * half, (s) => side * wide(s), 0.056));
    const width = (s) => wide(s) + (side > 0 ? 9.5 : 4.1) * Math.sin(Math.PI * (s - a + 0.11) / (b - a + 0.22)) ** 0.61;
    const bank = ribbon(a, b, (s) => side * (wide(s) - 0.03), (s) => side * width(s), 0.024);
    bank.opacity = [];
    for (let i = 0; i < bank.positions.length; i += 3) {
      const { s, d } = projectOnLine(trail.points, bank.positions[i], bank.positions[i+2]);
      const m = Math.max(a, Math.min(b, s - start));
      bank.opacity.push(Math.max(0, Math.min(1, (m-a)/2.3, (b-m)/3.8, (width(m) - d)/1.75)));
    }
    banks.push(bank);
    for (let s = a + 0.38; s < b - 0.23; s += 0.64) {
      for (const offset of [0.41, 0.91, 1.55, 2.4, 3.5, 5.0, 6.6, 7.9]) {
        const drift = Math.sin(s * 0.91 + offset * 6.3 + side);
        const d = wide(s) + offset + drift * 0.26;
        const p = along(s, side * d);
        if (drift < -0.4 || d > width(s) - 0.17 || !keepClear(p, 0.58)) continue;
        grass.push([...ground(p, 0.033), 0.49 + 0.085 * offset + 0.16 * drift]);
      }
    }
  }
}
for (const [a,b,n] of [[3.0,54.0,-2.88], [25.1,67.0,3.05]]) {
  const count = Math.ceil((b-a)/2.52);
  const points = Array.from({ length: count+1 }, (_, i) => along(a+(b-a)*i/count,n));
  const clear = points.filter((p) => keepClear(p, 0.30));
  if (clear.length && clear.length === points.length) fence.push(points.map(p => ground(p, 0.01)));
  else {
    const last = points.findIndex(p => !keepClear(p, 0.30));
    if (last > 1) fence.push(points.slice(0,last).map(p => ground(p, 0.01)));
  }
}

const overlapsMontag = montagTreeFilter(trail, station(xz(MONTAG_START.position)));
const trees = levelProps(level).filter(inmanWayTreeFilter(trail, start)).filter((p) => !overlapsMontag(p)).map((p) => {
  const [, species, variant] = treeKindFor(p).split(":");
  const map = treeTemplate(species, Number(variant), 0, "summer", { cards: true });
  let height = 0;
  for (let i = 1; i < map.positions.length; i += 3) height = Math.max(height, map.positions[i]);
  const small = ["dogwood", "myrtle"].includes(species);
  const modelHeight = species === "pine" ? 10 : small ? 5.9 : 7.6;
  return { ...p, species, scale: 0.97 * height * (p.scale ?? 1) / modelHeight, along: station([p.x,p.z]) - start };
});

const townhouse = level.buildings.find(({ id }) => id === INMAN_WAY_TOWNHOMES);
const { base, foot } = buildingSpan(level, townhouse);
const facades = [[0,1], [3,0]].map(([a,b]) => ({ a: townhouse.outer[a], b: townhouse.outer[b], base, height: townhouse.height }));
const townhouseShell = { corners: townhouse.outer, base, foot, height: townhouse.height };
const propScale = { fenceHeight: 1.07, treadWidth: 2.72, sidewalkWidth: 2, entryHeight: 2.10 };
console.log(JSON.stringify({ seam,sawcut,slabs,asphalt,sidewalks,ramps,link,upperWalk,stone,azimuth,boardwalk,steps,cheek,shoulder,banks,grass,trees,fence,facades,townhouseShell,
  checks: { junction, connector: connector.id, connectorWidth: connector.width, trailWidth: trail.width, roads: roads.map(({id,name,width})=>({id,name,width})), walks: walks.map(({id,width})=>({id,width})), propScale, frontage: townhouse.id }
}));
