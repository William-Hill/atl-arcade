import { describe, expect, it } from "vitest";
import { park } from "../../e2e/skatepark-ride.js";
import { simTricks } from "../input/trick-constants.js";
import { LEVELS } from "./levels.js";

// #711: the browser tests replay rides that a planner makes in Node. The
// planner builds the level from the files, and the page loads it through
// LEVELS. When the two differ, a ride can start below the ground and the
// browser test ends only at its timeout.
describe("the level of the ride planner", () => {
  it("is the level that the page loads, with the trick rules of the page", { timeout: 60000 }, async () => {
    const page = await LEVELS["beltline-eastside"]();
    const { level, skaterEnv } = park();
    expect(Object.keys(level).sort()).toEqual(Object.keys(page).sort());
    // Compare key by key: a full diff of the level is too large to read.
    const different = Object.keys(page).filter((key) => JSON.stringify(level[key]) !== JSON.stringify(page[key]));
    expect(different).toEqual([]);
    expect(skaterEnv.tricks).toEqual(simTricks({}));
  });
});
