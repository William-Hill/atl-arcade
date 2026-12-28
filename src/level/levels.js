// The level list for the shell. `?level=<name>` picks one. The BeltLine
// Eastside is the default. The greybox is the debug level: open it with
// `?level=greybox`. A geodata level loads on demand, so the greybox page does
// not download it.

import { GREYBOX } from "./greybox.js";
import { withSkatepark } from "./skatepark.js";
import { withSkateObjects } from "./skate-objects.js";
import { withHistoricDistricts } from "./geo/historic-districts.js";
import { withStyleDistricts } from "./geo/styles.js";
import { withFacadeRules } from "./geo/facade-rules.js";

// `?facaderules=sample` loads the sample rule file of the level instead of
// its rule file (levels/<level>/facade-rules.sample.json, issue #318), for
// the screenshot check and for agents that try a rule.
// The hero variant adds only credited trim to the existing rule file.
function facadeRulesVariant() {
  return new URLSearchParams(globalThis.location?.search ?? "").get("facaderules");
}

export const LEVELS = {
  greybox: async () => GREYBOX,
  rink: async () => (await import("./rink.js")).RINK,
  "beltline-eastside": async () => {
    const variant = facadeRulesVariant();
    const [level, canopy, skatepark, features, skateObjects, districts, rules, { withInmanJunction }, { withInmanSouthPaving }, { withDobbsAccess }, { withMcGruderAccess }, { withEastsideZone1 }, { withZone7 }, { withEastsideZone2 }, { withEastsideZone3 }, { withEastsideZone4 }, { withEastsideZone5 }, { withEastsideZone6 }] = await Promise.all([
      import("../../levels/beltline-eastside/level.json"),
      import("../../levels/beltline-eastside/canopy.json"),
      import("../../levels/beltline-eastside/skatepark.json"),
      import("../../assets/skate-features/features.json"),
      import("../../levels/beltline-eastside/skate-objects.json"),
      import("../../levels/beltline-eastside/historic-districts.json"),
      variant === "sample" ? import("../../levels/beltline-eastside/facade-rules.sample.json") : import("../../levels/beltline-eastside/facade-rules.json"),
      import("./geo/inman-junction.js"),
      import("./geo/inman-south-paving.js"),
      import("./geo/dobbs-access.js"),
      import("./geo/mcgruder-access.js"),
      import("./geo/eastside-zone-1.js"),
      import("./geo/zone7.js"),
      import("./geo/eastside-zone-2.js"),
      import("./geo/zone3/park.js"),
      import("./geo/zone4/streets.js"),
      import("./geo/eastside-zone-5.js"),
      import("./geo/eastside-zone-6.js"),
    ]);
    // The skatepark (#222) grades the terrain under its pad, so it goes in
    // before anything reads the ground. The City historic districts (#407)
    // and the style districts tag the buildings, so chooseStyle() gives the
    // same style with and without the level. The facade rule file (#318)
    // goes last, so it matches the building types the zones set; it tags the
    // buildings it picks, and chooseStyle() reads that tag first.
    const withCityMetadata = withSkatepark(withStyleDistricts(withHistoricDistricts(withCanopy(level.default, canopy.default), districts.default)), skatepark.default, features.default);
    const southInman = withInmanSouthPaving(withInmanJunction(withCityMetadata));
    const access = withZone7(withEastsideZone1(withMcGruderAccess(withDobbsAccess(southInman))));
    const central = withEastsideZone4(withEastsideZone3(withEastsideZone2(access)));
    // The skate objects on mapped features (#14) stand on the finished
    // ground, so they go in after the zones; the facade rules tag only
    // buildings and go on top.
    let built = withSkateObjects(withEastsideZone6(withEastsideZone5(central)), skateObjects.default, features.default);
    if (new URLSearchParams(globalThis.location?.search ?? "").get("roofcolors") === "1") {
      const [{ withRoofColors }, table] = await Promise.all([
        import("./geo/roof-colors.js"),
        import("../../levels/beltline-eastside/roof-colors.json"),
      ]);
      built = withRoofColors(built, table.default);
    }
    if (variant === "hero") {
      const { default: hero } = await import("../../levels/beltline-eastside/facade-rules.hero.json");
      const overrides = { ...rules.default.overrides };
      for (const [id, entry] of Object.entries(hero.overrides)) overrides[id] = { ...overrides[id], ...entry };
      return withFacadeRules(built, { ...rules.default, overrides });
    }
    return withFacadeRules(built, rules.default);
  },
};

// Pure: the level with its canopy grid (scripts/city-canopy.py, issue #137).
// The grid is a file of its own, so the level build does not write it.
// Props use it for the canopy trees, and its credit goes on the level
// attribution.
export function withCanopy(level, canopy) {
  if (!canopy) return level;
  const credit = canopy.attribution;
  const attribution = credit && level.attribution && !level.attribution.includes(credit) ? `${level.attribution}. ${credit}` : level.attribution;
  return { ...level, canopy, attribution };
}

// The landmark spots of a level (levels/<level>/landmarks.json, #216), by
// level name. A level with no file has no spots.
export const LANDMARK_FILES = {
  "beltline-eastside": async () => (await import("../../levels/beltline-eastside/landmarks.json")).default,
};

// The landmark data of a loaded level, or null.
export async function loadLandmarks(name) {
  return Object.hasOwn(LANDMARK_FILES, name) ? LANDMARK_FILES[name]() : null;
}

export const DEFAULT_LEVEL = "beltline-eastside";

export const LEVEL_ALIASES = { beltline: "beltline-eastside" };

export function resolveLevelName(name) {
  const n = name || DEFAULT_LEVEL;
  const resolved = LEVEL_ALIASES[n] ?? n;
  // Own keys only: "constructor" or "toString" is not a level.
  if (!Object.hasOwn(LEVELS, resolved)) throw new Error(`unknown level "${n}". Known: ${Object.keys(LEVELS).join(", ")}`);
  return resolved;
}

export function loadLevel(name) {
  return LEVELS[resolveLevelName(name)]();
}
