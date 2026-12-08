import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bridgeLayout, densify, ribbonEdges, slicePolyline } from "../src/level/geo/bridges.js";
import { piecePoints, sidewalkLayout } from "../src/level/geo/curbs.js";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { bridgeMeshes } from "../src/level/geo/geo-mesh.js";
import { HIGHLAND_BRIDGE_IDS, HIGHLAND_BRIDGE_METERS, HIGHLAND_BRIDGE_START } from "../src/level/geo/highland-bridge-route.js";
import { PAINTED_PARK_METERS, PAINTED_PARK_START } from "../src/level/geo/painted-park-route.js";
import { streetJunctions } from "../src/level/geo/junctions.js";
import { bridgeDeck, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const level = JSON.parse(readFileSync(new URL("../levels/beltline-eastside/level.json", import.meta.url)));
const way = (id) => level.strips.find((strip) => strip.id === id);
const [road, northWalk, southWalk] = HIGHLAND_BRIDGE_IDS.map(way);
const trail = way(FREEDOM_SOUTH_TRAIL);
const terrain = terrainOf(level);
const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
const start = station(HIGHLAND_BRIDGE_START.position);
const firstSlab = station(PAINTED_PARK_START.position) + PAINTED_PARK_METERS + 2 - start;
const tail = HIGHLAND_BRIDGE_METERS + 1.1;
const trailTop = surfaceTop(level, "trail");
const half = trail.width / 2;

function along(s, offset) {
  const [x, z] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.13);
  const [bx, bz] = pointAt(trail.points, start + s + 0.13);
  const span = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) * offset / span, z + (bx - ax) * offset / span];
}

function ground([x, z], rise = 0) {
  return [x, terrain.height(x, z) + rise, z];
}

function lift(mesh, amount) {
  return {
    positions: Array.from(mesh.positions, (value, i) => i % 3 === 1 ? value + amount : value),
    indices: Array.from(mesh.indices),
  };
}

function ribbon(from, to, inner, outer, height) {
  const count = Math.ceil((to - from) / 0.65);
  const low = [], high = [];
  for (let i = 0; i <= count; i++) {
    const s = from + (to - from) * i / count;
    low.push(along(s, inner(s)));
    high.unshift(along(s, outer(s)));
  }
  return lift(drapeMesh(flatPolygon(low.concat(high), [], height), terrain), 0);
}

const seam = ribbon(firstSlab, tail, () => -half, () => half, trailTop + 0.034);
const sawcut = ribbon(firstSlab + 0.02, tail, () => -0.006, () => 0.008, trailTop + 0.044);
const slabs = [];
for (let s = firstSlab; s < tail; s += 4.45) {
  slabs.push(ribbon(s + 0.008, Math.min(s + 4.442, tail), () => -half, () => half, trailTop + 0.040));
}
const shoulders = [], banks = [], grass = [];
for (const side of [-1, 1]) {
  const grassy = (s) => Math.max(0, Math.min(1, (46 - s) / 11));
  const verge = (s) => half + 0.5 + 0.47 * (1 - grassy(s));
  shoulders.push(ribbon(firstSlab, tail, () => side * half, (s) => side * verge(s), 0.058));
  const bank = ribbon(8, 47, (s) => side * (verge(s) - 0.025),
    (s) => side * (verge(s) + 5.5 * Math.sin(Math.PI * (s - 7.9) / 39.2)), 0.025);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(trail.points, bank.positions[i], bank.positions[i + 2]);
    const m = s - start;
    const outer = verge(m) + 5.5 * Math.sin(Math.PI * (m - 7.9) / 39.2);
    bank.opacity.push(Math.max(0, Math.min(1, (m - 8) / 5, (47 - m) / 9, (outer - d) / 1.8)));
  }
  banks.push(bank);
  for (let s = 9; s < 43; s += 0.65) {
    for (const offset of [0.3, 0.87, 1.65, 2.7, 3.7]) {
      const drift = Math.sin(s * 1.13 + offset * 5.4 + side);
      if (drift < -0.35 || offset > 5.2 * Math.sin(Math.PI * (s - 8) / 39)) continue;
      grass.push([...ground(along(s, side * (verge(s) + offset + drift * 0.17)), 0.042), 0.56 + 0.16 * drift]);
    }
  }
}

const deck = bridgeDeck(level, road);
const top = surfaceTop(level, "street");
const elevations = (strip) => {
  const profile = bridgeDeck(level, strip);
  const offset = surfaceTop(level, strip.kind);
  return ([x, z]) => [x, profile(x, z) + offset, z];
};
const layouts = [road, northWalk, southWalk].map((strip) => bridgeLayout(level, strip));
const roadway = { surface: lift(bridgeMeshes(level, road).deck, 0.009), approaches: [] };
const sidewalks = [northWalk, southWalk].map((strip) => ({
  surface: lift(bridgeMeshes(level, strip).deck, 0.009), approaches: [],
}));
const streetLayout = streetJunctions(level);
const walkLayout = sidewalkLayout(level);
for (const [idx, layout] of layouts.entries()) {
  for (const end of layout.ends) {
    if (!end.approach) continue;
    const strip = way(end.approach);
    const pieces = idx === 0
      ? streetLayout.pieces.filter((piece) => piece.strip === strip).map(({ points, width }) => ({ points, width }))
      : walkLayout.get(strip.id).pieces.map((p) => ({ points: piecePoints(strip.points, p), width: strip.width }));
    for (const { points, width } of pieces) {
      const { s, d } = projectOnLine(points, ...end.J);
      if (d > 0.1) continue;
      const run = slicePolyline(points, Math.max(0, s - 14), Math.min(projectOnLine(points, ...points.at(-1)).s, s + 14));
      if (run.length < 2) continue;
      const mesh = drapeMesh(stripMesh(run, width, surfaceTop(level, strip.kind) + 0.007), terrain);
      (idx === 0 ? roadway : sidewalks[idx - 1]).approaches.push(lift(mesh, 0));
    }
  }
}

const across = (strip, x) => {
  const pts = strip.points;
  const index = pts.findIndex(([xx]) => xx >= x);
  const a = pts[Math.max(0, index < 0 ? pts.length - 2 : index - 1)];
  const b = pts[Math.min(pts.length - 1, index <= 0 ? (index < 0 ? pts.length - 1 : 1) : index)];
  return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
};
const stations = Array.from({ length: 65 }, (_, i) => 117 + 68 * i / 64);
const section = (x) => {
  const z = across(road, x);
  return {
    road: z, north: across(northWalk, x), south: across(southWalk, x),
    grade: deck.raw(x, z) + top,
  };
};
const shoulderRails = [-1, 1].map((side) => stations.map((x) => {
  const { road: z, north, south, grade } = section(x);
  const walkInner = side < 0 ? north + 1 : south - 1;
  return { road: [x, grade + 0.013, z + side * (road.width / 2 - 0.018)], walk: [x, grade + 0.105, walkInner] };
}));
const rails = [northWalk, southWalk].map((strip, i) => {
  const layout = layouts[i + 1];
  const seg = densify(slicePolyline(layout.points, ...layout.span), 2.25);
  const { left } = ribbonEdges(seg, 0, (i === 0 ? -1 : 1) * 0.87);
  return left.map(elevations(strip));
});

const underside = stations.map((x) => {
  const { north, south, grade } = section(x);
  return { x, north: north - 1.05, south: south + 1.05, y: grade - 0.21 };
});
const bents = [136, 169].map((x) => {
  const { north, south, grade } = section(x);
  const posts = [north + 1.05, north + 4.35, south - 4.1, south - 0.92].map((z) => {
    assert.ok(projectOnLine(trail.points, x, z).d > 3.25, "A bridge pier overlaps the skate route");
    return ground([x, z], -0.14);
  });
  return { posts, cap: [[x, grade - 1.02, north - 0.7], [x, grade - 1.02, south + 0.7]] };
});
const abutments = [118, 184].map((x) => {
  const { north, south, grade } = section(x);
  const z0 = north - 0.82, z1 = south + 0.82;
  const footing = Math.min(...Array.from({ length: 11 }, (_, i) => terrain.height(x, z0 + (z1 - z0) * i / 10))) - 0.55;
  return { x, north: z0, south: z1, top: grade - 0.36, footing };
});
console.log(JSON.stringify({ seam, sawcut, slabs, shoulders, banks, grass, roadway, sidewalks, shoulderRails, rails, underside, bents, abutments,
  bridges: layouts.map((layout) => ({ id: layout.id, host: layout.host, width: layout.width, ends: layout.ends })),
}));
