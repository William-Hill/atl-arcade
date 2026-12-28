import { expect, test } from "vitest";
import { createEastside } from "../ui/eastside.js";
import { spots } from "../../e2e/landmark-rides.js";
import { answer, eastsideRoute, missionGuide, restoreMission, visit } from "./eastside.js";

const route = eastsideRoute(spots());
const [ford, phone, krog] = route;
const at = s => [s.at[0], 0, s.at[1]];
const fresh = () => restoreMission(route, { visits: [] });

test("a mission starts explicitly, reuses the real find zones and stamps once in any order", () => {
  expect(visit(route, null, at(ford))).toBeNull();
  let state = fresh();
  expect(visit(route, state, [0, 0, 0])).toBe(state);
  // The Telephone building's icon is outside the trail-side discovery point.
  expect(visit(route, state, [phone.spot.at[0], 0, phone.spot.at[1]])).toBe(state);
  for (const stop of [krog, ford, phone]) {
    state = visit(route, state, at(stop));
    expect(visit(route, state, at(stop))).toBe(state);
    expect(stop.source.url).toMatch(/^https:/);
  }
  expect(state.visits).toEqual([krog.id, ford.id, phone.id]);
  expect(state.answers).toEqual({});
  expect(missionGuide(route, state, at(phone), 0, true)).toContain("Eastside Explorer");
});

test("a miss offers a hint, a second miss explains, skipping and answering never change visits", () => {
  const state = visit(route, fresh(), at(ford));
  expect(answer(state, phone, 1)).toBe(state);
  const hinted = answer(state, ford, 1);
  expect(hinted.answers[ford.id]).toBe("hint");
  for (const [choice, result] of [[0, "solved"], [1, "explained"], [null, "skipped"]]) {
    const next = answer(hinted, ford, choice);
    expect(next.visits).toEqual([ford.id]);
    expect(next.answers[ford.id]).toBe(result);
    expect(answer(next, ford, 0)).toBe(next);
    expect(restoreMission(route, next)).toEqual(next);
  }
});

test("only valid visits and answer states survive a reload", () => {
  expect(restoreMission(route, { visits: false })).toBeNull();
  const data = { visits: ["other", krog.id, krog.id], answers: { [ford.id]: "solved", [krog.id]: "unsafe" } };
  expect(restoreMission(route, data)).toEqual({ visits: [krog.id], answers: {} });
  expect(missionGuide(route, fresh(), at(krog), 0, false)).toContain("Ford");
  expect(missionGuide(route, visit(route, fresh(), at(ford)), at(ford), 0, true)).toContain("Telephone");
});

test("the Telephone question asks about plans and keeps the saved answer order", () => {
  expect(phone.question).toContain("plan to");
  expect(phone.choices[phone.answer]).toBe("Train workers");
  expect(phone.fact).toContain("plan to train");
  const state = visit(route, fresh(), at(phone));
  expect(answer(state, phone, 0).answers[phone.id]).toBe("hint");
  expect(answer(state, phone, 1).answers[phone.id]).toBe("solved");
});

test("Krog cites the market and the Telephone lofts even when visited first", () => {
  expect(krog.alsoCite).toBe(phone.id);
  expect(krog.source.url).toBe("https://beltline.org/things-to-do/shopping-dining/");
  expect(phone.source.url).toBe(phone.spot.card.find(f => f.text.includes("loft apartments")).source.url);
  for (const url of ["javascript:alert(1)", "https://npgallery.nps.gov.example.org/GetAsset/x", "https://user@npgallery.nps.gov/GetAsset/x"]) {
    const invalid = spots().map(s => s.id === phone.id ? { ...s, card: [{ source: { name: "Invalid", url } }] } : s);
    expect(eastsideRoute(invalid)).toBeNull();
  }
});

test("incomplete mission data leaves ordinary Tour available", () => {
  expect(eastsideRoute(null)).toBeNull();
  expect(createEastside([], null, false)).toBeNull();
  for (const { id } of route) {
    expect(eastsideRoute(spots().filter(s => s.id !== id))).toBeNull();
    for (const patch of [{ find: null }, { find: {} }, { card: [] }, { card: [{}] },
      { card: [{ source: { name: "Invalid", url: "http://example.org/" } }] }]) {
      expect(eastsideRoute(spots().map(s => s.id === id ? { ...s, ...patch } : s))).toBeNull();
    }
  }
});

test("any third stop awards Explorer without claims or answers", () => {
  for (const first of route) for (const second of route) {
    if (first === second) continue;
    const third = route.find(s => s !== first && s !== second);
    let state = fresh();
    for (const stop of [first, second, third]) {
      state = visit(route, state, at(stop));
      expect(visit(route, state, at(stop))).toBe(state);
      state = restoreMission(route, state);
      expect(missionGuide(route, state, at(stop), 0, false).includes("Eastside Explorer")).toBe(stop === third);
    }
    expect(state.visits).toEqual([first.id, second.id, third.id]);
  }
});
