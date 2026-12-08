export const MCGRUDER_LINK = "w217602876";
export const MCGRUDER_DRIVE = "w217602877";
export const MCGRUDER_WALK = "mcgruder-north-walk";
export const MCGRUDER_PARKING = "mcgruder-east-parking";

// The aerial shows a parking court east of the trail. Its two entrances
// open on the Krog Street sidewalk, and a planted strip divides its rows.
const court = {
  id: MCGRUDER_PARKING,
  kind: "street",
  outer: [
    [-115.72, 693.68], [-111.50, 691.70], [-104.56, 691.94], [-94.64, 692.94],
    [-84.73, 693.93], [-76.54, 695.42], [-67.12, 698.14], [-59.70, 701.10],
    [-58.15, 704.57], [-58.15, 708.56], [-58.85, 721.55], [-62.55, 725.40],
    [-66.52, 725.02], [-66.35, 729.02], [-75.55, 726.79], [-96.63, 724.67],
    [-107.78, 723.43], [-111.75, 721.95], [-115.22, 718.23], [-115.22, 712.28],
    [-118.69, 709.05], [-117.70, 702.85],
  ],
  holes: [[
    [-108.03, 708.31], [-102.33, 707.81], [-94.15, 708.56], [-85.22, 709.80],
    [-75.80, 711.28], [-72.33, 713.27], [-74.81, 714.76], [-85.47, 713.27],
    [-94.89, 712.03], [-103.07, 711.04], [-107.78, 711.53],
  ]],
};

export function withMcGruderAccess(level) {
  const walk = level.strips.find(({ id }) => id === "w1390910905");
  const link = level.strips.find(({ id }) => id === MCGRUDER_LINK);
  if (!walk || !link || level.areas.some(({ id }) => id === court.id)) return level;

  // Keep the through sidewalk on the north side of the access drive. The
  // centerline ends on the existing pedestrian link at the gravel apron.
  const northWalk = {
    id: MCGRUDER_WALK,
    kind: "sidewalk",
    highway: "footway",
    width: 1.65,
    points: [
      walk.points[0], [-207.30, 688.51], [-201.10, 689.58], [-176.20, 690.23],
      [-157.10, 690.51], [-146.10, 691.07], [-142.63, 692.18], link.points.at(-1),
    ],
  };
  const strips = level.strips.flatMap((strip) => {
    if (strip.id === "w561698341" || strip.id === "w561698343") return [];
    if (strip.id === "w217602873") return [{ ...strip, points: [...strip.points.slice(0, -1), [-58.18, 706.58]] }];
    if (strip.id === "w217602875") return [{ ...strip, points: [...strip.points.slice(0, -1), [-66.45, 727.03]] }];
    return [strip];
  });
  return { ...level, strips: [...strips, northWalk], areas: [...level.areas, court] };
}
