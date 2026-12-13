import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the matched Ladybird Grove approach replay.
export const DOBBS_START = {
  position: [-72.69823286135104, 31.277064255155274, 593.6763619469356],
  yaw: -2.176908882078366,
};
export const DOBBS_METERS = 75;
export const RATHBUN_BUILDING = "w211061299";
export const COTTON_DOCKS_BUILDINGS = ["w211061636", "w211061642", "w211061640", "w211061641"];

export function dobbsTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 2 && s < start + DOBBS_METERS + 3 && d < 17;
  };
}
