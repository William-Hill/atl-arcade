// The layout of the touch buttons in src/shell.css (#65, #699). The label
// fit needs the font of a browser: e2e/touch.spec.js measures it. This test
// reads the 5 circles from the sheet and checks the rules that need no font.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(new URL("../shell.css", import.meta.url), "utf8");

// One circle: the center from the right and bottom edges of the pad, in px.
function circle(action) {
  const rule = new RegExp(`\\.touch-${action} \\{([^}]*)\\}`).exec(CSS);
  if (!rule) throw new Error(`no rule for .touch-${action}`);
  const px = (name) => Number(new RegExp(`(?:^|[;\\s])${name}:\\s*(-?[0-9.]+)(?:px)?\\s*;`).exec(rule[1])[1]);
  const size = px("width");
  expect(px("height"), `${action} is a circle`).toBe(size);
  return { action, right: px("right"), bottom: px("bottom"), size, x: px("right") + size / 2, y: px("bottom") + size / 2, r: size / 2 };
}

const ACTIONS = ["jump", "grind", "style1", "style2", "switch"];
const circles = ACTIONS.map(circle);
const byAction = Object.fromEntries(circles.map((c) => [c.action, c]));

describe("the touch button layout", () => {
  it("has 5 targets of 44 px or more inside the 200 px pad", () => {
    for (const c of circles) {
      expect(c.size, c.action).toBeGreaterThanOrEqual(44);
      expect(c.right, c.action).toBeGreaterThanOrEqual(0);
      expect(c.bottom, c.action).toBeGreaterThanOrEqual(0);
      expect(c.right + c.size, c.action).toBeLessThanOrEqual(200);
      expect(c.bottom + c.size, c.action).toBeLessThanOrEqual(200);
    }
  });

  it("has no 2 circles that touch", () => {
    for (const [i, a] of circles.entries()) {
      for (const b of circles.slice(i + 1)) {
        const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
        expect(gap, `${a.action} and ${b.action}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("keeps the top row at 162 px or less above the pad bottom, under the landscape minimap", () => {
    for (const c of circles) expect(c.bottom + c.size, c.action).toBeLessThanOrEqual(162);
  });

  it("ends SWITCH 190 px from the pad right edge, clear of the stick base on a 360 px screen", () => {
    const s = byAction.switch;
    expect(s.right + s.size).toBeLessThanOrEqual(190);
    // The stick base ends 152 px from the left edge (88 + 64). The pad is
    // 16 px from the right edge.
    expect(360 - 16 - (s.right + s.size)).toBeGreaterThanOrEqual(152);
  });

  it("gives SWITCH a circle of 60 px for its 11 px label (#699)", () => {
    expect(byAction.switch.size).toBe(60);
  });

  it("keeps SWITCH clear of the up arrow of GRIND while a finger is down", () => {
    // The arrow chip: 22 px, with its center 40 px above the GRIND center.
    const g = byAction.grind;
    const s = byAction.switch;
    expect(Math.hypot(s.x - g.x, s.y - (g.y + 40)) - s.r - 11).toBeGreaterThanOrEqual(1);
  });
});
