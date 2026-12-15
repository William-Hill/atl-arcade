import { readFileSync } from "node:fs";
import { bridgeLayout, densify, ribbonEdges, slicePolyline } from "../../src/level/geo/bridges.js";
import { flatPolygon } from "../../src/level/geo/extrude.js";
import { FREEDOM_SOUTH_METERS, FREEDOM_SOUTH_START } from "../../src/level/geo/freedom-south-route.js";
import { pointInRings, surfaceTop } from "../../src/level/geo/geo-ground.js";
import { bridgeMeshes } from "../../src/level/geo/geo-mesh.js";
import { buildingSpan, drapeMesh, liftMesh, terrainOf } from "../../src/level/geo/terrain.js";
import { buildSkatepark, ellipsePoint, parkHeight, protectedStreetCourse, zone3Ways } from "../../src/level/geo/zone3/park.js";
import { bowls, parkEast, parkLawn, parkWest, plaza, ZONE3_BOUNDS } from "../../src/level/geo/zone3/placements.js";
import { pointAt, projectOnLine } from "../../src/playtest/trail-script.js";

import { withSkatepark } from "../../src/level/skatepark.js";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const rawLevel = read("../../levels/beltline-eastside/level.json");
const level = withSkatepark(rawLevel, read("../../levels/beltline-eastside/skatepark.json"), read("../../assets/skate-features/features.json"));
const protectedPad = protectedStreetCourse(level);
const { trail, bridge, willoughby } = zone3Ways(level);
const terrain = terrainOf(level);
const half = trail.width / 2;
const trailTop = surfaceTop(level, "trail");
const pathTop = surfaceTop(level, "path");
const strip = (id) => level.strips.find((way) => way.id === id);
const station = (x, z) => projectOnLine(trail.points, x, z).s;
const groundPoint = ([x, z], lift = 0) => [x, terrain.height(x, z) + lift, z];

function seamAtZ(z) {
  const i = trail.points.findIndex((p) => p[1] >= z);
  const [ax, az] = trail.points[i - 1];
  const [bx, bz] = trail.points[i];
  return [ax + (bx - ax) * (z - az) / (bz - az), z];
}

const bridgeJoint = bridgeLayout(level, bridge).ends[1].J;
const spawn = level.spawn.position;
const spawnStation = station(spawn[0], spawn[2]);
const corridorStart = station(...bridgeJoint);
const corridorEnd = spawnStation - 28;
const southStart = station(FREEDOM_SOUTH_START.position[0], FREEDOM_SOUTH_START.position[2]) + FREEDOM_SOUTH_METERS;
const southEnd = station(...seamAtZ(ZONE3_BOUNDS[1]));

function jsonMesh({ positions, indices }) {
  return { positions: Array.from(positions), indices: Array.from(indices) };
}

function ribbon(points, lo, hi, lift) {
  const left = ribbonEdges(points, 0, lo).left;
  const right = ribbonEdges(points, 0, hi).left;
  return jsonMesh(drapeMesh(flatPolygon([...left, ...right.reverse()], [], lift), terrain));
}

// A single polygon for the whole sawcut sheet produces long slivers
// along the bends. Clipping those against terrain can yield duplicate
// faces after compression. Adjacent quads share the same miter points.
function jointSheet(points) {
  const { left, right } = ribbonEdges(points, half);
  const mesh = { positions: [], indices: [] };
  for (let i = 1; i < points.length; i++) {
    flatPolygon([left[i - 1], left[i], right[i], right[i - 1]], [], trailTop + 0.019, { mesh });
  }
  return jsonMesh(drapeMesh(mesh, terrain));
}

function trailPart(start, end) {
  const gutter = [];
  const slabs = [];
  const skirts = [];
  const section = (a, b) => densify(slicePolyline(trail.points, a, b), 1.0);
  const base = jointSheet(section(start, end));
  for (let s = start; s < end - 0.05; s += 3.67) {
    const line = section(s + 0.009, Math.min(s + 3.661, end));
    slabs.push(ribbon(line, -half, -0.009, trailTop + 0.028), ribbon(line, 0.009, half, trailTop + 0.028));
  }
  const accessWays = [willoughby, strip("w186813134"), strip("w1431135523"), strip("w1431135524")];
  const plants = [];
  for (const side of [-1, 1]) {
    for (let s = start; s < end - 0.2; s += 1.6) {
      const next = Math.min(end, s + 1.6);
      const line = section(s, next);
      const pos = ribbonEdges(line, 0, side * (half + 0.2)).left[0];
      if (accessWays.some((way) => projectOnLine(way.points, ...pos).d < way.width / 2 + 1.5)) continue;
      const edge = half + 0.26 + 0.12 * (1 + Math.sin(s * 0.44));
      gutter.push(ribbon(line, side * half, side * edge, 0.036));
      if (s % 24 < 16 || Math.abs(s - corridorStart) < 25) {
        // Broken native bunchgrass drifts leave views toward the entrance and lawn.
        for (const offset of [2.95, 4.3, 6.3]) {
          const drift = Math.sin(s * 0.67 + side + offset);
          if (drift < -0.36 || s > end - 1.4) continue;
          const p = ribbonEdges(line, 0, side * (offset + drift * 0.3)).left[0];
          if (accessWays.some((way) => projectOnLine(way.points, ...p).d < way.width / 2 + 2)) continue;
          if (level.buildings.some(({ outer, holes = [] }) => pointInRings(...p, [outer, ...holes]))) continue;
          plants.push([...groundPoint(p), 0.63 + 0.28 * drift + offset * 0.042]);
        }
      }
    }
  }
  // Wall wings taper into the landing grade and start off the skating line.
  if (start === corridorStart) {
    for (const side of [-1, 1]) {
      const line = section(start + 0.6, start + 13.6);
      const edge = ribbonEdges(line, 0, side * 3.05).left;
      skirts.push(edge.map((p) => groundPoint(p)));
    }
  }
  return { base, slabs, gutter, plants, skirts };
}

function paths(ids) {
  return ids.map((entry) => {
    const way = typeof entry === "string" ? strip(entry) : entry;
    const line = densify(way.points, 1.2);
    return ribbon(line, -way.width / 2, way.width / 2, pathTop + 0.013);
  });
}

const park = buildSkatepark(level);
const parkDecks = park.decks.map(({ mesh }) => jsonMesh(mesh));
const coping = bowls.map((bowl, index) => Array.from({ length: 73 }, (_, segment) => {
  const p = ellipsePoint(bowl, segment * Math.PI / 36, 0.83);
  if (!pointInRings(...p, [plaza]) && index < 2) return null;
  if (protectedPad && pointInRings(...p, [protectedPad])) return null;
  if (index < 2) {
    const other = bowls[1 - index];
    const c = Math.cos(other.yaw);
    const s = Math.sin(other.yaw);
    const [x, z] = [p[0] - other.x, p[1] - other.z];
    if (Math.hypot((c * x + s * z) / other.rx, (c * z - s * x) / other.rz) < 0.82) return null;
  }
  return [p[0], parkHeight(terrain, ...p) + 0.031, p[1]];
}));

const front = level.buildings.find(({ id }) => id === "w182533620");
const blockLofts = { outer: front.outer, ...buildingSpan(level, front) };
const turn = willoughby.points[0];
const parkLook = {
  trailSign: groundPoint([turn[0] - 2.64, turn[1] - 3.25]),
  eastSign: groundPoint([308.2, -13.2]),
  westSign: groundPoint([216.1, -8.7]),
  lights: [[216.8, 25.0], [223.0, -5.2], [254.6, -8.16], [292.5, -17.0], [301.8, 3.1]].map((p) => groundPoint(p)),
  shelter: groundPoint([242.2, -9.1]),
  seating: [[251.8, -9.7], [272.7, -13.9], [299.0, -18.6]].map((p) => groundPoint(p)),
};

const route = {
  bridgePaving: jsonMesh(liftMesh(bridgeMeshes(level, bridge).deck, () => 0.024)),
  corridor: trailPart(corridorStart, corridorEnd),
  corridorPaths: paths(["w1396654850", "w1417909767"]),
  south: trailPart(southStart, southEnd),
  southPaths: paths(["w1431135523", "w1431135524", "w1431135525"]),
  parkPaths: paths([willoughby, "w182470299", "w182470305", "w186813134", parkWest, parkEast, parkLawn]),
  freedomPaths: paths(["w186814444", "w186814445", "w186814446", "w186814447", "w186814448"]),
  parkDecks, coping, parkLook, blockLofts, pad: park.manualPad,
  handoff: {
    bridgeJoint, corridorStart, corridorEnd, corridorEndPoint: pointAt(trail.points, corridorEnd),
    spawn, spawnStation, southStart, southStartPoint: pointAt(trail.points, southStart), southEnd,
    northBand: seamAtZ(ZONE3_BOUNDS[0]), southBand: seamAtZ(ZONE3_BOUNDS[1]),
  },
};
console.log(JSON.stringify(route));
