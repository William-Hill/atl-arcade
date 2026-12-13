// The colors and the font that scripts draw with (#302): the full map, the
// minimap, the landmark spot icons and the default accent of the landmark
// banner. They are the style tokens of src/ui/tokens.css. A script reads
// them from the CSS custom properties of the page at the first draw, and
// again when the theme changes (a change of the root class, style or
// data-theme attribute, or of the color scheme, contrast or forced colors
// of the device). No color is fixed in a script: src/ui/canvas-tokens.test.js
// checks that. Where the page has no value (a sheet that did not load, or
// no page at all, as in Vitest), the value is the one in tokens.css itself.

// The key of each value, and the custom property that gives it.
export const CANVAS_TOKENS = {
  ink: "--ui-ink",
  paper: "--ui-paper",
  white: "--ui-white",
  gold: "--ui-gold",
  trail: "--ui-map-trail",
  ground: "--ui-map-bg",
  park: "--ui-map-grass",
  tree: "--ui-map-park",
  sidewalk: "--ui-map-sidewalk",
  street: "--ui-map-street",
  path: "--ui-map-path",
  building: "--ui-map-building",
  sky: "--ui-map-sky",
  unknown: "--ui-icon-unknown",
  accent: "--ui-claim-accent",
  font: "--ui-font",
};

// Pure: the value of each token, from `read(name)` (getPropertyValue of a
// computed style, or a map of a sheet). A missing token gives "".
export function readTokens(read, tokens = CANVAS_TOKENS) {
  const out = {};
  for (const [key, name] of Object.entries(tokens)) out[key] = String(read(name) ?? "").trim();
  return out;
}

// Pure: the custom properties of a style sheet text, with each var() put
// in. For the tests, which have no page.
export function sheetTokens(css) {
  const raw = new Map();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of text.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) if (!raw.has(m[1])) raw.set(m[1], m[2].trim());
  const resolve = (value, depth = 0) => (depth > 8 ? value : value.replace(/var\((--[a-z0-9-]+)\)/g, (_, n) => resolve(raw.get(n) ?? "", depth + 1)));
  const out = new Map();
  for (const [name, value] of raw) out.set(name, resolve(value));
  return out;
}

// Pure: true when 2 token sets have the same values.
export function sameTokens(a, b) {
  if (!a || !b) return false;
  return Object.keys(CANVAS_TOKENS).every((k) => a[k] === b[k]);
}

const THEME_QUERIES = ["(prefers-color-scheme: dark)", "(prefers-contrast: more)", "(forced-colors: active)"];

// The text of tokens.css where a script can read files (Node: Vitest and
// the scripts), else "". The file name is in a variable, so that the build
// does not copy the sheet as an asset; a page never runs this read.
const SHEET_FILE = "tokens.css";
function sheetText() {
  const fs = globalThis.process?.getBuiltinModule?.("node:fs");
  if (!fs) return "";
  try {
    return fs.readFileSync(new URL(SHEET_FILE, import.meta.url), "utf8");
  } catch {
    return "";
  }
}
let sheet = null;
const sheetValue = (name) => (sheet ??= sheetTokens(sheetText())).get(name) ?? "";

let current = null;
let complete = false; // each value of `current` is there
let watching = false;
const listeners = new Set();

function computed() {
  const style = globalThis.getComputedStyle?.(document.documentElement);
  return readTokens((name) => style?.getPropertyValue(name)?.trim() || sheetValue(name));
}

// Reads the tokens again. When a value changed, each listener gets the new
// set. Returns true on a change.
export function refreshCanvasTokens() {
  if (typeof document === "undefined") return false;
  const next = computed();
  if (sameTokens(next, current)) return false;
  current = next;
  complete = Object.values(next).every(Boolean);
  for (const fn of listeners) fn(current);
  return true;
}

function watch() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  const refresh = () => refreshCanvasTokens();
  for (const q of THEME_QUERIES) window.matchMedia?.(q)?.addEventListener?.("change", refresh);
  if (typeof MutationObserver === "function") {
    new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
  }
}

// The token values now. The first call reads them and starts the watch. A
// set with a missing value is read again on the next call.
export function canvasTokens() {
  if (typeof document === "undefined") return (current ??= readTokens(sheetValue));
  if (!complete) {
    current = computed();
    complete = Object.values(current).every(Boolean);
    watch();
  }
  return current;
}

// Calls `fn(tokens)` after each theme change. Returns a function that stops it.
export function onCanvasTokens(fn) {
  canvasTokens();
  listeners.add(fn);
  return () => listeners.delete(fn);
}
