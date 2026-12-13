import { readFileSync } from "node:fs";
import { densify } from "../src/level/geo/bridges.js";
import { piecePoints, rampMesh, sidewalkLayout } from "../src/level/geo/curbs.js";
import { withDobbsAccess } from "../src/level/geo/dobbs-access.js";
import { DOBBS_METERS, DOBBS_START, dobbsTreeFilter } from "../src/level/geo/dobbs-route.js";
import { flatPolygon, signedArea, stripMesh } from "../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_TRAIL } from "../src/level/geo/freedom-south-route.js";
import { pointInRings, surfaceTop } from "../src/level/geo/geo-ground.js";
import { withInmanJunction } from "../src/level/geo/inman-junction.js";
import { withInmanSouthPaving } from "../src/level/geo/inman-south-paving.js";
import { MCGRUDER_DRIVE, MCGRUDER_LINK, MCGRUDER_PARKING, MCGRUDER_WALK, withMcGruderAccess } from "../src/level/geo/mcgruder-access.js";
import { BICYCLE_BARN, MCGRUDER_METERS, MCGRUDER_START, OASIS_BUILDING, SOUTH_COTTON_DOCK, mcgruderTreeFilter } from "../src/level/geo/mcgruder-route.js";
import { levelProps } from "../src/level/geo/props.js";
import { buildingSpan, drapeMesh, terrainOf } from "../src/level/geo/terrain.js";
import { treeKindFor, treeTemplate } from "../src/level/geo/trees.js";
import { pointAt, projectOnLine } from "../src/playtest/trail-script.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../levels/beltline-eastside/${name}.json`, import.meta.url)));
const level = withMcGruderAccess(withDobbsAccess(withInmanSouthPaving(withInmanJunction({ ...read("level"), canopy: read("canopy") }))));
const strip = (id) => level.strips.find((way) => way.id === id);
const trail = strip(FREEDOM_SOUTH_TRAIL);
const station = ([x, , z]) => projectOnLine(trail.points, x, z).s;
const start = station(MCGRUDER_START.position);
const previous = station(DOBBS_START.position);
const first = previous + DOBBS_METERS + 2.017 - start;
const end = MCGRUDER_METERS + 2.5;
const half = trail.width / 2;
const terrain = terrainOf(level);
const trailTop = surfaceTop(level, "trail");
const streetTop = surfaceTop(level, "street");
const pathTop = surfaceTop(level, "path");
const walkTop = surfaceTop(level, "sidewalk");
const ground = ([x, z], lift = 0) => [x, terrain.height(x, z) + lift, z];

function drape(mesh, lift = 0) {
  const { positions, indices } = drapeMesh(mesh, terrain);
  return { positions: Array.from(positions, (v, i) => i % 3 === 1 ? v + lift : v), indices: Array.from(indices) };
}

function along(s, offset) {
  const [x, z] = pointAt(trail.points, start + s);
  const [ax, az] = pointAt(trail.points, start + s - 0.15);
  const [bx, bz] = pointAt(trail.points, start + s + 0.15);
  const step = Math.hypot(bx - ax, bz - az);
  return [x - offset * (bz - az) / step, z + offset * (bx - ax) / step];
}

function ribbon(a, b, lo, hi, y) {
  const edges = [[], []];
  const n = Math.ceil((b - a) / 0.68);
  for (let i = 0; i <= n; i++) {
    const s = a + (b - a) * i / n;
    edges[0].push(along(s, lo(s)));
    edges[1].unshift(along(s, hi(s)));
  }
  return drape(flatPolygon(edges.flat(), [], y));
}

const link = strip(MCGRUDER_LINK);
const crossing = projectOnLine(trail.points, ...link.points[0]).s - start;
const seam = ribbon(first, end, () => -half, () => half, trailTop + 0.034);
const sawcut = [[first, crossing - 1.85], [crossing + 1.72, end]].map(([a, b]) =>
  ribbon(a, b, () => -0.007, () => 0.007, trailTop + 0.046));
const slabs = [];
for (let a = first; a < end; a += 4.45) {
  slabs.push(ribbon(a + 0.009, Math.min(a + 4.44, end), () => -half, () => half, trailTop + 0.041));
}
const shoulders = [
  ribbon(first, end, () => -half, (s) => -half - 0.37 - 0.12 * Math.sin(s * 0.21) ** 2, 0.044),
  ...[[first, crossing - 2.4], [crossing + 2.4, end]].map(([a, b]) =>
    ribbon(a, b, () => half, (s) => half + 0.38 + 0.13 * Math.sin(s * 0.19) ** 2, 0.043)),
];
const access = drape(stripMesh(link.points, link.width, pathTop + 0.022));

const lot = level.areas.find(({ id }) => id === MCGRUDER_PARKING);
const lotMesh = drape(flatPolygon(lot.outer, lot.holes, streetTop + 0.013));
const island = [...lot.holes[0], lot.holes[0][0]];
const islandEdge = drape(stripMesh(island, 0.14, streetTop + 0.106, { curb: true, bottom: streetTop }));
const pavement = [lot.outer, ...lot.holes];
const paved = (p) => pointInRings(...p, pavement);
const wheelStops = [];
for (const [a, b, count] of [
  [[-113.4, 695.6], [-70.6, 701.0], 15],
  [[-110.2, 720.2], [-76, 723.55], 12],
]) {
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const p = a.map((v, k) => v + (b[k] - v) * t);
    const q = [p[0] + 1.50, p[1] + 0.14];
    if (paved(p) && paved(q)) wheelStops.push([ground(p, streetTop + 0.064), ground(q, streetTop + 0.064)]);
  }
}
const drives = [MCGRUDER_DRIVE, "w217602873", "w217602875"].map(strip);
const roadMeshes = drives.map(({ points, width }) => drape(stripMesh(points, width, streetTop + 0.010)));

const westWalk = strip(MCGRUDER_WALK);
const layouts = sidewalkLayout(level);
const plannedWalk = [MCGRUDER_WALK, "w742982447"].flatMap((id) => {
  const sidewalk = strip(id);
  const layout = layouts.get(id);
  const pieces = layout.pieces.flatMap((piece) => {
    const points = piecePoints(sidewalk.points, piece);
    if (id === MCGRUDER_WALK) return [points];
    const first = points.findIndex(([, z]) => z >= 681 && z <= 757);
    const last = points.findLastIndex(([, z]) => z >= 681 && z <= 757);
    return first === -1 ? [] : [points.slice(Math.max(0, first - 1), last + 2)];
  });
  return [
    ...pieces.filter((a) => a.length > 1).map((points) => drape(stripMesh(points, sidewalk.width, walkTop + 0.012, { curb: true, bottom: streetTop }))),
    ...layout.ramps.filter(({ b }) => b[1] >= 688 && b[1] < 758).map((r) => drape(rampMesh(r, [1, 1, 1]), 0.016)),
  ];
});
const yard = [
  [-200.27, 695.25], [-188.37, 695.26], [-174.98, 695.65], [-162.08, 695.81], [-151.17, 695.82],
  [-145.97, 697.15], [-144.73, 701.12], [-146.71, 706.08], [-155.64, 709.30], [-183.16, 708.31],
  [-184.15, 723.93], [-195.56, 727.15], [-201.51, 722.94], [-205.72, 715.75],
];
const gravelYard = drape(flatPolygon(yard, [], 0.025));
const fenceLine = [[-148.94, 723.43], [-143.74, 717.24], [-138.03, 708.81], [-134.81, 705.09]];
const fence = densify(fenceLine, 2.09).map((p) => ground(p));

const building = (id) => level.buildings.find((b) => b.id === id);
function shell(id) {
  const b = building(id);
  const ring = signedArea(b.outer) > 0 ? b.outer.toReversed() : b.outer;
  return { ring, ...buildingSpan(level, b) };
}

const barn = shell(BICYCLE_BARN);
const oasis = shell(OASIS_BUILDING);
const dock = shell(SOUTH_COTTON_DOCK);
const [a, b, c, d] = building(BICYCLE_BARN).outer;
// The roof ridge follows the longer sides of the measured barn footprint.
const barnEnds = [[a, b], [d, c]];
const yardTrees = [[-149.1, 704.2], [-186.6, 704.5], [-200.6, 716.1]];
const bikeRows = [[-156.2, 706.6, 6], [-173.9, 706.9, 7]].map(([x, z, count]) =>
  Array.from({ length: count }, (_, i) => ground([x - 0.57 * i, z + 0.06 * i], 0.026)));
const oasisHerbs = [[-129.8, 736.8], [-131.2, 740.1], [-132.4, 743.1], [-134.5, 745.2]];
const shrubs = [...yardTrees, ...oasisHerbs].map((p) => ground(p, 0.04));
const outdoor = [link, westWalk, ...drives];
const grass = [];
for (let s = first + 0.22; s < end; s += 0.59) {
  for (const side of [-1, 1]) {
    for (const offset of [2.8, 3.72, 4.85, 6.3, 8.7, 11.6, 14.5]) {
      const drift = Math.sin(s * 2.13 + offset * 3.37 + side);
      const p = along(s + 0.27 * Math.cos(s * 4.23 + offset * 9.1), side * (offset + 0.47 * drift));
      if (drift < -0.37 || paved(p) || pointInRings(...p, [yard]) ||
          [barn, dock, oasis].some(({ ring }) => pointInRings(...p, [ring])) ||
          outdoor.some((way) => projectOnLine(way.points, ...p).d < way.width / 2 + 0.57)) continue;
      grass.push([...ground(p, 0.014), 0.48 + 0.032 * offset + 0.15 * drift]);
    }
  }
}

const oldTree = dobbsTreeFilter(trail, previous);
const visibleTree = mcgruderTreeFilter(trail, start);
const trees = levelProps(level).filter((p) => visibleTree(p) && !oldTree(p)).map((p) => {
  const [, kind, index] = treeKindFor(p).split(":");
  const template = treeTemplate(kind, Number(index), 0, "summer", { cards: true });
  let height = 0;
  for (let i = 1; i < template.positions.length; i += 3) height = Math.max(height, template.positions[i]);
  const species = ["pine", "myrtle", "dogwood"].includes(p.species) ? p.species : "oak";
  const model = species === "pine" ? 10 : species === "oak" ? 7.6 : 5.9;
  return { ...p, species, scale: 0.96 * height * (p.scale ?? 1) / model, along: projectOnLine(trail.points, p.x, p.z).s - start };
});
console.log(JSON.stringify({
  seam, sawcut, slabs, shoulders, access, lotMesh, islandEdge, wheelStops, roadMeshes, plannedWalk, gravelYard, fence,
  barn, barnEnds, oasis, dock, bikeRows, shrubs, grass, trees,
  checks: { crossing, trailWidth: trail.width, footwayWidth: link.width, accessDriveWidth: drives[0].width,
    sidewalkWidth: westWalk.width, endOfWalk: westWalk.points.at(-1) },
}));
