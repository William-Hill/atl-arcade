import { readFileSync } from "node:fs";
import { bridgeLayout, densify, ribbonEdges, slicePolyline } from "../src/level/geo/bridges.js";
import { flatPolygon } from "../src/level/geo/extrude.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { BRIDGE, bridgeDeck, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const level = JSON.parse(readFileSync(new URL("../levels/beltline-eastside/level.json", import.meta.url), "utf8"));
const strip = (id) => level.strips.find((way) => way.id === id);
const trail = strip("w83291377");
const terrain = terrainOf(level);
const [spawnX, , spawnZ] = level.spawn.position;
const origin = projectOnLine(trail.points, spawnX, spawnZ).s;
const half = trail.width / 2;
const trailTop = surfaceTop(level, "trail");

function offsetAt(points, s, offset = 0) {
  const [x, z] = pointAt(points, s);
  const [ax, az] = pointAt(points, s - 0.12);
  const [bx, bz] = pointAt(points, s + 0.12);
  const length = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) * offset / length, z + (bx - ax) * offset / length];
}

function ribbon(start, end, a, b, lift) {
  const steps = Math.ceil((end - start) / 0.72);
  const near = [];
  const far = [];
  for (let i = 0; i <= steps; i += 1) {
    const s = start + (end - start) * i / steps;
    near.push(offsetAt(trail.points, origin + s, a(s)));
    far.unshift(offsetAt(trail.points, origin + s, b(s)));
  }
  const mesh = drapeMesh(flatPolygon(near.concat(far), [], lift), terrain);
  return { positions: Array.from(mesh.positions), indices: Array.from(mesh.indices) };
}

function levelPoint(x, z) {
  return [x, terrain.height(x, z), z];
}

function bridge(id, beams, pierDistances) {
  const way = strip(id);
  const layout = bridgeLayout(level, way);
  const height = bridgeDeck(level, way).raw;
  const top = surfaceTop(level, way.kind);
  const centerline = densify(slicePolyline(layout.points, ...layout.span), 1.8);
  const y = (p) => top + height(...p) - BRIDGE.slab;
  const widths = Array.from({ length: beams }, (_, i) => (way.width - 1.25) * (i / (beams - 1) - 0.5));
  const rails = ribbonEdges(centerline, way.width / 2 + 0.024);
  const piers = pierDistances.map((distance) => {
    const ends = [-1, 1].map((side) => offsetAt(layout.points, distance, side * (way.width / 2 - 0.32)));
    const columns = (way.kind === "path" ? [0] : [-0.35, 0, 0.35]).flatMap((offset) => {
      const point = offsetAt(layout.points, distance, offset * way.width);
      if (projectOnLine(trail.points, ...point).d < half + 1.05) return [];
      return [{ foot: levelPoint(...point), soffit: y(point) }];
    });
    return { cap: ends.map(([x, z]) => [x, y([x, z]), z]), columns };
  });
  return {
    kind: way.kind,
    fascia: [rails.left, rails.right].map((edge) => edge.map(([x, z]) => [x, y([x, z]), z])),
    girders: widths.map((offset) => ribbonEdges(centerline, 0, offset).left.map(([x, z]) => [x, y([x, z]), z])),
    piers,
  };
}

const slabs = [];
for (let s = -28; s < 87; s += 4.5) {
  slabs.push(ribbon(s + 0.008, Math.min(s + 4.492, 87), () => -half, () => half, trailTop + 0.030));
}
const base = ribbon(-28, 87, () => -half, () => half, trailTop + 0.022);
const shoulders = [-1, 1].map((side) => ribbon(-27, 86, () => side * half,
  (s) => side * (half + 0.25 + 0.12 * Math.sin(s * 0.13) ** 2), 0.045));

// The market bay is the lower ground on the west of the trail. Use the
// mapped connector as the north edge and keep the east connector open.
const plaza = ribbon(4, 52, () => half + 0.18,
  (s) => half + 0.45 + 13 * Math.sin(Math.PI * (s - 4) / 48) ** 0.52, 0.047);
const gravelApron = ribbon(9, 51, () => -half - 0.16,
  (s) => -half - 0.4 - 5.5 * Math.sin(Math.PI * (s - 9) / 42) ** 0.54, 0.037);

const connectors = ["w186813134", "w186814447", "w186814448"].map(strip);

const plants = [];
for (const [start, end, side, reach] of [[-27, 7, 1, 9], [-27, 8, -1, 7], [49, 86, 1, 9], [58, 86, -1, 7]]) {
  for (let s = start; s < end; s += 0.86) {
    for (const k of [0.15, 0.37, 0.68, 0.91]) {
      const drift = Math.sin(s * 0.57 + k * 11 + side) + Math.cos(s * 0.27 + k * 5);
      if (drift < -0.40) continue;
      const offset = half + k * reach * (0.84 + 0.13 * Math.sin(s * 0.23 + side)) + 0.35 * Math.sin(s * 2.13 + k * 9);
      const [x, z] = offsetAt(trail.points, origin + s + 0.36 * Math.sin(s * 2.34 + k * 9), side * offset);
      const onAccess = connectors.some((way) => projectOnLine(way.points, x, z).d < way.width / 2 + 0.40);
      if (!onAccess) plants.push([...levelPoint(x, z), 0.78 + 0.64 * k + drift * 0.13]);
    }
  }
}

const furniture = Object.fromEntries(Object.entries({
  stalls: [[326.9, 17.0], [326.6, 28.9]],
  tents: [[328.5, 9.2], [327.3, 38.5]],
  tables: [[330.8, 15.5], [330.9, 21.4], [330.55, 31.9], [329.7, 35.6]],
  lights: [[331.15, 12.0], [330.6, 34.4]],
  bins: [[331.35, 22.8], [331.65, 39.2]],
  waysigns: [[333.68, -8.5], [339.50, 62.5]],
  bicycleRacks: [[330.70, 41.6], [330.76, 42.6], [330.82, 43.6]],
}).map(([key, points]) => [key, points.map((point) => levelPoint(...point))]));

console.log(JSON.stringify({
  slabs, base, shoulders, plaza, gravelApron, plants, furniture,
  bridges: [bridge("w156324725", 9, [37, 49, 79]), bridge("w29094065", 9, [23, 45, 75]), bridge("w44851092", 3, [29, 65])],
}));
