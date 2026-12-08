import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// The last tick of the matched Bernina Avenue replay.
export const HIGHLAND_STEEL_START = {
  position: [286.8759833134357, 25.9393785831014, 215.408902308434],
  yaw: -2.0545088820783795,
};
export const HIGHLAND_STEEL_METERS = 75;

export function highlandSteelTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 4 && s < start + HIGHLAND_STEEL_METERS + 4 && d < 20;
  };
}
