import { readFileSync } from "node:fs";
import { cumulative, densify, slicePolyline } from "../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../src/level/geo/curbs.js";
import { flatPolygon, signedArea, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { pointInRings, surfaceTop } from "../src/level/geo/geo-ground.js";
import { withInmanJunction } from "../src/level/geo/inman-junction.js";
import { INMAN_CURVE_METERS, INMAN_CURVE_START, inmanCurvePropFilter } from "../src/level/geo/inman-curve-route.js";
import { INMAN_PARKING_ID, INMAN_PARKING_SIDEWALK, withInmanSouthPaving } from "../src/level/geo/inman-south-paving.js";
import { INMAN_SOUTH_METERS, INMAN_SOUTH_START, LADYBIRD_BUILDING, inmanSouthTreeFilter } from "../src/level/geo/inman-south-route.js";
import { levelProps } from "../src/level/geo/props.js";
import { buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { treeKindFor, treeTemplate } from "../src/level/geo/trees.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url)));
const level = withInmanSouthPaving(withInmanJunction({ ...read("level"), canopy: read("canopy") }));
const strip = (id) => level.strips.find((way) => way.id === id);
const trail = strip(FREEDOM_SOUTH_TRAIL);
const [x, , z] = INMAN_SOUTH_START.position;
const { s: start } = projectOnLine(trail.points, x, z);
const previousStation = projectOnLine(trail.points, INMAN_CURVE_START.position[0], INMAN_CURVE_START.position[2]).s;
const first = previousStation + INMAN_CURVE_METERS + 1.31 - start;
const end = INMAN_SOUTH_METERS + 2;
const terrain = terrainOf(level);
const half = trail.width / 2;
const pathTop = surfaceTop(level, "path");
const trailTop = surfaceTop(level, "trail");
const sidewalkTop = surfaceTop(level, "sidewalk");
const roadTop = surfaceTop(level, "street");

function ground([px, pz], rise = 0) {
  return [px, terrain.height(px, pz) + rise, pz];
}

function meshOnGround(mesh, lift = 0) {
  const { positions, indices } = drapeMesh(mesh, terrain);
  return { positions: Array.from(positions, (value, i) => i % 3 === 1 ? value + lift : value), indices: Array.from(indices) };
}

function beside(s, lateral) {
  const [px, pz] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.10);
  const [bx, bz] = pointAt(trail.points, start + s + 0.10);
  const length = Math.hypot(bx - ax, bz - az);
  return [px - (bz - az) * lateral / length, pz + (bx - ax) * lateral / length];
}

function ribbon(from, to, lower, upper, y) {
  const steps = Math.ceil((to - from) / 0.68);
  const left = [], right = [];
  for (let i = 0; i <= steps; i++) {
    const s = from + (to - from) * i / steps;
    left.push(beside(s, lower(s)));
    right.unshift(beside(s, upper(s)));
  }
  return meshOnGround(flatPolygon([...left, ...right], [], y));
}

const concrete = [], shoulder = [], grassSpots = [];
for (let from = first; from < end; from += 4.45) {
  concrete.push(ribbon(from + 0.008, Math.min(end, from + 4.44), () => -half, () => half, trailTop + 0.040));
}
const seam = ribbon(first, end, () => -half, () => half, trailTop + 0.034);
const sawcut = ribbon(first, end, () => -0.007, () => 0.007, trailTop + 0.046);
for (const direction of [-1, 1]) {
  const edge = (s) => direction * (half + 0.37 + 0.17 * Math.sin(s * 0.21) ** 2);
  shoulder.push(ribbon(first, end, () => direction * half, edge, 0.035));
}

const parking = level.areas.find(({ id }) => id === INMAN_PARKING_ID);
const rings = [parking.outer, ...parking.holes];
const paved = (p) => pointInRings(...p, rings);
const materialParking = meshOnGround(flatPolygon(parking.outer, parking.holes, roadTop + 0.014));
const curb = meshOnGround(stripMesh([...parking.holes[0], parking.holes[0][0]], 0.17, roadTop + 0.125, { curb: true, bottom: roadTop }));
const markings = [];

function stallRow(a, b, count, dx, dz) {
  const width = 0.105;
  const length = Math.hypot(dx, dz);
  const nx = -dz * width / (2 * length);
  const nz = dx * width / (2 * length);
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const px = a[0] + (b[0] - a[0]) * t;
    const pz = a[1] + (b[1] - a[1]) * t;
    const corners = [[px + nx, pz + nz], [px - nx, pz - nz], [px + dx - nx, pz + dz - nz], [px + dx + nx, pz + dz + nz]];
    if (corners.every(paved)) markings.push(meshOnGround(flatPolygon(corners, [], roadTop + 0.029)));
  }
}
// The angled row follows the trail edge. The other two rows face the island.
stallRow([-35.05, 551.50], [-47.88, 567.55], 11, 3.94, 2.49);
stallRow([-53.37, 581.75], [-53.37, 594.72], 7, 4.80, 0.03);
stallRow([-30.35, 568.10], [-31.60, 592.60], 11, 4.75, -0.05);

const sidewalk = strip(INMAN_PARKING_SIDEWALK);
const walkLayout = sidewalkLayout(level).get(sidewalk.id);
const localWalk = walkLayout.pieces.flatMap((piece) => {
  const points = piecePoints(sidewalk.points, piece);
  const distance = cumulative(points).at(-1);
  const from = Math.max(0, distance - 46);
  return [meshOnGround(stripMesh(slicePolyline(points, from, distance), sidewalk.width, sidewalkTop + 0.014, { curb: true, bottom: roadTop }))];
});
const ramps = walkLayout.ramps.filter(({ b }) => Math.hypot(b[0] - x, b[1] - z) < 105)
  .map((ramp) => meshOnGround(rampMesh(ramp, [1, 1, 1]), 0.018));

const paths = ["w217602874", "w1431140282"].map(strip);
const access = paths.map((path) => meshOnGround(stripMesh(path.points, path.width, pathTop + 0.017)));
const grove = [
  [-82.66, 534.24], [-76.63, 540.19], [-71.83, 546.97], [-68.94, 554.74],
  [-71.75, 559.12], [-74.73, 565.57], [-76.38, 571.93], [-77.95, 579.37],
  [-80.10, 585.24], [-83.90, 589.95], [-88.03, 584.50], [-88.36, 575.49],
  [-86.13, 565.98], [-86.79, 556.81], [-88.11, 545.57], [-88.36, 535.98],
];
const deck = [[-87.04, 545.32], [-79.68, 546.23], [-75.47, 551.85], [-76.46, 557.14], [-81.83, 560.03], [-87.37, 555.65]];
const deckY = Math.max(...deck.map((p) => ground(p)[1])) + 0.11;
const gravelPatio = meshOnGround(flatPolygon(grove, [], 0.048));
const timberDeck = flatPolygon(deck, [], deckY);
const deckSurface = { positions: Array.from(timberDeck.positions), indices: Array.from(timberDeck.indices) };
const border = [[-71.34, 558.63], [-74.89, 567.55], [-76.30, 575.90], [-79.27, 585.07], [-82.91, 588.88]];
const patioLine = densify(border, 1.88).map((p) => ground(p));
const umbrellas = [
  [-84.81, 548.95], [-82.16, 550.69], [-79.52, 552.59], [-84.23, 553.50],
  [-81.59, 555.57], [-80.02, 557.30], [-81.17, 567.88], [-80.18, 574], [-84.15, 579.78],
].map((p) => ground(p, pointInRings(...p, [deck]) ? deckY - terrain.height(...p) : 0.051));

const building = level.buildings.find(({ id }) => id === LADYBIRD_BUILDING);
const span = buildingSpan(level, building);
// wall_frame() places facade details on the left of each directed edge.
const outer = signedArea(building.outer) > 0 ? building.outer.toReversed() : building.outer;
const shell = { outer, top: span.top, base: span.base, foot: span.foot };
const surfaces = [...paths, sidewalk];
const blocked = (p) => paved(p) || pointInRings(...p, [grove, building.outer]) ||
  surfaces.some((way) => projectOnLine(way.points, ...p).d < way.width / 2 + 0.35);
for (let s = first + 0.2; s < end; s += 0.50) {
  for (const direction of [-1, 1]) {
    for (const offset of [3, 3.8, 4.8, 6.1, 8.1, 11.4, 14.6]) {
      const drift = Math.sin(s * 1.83 + offset * 3.01 + direction);
      const along = s + 0.37 * Math.cos(s * 2.85 + offset * 4.43 + direction);
      const p = beside(along, direction * (offset + 0.49 * drift));
      if (drift > -0.38 && !blocked(p)) grassSpots.push([...ground(p, 0.01), 0.45 + 0.048 * offset + 0.16 * drift]);
    }
  }
}
const replaceTree = inmanSouthTreeFilter(trail, start);
const priorTree = inmanCurvePropFilter(trail, previousStation);
const trees = levelProps(level).filter((p) => replaceTree(p) && !priorTree(p)).map((p) => {
  const [, kind, index] = treeKindFor(p).split(":");
  const template = treeTemplate(kind, Number(index), 0, "summer", { cards: true });
  let height = 0;
  for (let i = 1; i < template.positions.length; i += 3) height = Math.max(height, template.positions[i]);
  const species = ["pine", "myrtle", "dogwood"].includes(p.species) ? p.species : "oak";
  const model = species === "pine" ? 10 : species === "oak" ? 7.6 : 5.9;
  return { ...p, species, scale: 0.965 * height * (p.scale ?? 1) / model, along: projectOnLine(trail.points, p.x, p.z).s - start };
});
const accessMeters = projectOnLine(trail.points, ...paths[0].points.at(-1)).s - start;
console.log(JSON.stringify({
  concrete, shoulder, seam, sawcut, parking: materialParking, markings, curb, localWalk, ramps, access,
  shell, gravelPatio, deckSurface, umbrellas, patioLine, grassSpots, trees,
  checks: { trailWidth: trail.width, sidewalkWidth: sidewalk.width, parkingStallLines: markings.length, accessMeters },
}));
