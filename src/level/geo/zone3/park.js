import polygonClipping from "polygon-clipping";
import { flatPolygon } from "../extrude.js";
import { drapeMesh, terrainOf } from "../terrain.js";
import { EAST_CONNECTOR, FIELD_WALK, MAIN_TRAIL, RALPH_BRIDGE, WEST_CONNECTOR, WILLOUGHBY, bowls, eastAvenueWalk, field, parkEast, parkLawn, parkWest, plaza, skateBank, skateLedge } from "./placements.js";

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const smooth = (n) => n * n * (3 - 2 * n);

export function ellipsePoint(bowl, theta, radius = 1) {
  const u = radius * bowl.rx * Math.cos(theta);
  const v = radius * bowl.rz * Math.sin(theta);
  const cos = Math.cos(bowl.yaw);
  const sin = Math.sin(bowl.yaw);
  return [bowl.x + u * cos - v * sin, bowl.z + u * sin + v * cos];
}

function bowlDistance(bowl, x, z) {
  const dx = x - bowl.x;
  const dz = z - bowl.z;
  const cos = Math.cos(bowl.yaw);
  const sin = Math.sin(bowl.yaw);
  return Math.hypot((dx * cos + dz * sin) / bowl.rx, (dz * cos - dx * sin) / bowl.rz);
}

export function parkHeight(terrain, x, z, includeBowl = true) {
  let relief = 0;
  if (includeBowl) {
    const [a, b, c] = bowls.map((bowl) => bowlDistance(bowl, x, z));
    const inner = Math.min(a, b);
    const mix = smooth(clamp(0.5 + (b - a) / 0.42, 0, 1));
    const depth = bowls[1].rise + (bowls[0].rise - bowls[1].rise) * mix;
    // Curve the lip inward and blend its outer collar to the plaza.
    const wall = (r) => smooth(clamp((r - 0.43) / 0.39, 0, 1)) * smooth(clamp((1.14 - r) / 0.26, 0, 1));
    relief += depth * wall(inner) + bowls[2].rise * wall(c);
    const u = 1 - Math.abs(x - skateBank.x) / (skateBank.width / 2);
    const v = 1 - Math.abs(z - skateBank.z) / (skateBank.depth / 2);
    relief += skateBank.rise * smooth(clamp(Math.min(u * 2.3, v * 1.15), 0, 1));
  }
  return terrain.height(x, z) + 0.073 + relief;
}

const circle = (bowl) => Array.from({ length: 36 }, (_, i) => ellipsePoint(bowl, i * Math.PI / 18, 1.16));

// Current main has a playable street course and a challenge on its pad.
// Reserve that surface for the existing rails and ramps when adding the
// photo-referenced deck and bowls around it.
export function protectedStreetCourse(level) {
  const park = level.skatepark;
  if (!park) return null;
  const [x, z] = park.center;
  return park.outer.map(([px, pz]) => [x + (px - x) * 1.08, z + (pz - z) * 1.08]);
}

export function buildSkatepark(level) {
  const terrain = terrainOf(level);
  const sample = (x, z) => parkHeight(terrain, x, z);
  const grid = { cell: 0.5, x0: 0, z0: 0, height: sample };
  const concrete = [0.79, 0.76, 0.70];
  const protectedPad = protectedStreetCourse(level);
  const closed = (ring) => [...ring, ring[0]];
  const decks = [
    { id: "zone3:skatepark:street-course", outer: plaza },
    { id: "zone3:skatepark:practice-bowl", outer: circle(bowls[2]) },
  ].flatMap(({ id, outer }) => {
    const polygons = protectedPad
      ? polygonClipping.difference([closed(outer)], [closed(protectedPad)])
      : [[closed(outer)]];
    return polygons.map(([body, ...holes], index) => {
      const points = body.slice(0, -1);
      return {
        id: index === 0 ? id : id + ":" + index,
        points,
        mesh: drapeMesh(flatPolygon(points, holes.map((ring) => ring.slice(0, -1)), 0, { color: concrete }), grid),
      };
    });
  });

  const { id, x, z, width, depth, rise } = skateLedge;
  const top = sample(x, z) + rise;
  const manualPad = {
    id, kind: "ledge", position: [x, top - 0.29, z], size: [width, 0.58, depth],
    spline: { points: [
      [x - width / 2, top, z + depth / 2 - 0.035],
      [x + width / 2, top, z + depth / 2 - 0.035],
    ] },
  };
  return { decks, manualPad };
}

// Share the final building classification with the offline source generator.
// The raw OSM type still belongs in the source record.
const eastAvenueRowhouses = new Set(["w973976336", "w973976337"]);
export function zone3Building(building) {
  return eastAvenueRowhouses.has(building.id) ? { ...building, type: "terrace", roofShape: "gabled" } : building;
}

export function withEastsideZone3(level) {
  const { decks, manualPad } = buildSkatepark(level);
  const strips = level.strips.map((way) => way.id === "w182470307" ? { ...way, width: 5.4 } : way);
  const buildings = level.buildings.map(zone3Building);
  return {
    ...level,
    buildings,
    // Keep the Patterson Way sign on the verge clear of the curb ramp.
    streetSignAnchors: { ...level.streetSignAnchors, "221.72,178.37": [230.21, 182.89] },
    strips: [...strips, parkWest, parkEast, parkLawn, eastAvenueWalk],
    areas: [...level.areas, { id: "zone3:skatepark:athletic-field", kind: "park", outer: field }],
    objects: [...level.objects, manualPad],
    skateSurfaces: [...(level.skateSurfaces ?? []), ...decks],
  };
}

// The park approaches are also used to plan browser replays from the baked
// map. Endpoints shared with another way are kept exact.
export function zone3Ways(level) {
  const strip = (id) => level.strips.find((way) => way.id === id);
  return {
    trail: strip(MAIN_TRAIL),
    bridge: strip(RALPH_BRIDGE),
    willoughby: strip(WILLOUGHBY),
    fieldWalk: strip(FIELD_WALK),
    westConnector: strip(WEST_CONNECTOR),
    eastConnector: EAST_CONNECTOR.map(strip),
  };
}
