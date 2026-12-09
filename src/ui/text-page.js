// The accessible text page (#259): all the fact cards and all the landmark
// story cards, with their sources, as plain HTML. Pure: no DOM, no file
// access. tools/vite/text-page.js reads the level files and puts the HTML
// into facts.html when Vite serves or builds the page, so the page needs no
// script and no WebGL.
//
// The page has no second copy of a fact. A fact card is composeFact() of
// src/facts/client.js on the recorded fixture, as in the game. A story card
// is the `card` list of the level's landmarks.json, through safeSourceUrl(),
// as on the full map. The text and the source of each fact stay unchanged.

import { fixtureFacts } from "../facts/client.js";
import { SPOT_KINDS, safeSourceUrl } from "./landmark-icons.js";

export const TEXT_PAGE = {
  title: "Skate ATL: Atlanta facts and landmark stories",
  intro: "This page holds every Atlanta fact and every landmark story card of the game Skate ATL, with the source of each fact. It is plain text: you do not need to play the 3D game to read it.",
  play: "Play Skate ATL",
  skip: "Skip to the content",
  contents: "On this page",
  facts: "Fact cards",
  factsIntro: "The skater collects these cards on the trail. Each fact comes from City of Atlanta open data.",
  stories: "Landmark story cards",
  storiesIntro: "In the game, a story card opens when the skater claims the landmark. This page shows all the cards.",
  source: "Source: ",
  none: "This level has none.",
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// The model of one level. `specs` and `fixture` are the fact card specs
// (levels/<name>/facts.json `cards`) and the recorded responses; `spots` is
// the `spots` list of landmarks.json. A spot with no fact is left out.
export function levelTextModel({ name, title = null, specs = [], fixture = {}, spots = [] }) {
  const facts = fixtureFacts(specs, fixture).map((c) => ({
    id: c.id,
    text: c.text,
    source: { name: `${c.title}${c.publisher ? `, ${c.publisher}` : ""}`, url: c.sourceUrl ?? null },
  }));
  const groups = SPOT_KINDS.map((k) => ({
    kind: k.kind,
    title: k.title,
    spots: spots
      .filter((s) => s && s.kind === k.kind && typeof s.name === "string" && s.name)
      .map((s) => ({
        id: s.id,
        name: s.name,
        short: typeof s.short === "string" && s.short ? s.short : null,
        facts: (s.card ?? [])
          .filter((f) => f && typeof f.text === "string" && f.text)
          .map((f) => ({ text: f.text, source: f.source && typeof f.source.name === "string" ? { name: f.source.name, url: safeSourceUrl(f.source.url) } : null })),
      }))
      .filter((s) => s.facts.length),
  })).filter((g) => g.spots.length);
  return { name, title: title ?? name, facts, groups };
}

// The counts of a model, for the tests and the page summary.
export function textCounts(model) {
  const spots = model.groups.flatMap((g) => g.spots);
  return { facts: model.facts.length, spots: spots.length, storyFacts: spots.reduce((n, s) => n + s.facts.length, 0) };
}

function sourceHtml(source, k) {
  if (!source) return "";
  const name = escapeHtml(source.name);
  return `<p class="source">${escapeHtml(k.source)}${source.url ? `<a href="${escapeHtml(source.url)}" rel="noopener noreferrer">${name}</a>` : `<span>${name}</span>`}</p>`;
}

function factHtml(fact, k) {
  return `<li><p class="fact">${escapeHtml(fact.text)}</p>${sourceHtml(fact.source, k)}</li>`;
}

// The HTML of the page body for `levels` (a list of levelTextModel()).
// `home` is the URL of the game. Headings go h1, h2 (a part), h3 (a kind),
// h4 (a landmark), with no level left out.
export function textPageHtml(levels, { home = "./" } = {}, k = TEXT_PAGE) {
  const out = [];
  out.push(`<a class="skip" href="#main">${escapeHtml(k.skip)}</a>`);
  out.push(`<header><h1>${escapeHtml(k.title)}</h1><p>${escapeHtml(k.intro)}</p><p><a href="${escapeHtml(home)}">${escapeHtml(k.play)}</a></p></header>`);
  out.push(`<main id="main" tabindex="-1">`);
  for (const level of levels) {
    const id = slug(level.name);
    const c = textCounts(level);
    out.push(`<section class="level" aria-labelledby="${id}-title">`);
    out.push(`<h2 id="${id}-title">${escapeHtml(level.title)}</h2>`);
    out.push(`<nav aria-label="${escapeHtml(`${k.contents}: ${level.title}`)}"><ul><li><a href="#${id}-facts">${escapeHtml(k.facts)} (${c.facts})</a></li><li><a href="#${id}-stories">${escapeHtml(k.stories)} (${c.spots})</a></li></ul></nav>`);
    out.push(`<section aria-labelledby="${id}-facts"><h3 id="${id}-facts" tabindex="-1">${escapeHtml(k.facts)}</h3><p>${escapeHtml(k.factsIntro)}</p>`);
    out.push(level.facts.length ? `<ul class="facts">${level.facts.map((f) => factHtml(f, k)).join("")}</ul>` : `<p>${escapeHtml(k.none)}</p>`);
    out.push(`</section>`);
    out.push(`<section aria-labelledby="${id}-stories"><h3 id="${id}-stories" tabindex="-1">${escapeHtml(k.stories)}</h3><p>${escapeHtml(k.storiesIntro)}</p>`);
    if (!level.groups.length) out.push(`<p>${escapeHtml(k.none)}</p>`);
    for (const group of level.groups) {
      out.push(`<section class="kind" aria-labelledby="${id}-kind-${group.kind}"><h4 id="${id}-kind-${group.kind}">${escapeHtml(group.title)}</h4>`);
      for (const spot of group.spots) {
        const sid = `${id}-spot-${slug(spot.id)}`;
        out.push(`<article class="story" aria-labelledby="${sid}"><h5 id="${sid}">${escapeHtml(spot.name)}</h5>`);
        if (spot.short) out.push(`<p class="short">${escapeHtml(spot.short)}</p>`);
        out.push(`<ol class="facts">${spot.facts.map((f) => factHtml(f, k)).join("")}</ol></article>`);
      }
      out.push(`</section>`);
    }
    out.push(`</section></section>`);
  }
  out.push(`</main>`);
  return out.join("\n");
}
