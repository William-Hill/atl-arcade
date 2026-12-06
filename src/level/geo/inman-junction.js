import { ribbonEdges } from "./bridges.js";

export const INMAN_JUNCTION = [21.10, 496.65];
export const INMAN_JUNCTION_ROADS = [
  "w211062141", "inman-way-north-approach", "inman-way-south-approach",
  "w211062133", "inman-lane-bend-approach",
];
export const INMAN_JUNCTION_WALKS = [
  "inman-townhome-sidewalk", "inman-curve-sidewalk",
  "inman-trail-north-landing", "inman-trail-south-landing",
];

// The mapped residential defaults exceed the space between the townhome
// footprints and the trail. Fit the paved approaches and walks to the
// available width while preserving the street connections outside this block.
export function withInmanJunction(level) {
  const way = level.strips.find(({ id }) => id === "w211062141");
  const lane = level.strips.find(({ id }) => id === "w211062133");
  if (!way || !lane || level.strips.some(({ id }) => id === INMAN_JUNCTION_WALKS[0])) return level;

  const north = [[41.64, 477.78], [35.29, 483.78], [28.11, 490.95], INMAN_JUNCTION];
  const south = [INMAN_JUNCTION, [14.77, 503.99], [4.21, 515.47], [-0.75, 527.12], [-2.99, 539.27], [-2.74, 557.13]];
  const bend = [INMAN_JUNCTION, [24.05, 502.47], [45.11, 526.16], [53.84, 535.97], [59.98, 541.19]];
  const widths = { north: 4.6, south: 5.2, lane: 4.65 };
  const northRoad = { ...way, id: INMAN_JUNCTION_ROADS[1], points: north, width: widths.north };
  const southRoad = { ...way, id: INMAN_JUNCTION_ROADS[2], points: south, width: widths.south };
  const laneRoad = { ...lane, id: INMAN_JUNCTION_ROADS[4], points: bend, width: widths.lane };
  const alongNorth = ribbonEdges(north, 0, -(widths.north / 2 + 0.78)).left;
  const alongHouse = ribbonEdges(bend, 0, -(widths.lane / 2 + 0.78)).left;
  const alongCurve = ribbonEdges(south, 0, -(widths.south / 2 + 0.78)).left;
  const alongLane = ribbonEdges(bend, 0, widths.lane / 2 + 0.78).left;
  const sidewalk = (id, points) => ({ id, kind: "sidewalk", highway: "footway", width: 1.5, points });
  const walks = [
    sidewalk(INMAN_JUNCTION_WALKS[0], [...alongNorth.slice(0, -1), [25.0, 497.48], ...alongHouse.slice(1, -1), [57.80, 535.10]]),
    sidewalk(INMAN_JUNCTION_WALKS[1], [...alongCurve.slice(1, -1).reverse(), [20.35, 502.43], ...alongLane.slice(1, -1), [56.60, 542.75]]),
    sidewalk(INMAN_JUNCTION_WALKS[2], [[22.04, 490.52], [22.96, 492.23]]),
    sidewalk(INMAN_JUNCTION_WALKS[3], [[14.86, 495.97], [16.22, 498.07]]),
  ];
  const strips = level.strips.flatMap((strip) => {
    if (strip === way) {
      return [
        { ...way, points: way.points.slice(0, 3) },
        northRoad,
        southRoad,
        { ...way, id: "inman-way-far-curve", points: way.points.slice(7) },
      ];
    }
    if (strip === lane) return [{ ...lane, points: lane.points.slice(0, 3) }, laneRoad];
    return [strip];
  });
  return { ...level, strips: [...strips, ...walks] };
}
