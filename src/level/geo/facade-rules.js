// The facade rule file of a level (issue #318): agents tune the facade style
// of the buildings in levels/<level>/facade-rules.json, not in the code of
// styles.js. Pure.
//
// The idea (not the code) comes from the Pocket City skill (MIT, April Zhu
// and Tolga Cohce): an ordered list of rules over the building type, the
// height, and the use, where each rule gives the facade and the roof.
//
// The file:
//   {
//     "rules": [
//       { "id": "tall-apartments",
//         "match": { "type": ["apartments", "residential"], "height": [20, null], "use": "none" },
//         "style": "glass-office", "roof": "flat" }
//     ],
//     "overrides": { "w182531217": { "style": "brick-loft", "note": "why" } }
//   }
//
// - An override by the level building id (the OSM id, "w..." or "r...")
//   comes first, then the first rule whose match fits. With no override and
//   no rule, the building keeps the style of chooseStyle() (the default).
// - match.type: an OSM `building=*` value or a list. A building with no type
//   (OSM `building=yes`) has the type "yes". "*" or no key: any type.
// - match.height: [min, max] in m, min <= height < max; null is open.
// - match.use: "shop", "amenity", "shop=bakery", "amenity=cafe", "none" (no
//   shop or amenity), or a list. No key: any use.
// - A result gives `style` (a styles.js STYLES id) and may give `roof`
//   ("gable" or "flat", the roofForm()) and `pitch` (the gable pitch in
//   degrees, PITCH_RANGE).
// - Unknown keys are an error, so a typo does not pass in silence. A
//   per-building cornice (#435) requires attributed photo evidence.

import { STYLE_INDEX } from "./styles.js";

export const ROOF_FORMS = ["gable", "flat"];
// The gable pitch range of a rule (degrees). The kit default is 32.
export const PITCH_RANGE = [15, 50];

const RESULT_KEYS = new Set(["style", "roof", "pitch", "note"]);
const OVERRIDE_KEYS = new Set([...RESULT_KEYS, "cornice", "photos"]);
const RULE_KEYS = new Set(["id", "match", ...RESULT_KEYS]);
const MATCH_KEYS = new Set(["type", "height", "use"]);
const FILE_KEYS = new Set(["about", "license", "rules", "overrides"]);

const list = (v) => (v === undefined ? null : Array.isArray(v) ? v : [v]);

function checkKeys(obj, keys, where) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error(`facade rules: ${where} is not an object`);
  for (const k of Object.keys(obj)) if (!keys.has(k)) throw new Error(`facade rules: ${where} has an unknown key "${k}"`);
}

function checkResult(r, where, styleIds) {
  if (typeof r.style !== "string" || !styleIds.has(r.style)) throw new Error(`facade rules: ${where} has no known style ("${r.style}")`);
  if (r.roof !== undefined && !ROOF_FORMS.includes(r.roof)) throw new Error(`facade rules: ${where} roof must be ${ROOF_FORMS.join(" or ")}`);
  if (r.pitch !== undefined && !(Number.isFinite(r.pitch) && r.pitch >= PITCH_RANGE[0] && r.pitch <= PITCH_RANGE[1])) throw new Error(`facade rules: ${where} pitch must be ${PITCH_RANGE[0]} to ${PITCH_RANGE[1]} degrees`);
  const out = { style: r.style };
  if (r.roof !== undefined) out.roof = r.roof;
  if (r.pitch !== undefined) out.pitch = r.pitch;
  return out;
}

// #435. A trim-only entry inherits the underlying style. Keep the photo
// credits with the source file rather than copying them into worker meshes.
function checkOverride(r, where, styleIds) {
  checkKeys(r, OVERRIDE_KEYS, where);
  if (r.cornice === undefined && r.photos === undefined) return checkResult(r, where, styleIds);
  if (!["light", "dark"].includes(r.cornice)) throw new Error(`facade rules: ${where} needs a light or dark cornice`);
  const valid = (p) => typeof p?.author === "string" && p.author.trim() &&
    typeof p.license === "string" && p.license.trim() &&
    typeof p.url === "string" && /^(https:\/\/commons\.wikimedia\.org\/wiki\/File:|photos\/)[^\s]+$/.test(p.url);
  if (!Array.isArray(r.photos) || !r.photos.length || !r.photos.every(valid)) {
    throw new Error(`facade rules: ${where} needs photo sources with author and license`);
  }
  const result = r.style !== undefined || r.roof !== undefined || r.pitch !== undefined ? checkResult(r, where, styleIds) : {};
  return { ...result, cornice: r.cornice };
}

function checkMatch(m, where) {
  if (m === undefined) return {};
  checkKeys(m, MATCH_KEYS, `${where} match`);
  const out = {};
  const types = list(m.type);
  if (types) {
    if (!types.length || !types.every((t) => typeof t === "string" && t)) throw new Error(`facade rules: ${where} match.type must be a string or a list of strings`);
    if (!types.includes("*")) out.type = new Set(types);
  }
  if (m.height !== undefined) {
    const h = m.height;
    const ok = Array.isArray(h) && h.length === 2 && h.every((v) => v === null || Number.isFinite(v)) && (h[0] === null || h[1] === null || h[0] < h[1]);
    if (!ok) throw new Error(`facade rules: ${where} match.height must be [min, max] with min < max (null is open)`);
    out.height = [h[0] ?? -Infinity, h[1] ?? Infinity];
  }
  const uses = list(m.use);
  if (uses) {
    if (!uses.length || !uses.every((u) => typeof u === "string" && /^(none|(shop|amenity)(=[^=]+)?)$/.test(u))) throw new Error(`facade rules: ${where} match.use must be "none", "shop", "amenity", "shop=<value>", or "amenity=<value>"`);
    out.use = new Set(uses);
  }
  return out;
}

// Pure: the checked rule file, { rules, overrides }, ready for
// facadeRuleFor(). Throws on an error in the file. A missing file (null) is
// the empty rule file. `styleIds` are the known style ids.
export function parseFacadeRules(file, styleIds = new Set(Object.keys(STYLE_INDEX))) {
  if (file === null || file === undefined) return { rules: [], overrides: new Map() };
  checkKeys(file, FILE_KEYS, "the file");
  if (file.rules !== undefined && !Array.isArray(file.rules)) throw new Error("facade rules: rules must be a list");
  const rules = (file.rules ?? []).map((r, i) => {
    const where = `rule ${i}${r?.id ? ` ("${r.id}")` : ""}`;
    checkKeys(r, RULE_KEYS, where);
    return { id: r.id ?? `rule-${i}`, match: checkMatch(r.match, where), result: checkResult(r, where, styleIds) };
  });
  const overrides = new Map();
  if (file.overrides !== undefined) {
    if (!file.overrides || typeof file.overrides !== "object" || Array.isArray(file.overrides)) throw new Error("facade rules: overrides is not an object");
    for (const [id, r] of Object.entries(file.overrides)) {
      overrides.set(id, checkOverride(r, `override "${id}"`, styleIds));
    }
  }
  return { rules, overrides };
}

// Pure: the use keys of a building: "none", or "shop" and "shop=<value>"
// (and the same for "amenity").
function useKeys(b) {
  const u = b.use;
  if (!u?.key) return ["none"];
  return [u.key, `${u.key}=${u.value}`];
}

// Pure: true when the building fits the match of a parsed rule.
export function ruleMatches(match, b) {
  if (match.type && !match.type.has(b.type ?? "yes")) return false;
  if (match.height) {
    const h = b.height;
    if (!Number.isFinite(h) || h < match.height[0] || h >= match.height[1]) return false;
  }
  if (match.use && !useKeys(b).some((k) => match.use.has(k))) return false;
  return true;
}

// Pure: the facade of one building from a parsed rule file: { style, roof?,
// pitch?, source, ref }, or null for the default (chooseStyle()). The
// override by id first, then the first rule that matches.
export function facadeRuleFor(b, parsed) {
  if (!parsed) return null;
  const o = parsed.overrides.get(b.id);
  if (o?.style) return { ...o, source: "override", ref: b.id };
  const rule = parsed.rules.find((r) => ruleMatches(r.match, b));
  if (rule) return { ...rule.result, ...o, source: "rule", ref: rule.id };
  return o ? { ...o, source: "override", ref: b.id } : null;
}

// Pure: the level with `facadeRule` on each building that a rule or an
// override picks, so every chooseStyle(b) call (with or without the level,
// in the mesh worker too) gives the same style. With an empty rule file the
// level comes back as it is. The input level does not change.
export function withFacadeRules(level, file) {
  const parsed = parseFacadeRules(file);
  if (!level?.buildings?.length || (!parsed.rules.length && !parsed.overrides.size)) return level;
  let changed = false;
  const buildings = level.buildings.map((b) => {
    const facadeRule = facadeRuleFor(b, parsed);
    if (!facadeRule) return b;
    changed = true;
    return { ...b, facadeRule };
  });
  return changed ? { ...level, buildings } : level;
}
