// World coordinates in the baked Eastside frame (meters, +z south).
export const ZONE3_BOUNDS = [-275, 195];
export const MAIN_TRAIL = "w83291377";
export const RALPH_BRIDGE = "w83291376";
export const WILLOUGHBY = "w1431135526";
export const FIELD_WALK = "w182470299";
export const WEST_CONNECTOR = "w186813134";
export const FREEDOM_SPANS = ["w156324725", "w29094065", "w44851092"];
export const EAST_CONNECTOR = ["w186814447", "w186814446", "w186814448"];

// Traced from a north-up photograph. In this crop, the southeast corner is
// beside the Parkway and the long north edge faces the athletic field.
export const plaza = [
  [217.8, 21.8], [217.9, 16.1], [221.0, 9.1], [227.4, 0.5],
  [236.2, -3.4], [244.1, -1.3], [251.4, -4.6], [258.4, -4.4],
  [265.8, -7.8], [277.0, -10.0], [285.0, -11.6], [292.1, -13.8],
  [299.3, -14.6], [304.8, -13.5], [308.0, -9.6], [307.0, -5.8],
  [301.4, -2.8], [297.8, 1.2], [287.3, 4.3], [276.4, 6.7],
  [271.0, 10.7], [260.8, 14.3], [250.1, 16.7], [243.5, 22.4],
  [235.0, 27.6], [229.2, 29.0], [222.1, 26.1],
];

const entrance = (id, width, points) => ({ id, kind: "path", highway: "footway", width, points });

export const parkWest = entrance("zone3:skatepark:west-entry", 2.8, [
  [217.12, -0.8], [219.6, -0.35], [222.8, 1.1], [226.7, 1.8], [229.0, 1.8],
]);
// The west entry line on the deck (#726): from the end of the west entry
// path, along the north edge of the pad, to the east end of the pad. The
// features of the pad keep clear of it (SKATEPARK.entryClear, skatepark.js).
export const parkWestLine = [[232.8, 0.15], [243.5, -0.45], [257.5, -1.2], [269.5, -4.25], [276.2, -7.5]];
export const parkEast = entrance("zone3:skatepark:east-entry", 3.2, [
  [301.9, -10.5], [306.9, -10.0], [310.7, -8.8], [316.14, -7.58],
]);
export const parkLawn = entrance("zone3:skatepark:lawn-walk", 1.8, [
  [227.0, -3.0], [233.6, -5.8], [239.2, -7.2], [248.7, -8.1],
  [262.4, -10.4], [277.5, -13.3], [293.2, -16.4], [302.4, -17.1],
  [308.2, -16.0], [310.7, -12.4], [310.7, -8.8],
]);

export const eastAvenueWalk = {
  id: "zone3:east-avenue:crosswalk-return", kind: "sidewalk", highway: "footway", width: 1.65,
  points: [[228.31, 181.03], [228.61, 182.53], [229.20, 184.07]],
};

export const field = [
  [230.5, -110.0], [251.2, -123.1], [264.8, -127.3],
  [282.8, -122.4], [306.7, -119.4], [321.0, -112.9], [324.1, -96.5],
  [323.1, -64.0], [322.2, -40.0], [315.0, -26.3], [299.7, -21.6],
  [269.9, -17.8], [245.0, -15.0], [237.1, -18.0], [231.5, -49.0],
  [228.0, -75.0], [226.8, -96.0],
];

export const skateLedge = { id: "zone3:skatepark:manual-pad", x: 290.2, z: -8.8, width: 4.5, depth: 0.95, rise: 0.29 };
export const skateBank = { x: 282.1, z: -4.35, width: 4.9, depth: 4.4, rise: 0.61 };

// Relief above the existing DEM. Flattened intermediate lips join the
// central bowls. The street line occupies the northeastern third of the deck.
export const bowls = [
  { x: 234.0, z: 16.1, rx: 12.4, rz: 9.7, yaw: -0.33, rise: 1.16 },
  { x: 251.5, z: 7.9, rx: 12.6, rz: 6.9, yaw: -0.31, rise: 0.91 },
  { x: 229.7, z: -14.4, rx: 6.4, rz: 7.5, yaw: -0.20, rise: 0.68 },
];
