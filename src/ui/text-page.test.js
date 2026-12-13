import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fixtureFacts } from "../facts/client.js";
import { STORY_CARD } from "../landmarks/story-card.js";
import { FACTS_PAGE } from "./front-screen-text.js";
import { TEXT_PAGE, escapeHtml, levelTextModel, textCounts, textPageHtml } from "./text-page.js";
import { TEXT_PAGE_FILE, TEXT_PAGE_LEVELS, TEXT_PAGE_MARKER, readTextLevels } from "../../tools/vite/text-page.js";

// The accessible text page (#259): it holds every fact card and every story
// card fact of the level files, unchanged, each with its source.

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const SPECS = read("levels/beltline-eastside/facts.json").cards;
const FIXTURE = read("src/facts/fixtures/beltline-eastside.json");
const SPOTS = read("levels/beltline-eastside/landmarks.json").spots;

describe("levelTextModel", () => {
  const model = levelTextModel({ name: "beltline-eastside", title: "The trail", specs: SPECS, fixture: FIXTURE, spots: SPOTS });

  it("holds each fact card of the game, with the same text and source", () => {
    const cards = fixtureFacts(SPECS, FIXTURE);
    expect(model.facts.map((f) => f.text)).toEqual(cards.map((c) => c.text));
    expect(model.facts.map((f) => f.source.url)).toEqual(cards.map((c) => c.sourceUrl));
    for (const f of model.facts) expect(f.source.name).toBeTruthy();
  });

  it("holds each landmark and each fact of its story card, with the source", () => {
    const spots = model.groups.flatMap((g) => g.spots);
    expect(spots.map((s) => s.id).sort()).toEqual(SPOTS.map((s) => s.id).sort());
    for (const s of SPOTS) {
      const got = spots.find((x) => x.id === s.id);
      expect(got.name).toBe(s.name);
      expect(got.facts.map((f) => f.text)).toEqual(s.card.map((f) => f.text));
      expect(got.facts.map((f) => f.source.name)).toEqual(s.card.map((f) => f.source.name));
      expect(got.facts.map((f) => f.source.url)).toEqual(s.card.map((f) => new URL(f.source.url).href));
      // The page shows the same facts as the card in the game.
      expect(got.facts.length).toBeLessThanOrEqual(STORY_CARD.maxFacts);
    }
    expect(textCounts(model)).toEqual({ facts: SPECS.length, spots: SPOTS.length, storyFacts: SPOTS.reduce((n, s) => n + s.card.length, 0) });
  });

  it("leaves out a spot with no fact, and a source link that is not https", () => {
    const m = levelTextModel({ name: "x", spots: [{ id: "a", kind: "park", name: "A", card: [] }, { id: "b", kind: "park", name: "B", card: [{ text: "T", source: { name: "S", url: "javascript:alert(1)" } }] }] });
    expect(m.groups).toHaveLength(1);
    expect(m.groups[0].spots.map((s) => s.id)).toEqual(["b"]);
    expect(m.groups[0].spots[0].facts[0].source).toEqual({ name: "S", url: null });
    expect(m.title).toBe("x");
  });
});

describe("textPageHtml", () => {
  const levels = readTextLevels(ROOT);
  const html = textPageHtml(levels);

  it("reads the levels of the game", () => {
    expect(levels.map((l) => l.name)).toEqual(TEXT_PAGE_LEVELS);
    expect(levels[0].title).toMatch(/BeltLine Eastside Trail/);
  });

  it("has the text of each fact and a link to each source", () => {
    for (const c of fixtureFacts(SPECS, FIXTURE)) {
      expect(html).toContain(escapeHtml(c.text));
      expect(html).toContain(`href="${escapeHtml(c.sourceUrl)}"`);
    }
    for (const s of SPOTS) {
      expect(html).toContain(`>${escapeHtml(s.name)}</h5>`);
      for (const f of s.card) {
        expect(html).toContain(escapeHtml(f.text));
        expect(html).toContain(`href="${escapeHtml(new URL(f.source.url).href)}"`);
        expect(html).toContain(`>${escapeHtml(f.source.name)}</a>`);
      }
    }
  });

  it("has one h1, a skip link, a main landmark and a link to the game", () => {
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain(`<a class="skip" href="#main">${TEXT_PAGE.skip}</a>`);
    expect(html).toContain(`<main id="main"`);
    expect(html).toContain(`<a href="./">${TEXT_PAGE.play}</a>`);
    expect(html).not.toMatch(/<script/i);
  });

  it("escapes the text of the data", () => {
    const out = textPageHtml([levelTextModel({ name: "x", title: "<b>T</b>", spots: [{ id: "a", kind: "art", name: 'A "mural" & <more>', card: [{ text: "1 < 2", source: { name: "S & T", url: "https://example.org/?a=1&b=2" } }] }] })]);
    expect(out).toContain("&lt;b&gt;T&lt;/b&gt;");
    expect(out).toContain("A &quot;mural&quot; &amp; &lt;more&gt;");
    expect(out).toContain("1 &lt; 2");
    expect(out).toContain('href="https://example.org/?a=1&amp;b=2"');
    expect(out).not.toContain("<b>");
  });
});

describe("the page file", () => {
  it("has the marker, and the start screen links to it", () => {
    expect(readFileSync(new URL(`../../${TEXT_PAGE_FILE}`, import.meta.url), "utf8")).toContain(TEXT_PAGE_MARKER);
    expect(FACTS_PAGE).toBe(TEXT_PAGE_FILE);
  });
});
