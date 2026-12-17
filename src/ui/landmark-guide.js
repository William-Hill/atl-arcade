// The DOM of the landmark spots on the full map (#218): the Guide tab (the
// spots by kind, with "n of N claimed" and "m of M found") and the panel of
// one spot. The text and the rows come from src/ui/landmark-icons.js (pure).
//
// Every string of the data file (a name, a `short` line, a fact, a source
// name) goes in with textContent, never as HTML. A source link is an https
// URL of the file (safeSourceUrl()), or the source shows as plain text.
//
// An unlocked card (Claimed, or an edge marker that is Found) shows as the
// story card of #220 (src/landmarks/story-card.js storyCardModel()): the
// district band, the in-game art, the "NEW" stamp and the foil edge of a
// hard spot. src/ui/story-card.css gives the look.

import { findSources } from "./discovery.js";
import { renderPrints } from "./mural-prints.js";
import { guideModel } from "./landmark-icons.js";
import { iconCanvas } from "./spot-icon.js";
import "./story-card.css";

function el(tag, className, parent, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

// Both views render the same trusted source model. Invalid links keep
// their attribution as text, even when the original data contains markup.
function sourceLine(parent, source, className = "discovery-source") {
  const line = el("span", className, parent, "Source: ");
  if (!source.url) return el("span", null, line, source.name);
  const a = el("a", null, line, source.name);
  a.href = source.url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
}

// Results include collected trail cards and the short facts of new finds.
export function renderFinds(root, finds) {
  root.replaceChildren();
  root.hidden = !finds.length;
  if (root.hidden) return;
  el("h3", "results-spots-title", root, "Found this run");
  for (const find of finds) {
    const item = el("div", "discovery-item", root);
    if (find.number) item.dataset.trail = find.id;
    else item.dataset.landmark = find.id;
    el("strong", null, item, find.title);
    el("p", null, item, find.text);
    for (const source of find.sources) sourceLine(item, source);
  }
}

function renderTrail(root, cards, onLocate) {
  root.replaceChildren();
  root.hidden = !cards.length;
  if (root.hidden) return;
  const count = cards.filter(c => c.collected).length;
  const title = el("h3", null, root, "Trail cards");
  el("span", null, title, `${count}/${cards.length} this run`);
  for (const card of cards) {
    const item = el("div", "discovery-item", root);
    item.dataset.trail = card.id;
    const row = el(card.collected ? "div" : "button", "trail-row", item);
    el("span", "trail-number", row, card.number);
    el("strong", null, row, card.title);
    if (card.collected) {
      el("span", "trail-check", row, "✓ Found");
      el("p", null, item, card.text);
    } else {
      row.type = "button";
      el("span", "trail-locate", row, "Show on map");
      row.addEventListener("click", () => onLocate(card.id));
    }
    sourceLine(item, card.source);
  }
}

// The Guide tab panel. `onPick(id, event)` is called for a row.
export function createGuide(parent, { onPick, onLocate }) {
  const root = el("div", "fullmap-guide", parent);
  root.id = "fullmap-guide";
  root.hidden = true;
  root.setAttribute("role", "tabpanel");
  root.setAttribute("aria-labelledby", "fullmap-tab-guide");
  const counts = el("div", "fullmap-guide-counts", root);
  const claimed = el("p", "fullmap-guide-claimed", counts);
  const found = el("p", "fullmap-guide-found", counts);
  const trail = el("section", "guide-trail", root);
  const prints = el("section", "guide-prints", root);
  const list = el("div", "fullmap-guide-list", root);

  return {
    root,
    // Draws the rows again. The focus stays on the row of the same spot.
    render(view, cards) {
      const model = guideModel(view);
      const focused = document.activeElement?.closest?.(".fullmap-guide-row")?.dataset.spot ?? null;
      claimed.textContent = model.counts.claimed;
      found.textContent = model.counts.found;
      counts.hidden = prints.hidden = !view?.spots.length;
      renderTrail(trail, cards, onLocate);
      if (!prints.hidden) renderPrints(prints, view.unlocks);
      list.replaceChildren();
      for (const group of model.groups) {
        const section = el("section", "fullmap-guide-group", list);
        section.dataset.kind = group.kind;
        const title = el("h3", "fullmap-guide-kind", section, group.title);
        title.id = `fullmap-guide-kind-${group.kind}`;
        const ul = el("ul", null, section);
        ul.setAttribute("aria-labelledby", title.id);
        for (const row of group.rows) {
          const li = el("li", null, ul);
          const b = el("button", "fullmap-guide-row", li);
          b.type = "button";
          b.dataset.spot = row.id;
          b.dataset.look = row.look;
          b.appendChild(iconCanvas(row, 24));
          const text = el("span", "fullmap-guide-text", b);
          el("span", "fullmap-guide-name", text, row.title);
          el("span", "fullmap-guide-status", text, row.status);
          // A known row takes its name from its text (the name, then the status):
          // an aria-label must hold the text on screen (WCAG 2.5.3).
          if (row.look === "unknown") b.setAttribute("aria-label", `A spot. ${row.status}`);
          b.addEventListener("click", (e) => onPick(row.id, e));
          if (row.id === focused) b.focus({ preventScroll: true });
        }
      }
    },
    row: (id) => [...list.querySelectorAll(".fullmap-guide-row")].find((b) => b.dataset.spot === id) ?? null,
  };
}

// The panel of one spot. `onClose()` is called by its close button.
// `titleId` is the id of its heading (one per page).
// `reducedMotion()` is true when the foil edge must not move.
export function createSpotCard(parent, { onClose, titleId = "fullmap-card-title", reducedMotion = () => false }) {
  const root = el("div", "fullmap-card", parent);
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-labelledby", titleId);
  const head = el("div", "fullmap-card-head", root);
  const iconBox = el("span", "fullmap-card-icon", head);
  const names = el("div", "fullmap-card-names", head);
  const title = el("h2", "fullmap-card-title", names);
  title.id = titleId;
  const kind = el("div", "fullmap-card-kind", names);
  const closeBtn = el("button", "fullmap-card-close", head, "×");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close (Escape)");
  // The story card parts (#220): the art and the "NEW" stamp.
  const art = el("figure", "story-card-art", root);
  art.hidden = true;
  const img = el("img", null, art);
  img.decoding = "async";
  img.addEventListener("error", () => {
    art.hidden = true;
  });
  const stamp = el("span", "story-card-stamp", root);
  stamp.hidden = true;
  const body = el("div", "fullmap-card-body", root);
  const foot = el("div", "fullmap-card-foot", root);
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onClose();
  });

  return {
    root,
    closeBtn,
    foot,
    // `panel` is spotPanel() of landmark-icons.js. `story` is
    // storyCardModel() of src/landmarks/story-card.js, or null for the
    // plain panel (a Found or an Unknown spot).
    show(panel, story = null, facts = []) {
      root.hidden = false;
      root.dataset.look = panel.look;
      root.dataset.spot = panel.id;
      root.classList.toggle("is-story", Boolean(story));
      root.dataset.motion = reducedMotion() ? "reduced" : "full";
      if (story) {
        root.style.setProperty("--story-band", story.band);
        root.dataset.tier = story.tier ?? "none";
        root.dataset.foil = story.foil ? "1" : "0";
      } else {
        root.style.removeProperty("--story-band");
        delete root.dataset.tier;
        delete root.dataset.foil;
      }
      const artSrc = story?.art?.src ?? null;
      art.hidden = !artSrc;
      if (artSrc) {
        if (img.getAttribute("src") !== artSrc) img.src = artSrc;
        img.alt = story.art.alt;
      } else img.removeAttribute("src");
      stamp.textContent = story?.stamp ?? "";
      stamp.hidden = !story?.stamp;
      iconBox.replaceChildren(iconCanvas({ kind: panel.kind ?? "building", look: panel.look }, 32));
      title.textContent = panel.title;
      kind.textContent = panel.kindLabel ?? "";
      kind.hidden = !panel.kindLabel;
      body.replaceChildren();
      if (panel.short) el("p", "fullmap-card-short", body, panel.short);
      if (panel.short && !story) {
        for (const source of findSources(panel.id, facts)) sourceLine(body, source);
      }
      if (panel.hint) el("p", "fullmap-card-hint", body, panel.hint);
      if (panel.prompt) el("p", "fullmap-card-prompt", body, panel.prompt);
      if (panel.facts.length) {
        const ol = el("ol", "fullmap-card-facts", body);
        for (const fact of panel.facts) {
          const li = el("li", null, ol);
          el("span", "fullmap-card-fact", li, fact.text);
          if (!fact.source) continue;
          sourceLine(li, fact.source, "fullmap-card-source");
        }
      }
      body.scrollTop = 0;
    },
    hide() {
      root.hidden = true;
      delete root.dataset.spot;
    },
    get story() {
      return root.classList.contains("is-story");
    },
  };
}
