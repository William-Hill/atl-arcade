import base from "../../levels/beltline-eastside/level.json" with { type: "json" };
import { approachTrims, cumulative, ribbonEdges, slicePolyline } from "../../src/level/geo/bridges.js";
import { piecePoints, sidewalkLayout } from "../../src/level/geo/curbs.js";
import { flatPolygon, stripMesh } from "../../src/level/geo/extrude.js";
import { HIGHLAND_BRIDGE_METERS, HIGHLAND_BRIDGE_START } from "../../src/level/geo/highland-bridge-route.js";
import { streetJunctions } from "../../src/level/geo/junctions.js";
import { drapeMesh, terrainOf } from "../../src/level/geo/terrain.js";
import { alaskaSteps, withEastsideZone4, ZONE4_CROSSINGS, ZONE4_NORTH, ZONE4_SOUTH } from "../../src/level/geo/zone4/streets.js";
import { pointAt, projectOnLine } from "../../src/playtest/trail-script.js";

const level = withEastsideZone4(base);
const terrain = terrainOf(level);
const way = (id) => level.strips.find((s) => s.id === id);
const length = (points) => cumulative(points).at(-1);

function stationAtZ(points, z) {
  const distances = cumulative(points);
  const i = points.findIndex((point, k) => k && (point[1] - z) * (points[k - 1][1] - z) <= 0);
  const [a, b] = [points[i - 1][1], points[i][1]];
  return distances[i - 1] + (distances[i] - distances[i - 1]) * (z - a) / (b - a);
}

function drape(mesh) {
  const { positions, indices } = drapeMesh(mesh, terrain);
  return { positions: Array.from(positions), indices: Array.from(indices) };
}

function pave(points, width, top) {
  return points.length > 1 ? [drape(stripMesh(points, width, top))] : [];
}

function slabs(points, width, top, spacing) {
  const end = length(points);
  const pieces = [];
  for (let s = 0; s < end - 0.05; s += spacing) {
    const lo = s + (s ? 0.009 : 0);
    const hi = Math.min(end, s + spacing - 0.009);
    pieces.push(...pave(slicePolyline(points, lo, hi), width, top));
  }
  return pieces;
}

const trail = way("w83291377");
const [startX, , startZ] = HIGHLAND_BRIDGE_START.position;
const tail = projectOnLine(trail.points, startX, startZ).s + HIGHLAND_BRIDGE_METERS + 1.10;
const southPoints = slicePolyline(trail.points, tail, stationAtZ(trail.points, ZONE4_SOUTH) + 2);
const trailTop = level.surfaces.trail;
const south = {
  joint: pave(southPoints, trail.width, trailTop + 0.025),
  concrete: slabs(southPoints, trail.width, trailTop + 0.032, 4.45),
  center: pave(southPoints, 0.012, trailTop + 0.036),
  aggregate: [-1, 1].map((side) => {
    const { left, right } = ribbonEdges(southPoints, side * trail.width / 2, side * (trail.width / 2 + 0.34));
    return drape(flatPolygon(left.concat(right.reverse()), [], 0.047));
  }),
};
const montag = way("w1431135522");
south.concrete.push(...slabs(montag.points, montag.width, level.surfaces.path + 0.012, 4.2));
south.concrete.push(...slabs(way("w554592639").points, montag.width, level.surfaces.path + 0.012, 4.2));

const stoneMountain = way("w44851091");
const stonePoints = slicePolyline(stoneMountain.points, stationAtZ(stoneMountain.points, ZONE4_NORTH) - 1,
  stationAtZ(stoneMountain.points, ZONE4_SOUTH) + 1);
const freedom = { asphalt: pave(stonePoints, stoneMountain.width, level.surfaces.path + 0.007) };

const walks = sidewalkLayout(level);
const trims = approachTrims(level.strips);
function walk(id, from, to) {
  const strip = way(id);
  const trim = trims.get(id);
  const limit = length(strip.points) - (trim?.end ?? 0);
  const coating = level.surfaces.sidewalk + 0.008;
  return walks.get(id).pieces.flatMap(([a, b]) => {
    const lo = Math.max(a, from, trim?.start ?? 0);
    const hi = Math.min(b, to, limit);
    return hi - lo > 0.04 ? slabs(piecePoints(strip.points, [lo, hi]), strip.width - 0.01, coating, 2.45) : [];
  });
}

const westRamp = way("w554592637");
const landings = {
  concrete: [
    ...walk("w638312732", length(way("w638312732").points) - 82, Infinity),
    ...walk("w1510444346", 0, Infinity),
    ...walk("w638316220", 0, 21),
    ...walk("w1043074286", 0, Infinity),
    ...walk("w638316218", 0, 117),
    ...walk("w638312735", 0, Infinity),
    ...walk("w282324118", 0, 34),
    ...slabs(westRamp.points, westRamp.width, level.surfaces.path + 0.012, 4.2),
  ],
  asphalt: [], paint: [],
};
const streets = streetJunctions(level);
for (const [id, minX, maxX] of [["w41545422", 22, 91], ["w44062166", 211, 307], ["w9278236", 40, 51]]) {
  for (const { points, width } of streets.pieces.filter(({ strip }) => strip.id === id)) {
    const within = (p) => p[0] >= minX && p[0] <= maxX && p[1] > 350;
    let from = null;
    const total = length(points);
    for (let s = 0; s <= total + 0.51; s += 0.5) {
      const at = Math.min(s, total);
      const inside = within(pointAt(points, at));
      if (inside && from === null) from = at;
      if (from !== null && (!inside || at === total)) {
        landings.asphalt.push(...pave(slicePolyline(points, from, at), width - 0.028, level.surfaces.street + 0.004));
        from = null;
      }
      if (at === total) break;
    }
  }
}

// Put the ladder bars inside the actual road width. The mapped endpoints still
// generate curb ramps, including any sidewalk setback beyond the stripe ends.
for (const { id, road } of ZONE4_CROSSINGS) {
  const crossing = level.crossings.find((entry) => entry.id === id);
  const street = way(road);
  const [a, b] = [crossing.points[0], crossing.points.at(-1)];
  const markWidth = 2.12;
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / span;
  const dz = (b[1] - a[1]) / span;
  const center = crossing.points[1];
  for (let s = -span / 2 + 0.40; s < span / 2 - 0.25; s += 0.92) {
    const corners = [[-0.21, -1], [0.21, -1], [0.21, 1], [-0.21, 1]].map(([u, v]) => [
      center[0] + dx * (s + u) - dz * v * markWidth / 2,
      center[1] + dz * (s + u) + dx * v * markWidth / 2,
    ]);
    if (corners.some((p) => projectOnLine(street.points, ...p).d > street.width / 2 - 0.20)) continue;
    landings.paint.push(drape(flatPolygon(corners, [], level.surfaces.street + 0.024)));
  }
}

const stairs = alaskaSteps(level);
landings.stairs = { points: stairs.points, top: stairs.top, bottom: stairs.bottom, width: stairs.width };
const bernina = { north: ZONE4_NORTH };
console.log(JSON.stringify({ south, freedom, landings, bernina, southCut: ZONE4_SOUTH }));
