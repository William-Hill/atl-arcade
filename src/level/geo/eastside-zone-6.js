import { INMAN_CURVE_TOWNHOMES } from "./inman-curve-route.js";
import { LADYBIRD_BUILDING } from "./inman-south-route.js";
import { INMAN_WAY_TOWNHOMES } from "./inman-way-route.js";
import { MARIPOSA_POOL_STRUCTURE } from "./montag-route.js";

// Zone 6 of the Eastside parallel build plan: the Inman Village and Lake
// Avenue east blocks. The band is the same as Zone 5, on the east side.
export const ZONE_6_BAND = { north: 470, south: 760, west: -50 };

// The buildings that the Zone 6 art replaces, by mapped feature ID.
export const ZONE6_VILLAGE_BUILDINGS = [INMAN_WAY_TOWNHOMES, INMAN_CURVE_TOWNHOMES];
export const ZONE6_LADYBIRD_BUILDINGS = [LADYBIRD_BUILDING];
export const ZONE6_MARIPOSA_BUILDINGS = [MARIPOSA_POOL_STRUCTURE];

// One owner for each feature on a zone line. A way that crosses a line and
// is not in `neighbors` belongs to Zone 6 up to the line.
export const ZONE_6_OWNERSHIP = {
  owned: [
    { ids: ZONE6_VILLAGE_BUILDINGS, why: "Inman Way and Inman Village Curve townhomes. The footprints are inside the band." },
    { ids: ZONE6_LADYBIRD_BUILDINGS, why: "Ladybird Grove. The footprint is west of x = -50 m. Zone 5 did not replace it, and the Ladybird trail pass belongs to this zone. The building stays whole." },
    { ids: ["inman-trail-parking"], why: "The parking court at the curve. Zone 6 paves the part east of x = -50 m." },
    { ids: ["w1384816640", "w1384816641", "w1384816642"], why: "The mapped Ashland Avenue crossings start in the band and end south of z = 760 m. Zone 6 marks them keep-clear for parked cars. The pavement stays split at the line." },
  ],
  neighbors: [
    { owner: "McGruder package (loaded with Zone 7)", ids: ["w742982447"], why: "The Krog Street sidewalk already has photo-referenced art from z = 678 m." },
  ],
};

const inZone = ([x, z]) => x > ZONE_6_BAND.west && z > ZONE_6_BAND.north && z < ZONE_6_BAND.south;

// The Lake Avenue and West Ashland Avenue sign. Its first corner spot was on
// the Lake Avenue curb ramp (w742982443), in the line of a skater who rolls
// up from the crossing. This spot is 2.5 m farther along the sidewalk.
const LAKE_ASHLAND = "101.8,723.8";
const LAKE_ASHLAND_SIGN = [112.15, 723.59];

// A parked car stood on the mapped Lake Avenue crossing at Hale Street
// (w1384831587) and closed its curb ramps. Mark each mapped crossing that
// has a point in the zone, so the parking pass keeps it clear. This includes
// the three Ashland Avenue crossings on the Zone 7 line. A crossing that
// another pass already marked stays as it is; the level is the same object
// when nothing changes.
export function withEastsideZone6(level) {
  let changed = false;
  const crossings = (level.crossings ?? []).map(crossing => {
    if (crossing.keepClear || !crossing.points.some(inZone)) return crossing;
    changed = true;
    return { ...crossing, keepClear: true };
  });
  const signed = Boolean(level.streetSignAnchors?.[LAKE_ASHLAND]);
  if (!changed && signed) return level;
  return {
    ...level,
    ...(changed && { crossings }),
    streetSignAnchors: signed ? level.streetSignAnchors : { ...level.streetSignAnchors, [LAKE_ASHLAND]: LAKE_ASHLAND_SIGN },
  };
}
