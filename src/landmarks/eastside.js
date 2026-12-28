// #771–773. Stamps are visits on this itinerary, independent of lifetime claims.
import { safeSourceUrl } from "../ui/landmark-icons.js";
import { findDistance } from "../sim/landmarks.js";
import { directionText, distanceText } from "./guide.js";

export const SAVE = "atl.mission.made-eastside.v1";
const stops = [
  {
    id: "ford-factory-lofts", label: "Ford", approach: [-110, -952],
    clue: "A railbed ran right into the second floor of this Model T factory.",
    question: "Why did the upstairs floor need reinforcing?",
    choices: ["Loaded rail cars rolled in to unload", "The showroom needed more light"],
    answer: 0, hint: "Think about the weight of a train carrying parts.",
    fact: "The floor carried the tracks and the rail cars, so workers could unload parts inside.",
  },
  {
    id: "telephone-factory-lofts", label: "Telephone",
    clue: "Western Electric stored and repaired equipment here. The plans also show classrooms.",
    question: "What else happened inside the factory?",
    choices: ["People came to buy school desks", "Employees trained on site"],
    answer: 1, hint: "Think about how a new worker might learn to repair a phone.",
    fact: "Employees learned skills where they worked. The former manufacturing and office floors now house lofts.",
  },
  {
    id: "krog-street-market", label: "Krog", approach: [-100, 890],
    clue: "People eat together on the Atlanta Stove Works site. The Telephone Factory now has lofts.",
    question: "What do the two places have in common?",
    choices: ["Both became apartments", "Both found new uses after manufacturing"],
    answer: 1, hint: "A dining hall and apartments serve different needs. Think about what came before.",
    fact: "The Stove Works site became a gathering place. The Telephone Factory became homes.",
  },
];

export function eastsideRoute(spots) {
  // A partial itinerary cannot award the third stamp. Leave ordinary Tour
  // available and keep the saved mission intact until the data returns.
  if (!Array.isArray(spots)) return null;
  const route = [];
  for (const s of stops) {
    const spot = spots.find((p) => p?.id === s.id);
    const find = spot?.find;
    const source = Array.isArray(spot?.card) && spot.card.at(-1)?.source;
    if (!find || !source?.name || !safeSourceUrl(source.url)) return null;
    if (find.edge != null) {
      if (!find.box || !Array.isArray(find.shapes) || !find.shapes.length) return null;
    } else if (!Number.isFinite(find.r) || !Number.isFinite(find.at?.[0]) || !Number.isFinite(find.at?.[1])) return null;
    const at = s.approach ?? find.at;
    if (!at) return null;
    route.push({ ...s, spot, at, source });
  }
  return route;
}

export function restoreMission(route, data) {
  if (!Array.isArray(data?.visits)) return null;
  const visits = [...new Set(data.visits.filter(id => route.some(s => s.id === id)))];
  const answers = {};
  for (const id of visits) {
    const status = data.answers?.[id];
    if (["hint", "solved", "skipped", "explained"].includes(status)) answers[id] = status;
  }
  return { visits, answers };
}

export function visit(route, state, [x, , z]) {
  if (!state || state.visits.length === route.length) return state;
  for (const s of route) {
    if (!state.visits.includes(s.id) && findDistance(s.spot, x, z) !== null) {
      return { ...state, visits: [...state.visits, s.id] };
    }
  }
  return state;
}

export function answer(state, stop, choice) {
  if (!state?.visits.includes(stop.id)) return state;
  const prev = state.answers[stop.id];
  if (prev && prev !== "hint") return state;
  const status = choice === null ? "skipped" : choice === stop.answer ? "solved" : prev ? "explained" : "hint";
  return { ...state, answers: { ...state.answers, [stop.id]: status } };
}

export function missionGuide(route, state, [x, , z], yaw, touch) {
  const map = touch ? "Open map" : "M · Map";
  if (!state) return "Made on the Eastside\n" + map + " to start";
  const next = route.find(s => !state.visits.includes(s.id));
  if (!next) return "Eastside Explorer · 3/3\n" + map + " for your stamp";
  const dx = next.at[0] - x, dz = next.at[1] - z;
  const last = state.visits.at(-1);
  const pending = last && (!state.answers[last] || state.answers[last] === "hint");
  const task = pending ? route.find(s => s.id === last).label + (touch ? " · Map clue" : " · M for clue") : "Eastside";
  return task + " " + state.visits.length + "/3\n" + next.label + " · " +
    distanceText(Math.hypot(dx, dz)) + " " + directionText(yaw, dx, dz);
}
