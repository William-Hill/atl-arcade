import { readFileSync } from "node:fs";
import { BERNINA_METERS, BERNINA_START, berninaTreeFilter } from "../src/level/geo/bernina-route.js";
import { slicePolyline } from "../src/level/geo/bridges.js";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_START, FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { levelProps } from "../src/level/geo/props.js";
import { drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url), "utf8"));
const level = { ...read("level"), canopy: read("canopy") };
const way = (id) => level.strips.find((strip) => strip.id === id);
const trail = way(FREEDOM_SOUTH_TRAIL);
const terrain = terrainOf(level);
const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
const start = station(BERNINA_START.position);
const firstSlab = station(FREEDOM_SOUTH_START.position) + 79 - start;
const end = BERNINA_METERS + 2;
const half = trail.width / 2;
const top = surfaceTop(level, "trail");
const pathTop = surfaceTop(level, "path");
const mainSpur = way("w1431135523");
const loop = way("w1431135524");
const extension = way("w1431135525");
const road = [way("w208783340"), way("w208783342")];

function along(s, n) {
  const [x, z] = pointAt(trail.points, start + s);
  const [a, b] = pointAt(trail.points, start + s - 0.11);
  const [c, d] = pointAt(trail.points, start + s + 0.11);
  const length = Math.hypot(c - a, d - b);
  return [x - (d - b) * n / length, z + (c - a) * n / length];
}

function ground([x, z], rise = 0) {
  return [x, terrain.height(x, z) + rise, z];
}

function drape(mesh) {
  const { positions, indices } = drapeMesh(mesh, terrain);
  return { positions: Array.from(positions), indices: Array.from(indices) };
}

function ribbon(from, to, inner, outer, height) {
  const count = Math.ceil((to - from) / 0.7);
  const low = [];
  const high = [];
  for (let i = 0; i <= count; i++) {
    const s = from + (to - from) * i / count;
    low.push(along(s, inner(s)));
    high.unshift(along(s, outer(s)));
  }
  return drape(flatPolygon([...low, ...high], [], height));
}

const slabs = [];
for (let s = firstSlab; s < end - 0.02; s += 4.5) {
  slabs.push(ribbon(s + 0.008, Math.min(s + 4.492, end), () => -half, () => half, top + 0.04));
}
const seam = ribbon(firstSlab, end, () => -half, () => half, top + 0.034);
const sawcut = ribbon(firstSlab + 0.01, end - 0.05, () => -0.005, () => 0.007, top + 0.044);

function paved(strip, from, to, width = strip.width, offset = 0) {
  const points = slicePolyline(strip.points, from, to);
  return drape(stripMesh(points, width, pathTop + 0.018 + offset));
}
const paths = [
  paved(loop, 12.94, 100),
  paved(mainSpur, 0, 100),
  paved(extension, 0, 100),
];
const accessJoints = [];
for (const [strip, first, limit] of [[loop, 15, 32], [mainSpur, 4.2, 26]]) {
  for (let s = first; s < limit; s += 4.2) accessJoints.push(paved(strip, s, s + 0.016, strip.width - 0.08, 0.003));
}

const circle = along(22.6, -8.8);
const clearing = 4.8;
const rad = (r, a) => [circle[0] + r * Math.cos(a), circle[1] + r * Math.sin(a)];
const polygon = (r) => Array.from({ length: 48 }, (_, i) => rad(r, 2 * Math.PI * i / 48));
const court = drape(flatPolygon(polygon(clearing), [polygon(0.85)], 0.073));
const bed = drape(flatPolygon(polygon(0.88), [], 0.058));
const loopMouth = along(21.9, -half);
const courtWalk = [loopMouth, [circle[0] - 3.5, circle[1] - 0.35]];
const courtPath = drape(stripMesh(courtWalk, 1.45, 0.065));
const stones = Array.from({ length: 15 }, (_, i) => {
  const a = 0.05 + i * Math.PI * 2 / 15;
  return { xyz: ground(rad(clearing - 0.12, a), 0.10), angle: a };
}).filter(({xyz: [x, , z]}) => Math.hypot(x - loopMouth[0], z - loopMouth[1]) > 2.5);

function nearPavement([x, z], margin = 0.3) {
  return [loop, mainSpur, extension, ...road].some((street) =>
    projectOnLine(street.points, x, z).d < street.width / 2 + margin)
    || projectOnLine(courtWalk, x, z).d < 0.725 + margin;
}

const shoulders = [];
const banks = [];
const grass = [];
const shrubs = [];
for (const side of [-1, 1]) {
  const edge = (s) => half + 0.39 + 0.18 * Math.sin(s * 0.22 + side) ** 2;
  const bankWidth = (s) => edge(s) + (side === -1 ? 15.5 : 12) * Math.sin(Math.PI * (s - 1) / 82) ** 0.45;
  shoulders.push(ribbon(firstSlab, end, () => side * (half - 0.01), (s) => side * edge(s), 0.062));
  const bank = ribbon(1.1, 82.8, (s) => side * (edge(s) - 0.04), (s) => side * bankWidth(s), 0.027);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(trail.points, bank.positions[i], bank.positions[i + 2]);
    const m = Math.max(1.1, Math.min(82.8, s - start));
    bank.opacity.push(Math.max(0, Math.min(1, (m - 1.1) / 6, (82.8 - m) / 12, (bankWidth(m) - d) / 3)));
  }
  banks.push(bank);

  for (let s = 4.5; s < 81; s += 0.59) {
    for (const n of [0.48, 0.95, 1.95, 3.5, 5.4, 7.5, 10.5]) {
      const variation = Math.cos(s * 0.31 + n * 4.6 + side) + 0.65 * Math.sin(s * 1.2 - n);
      const offset = edge(s) + n + 0.34 * Math.sin(s * 3.7 + n);
      if (variation < -0.15 || offset > bankWidth(s) - 0.24) continue;
      const [x, z] = along(s + 0.13 * variation, offset * side);
      if (nearPavement([x, z], 0.45) || Math.hypot(x - circle[0], z - circle[1]) < clearing + 0.58) continue;
      grass.push([...ground([x, z], 0.035), (0.38 + Math.min(n, 5) * 0.074) * (1 + 0.19 * variation)]);
      if (n > 2 && variation > 1.1) shrubs.push([...ground([x, z], 0.03), 1.4 + 0.33 * Math.cos(s)]);
    }
  }
}

// The aerial and trail-level photos show a thick understory behind the
// cleared trail edge. Leave the side-path mouths and granite court open.
for (const [from, to, side, edge] of [[10, 29, 1, 5.4], [37, 73, -1, 6.5], [46, 68, 1, 5.9]]) {
  for (let s = from; s < to; s += 1.29) {
    const p = along(s, side * (edge + 1.05 * Math.sin(s * 0.45)));
    if (nearPavement(p, 0.84) || Math.hypot(p[0] - circle[0], p[1] - circle[1]) < clearing + 0.88) continue;
    shrubs.push([...ground(p, 0.03), 1.55 + 0.42 * Math.sin(s * 1.4)]);
  }
}

const trees = levelProps(level).filter(berninaTreeFilter(trail, start)).filter((p) =>
  !nearPavement([p.x, p.z], 0.5) && Math.hypot(p.x - circle[0], p.z - circle[1]) > clearing + 0.7,
);
for (let index = 0; index < 10; index++) {
  const a = index * Math.PI * 2 / 10;
  const p = rad(clearing + 0.95 + 0.4 * Math.sin(a * 5), a);
  if (nearPavement(p, 0.9) || projectOnLine(trail.points, ...p).d < half + 1.35) continue;
  const [x, y, z] = ground(p);
  trees.push({ x, y, z, species: "beech", scale: 0.62 + index % 3 * 0.07 });
}
for (const [s, n, scale] of [[12, 8.5, 1.1], [21, 6.0, 0.94], [32, 9.4, 1.2], [36, -6.5, 1.3], [47, 8.4, 1.15], [52, -9.8, 1.06], [65, 6.7, 1.2], [72, -10.1, 1.07]]) {
  const p = along(s, n);
  if (nearPavement(p, 0.9) || Math.hypot(p[0] - circle[0], p[1] - circle[1]) < clearing + 1.5) continue;
  const [x, y, z] = ground(p);
  if (trees.some((tree) => Math.hypot(x - tree.x, z - tree.z) < 2.3)) continue;
  trees.push({ x, y, z, species: "oak", scale });
}

const marker = ground(along(31.2, 4.7));
const label = ground(along(20.5, -4.7));
console.log(JSON.stringify({ slabs, seam, sawcut, paths, accessJoints, shoulders, banks, court, bed, courtPath, stones,
  grass, shrubs, trees: trees.map((p) => ({ ...p, along: projectOnLine(trail.points, p.x, p.z).s - start })),
  marker, label, beech: ground(circle, 0.03),
}));
