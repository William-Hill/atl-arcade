import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the matched John Wesley Dobbs replay.
export const MCGRUDER_START = {
  position: [-108.52057045671641, 32.01110568798594, 659.4693543726099],
  yaw: -2.003708882078385,
};
export const MCGRUDER_METERS = 75;
export const BICYCLE_BARN = "w211061643";
export const OASIS_BUILDING = "w211061298";
export const SOUTH_COTTON_DOCK = "w211061639";
export const MCGRUDER_BUILDINGS = [BICYCLE_BARN, OASIS_BUILDING, SOUTH_COTTON_DOCK];

export function mcgruderTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 2 && s < start + MCGRUDER_METERS + 5 && d < 18;
  };
}
