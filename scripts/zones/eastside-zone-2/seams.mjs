import { cumulative, densify, project } from "../../../src/level/geo/bridges.js";
import { sidewalkLayout } from "../../../src/level/geo/curbs.js";
import { GATEWAY_WAYS, GATEWAY_CROSSING, ZONE_2_BOUNDS } from "../../../src/level/geo/eastside-zone-2.js";
import { createGeoGroundSampler } from "../../../src/level/geo/geo-ground.js";
import { bridgeDeck, terrainOf } from "../../../src/level/geo/terrain.js";
import { level } from "./replay.mjs";

const [north, south] = ZONE_2_BOUNDS;
const terrain = terrainOf(level);
const ground = createGeoGroundSampler(level);
const surface = (way, x, z) => (way.bridge ? bridgeDeck(level, way)(x, z) : terrain.height(x, z)) + level.surfaces[way.kind];
const rounded = (n) => Number(n.toFixed(3));
const coordinates = (way, [x, z]) => [x, surface(way, x, z), z].map(rounded);
const find = (id) => level.strips.find((way) => way.id === id);

function touches(id, points, boundary, extra) {
  const hits = [];
  for (let i = 1; i < points.length; i++) {
    const [x0, z0] = points[i - 1];
    const [x1, z1] = points[i];
    // Half-open so a node on the seam is reported only once.
    if ((z0 < boundary) === (z1 < boundary)) continue;
    const x = x0 + (x1 - x0) * (boundary - z0) / (z1 - z0);
    if (x >= level.bounds.minX && x <= level.bounds.maxX) {
      hits.push({ id, ...extra(x, boundary) });
    }
  }
  return hits;
}
function seam(boundary) {
  return {
    boundary,
    ways: level.strips.flatMap((way) => touches(way.id, way.points, boundary, (x, z) => ({
      ...(way.name ? { name: way.name } : {}),
      kind: way.kind,
      width: way.width,
      center: coordinates(way, [x, z]),
    }))).sort((a, b) => a.center[0] - b.center[0]),
    wholeFootprints: level.buildings.filter(({ outer }) => Math.min(...outer.map((p) => p[1])) < boundary &&
      Math.max(...outer.map((p) => p[1])) > boundary).map(({ id, name, outer }) => ({
      id, ...(name ? { name } : {}), northZ: Math.min(...outer.map((p) => p[1])), southZ: Math.max(...outer.map((p) => p[1])),
      proposedOwner: ["w335271424", "w887718749", "w887718750"].includes(id) ? "keep Zone 1 legacy frontage; parent owns whole structure" :
        "keep shared PBR footprint whole",
    })),
  };
}
const crossings = level.crossings.find(({ id }) => id === GATEWAY_CROSSING);
const road = find("w9276186");
const crossingWidth = road.width;
const joins = GATEWAY_WAYS.map(find).concat(["w1389749877", "w1389749878", "w496236682", "w182470303",
  "w182470301", "w182470306", "w741961715", "w184819885", "w502484220", "w83291376"].map(find));
const heights = (way, points) => points.map(([x, z]) => {
  const h = surface(way, x, z);
  return [x, h, z].map(rounded);
});
const routes = joins.map((way) => {
  const line = densify(way.points, 0.5);
  const center = heights(way, line);
  const grade = center.slice(1).map(([x, y, z], i) => {
    const [px, py, pz] = center[i];
    return (y - py) / Math.hypot(x - px, z - pz);
  });
  return {
    id: way.id, width: way.width, start: coordinates(way, way.points[0]),
    end: coordinates(way, way.points.at(-1)), maxAbsGradePercent: rounded(Math.max(...grade.map(Math.abs)) * 100),
  };
});

const ramps = sidewalkLayout(level).get("w1389749878").ramps.filter(({ source }) => source === GATEWAY_CROSSING);
const crossing = {
  id: GATEWAY_CROSSING,
  onStreet: road.id,
  streetWidth: crossingWidth,
  centerline: crossings.points.map(([x, z]) => [x, rounded(ground(x, z).height), z]),
  stripedWidth: 2.38,
  westCurbRamp: ramps.map(({ a, b, h0, h1, r }) => ({
    sidewalkEnd: [a[0], terrain.height(...a) + h0, a[1]].map(rounded),
    streetEnd: [b[0], terrain.height(...b) + h1, b[1]].map(rounded),
    width: 2 * r,
  })),
};
const legacyEnd = [-3.73, -597.55];
const main = find("w83294499");
const trailStation = project(main.points, cumulative(main.points), ...legacyEnd).s;
const protectedFeatures = [
  { ids: ["w83294497", "w741961708", "w887718749", "w887718750", "w335271424"], owner: "Zone 1 legacy Ponce art and parent building footprints" },
  { ids: ["w83291376", "w28685648"], owner: "Zone 3 bridge deck, north landing, historical span and shared Ralph McGill road" },
  { ids: ["w185605331", "w961282227"], owner: "Zone 2 new non-trail facades; shared landmark bodies and roofs" },
  { ids: ["w182470312"], owner: "Parent retains the whole park polygon; Zone 2 owns pond, basin loops and northern approaches" },
];
process.stdout.write(JSON.stringify({
  coordinateSystem: "baked Eastside meters [x, y, z], x east, z south; center elevations include pavement",
  seams: [seam(north), seam(south)], protectedFeatures, crossing, routes,
  zone1ReferenceVertex: { position: coordinates(main, legacyEnd), station: rounded(trailStation), way: main.id },
}, null, 2) + "\n");
