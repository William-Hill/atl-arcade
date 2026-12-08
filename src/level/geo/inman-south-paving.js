export const INMAN_PARKING_ID = "inman-trail-parking";
export const INMAN_PARKING_SIDEWALK = "w742982447";

// The aerial shows one paved court around a planted island. The mapped
// service aisles describe circulation within that court.
const PARKING = {
  id: INMAN_PARKING_ID,
  kind: "street",
  outer: [
    [-30.59, 545.32], [-23.15, 545.48], [-20.34, 554.82], [-17.86, 564.99],
    [-16.62, 576.31], [-17.37, 589.29], [-19.02, 596.56], [-25.80, 599.12],
    [-32.41, 601.52], [-34.89, 607.72], [-35.65, 617.23], [-40.65, 617.23],
    [-46.05, 606.65], [-48.77, 603.34], [-52.33, 600.12], [-53.90, 595.90],
    [-54.06, 581.60], [-52.41, 577.47], [-51.17, 575.32], [-51.58, 571.68],
    [-47.62, 565.98], [-42.66, 559.78], [-38.28, 555.48], [-34.31, 548.79],
  ],
  holes: [[
    [-44.64, 570.44], [-41.83, 568.96], [-39.02, 567.80], [-36.79, 563.50],
    [-35.39, 562.43], [-32, 563.09], [-30.84, 567.55], [-32.08, 581.69],
    [-32.08, 588.79], [-33.98, 593.75], [-35.39, 595.98], [-37.37, 596.65],
    [-39.93, 593.26], [-41.58, 588.79], [-43.24, 585.16], [-43.32, 579.78],
    [-44.06, 576.97], [-44.97, 573.92],
  ]],
};

const PARKING_AISLES = new Set([
  "w44331707", "w562432976", "w562432978", "w562432980", "w562432982", "w562432983",
]);

export function withInmanSouthPaving(level) {
  if (level.areas.some(({ id }) => id === PARKING.id)) return level;
  const strips = level.strips.flatMap((strip) => {
    if (PARKING_AISLES.has(strip.id)) return [];
    if (strip.id === "w562432971") {
      return [{ ...strip, points: [strip.points[0], [-38.15, 617.23]] }];
    }
    if (strip.id === INMAN_PARKING_SIDEWALK) {
      return [{ ...strip, points: [
        ...strip.points.slice(0, -2), [-48.50, 605.10], [-54.65, 601.50],
        [-55.10, 594.0], [-55.18, 580.20],
      ] }];
    }
    return [strip];
  });
  return { ...level, strips, areas: [...level.areas, PARKING] };
}
