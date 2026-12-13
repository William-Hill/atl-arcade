// The canvas and icon colors read the style tokens (#302): the full map,
// the minimap, the landmark spot icons and the landmark banner have no
// color of their own in script.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANVAS_TOKENS, canvasTokens, readTokens, sameTokens, sheetTokens } from "./canvas-tokens.js";
import { ICON_STYLES } from "./landmark-icons.js";
import { claimedFill, contrast } from "./landmark-banner.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const SHEET = sheetTokens(read("./tokens.css"));

// The 4 places of the brief, as files: the minimap, the full map, the
// landmark icons (the pure looks and their canvas drawing) and the banner.
const PLACES = ["minimap.js", "fullmap.js", "landmark-icons.js", "spot-icon.js", "landmark-banner.js"];

/** The code of a module with its comments out. */
function code(file) {
  return read(`./${file}`)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

describe("the canvas tokens", () => {
  it("names a token of tokens.css for each value, and each one has a value", () => {
    for (const [key, name] of Object.entries(CANVAS_TOKENS)) {
      expect(SHEET.has(name), `${key}: ${name}`).toBe(true);
      expect(SHEET.get(name), `${key}: ${name}`).not.toBe("");
    }
  });

  it("puts the value of each var() in", () => {
    const s = sheetTokens(":root { --a: #123456; --b: var(--a); --c: 1px solid var(--b); }");
    expect(s.get("--b")).toBe("#123456");
    expect(s.get("--c")).toBe("1px solid #123456");
    expect(SHEET.get("--ui-map-trail")).toBe(SHEET.get("--ui-pink"));
    expect(SHEET.get("--ui-claim-accent")).toBe(SHEET.get("--card-gold"));
  });

  it("reads each value from the custom property of its token", () => {
    const asked = [];
    const t = readTokens((name) => {
      asked.push(name);
      return `  value of ${name} `;
    });
    expect(asked.sort()).toEqual(Object.values(CANVAS_TOKENS).sort());
    expect(t.ground).toBe("value of --ui-map-bg");
    expect(t.unknown).toBe("value of --ui-icon-unknown");
    expect(readTokens(() => undefined).ink).toBe("");
  });

  it("gives the values of tokens.css where there is no page", () => {
    const t = canvasTokens();
    for (const [key, name] of Object.entries(CANVAS_TOKENS)) expect(t[key]).toBe(SHEET.get(name));
    expect(sameTokens(t, { ...t })).toBe(true);
    expect(sameTokens(t, { ...t, ink: "red" })).toBe(false);
  });

  it("leaves no color and no font family in the code of the 4 places", () => {
    const found = [];
    for (const file of PLACES) {
      code(file).split("\n").forEach((line, i) => {
        if (/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(line)) found.push(`${file}:${i + 1}: a color: ${line.trim()}`);
        if (/system-ui|sans-serif|monospace/.test(line)) found.push(`${file}:${i + 1}: a font family: ${line.trim()}`);
      });
    }
    expect(found).toEqual([]);
  });

  it("makes the drawing modules read the tokens", () => {
    expect(code("minimap.js")).toMatch(/canvasTokens\(\)/);
    expect(code("minimap.js")).toMatch(/onCanvasTokens\(/);
    expect(code("fullmap.js")).toMatch(/onCanvasTokens\(/);
    expect(code("spot-icon.js")).toMatch(/canvasTokens\(\)/);
    expect(code("landmark-banner.js")).toMatch(/canvasTokens\(\)\.accent/);
    expect(code("landmark-banner.js")).toMatch(/canvasTokens\(\)\.ink/);
  });

  it("gives each icon look colors that are token keys", () => {
    for (const style of Object.values(ICON_STYLES)) {
      for (const k of ["fill", "stroke", "markColor"]) expect(Object.keys(CANVAS_TOKENS)).toContain(style[k]);
    }
  });

  it("keeps each icon mark readable on its fill (3:1, WCAG 1.4.11)", () => {
    const t = canvasTokens();
    for (const [look, style] of Object.entries(ICON_STYLES)) {
      expect(contrast(t[style.markColor], t[style.fill]), look).toBeGreaterThanOrEqual(3);
    }
  });

  it("makes the default Claimed fill from the accent token, with the ink token at 4.5:1", () => {
    const t = canvasTokens();
    expect(contrast(claimedFill(t.accent), t.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(claimedFill("#2e3f66", t.ink), t.ink)).toBeGreaterThanOrEqual(4.5);
    // An rgb() value of a token works too.
    expect(claimedFill("rgb(201, 150, 46)", t.ink)).toBe(claimedFill("#c9962e", t.ink));
  });
});
