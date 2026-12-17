import { describe, expect, it } from "vitest";
import { fixtureFacts } from "../facts/client.js";
import fixture from "../facts/fixtures/beltline-eastside.json";
import specs from "../../levels/beltline-eastside/facts.json";
import landmarks from "../../levels/beltline-eastside/landmarks.json";
import { findSources, runFinds, trailCards, trailTarget } from "./discovery.js";

const cards = fixtureFacts(specs.cards, fixture).map((card, i) => {
  const [x, z] = specs.cards[i].at;
  return { ...card, position: [x, 0, z] };
});
const ids = cards.map(c => c.id);
const cardOf = id => landmarks.spots.find(s => s.id === id).card;

describe("Eastside discovery", () => {
  it("points to the closest missing card or a specific missing card, never a collected card", () => {
    const here = [281, 99, 216];
    const rows = trailCards(cards, []);
    expect(trailTarget(rows, here).label).toBe("Card 2 · Parks · 11 m S");
    expect(trailTarget(rows, here, ids[2]).card.number).toBe(3);
    const partial = trailCards(cards, [ids[1]]);
    expect(trailTarget(partial, here).card.number).toBe(1);
    expect(trailTarget(partial, here, ids[1])).toBeNull();
    expect(trailTarget(trailCards(cards, ids), here)).toBeNull();
    expect(trailTarget([], here)).toBeNull();
  });

  it("keeps equal ids distinct, omits saved and claimed spots, and clears on replay", () => {
    const spots = landmarks.spots.map(s => ({ ...s, state: "found" }));
    spots[0].state = "claimed";
    const edge = spots.find(s => s.kind === "edge");
    const view = { spots, run: { found: [spots[0].id, "freedom-park", edge.id] } };
    const rows = trailCards(cards, [ids[1], ids[1]]);
    const finds = runFinds(rows, view, cardOf);
    expect(finds.map(f => f.id)).toEqual(["freedom-park", "freedom-park", edge.id]);
    expect(finds.map(f => f.title)).toEqual(["Parks", "Freedom Park", edge.name]);
    expect(finds[0].text).toBe(cards[1].text);
    expect(finds[2].text).toBe(edge.short);
    expect(runFinds(trailCards(cards, []), { spots, run: { found: [] } }, cardOf)).toEqual([]);
    expect(runFinds(rows, null, cardOf)).toHaveLength(1);
  });

  it("retains attribution with only approved links", () => {
    const rows = trailCards(cards, []);
    expect(rows.map(c => c.source.url)).toEqual(cards.map(c => c.sourceUrl));
    for (const spot of landmarks.spots) {
      const sources = findSources(spot.id, spot.card);
      expect(sources).toHaveLength(["historic-fourth-ward-park", "historic-fourth-ward-skatepark", "jimmy-carter-library"].includes(spot.id) ? 2 : 1);
      for (const s of sources) expect(s.url).toMatch(/^https:\/\//);
    }
    for (const sourceUrl of ["javascript:alert(1)", "https://other.test/FeatureServer/1", null]) {
      const [row] = trailCards([{ ...cards[0], sourceUrl }], []);
      expect(row.source).toEqual({ name: "Neighborhoods, City of Atlanta Department of City Planning", url: null });
    }
    expect(findSources("spot", [{ source: { name: "Park", url: "data:text/html,x" } }])).toEqual([{ name: "Park", url: null }]);
  });
});
