import { projectOnLine } from "../../playtest/trail-script.js";
import { isTreeKind } from "./trees.js";

// Finish of the matched Highland Avenue bridge replay.
export const MONTAG_START = {
  position: [143.68093616842503, 27.957734679703922, 387.5518280892223],
  yaw: -2.3805088820783435,
};
export const MONTAG_METERS = 75;
export const MARIPOSA_POOL_STRUCTURE = "w270469210";

export function montagTreeFilter(trail, start) {
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s > start + 5 && s < start + MONTAG_METERS + 2 && d < 14;
  };
}
