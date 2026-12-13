// Local access geometry for the Ponce and North Avenue band. Positions are
// in the Eastside level frame. Way suffixes identify segments of a mapped way.
import { pointAt } from "../../playtest/trail-script.js";
import { decodeHeights, encodeHeights } from "./terrain.js";

export const ZONE_1_SOUTH = -670;
export const FORD_PLACE_CROSSING = {
  id: "eastside-zone1-ford-place-crossing",
  points: [[12.75, -719.63], [16.68, -719.63]],
};
export const GRADED_WALK = "w1118174881:graded";
export const NORTH_EAST_BRIDGE = "w741961708";

// The 8 m elevation cells immediately beside the North Avenue centerline
// catch the embankments of the two abandoned rail grades. Continue the
// street-level profile across both lanes and their shoulders at the spans.
function northAvenueRoadbed(terrain) {
  if (!terrain) return terrain;
  const { x0, z0, cell, cols, rows, data } = terrain;
  const row = (z) => Math.round((z - z0) / cell);
  const center = row(-709);
  if (center < 1 || center >= rows - 1) return terrain;
  const heights = decodeHeights(data, cols * rows);
  for (let i = 0; i < cols; i++) {
    const x = x0 + i * cell;
    const weight = Math.max(0, Math.min(1, (x + 87) / 10, (-21 - x) / 9));
    if (weight === 0) continue;
    const roadbed = heights[center * cols + i] - 0.11;
    for (const neighbor of [center - 1, center + 1]) {
      const at = neighbor * cols + i;
      heights[at] += (roadbed - heights[at]) * weight;
    }
  }
  return { ...terrain, data: encodeHeights(heights) };
}

export function withEastsideZone1(level) {
  if (level.crossings?.some(({ id }) => id === FORD_PLACE_CROSSING.id)) return level;
  const connector = level.strips.find(({ id }) => id === "w1118174881");
  if (!connector) return level;

  const westJoint = pointAt(connector.points, 2.5);
  const eastJoint = pointAt(connector.points, 54);
  const width = 2.65;
  const strips = level.strips.flatMap((strip) => {
    if (strip === connector) {
      // The DEM follows the slope under this mapped connection. Use the
      // shared raised-deck geometry to tie the two sidewalk landings together.
      return [
        { ...strip, width, points: [strip.points[0], westJoint] },
        { ...strip, id: GRADED_WALK, width, points: [westJoint, eastJoint], bridge: true, layer: 1 },
        { ...strip, id: "w1118174881:east-landing", width, points: [eastJoint, ...strip.points.slice(1)] },
      ];
    }
    if (strip.id === "w1389258256") return [{ ...strip, points: [...strip.points, FORD_PLACE_CROSSING.points[1]] }];
    if (strip.id === "w741961718") {
      return [{ ...strip, points: [FORD_PLACE_CROSSING.points[0], ...strip.points] }];
    }
    if (strip.id === "w824056126") {
      // Carry the south Ponce walk across the market service entrance.
      return [{ ...strip, points: [...strip.points, [-147.0, -942.28], [-141.85, -943.21]] }];
    }
    return [strip];
  });
  const originalGrade = { terrain: level.terrain };
  return {
    ...level,
    terrain: northAvenueRoadbed(level.terrain),
    // The original west span has baked stonework and trail slabs. Keep its
    // original deck elevations while regrading the road underneath it.
    // The graded east walk also takes its rise from the existing landings.
    bridgeTerrain: { ...level.bridgeTerrain, w83294497: originalGrade, [GRADED_WALK]: originalGrade },
    strips,
    crossings: [...(level.crossings ?? []), FORD_PLACE_CROSSING],
  };
}
