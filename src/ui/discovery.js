// Presentation only. Trail cards live for one run. Landmark finds and
// claims live in the save. Both lists contain an id named "freedom-park".
import { citySourceUrl } from "../facts/client.js";
import { safeSourceUrl } from "./landmark-icons.js";

export function trailCards(cards, collected) {
  return cards.map((card, index) => ({
    id: card.id,
    number: index + 1,
    title: card.title,
    position: card.position,
    collected: collected.includes(card.id),
    text: card.text,
    source: {
      name: card.publisher ? `${card.title}, ${card.publisher}` : card.title,
      url: citySourceUrl(card.sourceUrl),
    },
  }));
}

// Straight-line guidance in level metres, independent of the map layer.
export function trailTarget(cards, [x, , z], id = null) {
  let best = null;
  for (const card of cards) {
    if (card.collected || (id !== null && card.id !== id)) continue;
    const dx = card.position[0] - x;
    const dz = card.position[2] - z;
    const distance = Math.hypot(dx, dz);
    if (best && best.distance <= distance) continue;
    const direction = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"][(8 + Math.round(Math.atan2(dz, dx) * 4 / Math.PI)) % 8];
    best = { card, distance, label: `Card ${card.number} · ${card.title} · ${Math.round(distance)} m ${direction}` };
  }
  return best;
}

// A find shows the same short line as its banner, without exposing locked
// story text. These Eastside summaries draw on a second source as well.
const EXTRA_SOURCE = { "historic-fourth-ward-park": 1, "historic-fourth-ward-skatepark": 1, "jimmy-carter-library": 4 };

export function findSources(id, facts) {
  const sources = [facts[0]?.source];
  if (Object.hasOwn(EXTRA_SOURCE, id)) sources.push(facts[EXTRA_SOURCE[id]]?.source);
  return sources.filter(s => s?.name).map(s => ({ name: s.name, url: safeSourceUrl(s.url) }));
}

// Claims already have their own row of story cards and point credit.
export function runFinds(cards, view, cardOf) {
  const finds = cards.filter(c => c.collected).map(c => ({ ...c, sources: [c.source] }));
  for (const id of view?.run.found ?? []) {
    const spot = view.spots.find(s => s.id === id);
    if (spot?.state !== "found") continue;
    finds.push({ id, title: spot.name, text: spot.short, sources: findSources(id, cardOf(id)) });
  }
  return finds;
}
