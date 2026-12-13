import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the matched Inman Village Curve replay.
export const INMAN_SOUTH_START = {
  position: [-26.389355429500934, 30.236696690385344, 534.6439348379381],
  yaw: -2.2989088820783525,
};
export const INMAN_SOUTH_METERS = 75;
export const LADYBIRD_BUILDING = "w211061638";

export function inmanSouthTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 2.5 && s < start + INMAN_SOUTH_METERS + 5 && d < 20;
  };
}
