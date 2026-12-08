import { DOBBS_CONNECTORS, DOBBS_SIDEWALK } from "./dobbs-access.js";

export const ZONE_5_BAND = { north: 470, south: 760, east: -50 };

// The mapped crossing is split at the shared Sampson road node. Its west
// half records the paint. The long east sidewalk owns the final curb ramp.
export const DOBBS_SAMPSON_CROSSING = "w1384422450";
export const DOBBS_SAMPSON_EAST_CROSSING = "w1386510622";
const eastLanding = [-211.97, 595.66];

export function withEastsideZone5(level) {
  const sidewalk = level.strips.find(({ id }) => id === DOBBS_SIDEWALK);
  if (!sidewalk || !level.strips.some(({ id }) => id === DOBBS_CONNECTORS[0]) ||
      sidewalk.walkJoins?.some(({ source }) => source === DOBBS_CONNECTORS[0])) return level;
  return {
    ...level,
    crossings: level.crossings?.map(crossing => crossing.id === DOBBS_SAMPSON_EAST_CROSSING
      ? { ...crossing, points: [...crossing.points.slice(0, -1), eastLanding] }
      : crossing),
    strips: level.strips.map(strip => {
      if (strip.id === DOBBS_SIDEWALK) return {
        ...strip,
        walkJoins: [...(strip.walkJoins ?? []), { end: "end", surface: "path", source: DOBBS_CONNECTORS[0] }],
      };
      if (strip.id === "w1386510623") return {
        ...strip,
        // This short OSM spur is the apron between the road and sidewalk.
        // Move the landing south of the nearby driveway's longitudinal ramp.
        kind: "path",
        points: [[strip.points[0][0], eastLanding[1]], eastLanding],
      };
      return strip;
    }),
  };
}
