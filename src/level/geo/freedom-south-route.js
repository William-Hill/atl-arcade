import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the matched Freedom Parkway replay in reports/freedom-spawn.
export const FREEDOM_SOUTH_START = {
  position: [333.7138806828813, 24.75212330593024, 73.46591919532193],
  yaw: -1.77,
};

export const FREEDOM_SOUTH_TRAIL = "w83291377";
export const FREEDOM_SOUTH_METERS = 75;

export function freedomSouthTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s >= start - 3.2 && s <= start + FREEDOM_SOUTH_METERS + 3.5 && d < 13;
  };
}
