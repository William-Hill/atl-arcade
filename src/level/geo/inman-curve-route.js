import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the matched Inman Way replay.
export const INMAN_CURVE_START = {
  position: [27.549195177598705, 29.109539780754556, 482.6319418869415],
  yaw: -2.4429088820783367,
};
export const INMAN_CURVE_METERS = 75;
export const INMAN_CURVE_TOWNHOMES = "w334597487";

export function inmanCurvePropFilter(trail, start) {
  return (prop) => {
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    if (s <= start + 3 || s >= start + INMAN_CURVE_METERS + 2 || d >= 16) return false;
    return isTreeKind(prop.kind) || (d < 4 && (prop.kind === "bench" || prop.kind === "bin"));
  };
}
