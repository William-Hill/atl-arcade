import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the matched Mariposa Lofts replay.
export const INMAN_WAY_START = {
  position: [86.03252289323399, 28.32295432363389, 435.62705901192135],
  yaw: -2.4705088820783336,
};
export const INMAN_WAY_METERS = 75;
export const INMAN_WAY_TOWNHOMES = "w211062132";

export function inmanWayTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 3 && s < start + INMAN_WAY_METERS + 2 && d < 15;
  };
}
