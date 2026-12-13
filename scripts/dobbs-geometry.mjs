import { readFileSync } from "node:fs";
import { cumulative, densify, slicePolyline } from "../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../src/level/geo/curbs.js";
import { DOBBS_APPROACH, DOBBS_CONNECTORS, DOBBS_SIDEWALK, withDobbsAccess } from "../src/level/geo/dobbs-access.js";
import { COTTON_DOCKS_BUILDINGS, DOBBS_METERS, DOBBS_START, RATHBUN_BUILDING, dobbsTreeFilter } from "../src/level/geo/dobbs-route.js";
import { flatPolygon, signedArea, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { pointInRings, surfaceTop } from "../src/level/geo/geo-ground.js";
import { withInmanJunction } from "../src/level/geo/inman-junction.js";
import { INMAN_SOUTH_METERS, INMAN_SOUTH_START, inmanSouthTreeFilter } from "../src/level/geo/inman-south-route.js";
import { withInmanSouthPaving } from "../src/level/geo/inman-south-paving.js";
import { streetJunctions } from "../src/level/geo/junctions.js";
import { levelProps } from "../src/level/geo/props.js";
import { buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { treeKindFor, treeTemplate } from "../src/level/geo/trees.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url)));
const level = withDobbsAccess(withInmanSouthPaving(withInmanJunction({ ...read("level"), canopy: read("canopy") })));
const getStrip = (id) => level.strips.find((strip) => strip.id === id);
const trail = getStrip(FREEDOM_SOUTH_TRAIL);
const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
const start = station(DOBBS_START.position);
const previousStart = station(INMAN_SOUTH_START.position);
const first = previousStart + INMAN_SOUTH_METERS + 2.015 - start;
const end = DOBBS_METERS + 2;
const half = trail.width / 2;
const grade = terrainOf(level);
const trailTop = surfaceTop(level, "trail");
const streetTop = surfaceTop(level, "street");
const walkTop = surfaceTop(level, "sidewalk");
const pathTop = surfaceTop(level, "path");

const ground = ([x, z], lift = 0) => [x, grade.height(x, z) + lift, z];
function onGrade(mesh, lift = 0) {
  const { positions, indices } = drapeMesh(mesh, grade);
  return { positions: Array.from(positions, (v, i) => i % 3 === 1 ? v + lift : v), indices: Array.from(indices) };
}

function along(s, offset) {
  const [x, z] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.18);
  const [bx, bz] = pointAt(trail.points, start + s + 0.18);
  const length = Math.hypot(bx - ax, bz - az);
  return [x - (bz - az) * offset / length, z + (bx - ax) * offset / length];
}

function ribbon(a, b, lo, hi, y) {
  const left = [], right = [];
  const n = Math.ceil((b - a) / 0.65);
  for (let i = 0; i <= n; i++) {
    const s = a + (b - a) * i / n;
    left.push(along(s, lo(s)));
    right.unshift(along(s, hi(s)));
  }
  return onGrade(flatPolygon(left.concat(right), [], y));
}

const connectors = DOBBS_CONNECTORS.map(getStrip);
const accessMeters = projectOnLine(trail.points, ...connectors[0].points.at(-1)).s - start;
const seam = ribbon(first, end, () => -half, () => half, trailTop + 0.034);
const sawcut = [[first, accessMeters - 1.85], [accessMeters + 1.85, end]].map(([a, b]) =>
  ribbon(a, b, () => -0.006, () => 0.006, trailTop + 0.045));
const slabs = [];
for (let a = first; a < end; a += 4.44) {
  slabs.push(ribbon(a + 0.009, Math.min(end, a + 4.43), () => -half, () => half, trailTop + 0.041));
}
const shoulders = [];
for (const side of [-1, 1]) {
  for (const [a, b] of [[first, accessMeters - 2.55], [accessMeters + 2.6, end]]) {
    shoulders.push(ribbon(a, b, () => side * half, (s) => side * (half + 0.41 + 0.19 * Math.sin(s * 0.16) ** 2), 0.039));
  }
}

const newApproach = getStrip(DOBBS_APPROACH);
const roadIds = new Set([DOBBS_APPROACH, "w562393050", "w562432971"]);
const roadShape = streetJunctions(level);
const roads = roadShape.pieces.filter(({ strip }) => roadIds.has(strip.id)).map(({ points, width }) =>
  onGrade(stripMesh(points, width, streetTop + 0.010)));
for (const { x, z, ring, r } of [...roadShape.junctions, ...roadShape.joints]) {
  if (!newApproach.points.some(([px, pz]) => Math.hypot(x - px, z - pz) < 0.02)) continue;
  const patch = ring ?? Array.from({ length: 16 }, (_, i) => [
    x + r * Math.cos(i * Math.PI / 8), z + r * Math.sin(i * Math.PI / 8),
  ]);
  roads.push(onGrade(flatPolygon(patch, [], streetTop + 0.013)));
}
const walk = getStrip(DOBBS_SIDEWALK);
const walkLayout = sidewalkLayout(level).get(walk.id);
const theLast = cumulative(walk.points).at(-1);
const walks = walkLayout.pieces.flatMap(([a, b]) =>
  b <= theLast - 70 ? [] : [onGrade(stripMesh(piecePoints(walk.points, [Math.max(a, theLast - 70), b]), walk.width,
    walkTop + 0.012, { bottom: streetTop, curb: true }))]);
const ramps = walkLayout.ramps.filter(({ s1 }) => s1 > theLast - 70)
  .map((ramp) => onGrade(rampMesh(ramp, [1, 1, 1]), 0.015));

// The two photographed footways meet the trail. Their material ends at the
// trail edges, so the main slab stays visible through the entire junction.
const links = [];
for (const [index, entry] of connectors.entries()) {
  const points = index === 0 ? entry.points : entry.points.toReversed();
  const length = cumulative(points).at(-1);
  links.push(onGrade(stripMesh(slicePolyline(points, 0, length - half - 0.06), entry.width, pathTop + 0.033)));
}

const byId = (id) => level.buildings.find((building) => building.id === id);
function shell(id) {
  const b = byId(id);
  const { top, base, foot } = buildingSpan(level, b);
  const ring = signedArea(b.outer) > 0 ? b.outer.toReversed() : b.outer;
  return { ring, top, base, foot };
}
const steak = shell(RATHBUN_BUILDING);
const cotton = COTTON_DOCKS_BUILDINGS.map(shell);
const [a, b] = byId(RATHBUN_BUILDING).outer;
const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
const dx = (b[0] - a[0]) / length;
const dz = (b[1] - a[1]) / length;
function at(s, out) {
  return [a[0] + dx * s - dz * out, a[1] + dz * s + dx * out];
}
const terrace = {
  a, b, from: 2.18, canopyEnd: 14.8, to: 35.8, depth: 4.45,
  ground: ground(at(8.8, 2.3))[1] + 0.12,
  edge: densify([at(1.80, 4.83), at(15.3, 4.83), at(35.6, 4.15)], 0.55).map((p) => ground(p)),
};
const screenRings = [...cotton.map(({ ring }) => ring), steak.ring];
const pathSpots = [];
for (const side of [-1, 1]) {
  for (let s = first + 0.18; s < end - 0.3; s += 0.65) {
    for (const offset of [2.85, 3.55, 4.55, 5.85, 7.7, 10.5, 13.2]) {
      const drift = Math.sin(s * 1.99 + side + offset * 7.04);
      const p = along(s + Math.cos(s * 3.55 + offset * 8.2) * 0.29, side * (offset + 0.43 * drift));
      if (drift < -0.43 || screenRings.some((ring) => pointInRings(...p, [ring]))) continue;
      if (connectors.some((path) => projectOnLine(path.points, ...p).d < path.width / 2 + 0.55)) continue;
      if (projectOnLine([at(0, 2.5), at(36, 2.5)], ...p).d < 2.7) continue;
      pathSpots.push([...ground(p, 0.016), 0.45 + 0.035 * offset + 0.16 * drift]);
    }
  }
}
const visibleTrees = dobbsTreeFilter(trail, start);
const previousTrees = inmanSouthTreeFilter(trail, previousStart);
const trees = levelProps(level).filter((prop) => visibleTrees(prop) && !previousTrees(prop)).map((prop) => {
  const [, kind, index] = treeKindFor(prop).split(":");
  const template = treeTemplate(kind, Number(index), 0, "summer", { cards: true });
  let height = 0;
  for (let i = 1; i < template.positions.length; i += 3) height = Math.max(height, template.positions[i]);
  const species = ["pine", "myrtle", "dogwood"].includes(prop.species) ? prop.species : "oak";
  const heightAtScale = species === "pine" ? 10 : species === "oak" ? 7.6 : 5.9;
  return { ...prop, species, scale: 0.96 * height * (prop.scale ?? 1) / heightAtScale,
    along: projectOnLine(trail.points, prop.x, prop.z).s - start };
});
console.log(JSON.stringify({
  seam, sawcut, slabs, shoulders, roads, walks, ramps, links, steak, cotton, terrace, pathSpots, trees,
  checks: { accessMeters, trailWidth: trail.width, connectorWidths: connectors.map(({ width }) => width),
    streetApproachWidth: newApproach.width, sidewalkWidth: walk.width,
  },
}));
