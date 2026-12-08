import { readFileSync } from "node:fs";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { freedomSouthTreeFilter, FREEDOM_SOUTH_START, FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { levelProps } from "../src/level/geo/props.js";
import { drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";
import { slicePolyline } from "../src/level/geo/bridges.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url), "utf8"));
const level = { ...read("level"), canopy: read("canopy") };
const way = (id) => level.strips.find((strip) => strip.id === id);
const trail = way(FREEDOM_SOUTH_TRAIL);
const t = terrainOf(level);
const [sx, , sz] = FREEDOM_SOUTH_START.position;
const start = projectOnLine(trail.points, sx, sz).s;
const half = trail.width / 2;
const top = surfaceTop(level, "trail");
const connectors = [way("w186814447"), way("w186814448"), way("w1431135524")];
const edgeRoads = [way("w208783342"), way("w562435704"), way("w562435705")];

function along(s, n) {
  const [x, z] = pointAt(trail.points, start + s);
  const [a, b] = pointAt(trail.points, start + s - 0.11);
  const [c, d] = pointAt(trail.points, start + s + 0.11);
  const len = Math.hypot(c - a, d - b);
  return [x - (d - b) * n / len, z + (c - a) * n / len];
}

function drape(mesh) {
  const result = drapeMesh(mesh, t);
  return { positions: Array.from(result.positions), indices: Array.from(result.indices) };
}

function ribbon(from, to, inner, outer, height) {
  const count = Math.ceil((to - from) / 0.71);
  const low = [];
  const high = [];
  for (let i = 0; i <= count; i += 1) {
    const s = from + (to - from) * i / count;
    low.push(along(s, inner(s)));
    high.unshift(along(s, outer(s)));
  }
  return drape(flatPolygon(low.concat(high), [], height));
}

const slabs = [];
for (let s = -0.12; s < 79; s += 4.5) {
  slabs.push(ribbon(s + 0.008, Math.min(s + 4.492, 79), () => -half, () => half, top + 0.040));
}
const seam = ribbon(-0.12, 79, () => -half, () => half, top + 0.034);
const sawcut = ribbon(0.05, 78.95, () => -0.005, () => 0.007, top + 0.044);

const stone = [];
const banks = [];
const grass = [];
const brush = [];
const blooms = [];
for (const side of [-1, 1]) {
  const edge = (s) => half + 0.19 + 0.115 * Math.sin(s * 0.18 + side) ** 2;
  const width = (s) => edge(s) + (side === 1 ? 15.1 : 11.2) * Math.sin(Math.PI * (s + 2.5) / 85) ** 0.58;
  stone.push(ribbon(0, 79, () => side * (half - 0.012), (s) => side * edge(s), 0.065));
  const mesh = ribbon(-2.5, 82.5, (s) => side * (edge(s) - 0.025), (s) => side * width(s), 0.031);
  mesh.opacity = [];
  for (let j = 0; j < mesh.positions.length; j += 3) {
    const { s: alongTrail, d } = projectOnLine(trail.points, mesh.positions[j], mesh.positions[j + 2]);
    const s = Math.min(82.5, Math.max(-2.5, alongTrail - start));
    mesh.opacity.push(Math.max(0, Math.min(1, (s + 2.5) / 7, (82.5 - s) / 8.5, (width(s) - d) / 3.7)));
  }
  banks.push(mesh);

  for (let s = 0; s < 82; s += 0.47) {
    for (const n of [0.6, 1.15, 2.1, 3.6, 5.8, 8.6, 11.5]) {
      const drift = Math.cos(s * 0.24 + side + n * 1.35) + 0.52 * Math.sin(s * 0.55 - n * 2.77);
      if (drift < -0.28) continue;
      const offset = edge(s) + n + 0.37 * Math.sin(s * 4.79 + n * 11);
      if (offset > width(s) - 0.23) continue;
      const [x, z] = along(s + 0.19 * Math.cos(s + n), side * offset);
      const paved = [...connectors, ...edgeRoads].some((w) => projectOnLine(w.points, x, z).d < w.width / 2 + 0.56);
      if (paved) continue;
      const height = (0.62 + Math.min(n, 5) * 0.13) * (1 + drift * 0.20);
      const spot = [x, t.height(x, z) + 0.027, z, height];
      grass.push(spot);
      if (n > 3 && drift > 0.59 && Math.sin(s * 1.1 + n) > 0.75) brush.push(spot);
      if (n < 4 && drift > 0.5 && Math.cos(s * 2.2 + n) > 0.89) blooms.push(spot);
    }
  }
}

// The photo-station bank is a young thicket behind the meadow, with openings
// between the groups so the connector still reads from the main trail.
for (const [from, to, side, inset] of [[12, 25, 1, 7.8], [29, 51, 1, 8.1], [55, 72, 1, 6.5], [29, 42, -1, 7.0]]) {
  for (let s = from; s < to; s += 1.23) {
    for (const row of [0, 1.28]) {
      const n = inset + row + 0.57 * Math.sin(s * 0.59 + row * 2.0);
      const [x, z] = along(s + 0.28 * Math.sin(s * 1.7), side * n);
      if ([...connectors, ...edgeRoads].some((w) => projectOnLine(w.points, x, z).d < w.width / 2 + 1.1)) continue;
      brush.push([x, t.height(x, z) + 0.024, z, 1.67 + 0.43 * Math.sin(s * 0.68 + row * 2.6)]);
    }
  }
}

// Use the actual mapped connectors, with a short runway past the trail edge.
const junctions = [
  { strip: connectors[0], from: 7, to: 25 },
  { strip: connectors[1], from: 0, to: 25 },
  { strip: connectors[2], from: 0, to: 13 },
];
const pathTop = surfaceTop(level, "path");
const paths = junctions.map(({ strip, from, to }) => drape(stripMesh(
  slicePolyline(strip.points, from, to), strip.width, pathTop + 0.018)));

const trees = levelProps(level).filter(freedomSouthTreeFilter(trail, start)).map((p) => ({
  x: p.x, y: p.y, z: p.z, scale: p.scale ?? 1, species: p.species, along: projectOnLine(trail.points, p.x, p.z).s - start,
}));

function placement(s, offset) {
  const [x, z] = along(s, offset);
  return [x, t.height(x, z), z];
}

console.log(JSON.stringify({ slabs, seam, sawcut, stone, banks, grass, brush, blooms, paths, trees,
  marker: placement(20.2, -4.35), photoPost: placement(44.1, 3.85),
}));
