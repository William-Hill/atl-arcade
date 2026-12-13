import { pointAt, projectOnLine } from "../../playtest/trail-script.js";
import { yawFromHeading } from "../../sim/skate/controller.js";
import { isTreeKind } from "./trees.js";

export const PONCE_TRIAL_METERS = 100;
export const RALPH_MCGILL_BRIDGE_ID = "w83291376";

export function ponceTrialRoute(level) {
  const strip = level.strips.find((item) => item.id === "w83291378");
  const start = projectOnLine(strip.points, -111, -894).s;
  return { strip, start, end: start + PONCE_TRIAL_METERS };
}

export function ponceTrialSpawn(level, env) {
  const { strip, start } = ponceTrialRoute(level);
  const [x, z] = pointAt(strip.points, start);
  const [aheadX, aheadZ] = pointAt(strip.points, start + 1);
  return { position: [x, env.sampleGround(x, z).height, z], yaw: yawFromHeading(aheadX - x, aheadZ - z) };
}

export function ponceTrialTreeFilter(level, { northLine = true } = {}) {
  const { strip, start, end } = ponceTrialRoute(level);
  const south = northLine ? level.strips.find(({ id }) => id === "w83294499") : null;
  return (prop) => {
    if (!isTreeKind(prop.kind)) return false;
    const { s, d } = projectOnLine(strip.points, prop.x, prop.z);
    if (s >= start - 8 && s <= end + 8 && d < 12) return true;
    if (!south) return false;
    const next = projectOnLine(south.points, prop.x, prop.z);
    return next.s >= 48 && next.s <= 123 && next.d < 9;
  };
}

export function ponceTrialAngierPropFilter(level) {
  const trail = level.strips.find(({ id }) => id === "w83294499");
  return (prop) => {
    if (!trail || !(prop.kind === "lamp" || isTreeKind(prop.kind))) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    if (prop.kind === "lamp") return s >= 122.9 && s <= 196 && d < 3;
    return s >= 123.2 && s <= 199 && d < 10;
  };
}

export function ponceTrialJunctionPropFilter(level) {
  const trail = level.strips.find(({ id }) => id === "w83294499");
  return (prop) => {
    if (!trail || !(prop.kind === "lamp" || isTreeKind(prop.kind))) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    if (prop.kind === "lamp") return s >= 201 && s < 273 && d < 3;
    return s > 199 && s < 273 && d < 11;
  };
}

export function ponceTrialCommonGroundPropFilter(level) {
  const trail = level.strips.find(({ id }) => id === "w83294499");
  return (prop) => {
    if (!trail || !(prop.kind === "lamp" || isTreeKind(prop.kind))) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s >= 273 && s < 349 && d < (prop.kind === "lamp" ? 3 : 10);
  };
}

export function ponceTrialTelephoneFactoryPropFilter(level) {
  const trail = level.strips.find(({ id }) => id === "w83294499");
  return (prop) => {
    if (!trail || !(prop.kind === "lamp" || isTreeKind(prop.kind))) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    return s >= 349 && s < 427 && d < (prop.kind === "lamp" ? 3 : 10);
  };
}

export function ponceTrialRalphMcGillPropFilter(level) {
  const trail = level.strips.find(({ id }) => id === "w83294499");
  const bridge = level.strips.find(({ id }) => id === RALPH_MCGILL_BRIDGE_ID);
  return (prop) => {
    if (!trail || !bridge || !(prop.kind === "lamp" || isTreeKind(prop.kind))) return false;
    const { s, d } = projectOnLine(trail.points, prop.x, prop.z);
    if (s >= 427 && s < 472 && d < (prop.kind === "lamp" ? 3 : 16)) return true;
    const span = projectOnLine(bridge.points, prop.x, prop.z);
    return span.s > 0 && span.d >= 2.7 && span.d < (prop.kind === "lamp" ? 7.55 : 12);
  };
}
