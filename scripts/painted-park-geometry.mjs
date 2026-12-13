import { readFileSync } from "node:fs";
import { cumulative, slicePolyline } from "../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../src/level/geo/curbs.js";
import { flatPolygon, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { surfaceTop } from "../src/level/geo/geo-ground.js";
import { HIGHLAND_STEEL_METERS, HIGHLAND_STEEL_START } from "../src/level/geo/highland-steel-route.js";
import { streetJunctions } from "../src/level/geo/junctions.js";
import { PAINTED_PARK_METERS, PAINTED_PARK_START, paintedParkTreeFilter } from "../src/level/geo/painted-park-route.js";
import { levelProps } from "../src/level/geo/props.js";
import { drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url), "utf8"));
const level = { ...read("level"), canopy: read("canopy") };
const way = (id) => level.strips.find((strip) => strip.id === id);
const trail = way(FREEDOM_SOUTH_TRAIL);
const terrain = terrainOf(level);
const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
const start = station(PAINTED_PARK_START.position);
const firstSlab = station(HIGHLAND_STEEL_START.position) + HIGHLAND_STEEL_METERS + 2 - start;
const end = PAINTED_PARK_METERS + 2;
const half = trail.width / 2;
const trailTop = surfaceTop(level, "trail");
const pathTop = surfaceTop(level, "path");
const roadTop = surfaceTop(level, "street");
const sidewalkTop = surfaceTop(level, "sidewalk");
const parkPath = way("w1396654855");
const eastWalks = [way("w1396654858"), way("w1396654860")];
const westWalk = way("w1043074286");
const sideConnector = way("w1043074290");
const circle = way("w1396654856");
const courtLink = way("w1396654857");
const accessRoads = [way("w208783340"), way("w211062189"), way("w562435703")];
const publicRoads = [way("w44062166"), way("w232548873"), way("w221059194")];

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

function drape(mesh, lift = 0) {
  const { positions, indices } = drapeMesh(mesh, terrain);
  return {
    positions: Array.from(positions, (value, i) => i % 3 === 1 ? value + lift : value),
    indices: Array.from(indices),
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
  return drape(flatPolygon(low.concat(high), [], height));
}

const seam = ribbon(firstSlab, end, () => -half, () => half, trailTop + 0.034);
const sawcut = ribbon(firstSlab + 0.01, end - 0.04, () => -0.005, () => 0.007, trailTop + 0.044);
const slabs = [];
for (let s = firstSlab; s < end; s += 4.45) {
  slabs.push(ribbon(s + 0.008, Math.min(s + 4.442, end), () => -half, () => half, trailTop + 0.040));
}
const entry = drape(stripMesh(parkPath.points, parkPath.width, pathTop + 0.023));
const court = drape(flatPolygon(circle.points.slice(0, -1), [], pathTop + 0.028));
const circulator = drape(stripMesh(circle.points, circle.width, pathTop + 0.022));
const courtSpur = drape(stripMesh(courtLink.points, courtLink.width, pathTop + 0.023));

function locally(points, from, to, reach) {
  const distances = cumulative(points);
  const strips = [];
  const total = distances.at(-1);
  let low = null;
  for (let i = 0, count = Math.ceil(total / 1.25); i <= count; i++) {
    const s = total * i / count;
    const p = projectOnLine(trail.points, ...pointAt(points, s));
    const keep = p.s - start >= from && p.s - start <= to && p.d <= reach;
    if (keep && low === null) low = s;
    if ((!keep || i === count) && low !== null) {
      if (s - low > 0.2) strips.push(slicePolyline(points, low, s));
      low = null;
    }
  }
  return strips;
}

const roads = { access: [], public: [] };
const layout = streetJunctions(level);
for (const [kind, ways, extent, lift] of [["access", accessRoads, 61, 0.029], ["public", publicRoads, 67, 0.009]]) {
  for (const piece of layout.pieces.filter(({ strip }) => ways.includes(strip))) {
    for (const pts of locally(piece.points, -13, 91, extent)) {
      roads[kind].push(drape(stripMesh(pts, piece.width, roadTop + lift, { bottom: roadTop })));
    }
  }
  for (const joint of [...layout.junctions, ...layout.joints]) {
    const { s, d } = projectOnLine(trail.points, joint.x, joint.z);
    if (s - start < -9 || s - start > 88 || d > extent) continue;
    const center = [joint.x, joint.z];
    if (!ways.some((strip) => strip.points.some((p) => Math.hypot(p[0] - center[0], p[1] - center[1]) < 0.025))) continue;
    const ring = joint.ring ?? Array.from({ length: 16 }, (_, k) => [joint.x + joint.r * Math.cos(k * Math.PI / 8), joint.z + joint.r * Math.sin(k * Math.PI / 8)]);
    roads[kind].push(drape(flatPolygon(ring, [], roadTop + lift + 0.001)));
  }
}

const sidewalks = [];
const ramps = [];
const walks = sidewalkLayout(level);
for (const strip of [westWalk, sideConnector, ...eastWalks, way("w638316218")]) {
  const walk = walks.get(strip.id);
  for (const piece of walk.pieces) {
    for (const pts of locally(piecePoints(strip.points, piece), -9, 87, 66)) {
      sidewalks.push(drape(stripMesh(pts, strip.width, sidewalkTop + 0.015, { curb: true, bottom: roadTop + 0.01 })));
    }
  }
  for (const ramp of walk.ramps) {
    const { s, d } = projectOnLine(trail.points, ...ramp.a);
    if (s - start < -9 || s - start > 87 || d > 66) continue;
    ramps.push(drape(rampMesh(ramp, [1, 1, 1]), 0.017));
  }
}

const park = { from: -0.2, to: 22.4, near: -half - 0.43, far: -11.15 };
const garden = ribbon(park.from, park.to, () => park.near, (s) => Math.max(park.far, -8.9 - Math.max(0, 18 - s) * 0.32), pathTop + 0.009);
const edgeBands = [];
const banks = [];
const grass = [];
const shrubs = [];
const keepClear = [parkPath, courtLink, circle, westWalk, sideConnector, ...eastWalks, ...accessRoads, ...publicRoads];
const clear = (p, clearance) => keepClear.every((way) => projectOnLine(way.points, ...p).d > way.width / 2 + clearance);
for (const side of [-1, 1]) {
  const outer = (s) => half + 0.33 + 0.19 * Math.sin(s / 8) ** 2;
  const width = (s) => outer(s) + (side === 1 ? 16 : 4.9) * Math.sin(Math.PI * (s - 0.9) / 82) ** 0.51;
  edgeBands.push(ribbon(firstSlab, end, () => side * (half - 0.01), (s) => side * outer(s), 0.062));
  const bank = ribbon(1, 82.7, (s) => side * (outer(s) - 0.035), (s) => side * width(s), 0.028);
  bank.opacity = [];
  for (let i = 0; i < bank.positions.length; i += 3) {
    const { s, d } = projectOnLine(trail.points, bank.positions[i], bank.positions[i + 2]);
    const m = Math.max(1, Math.min(82.7, s - start));
    bank.opacity.push(Math.max(0, Math.min(1, (m - 1) / 5, (82.7 - m) / 9, (width(m) - d) / 2.6)));
  }
  banks.push(bank);
  for (let s = 2.5; s < 82; s += 0.63) {
    if (side === -1 && s < park.to + 0.1) continue;
    for (const offset of [0.48, 1.1, 2.35, 4.3, 6.7, 9.8, 12.3]) {
      const drift = Math.cos(s * 0.31 + offset * 4.3 + side) + 0.48 * Math.sin(s + offset);
      const n = outer(s) + offset + 0.31 * Math.sin(s * 2.73 + offset);
      if (n > width(s) - 0.25 || drift < -0.32) continue;
      const p = along(s - 0.13 * drift, side * n);
      if (!clear(p, 0.59)) continue;
      grass.push([...ground(p, 0.037), (0.58 + 0.09 * Math.min(offset, 5)) * (1 + 0.18 * drift)]);
      if (offset > 2.3 && drift > 1.05) shrubs.push([...ground(p), 1.50 + 0.27 * Math.sin(s)]);
    }
  }
}

const trees = levelProps(level).filter(paintedParkTreeFilter(trail, start))
  .filter((p) => clear([p.x, p.z], 0.84) && (station([p.x, 0, p.z]) - start > 23 || p.x < along(10, 0)[0]))
  .map((p) => ({ ...p, scale: p.scale ?? 1, along: station([p.x, 0, p.z]) - start }));
for (const [s, n, scale] of [[18, 9.1, 1.05], [28, 11.6, 1.22], [37, 9.9, 1.16], [51, 10.7, 1.13], [61, -6.5, 1.04], [73, 11.7, 1.1]]) {
  const p = along(s, n);
  if (!clear(p, 0.87)) continue;
  const [x, y, z] = ground(p);
  if (trees.some((tree) => Math.hypot(x - tree.x, z - tree.z) < 2.4)) continue;
  trees.push({ x, y, z, scale, species: "oak", along: s });
}

const gateS = station([parkPath.points[0][0], 0, parkPath.points[0][1]]) - start;
const gate = [ground(along(gateS - 1.3, park.near)), ground(along(gateS + 1.3, park.near))];
const fence = [[park.from, gateS - 1.3], [gateS + 1.3, park.to]].map(([a, b]) =>
  Array.from({ length: 1 + Math.ceil((b - a) / 0.54) }, (_, i) => ground(along(a + (b - a) * i / Math.ceil((b - a) / 0.54), park.near))));
const hedge = fence.map((run) => run.map(([x, , z]) => {
  const s = projectOnLine(trail.points, x, z).s - start;
  return ground(along(s, park.near - 0.63));
}));
const anchors = {
  gazebo: [ground(along(3.4, -8.25)), ground(along(5.4, -8.25))],
  solarium: [ground(along(13.5, -22.2)), ground(along(24.5, -21.0))],
  parkTree: ground(along(gateS, -7.6)),
};
const bridge = way("w44062174");
const bridgeProjection = projectOnLine(trail.points, 154.046, 377.643);
const roadChecks = {
  bridge: { id: bridge.id, crossingMeters: bridgeProjection.s - start },
  roadIds: [...accessRoads, ...publicRoads].map(({ id, name, highway }) => ({ id, name, highway })),
  sidewalks: [westWalk, sideConnector, ...eastWalks].map(({ id }) => id),
  gate,
  coveredSurfaces: { localRoadPieces: roads.access.length, publicRoadPieces: roads.public.length, sidewalks: sidewalks.length, ramps: ramps.length },
};
console.log(JSON.stringify({ seam, sawcut, slabs, edgeBands, banks, entry, court, circulator, courtSpur, garden,
  roads, sidewalks, ramps, grass, shrubs, trees, gate, fence, hedge, ...anchors, roadChecks,
}));
