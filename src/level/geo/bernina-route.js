import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the Freedom Parkway south comparison, including its final steering input.
export const BERNINA_START = {
  position: [314.8828048131816, 25.130782389097686, 146.02009000850802],
  yaw: -1.874508882078391,
};
export const BERNINA_METERS = 75;

export function berninaTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 3.5 && s < start + BERNINA_METERS + 4 && d < 18;
  };
}
