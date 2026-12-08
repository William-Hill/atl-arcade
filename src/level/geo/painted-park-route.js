import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the paired North Highland Steel replay.
export const PAINTED_PARK_START = {
  position: [246.17731186784172, 26.610609432197077, 278.40867253823535],
  yaw: -2.202908882078363,
};
export const PAINTED_PARK_METERS = 75;

export function paintedParkTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 4 && s < start + PAINTED_PARK_METERS + 4 && d < 23;
  };
}
