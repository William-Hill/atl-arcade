const DOBBS_STREET = "w668178470";
const DOBBS_PARKING_RETURN = "w562393050";
export const DOBBS_APPROACH = "dobbs-avenue-approach";
export const DOBBS_SIDEWALK = "w1390910905";
export const DOBBS_CONNECTORS = ["w217602874", "w1431140282"];

// The street ends uphill from the trail. Narrow the terminal section and
// carry the existing sidewalk along the Cotton Docks front to the footway.
export function withDobbsAccess(level) {
  const street = level.strips.find(({ id }) => id === DOBBS_STREET);
  if (!street || level.strips.some(({ id }) => id === DOBBS_APPROACH)) return level;

  const width = 5.4;
  const split = [-165.00, 589.82];
  const turn = [-109.55, 589.78];
  const strips = level.strips.flatMap((strip) => {
    if (strip === street) return [
      { ...street, points: [...street.points.slice(0, -1), split] },
      { ...street, id: DOBBS_APPROACH, points: [split, [-126, 589.92], [-116, 589.82], turn], width },
    ];
    if (strip.id === DOBBS_PARKING_RETURN) {
      return [{ ...strip, width, highway: "service", points: [turn, ...strip.points.slice(1)] }];
    }
    if (strip.id === DOBBS_SIDEWALK) return [{ ...strip, points: [
      ...strip.points.slice(0, -2), [-145, 593.78], [-125, 593.70], [-111, 593.55],
      [-101.50, 593.13], strip.points.at(-1),
    ] }];
    return [strip];
  });
  return { ...level, strips };
}
