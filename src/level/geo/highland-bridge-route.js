import { bridgeLayout, slicePolyline } from "./bridges.js";
import { isTreeKind } from "./trees.js";
import { projectOnLine } from "../../playtest/trail-script.js";

// Finish of the Painted Park skate-camera replay.
export const HIGHLAND_BRIDGE_START = {
  position: [197.9103491936259, 27.601545809191038, 335.6416598228274],
  yaw: -2.3645088820783453,
};
export const HIGHLAND_BRIDGE_METERS = 75;
export const HIGHLAND_BRIDGE_IDS = ["w44062174", "w638316217", "w638312736"];

export function bridgePropClearance(level, ids) {
  const spans = ids.map((id) => {
    const strip = level.strips.find((way) => way.id === id);
    const { points, span } = bridgeLayout(level, strip);
    return { points: slicePolyline(points, ...span), halfWidth: strip.width / 2 };
  });
  return ({ kind, x, z }) => {
    const overhang = isTreeKind(kind) ? 2.8 : kind === "lamp" ? 0.6 : 0;
    if (!overhang) return false;
    return spans.some(({ points, halfWidth }) => projectOnLine(points, x, z).d < halfWidth + overhang);
  };
}

export function highlandBridgePropFilter(level) {
  return bridgePropClearance(level, HIGHLAND_BRIDGE_IDS);
}
