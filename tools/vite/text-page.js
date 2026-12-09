// Vite plugin (#259): the accessible text page, facts.html.
//
// The page is static HTML: all the fact cards and the landmark story cards
// of each level, with their sources. This plugin reads the level files (the
// same files that the game loads) and replaces the marker in facts.html
// with the HTML of src/ui/text-page.js, on the dev server and in the build.
// The page has no script, so it works with no WebGL and no JavaScript.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { levelTextModel, textPageHtml } from "../../src/ui/text-page.js";

export const TEXT_PAGE_FILE = "facts.html";
export const TEXT_PAGE_MARKER = "<!-- text-page -->";
// The levels with fact cards or landmark spots, in page order.
export const TEXT_PAGE_LEVELS = ["beltline-eastside"];

const json = (path, fallback) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    if (fallback !== undefined && err.code === "ENOENT") return fallback;
    throw err;
  }
};

// The models of the page, from the files under `root`.
export function readTextLevels(root, names = TEXT_PAGE_LEVELS) {
  return names.map((name) => {
    const dir = resolve(root, "levels", name);
    return levelTextModel({
      name,
      title: json(resolve(dir, "level.json")).title,
      specs: json(resolve(dir, "facts.json"), { cards: [] }).cards,
      fixture: json(resolve(root, "src/facts/fixtures", `${name}.json`), {}),
      spots: json(resolve(dir, "landmarks.json"), { spots: [] }).spots,
    });
  });
}

export function textPage({ root = process.cwd() } = {}) {
  return {
    name: "text-page",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (!ctx.filename.endsWith(`/${TEXT_PAGE_FILE}`) && !ctx.path.endsWith(`/${TEXT_PAGE_FILE}`)) return html;
        if (!html.includes(TEXT_PAGE_MARKER)) throw new Error(`text-page: ${TEXT_PAGE_FILE} has no ${TEXT_PAGE_MARKER} marker`);
        return html.replace(TEXT_PAGE_MARKER, textPageHtml(readTextLevels(root), { home: "./" }));
      },
    },
  };
}
