import { expect, test } from "vitest";
import { spots } from "../../e2e/landmark-rides.js";
import { createLandmarks, stepLandmarks } from "../sim/landmarks.js";
import { createEastside } from "../ui/eastside.js";
import { SAVE } from "./eastside.js";

const ford = "ford-factory-lofts";
const telephone = "telephone-factory-lofts";

function load(data, touch = true) {
  const storage = {
    getItem: key => key === SAVE ? JSON.stringify(data) : null,
    setItem(key, value) {
      expect(key).toBe(SAVE);
      data = JSON.parse(value);
    },
  };
  return { mission: createEastside(spots(), storage, touch), saved: () => data };
}

test.each([
  ["ponce-city-market", -911],
  ["ponce-de-leon-bridge", -951],
])("Ford at 5430 and %s at 5575 keep both finds, one stamp and the Ford clue", (ponce, z) => {
  const { mission, saved } = load({ visits: [], answers: {} });
  let state = createLandmarks(spots());
  const finds = [];
  // Replay the discovery interval using positions inside the real find zones.
  for (let tick = 5430; tick <= 5640; tick++) {
    const position = [-111, 12.81, tick < 5575 ? -926 : z];
    state = stepLandmarks(state, { position }, 1 / 60);
    mission.step(position);
    for (const id of state.events.found) finds.push([tick, id]);
    if (tick === 5575) {
      expect(state.banner.current.id).toBe(ford);
      expect(state.banner.queue.map(b => b.id)).toEqual([ponce]);
    }
    expect(mission.guide(position, 0, true)).toContain("Ford · Map clue 1/3");
  }
  expect(finds).toEqual([[5430, ford], [5575, ponce]]);
  expect(state.banner.current.id).toBe(ponce);
  expect(state.run).toEqual({ found: [ford, ponce], claimed: [], claimSum: 0 });
  expect(saved()).toEqual({ visits: [ford], answers: {} });
});

test("focus matches the map on reload, including an older hint and a pending third stamp", () => {
  const at = [-111, 12.81, -926];
  expect(load(null).mission.active).toBe(false);
  for (const visits of [[ford, telephone], [ford, telephone, "krog-street-market"]]) {
    const data = { visits, answers: { [ford]: "hint", [telephone]: "solved", ...(visits.length === 3 ? { "krog-street-market": "skipped" } : {}) } };
    const { mission, saved } = load(data, false);
    expect(mission.active).toBe(true);
    mission.step(at);
    expect(mission.guide(at, 0)).not.toContain("M for clue");
    expect(mission.guide(at, 0, true)).toContain("Ford · M for clue");
    expect(saved()).toEqual(data);
  }
});
