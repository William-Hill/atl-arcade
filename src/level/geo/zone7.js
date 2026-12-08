// Zone 7 starts on the trail at the recorded McGruder finish. The rest of
// the zone begins at z = 760. Keep through streets and footprints whole.
export const ZONE7_START = {
  position: [-135.3803960271904, 32.62157876124076, 729.4214089231244],
  yaw: -1.8615073946217457,
};
export const ZONE7_TRAIL = ["w83291377", "w742982445", "w1043756762"];
export const IRWIN_CROSSING = ZONE7_TRAIL[1];
export const KROG_TRAIL_ACCESS = "w1390483462";
export const STUDIOPLEX_ACCESS = "w1396654868";
export const KROG_METER_MARK = [-160.01, 846.67];

export const ZONE7_BUILDINGS = {
  gravel: "w1139043893",
  junction: "w1396654871",
  stove: "w211061297",
  market: "r5413435",
  studioplex: "r11742136",
  southRetail: "w738377170",
};

// Raw OSM footway crossings omitted by the trail strip bake. The Krog south
// crossing comprises two ways that share a point on the east approach.
export const KROG_CROSSINGS = [
  { id: "w742982436", points: [[-99.61, 807.79], [-93.01, 807.1], [-90.29, 807.11], [-88.16, 807.44]] },
  { id: "w742982438", points: [[-101.4, 806.24], [-100.89, 800.75], [-100.41, 794.76]] },
  { id: "w742982440", points: [[-78.3, 792.13], [-86.05, 792.6], [-92.25, 792.6]] },
];

export const JUNCTION_PORCH = {
  id: "zone7-junction-porch",
  kind: "path",
  outer: [[-171.05, 805.45], [-154.90, 804.65], [-156.65, 815.83], [-166.55, 819.0], [-171.74, 815.5]],
};

const walkJoins = new Map([
  ["w1386521193", [{ end: "start", surface: "trail", source: "trail-join" }]],
  ["w742982441", [{ end: "end", surface: "trail", source: "trail-join" }]],
  ["w638347089", [{ end: "end", surface: "trail", source: "trail-join" }]],
  ["w742982444", [{ end: "start", surface: "trail", source: "trail-join" },
    { end: "end", surface: "path", source: "w742982436" }]],
  ["w742982448", [{ end: "start", surface: "path", source: "w742982436" }]],
  ["w742982435", [{ end: "end", surface: "street", source: "w1386521196" }]],
  ["w742982437", [{ end: "start", surface: "street", source: "w1386521196" }]],
]);

export const MARKET_FORECOURT = {
  id: "zone7-market-forecourt",
  kind: "path",
  outer: [[-44.7, 844.6], [-36.7, 842], [-37.7, 866.6], [-39.4, 877.3],
    [-49.7, 877.6], [-47.2, 863.8], [-45.5, 848.5]],
};

export function withZone7(level) {
  if (level.areas.some(area => area.id === MARKET_FORECOURT.id)) return level;
  return {
    ...level,
    strips: [
      ...level.strips.map(strip => walkJoins.has(strip.id) ? { ...strip, walkJoins: walkJoins.get(strip.id) } : strip),
      // Paved landing connects the mapped west sidewalk to the road edge.
      { id: "zone7-krog-west-landing", kind: "path", width: 2.8, points: [[-100.0, 807.0], [-96.5, 807.45]] },
    ],
    areas: [...level.areas, MARKET_FORECOURT, JUNCTION_PORCH],
    throughStreetNodes: [...(level.throughStreetNodes ?? []), "-151.81,799.3"],
    crossings: [...(level.crossings ?? []), ...KROG_CROSSINGS],
    // Irwin and Lake are a through street at the BeltLine. At Krog the
    // mapped crossing positions replace the inferred arm crossings.
    omitInferredCrosswalks: [...(level.omitInferredCrosswalks ?? []), "-151.81,799.3", "-91.47,800.83"],
  };
}
