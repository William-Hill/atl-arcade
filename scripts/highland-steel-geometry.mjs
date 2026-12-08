import { readFileSync } from "node:fs";
import { BERNINA_METERS, BERNINA_START } from "../src/level/geo/bernina-route.js";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { HIGHLAND_STEEL_METERS, HIGHLAND_STEEL_START, highlandSteelTreeFilter } from "../src/level/geo/highland-steel-route.js";
import { levelProps } from "../src/level/geo/props.js";
import { buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url), "utf8"));
const level = { ...read("level"), canopy: read("canopy") };
const way = (id) => level.strips.find((strip) => strip.id === id);
const trail = way(FREEDOM_SOUTH_TRAIL);
const terrain = terrainOf(level);
const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
const start = station(HIGHLAND_STEEL_START.position);
const clipStart = station(BERNINA_START.position) + BERNINA_METERS + 2 - start;
const end = HIGHLAND_STEEL_METERS + 2;
const half = trail.width / 2;
const top = surfaceTop(level, "trail");
const pathTop = surfaceTop(level, "path");
const access = way("w1431140283");
const pavement = [access, way("w208783340"), way("w211062189"), way("w1043074286"),
  way("w1396654856"), way("w1396654857"), way("w1396654858")];

function along(s, n) {
  const [x, z] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.12);
  const [bx, bz] = pointAt(trail.points, start + s + 0.12);
  const length = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) * n / length, z + (bx - ax) * n / length];
}

function ground([x, z], rise = 0) {
  return [x, terrain.height(x, z) + rise, z];
}

function drape(mesh) {
  const { positions, indices } = drapeMesh(mesh, terrain);
  return { positions: Array.from(positions), indices: Array.from(indices) };
}

function ribbon(from, to, inner, outer, height) {
  const count = Math.ceil((to - from) / 0.72);
  const low = [], high = [];
  for (let i = 0; i <= count; i++) {
    const s = from + (to - from) * i / count;
    low.push(along(s, inner(s)));
    high.unshift(along(s, outer(s)));
  }
  return drape(flatPolygon(low.concat(high), [], height));
}

const seam = ribbon(clipStart, end, () => -half, () => half, top + 0.034);
const sawcut = ribbon(clipStart + 0.01, end - 0.04, () => -0.005, () => 0.007, top + 0.044);
const slabs = [];
for (let s = clipStart; s < end; s += 4.5) {
  slabs.push(ribbon(s + 0.008, Math.min(s + 4.492, end), () => -half, () => half, top + 0.040));
}
const connector = drape(stripMesh(access.points, access.width, pathTop + 0.019));

function clearance([x, z], margin) {
  return !pavement.some((strip) => projectOnLine(strip.points, x, z).d <= strip.width / 2 + margin);
}

const shoulders = [];
const banks = [];
const grass = [];
const shrubs = [];
for (const side of [-1, 1]) {
  const edge = (s) => half + 0.34 + 0.15 * Math.sin(s * 0.18 + side) ** 2;
  const width = (s) => side === 1 ? edge(s) + 15 * Math.sin(Math.PI * (s - 1) / 82) ** 0.58 : 5.2;
  shoulders.push(ribbon(clipStart, end, () => side * (half - 0.01), (s) => side * edge(s), 0.062));
  const bank = ribbon(1.1, 82.8, (s) => side * (edge(s) - 0.03), (s) => side * width(s), 0.028);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(trail.points, bank.positions[i], bank.positions[i + 2]);
    const m = Math.max(1.1, Math.min(82.8, s - start));
    bank.opacity.push(Math.max(0, Math.min(1, (m - 1.1) / 6, (82.8 - m) / 9, (width(m) - d) / 2.8)));
  }
  banks.push(bank);
  for (let s = 3.2; s < 81; s += 0.6) {
    for (const n of [0.43, 0.92, 1.72, 2.9, 4.8, 7.1, 9.3, 12.4]) {
      const drift = Math.sin(0.28 * s - 3.8 * n + side) + 0.74 * Math.cos(1.07 * s + n);
      const offset = edge(s) + n + 0.32 * Math.sin(s * 2.9 + n * 3);
      if (offset > width(s) - 0.22 || drift < (side === 1 ? -0.49 : -0.22)) continue;
      const point = along(s + 0.14 * drift, side * offset);
      if (!clearance(point, 0.5)) continue;
      const height = (side === 1 ? 0.87 : 0.52) * (0.89 + 0.13 * Math.min(n, 4) + 0.22 * drift);
      grass.push([...ground(point, 0.03), height]);
      if (n > 3 && drift > 1.22) shrubs.push([...ground(point), 1.5 + 0.25 * Math.cos(s)]);
    }
  }
}

const trees = levelProps(level).filter(highlandSteelTreeFilter(trail, start))
  .filter(({ x, z }) => clearance([x, z], 0.72))
  .map((p) => ({ ...p, along: station([p.x, 0, p.z]) - start }));
// The aerial shows shade on the access-road edge and openings across the
// sunnier planted bank. Keep the mapped paths clear of trunks.
for (const [s, n, scale] of [[13, -4.9, 1.0], [23, -5.1, 1.04], [32, -4.8, 1.18], [42, -5.2, 1.06],
  [53, -5.2, 1.15], [59, -5.0, 0.95], [17, 12.3, 1.19], [47, 13.2, 1.25], [72, 11.5, 1.12]]) {
  const point = along(s, n);
  if (!clearance(point, 0.88)) continue;
  const [x, y, z] = ground(point);
  if (trees.some((tree) => Math.hypot(x - tree.x, z - tree.z) < 2.7)) continue;
  trees.push({ x, y, z, scale, species: "oak", along: s });
}

const building = level.buildings.find((b) => b.id === "r4314932");
const span = buildingSpan(level, building);
const [north, jog, reveal, south, turn] = [2, 3, 4, 5, 6].map((i) => building.outer[i]);
// The north wall begins behind the handoff. Include just the visible end.
const facing = [[north, jog, 0.61, 1], [jog, reveal, 0, 1], [reveal, south, 0, 1], [south, turn, 0, 0.22]];
const marker = ground(along(64.1, -4.1));
console.log(JSON.stringify({ seam, sawcut, slabs, connector, shoulders, banks, grass, shrubs, trees, facing, span, marker }));
