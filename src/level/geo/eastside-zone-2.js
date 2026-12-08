// Angier and Historic Fourth Ward Park, in baked Eastside meters (+z south).
import { cumulative, densify, project, ribbonEdges } from "./bridges.js";
import { flatPolygon, stripMesh } from "./extrude.js";
import { pointInRings } from "./geo-ground.js";
import { decodeHeights, drapeMesh, encodeHeights, terrainOf } from "./terrain.js";

export const ZONE_2_BOUNDS = [-670, -275];
export const GATEWAY_CROSSING = "w1118174877";
export const GATEWAY_WAYS = ["w1353860784", "w1376878302", "w1353860785", "w1353860786", "w1376878304"];
export const PARK_WAYS = ["w824056110", "w496236682", "w801457669", "w496236708", "w182470303", "w182470301", "w182470306", "w741961715", "w182470300", "w182470293", "w741961713"];
export const ANGIER_WAYS = ["w184819885", "w502484220", "w1229184079", "w1229184080", "w1229184081", "w1229184082", "w1229184078", "w1229184089", "w1409591695", "w1409591696"];
export const LAKE_ID = "eastside-zone2:clear-creek-basin";
export const WATER_Y = 2.93;

// Typical water level, reconstructed inside the mapped lower-deck loop
// from the HDR basin plan. Both north and south terraces stay above water.
export const LAKE_BANK = [
  [-174.2, -501.0], [-183.0, -496.5], [-187.1, -491.4], [-192.2, -482.7],
  [-192.9, -476.0], [-189.6, -465.1], [-181.0, -456.6], [-172.8, -448.5],
  [-168.2, -437.0], [-167.3, -424.0], [-168.7, -413.8], [-171.8, -404.1],
  [-180.3, -390.6], [-185.4, -381.1], [-186.1, -374.6], [-182.8, -366.8],
  [-176.3, -361.7], [-167.6, -359.0], [-158.9, -359.0], [-152.6, -363.1],
  [-149.3, -371.5], [-148.9, -379.7], [-151.1, -393.4], [-150.0, -403.1],
  [-145.8, -410.5], [-142.6, -420.9], [-145.0, -430.8], [-150.0, -436.1],
  [-156.3, -440.9], [-159.5, -447.5], [-160.2, -453.5], [-157.2, -459.8],
  [-151.4, -465.9], [-148.4, -474.6], [-148.6, -481.1], [-151.4, -490.1],
  [-155.2, -496.5], [-162.1, -500.2],
];

// The pavement through the cycle-path chicane needs room to turn on wheels.
// Keep all surveyed centerlines, the old bridge geometry and neighboring IDs.
const accessWidths = new Map([
  ["w1353860786", 3.45],
  ["w1389749877", 2.55],
  ["w496236682", 2.65],
  ["w182470303", 2.75],
  ["w496236708", 2.70],
  ["w182470301", 2.55],
  ["w741961715", 2.35],
  ["w182470306", 2.50],
]);

const shore = [...LAKE_BANK, LAKE_BANK[0]];
const stations = cumulative(shore);
const shorePavement = new Set(["w182470301", "w182470300", "w741961715", "w496236749", "w496236708"]);

// Lock the DEM vertices used by the lower path, spurs and bridge landings.
// The water grading can then meet the banks without bending route pavement.
function pavementNodes(level) {
  const { x0, z0, cell, cols } = level.terrain;
  const keep = new Set();
  for (const way of level.strips.filter(({ id }) => shorePavement.has(id))) {
    const line = densify(way.points, 0.5);
    const width = (accessWidths.get(way.id) ?? way.width) / 2;
    for (let distance = -width - 0.2; distance <= width + 0.21; distance += 0.35) {
      for (const [x, z] of ribbonEdges(line, 0, distance).left) {
        const cx = (x - x0) / cell;
        const cz = (z - z0) / cell;
        const i = Math.floor(cx);
        const j = Math.floor(cz);
        const index = j * cols + i;
        keep.add(index + 1);
        keep.add(index + cols);
        keep.add(cx - i + cz - j <= 1 ? index : index + 1 + cols);
      }
    }
  }
  return keep;
}

// Preserve the coarse DEM under the paths and streets. Remove only the old
// dry basin floor inside the ordinary waterline. The detailed wall and water
// mesh meet the original surrounding ground.
function withBasinFloor(level) {
  const { x0, z0, cell, cols, rows, data } = level.terrain;
  const keep = pavementNodes(level);
  const heights = decodeHeights(data, cols * rows);
  const first = Math.max(0, Math.floor((-505 - z0) / cell));
  const last = Math.min(rows - 1, Math.ceil((-355 - z0) / cell));
  for (let row = first; row <= last; row++) {
    const z = z0 + row * cell;
    for (let col = Math.max(0, Math.floor((-198 - x0) / cell)); col < cols; col++) {
      const x = x0 + col * cell;
      if (x > -139) break;
      if (!pointInRings(x, z, [LAKE_BANK])) continue;
      const inside = project(shore, stations, x, z).d;
      const at = row * cols + col;
      if (keep.has(at)) continue;
      const blend = Math.min(1, inside / 3);
      heights[at] -= Math.max(0, heights[at] - (WATER_Y - 0.55)) * blend;
    }
  }
  return { ...level.terrain, data: encodeHeights(heights) };
}

// Fit a continuous stone and wetland bank from the DEM edge to the water.
// The terrain mesh leaves an opening beneath this geometry. Its coarse
// triangles are preserved under the surrounding paved paths.
function basinBank(terrain) {
  const outer = densify(shore, 1.9);
  const closed = [outer.at(-2), ...outer, outer[1]];
  const signedArea = shore.slice(1).reduce((area, [x, z], i) => area + shore[i][0] * z - shore[i][1] * x, 0);
  const inner = ribbonEdges(closed, 0, 2.45 * Math.sign(signedArea)).left.slice(1, -1);
  const positions = outer.flatMap(([x, z], i) => [
    x, Math.max(terrain.height(x, z) + 0.012, WATER_Y + 0.12), z,
    inner[i][0], WATER_Y - 0.12, inner[i][1],
  ]);
  const indices = [];
  for (let i = 0; i < outer.length * 2 - 2; i += 2) {
    if (signedArea > 0) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    else indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
  const colors = positions.map((_, i) => [0.36, 0.35, 0.28][i % 3]);
  return { positions: Float32Array.from(positions), indices, colors };
}

export function withEastsideZone2(level) {
  if (!level.terrain || level.skateSurfaces?.some(({ id }) => id === LAKE_ID)) return level;
  if (!level.strips.some(({ id }) => id === GATEWAY_WAYS[0])) return level;
  const original = { terrain: level.terrain };
  const terrain = withBasinFloor(level);
  const basin = { ...level, terrain };
  // The low coping is solid in every look. It also reserves the shoreline
  // and water from the shared vegetation and street-furniture placement.
  const cap = stripMesh(shore, 0.34, 0.68, { curb: true, color: [0.61, 0.59, 0.53] });
  const floor = flatPolygon(LAKE_BANK, [], WATER_Y + 0.002, { color: [0.16, 0.31, 0.29] });
  const strips = level.strips.map((way) => {
    if (way.id === "w1389749878") {
      // Reach the carriageway and taper the raised sidewalk through its
      // west curb cut. The cycleway on the east bank is already at grade.
      return {
        ...way, width: 2.4,
        points: [[-44.25, -488.44], ...way.points],
        walkJoins: [{ end: "start", surface: "street", source: GATEWAY_CROSSING }],
      };
    }
    return accessWidths.has(way.id) ? { ...way, width: accessWidths.get(way.id) } : way;
  });
  // The flush landing covers the narrow shoulder between the roadway
  // shoulder and the sloped sidewalk apron.
  strips.push({
    id: `${GATEWAY_CROSSING}:landing`, kind: "path", highway: "footway", width: 2.4,
    points: [[-43.65, -488.72], [-44.75, -488.22]],
  });
  return {
    ...basin,
    strips,
    terrainOpenings: [...(level.terrainOpenings ?? []), LAKE_BANK],
    areas: level.areas.map((area) => area.id === "w182470312"
      ? { ...area, holes: [...(area.holes ?? []), LAKE_BANK] }
      : area),
    bridgeTerrain: {
      ...level.bridgeTerrain,
      w182470306: original,
      w182470293: original,
      w741961713: original,
    },
    skateSurfaces: [
      ...(level.skateSurfaces ?? []),
      { id: LAKE_ID, points: LAKE_BANK, mesh: { ...floor, positions: Float32Array.from(floor.positions) } },
      { id: `${LAKE_ID}:bank`, points: LAKE_BANK, mesh: basinBank(terrainOf(basin)) },
      { id: `${LAKE_ID}:coping`, points: shore, mesh: drapeMesh(cap, terrainOf(basin)) },
    ],
  };
}
