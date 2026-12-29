import { SAVE, answer, eastsideRoute, missionGuide, restoreMission, visit } from "../landmarks/eastside.js";
import "./eastside.css";

function add(parent, tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

export function createEastside(spots, storage, touch, artOf) {
  const route = eastsideRoute(spots);
  if (!route) return null;
  let state = null;
  try { state = restoreMission(route, JSON.parse(storage?.getItem(SAVE) ?? "null")); }
  catch { /* Private browsing or invalid data. The tour still runs in memory. */ }

  let dismissed = false;
  let saved = Boolean(storage);
  function update(next) {
    if (next === state) return;
    state = next;
    dismissed = false;
    try {
      if (state) storage?.setItem(SAVE, JSON.stringify(state));
      else storage?.removeItem(SAVE);
    } catch { saved = false; }
  }
  const nextStop = () => route.find(s => !state?.visits.includes(s.id));
  const pending = () => state?.visits.slice().reverse().find(id => !state.answers[id] || state.answers[id] === "hint");

  return {
    step(position) { update(visit(route, state, position)); },
    get dismissed() { return dismissed; },
    get active() { return Boolean(state) && !dismissed; },
    guide(position, yaw, focus = false) {
      return missionGuide(route, state, position, yaw, touch, focus ? pending() : undefined);
    },
    get target() { return state ? nextStop()?.at : null; },
    get preview() { return nextStop()?.at; },
    mount(parent, close, locate) {
      const panel = add(parent, "section", "eastside");
      panel.hidden = true;
      panel.id = "eastside";
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", "fullmap-tab-mission");
      function render(id = pending(), focus = true) {
        const visits = state?.visits ?? [];
        const next = nextStop();
        const stop = route.find(s => s.id === id && visits.includes(id));
        const current = stop ?? next;
        const status = stop && state.answers[id];
        panel.replaceChildren();
        const band = add(panel, "div", "es-band");
        add(band, "span", "", "Atlanta BeltLine   /   Tour");
        add(band, "span", "", visits.length + " / 3 stops");
        const content = add(panel, "div", "es-content");
        const title = add(content, "h2", "", next ? "Made on the Eastside" : "Eastside Explorer");
        title.tabIndex = -1;
        const buttons = add(content, "div", "es-stamps");
        const button = (parent, cls, text, fn) => {
          const b = add(parent, "button", cls, text);
          b.type = "button";
          b.addEventListener("click", fn);
          return b;
        };
        for (const [i, s] of route.entries()) {
          const stamped = visits.includes(s.id);
          const b = button(buttons, stamped ? "visited" : "", (stamped ? "✓ " : (i+1) + "  ") + s.label,
            () => render(s.id));
          b.disabled = !stamped;
          b.setAttribute("aria-current", String(s === current));
        }
        if (!saved) add(content, "p", "es-note", "Progress lasts until you close this page.");
        if (!next) add(content, "div", "es-badge", "★   All three stops visited   ★");
        if (current) {
          const url = artOf(current.id);
          if (url) {
            const img = add(content, "img", "es-art");
            img.alt = current.spot.name;
            img.src = url;
            img.onerror = () => img.remove();
          }
          add(content, "div", "es-label", stop ? "Your discovery" : "Suggested next stop");
          add(content, "h3", "", current.spot.name);
        }
        if (!state) {
          add(content, "p", "", "Skate to three former factories and discover how Atlanta gave them a second life. Follow the gold dot or visit in any order. Clues and tricks are optional.");
          button(content, "es-primary", "Start mission", () => {
            update({ visits: [], answers: {} });
            close();
          });
        } else if (stop) {
          if (!status || status === "hint") {
            add(content, "p", "", stop.clue);
            add(content, "strong", "", stop.question);
            if (status) add(content, "p", "es-hint", "Hint · " + stop.hint);
            stop.choices.forEach((label, i) => button(content, "es-choice", label, () => {
              update(answer(state, stop, i));
              render(id);
            }));
            button(content, "es-link", "Skip question", () => {
              update(answer(state, stop, null));
              render(null);
            });
          } else {
            add(content, "p", "", (status === "solved" ? "You got it! " : "") + stop.fact);
            for (const ref of [stop, ...route.filter(s => s.id === stop.alsoCite)]) {
              const label = stop.alsoCite ? ref.spot.name + " — " + ref.source.name : ref.source.name;
              const source = add(content, "a", "", label + " (opens in a new tab)");
              source.href = ref.source.url;
              source.target = "_blank";
              source.rel = "noopener noreferrer";
            }
            button(content, "es-primary", next ? "Next stop" : "See my stamp", () => render(null));
          }
        } else if (!next) {
          add(content, "p", "", "Rail cars upstairs. Classrooms on a factory plan. A factory site where people meet for a meal. Which place would you show a friend first?");
          add(content, "p", "es-note", "Select a stamp to revisit its story.");
          button(content, "es-primary", "Keep skating", () => { dismissed = true; close(); });
          button(content, "es-link", "Ride the mission again", () => {
            update(null);
            render();
          });
        } else {
          add(content, "p", "", "Follow the gold dot on the minimap. Skate close to the stop to collect its stamp, then open the map for a clue.");
          if (next.spot.challenge?.hint) add(content, "p", "es-note", "Optional · " + next.spot.challenge.hint);
          button(content, "es-primary", "Keep skating", close);
        }
        if (next && !stop) button(content, "es-link", "Show on map", () => locate(next.at));
        panel.scrollTop = 0;
        if (focus) title.focus({ preventScroll: true });
      }
      return { root: panel, show() { render(pending(), false); } };
    },
  };
}
