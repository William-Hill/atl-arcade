// The style tokens (#302): each screen takes its colors, type, radii and
// focus ring from src/ui/tokens.css. This test reads the style sheets and
// the style strings of src/ui/ and fails on a raw value.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const TOKENS = read("./tokens.css");
const uiFiles = readdirSync(new URL(".", import.meta.url));

/** The style text of each source: a sheet as it is, a module by its STYLE string. */
function sources() {
  const out = [{ name: "src/shell.css", css: read("../shell.css") }];
  for (const file of uiFiles) {
    if (file === "tokens.css" || file.includes(".test.")) continue;
    if (file.endsWith(".css")) out.push({ name: `src/ui/${file}`, css: read(`./${file}`) });
    else if (file.endsWith(".js")) {
      const m = /const STYLE = `([\s\S]*?)`;/.exec(read(`./${file}`));
      if (m) out.push({ name: `src/ui/${file}`, css: m[1] });
    }
  }
  return out.map((s) => ({ ...s, css: s.css.replace(/\/\*[\s\S]*?\*\//g, "") }));
}

const RAW = [
  ["a color", /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/],
  ["a font size in px", /font-size:\s*[0-9.]+px/],
  ["a font weight number", /font-weight:\s*\d/],
  ["a font shorthand with a raw size", /font:\s*(?:italic\s+)?(?:\d{3}\s+)?[0-9.]+px/],
  ["a font family", /system-ui|sans-serif|monospace/],
  ["a radius", /border-radius:\s*[0-9]/],
  ["a focus ring", /:focus[^{]*\{[^}]*outline:\s*[0-9.]+px solid/],
];

describe("style tokens", () => {
  it("finds the sheets and the style strings", () => {
    const names = sources().map((s) => s.name);
    expect(names).toContain("src/shell.css");
    expect(names).toContain("src/ui/story-card.css");
    expect(names).toContain("src/ui/settings-menu.js");
    expect(names.length).toBeGreaterThanOrEqual(12);
  });

  it("has no raw color, type size, weight, family, radius or focus ring outside tokens.css", () => {
    const found = [];
    for (const { name, css } of sources()) {
      css.split("\n").forEach((line, i) => {
        for (const [what, re] of RAW) if (re.test(line)) found.push(`${name}:${i + 1}: ${what}: ${line.trim().slice(0, 120)}`);
      });
    }
    expect(found).toEqual([]);
  });

  it("defines each --ui- and --card- name that a screen uses", () => {
    const defined = new Set([...TOKENS.matchAll(/(--(?:ui|card|atl|hud)-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
    const missing = new Set();
    for (const { name, css } of [...sources(), { name: "tokens.css", css: TOKENS }]) {
      for (const m of css.matchAll(/var\((--(?:ui|card|atl|hud)-[a-z0-9-]+)/g)) if (!defined.has(m[1])) missing.add(`${name}: ${m[1]}`);
    }
    expect([...missing]).toEqual([]);
  });

  it("is the first import of the 2 entry sheets", () => {
    expect(read("../shell.css")).toMatch(/@import "\.\/ui\/tokens\.css";/);
    expect(read("./text-page.css")).toMatch(/@import "\.\/tokens\.css";/);
  });
});
