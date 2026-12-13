// The "What is new" dialog (#453): the list of player releases from
// src/content/changelog.js. The settings menu loads this module with a
// dynamic import when the player opens the list, so the list adds nothing to
// the first download. Only released entries show; a pending entry stays off
// the screen.
//
// A native <dialog> over the settings dialog, opened with showModal(), as
// the "Reset progress" confirm. The close button, the Back button and Escape
// use one close path: the dialog closes, the settings stay open, and the
// focus goes back to the version button (onClose).

import { formatDate, releasedEntries } from "../content/changelog.js";

export const WHATS_NEW_TEXT = {
  title: "WHAT IS NEW",
  close: "Close",
  back: "Back",
  list: "Releases",
  version: (v) => `Version ${v}`,
};

// Colors as the settings menu: paper #f3f3f7 on #14141c is 17:1, the pink
// #ff5fb2 is 6.9:1, and the muted text #c4c4d0 is 11:1 (WCAG AA).
const STYLE = `
#whats-new {
  width: min(420px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); box-sizing: border-box;
  padding: 16px 18px; border: 2px solid var(--ui-line); border-radius: var(--ui-radius-lg);
  background: var(--ui-surface); color: var(--ui-text); font: var(--ui-text-base)/1.4 var(--ui-font);
}
#whats-new[open] { display: flex; flex-direction: column; }
#whats-new::backdrop { background: var(--ui-backdrop); }
#whats-new .wn-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 8px; }
#whats-new h2 { margin: 0; font-size: var(--ui-text-xl); letter-spacing: 0.1em; color: var(--ui-pink-text); }
#whats-new .wn-list { flex: 1 1 auto; min-height: 0; overflow: auto; margin: 0 0 12px; padding: 0 2px; }
#whats-new section { margin: 0 0 12px; padding: 8px 10px 10px; border: 1px solid var(--ui-line); border-radius: var(--ui-radius); }
#whats-new h3 { margin: 0; font-size: var(--ui-text-lg); }
#whats-new .wn-meta { margin: 0 0 6px; color: var(--ui-text-muted); font-size: var(--ui-text-sm); }
#whats-new ul { margin: 0; padding-left: 20px; }
#whats-new li { margin: 0 0 4px; }
#whats-new button {
  min-height: 44px; padding: 8px 14px; border: 2px solid var(--ui-line-strong); border-radius: var(--ui-radius);
  background: var(--ui-surface-2); color: var(--ui-text); font: var(--ui-weight-medium) var(--ui-text-base) var(--ui-font); cursor: pointer;
}
#whats-new .wn-row { display: flex; }
#whats-new .wn-row button { flex: 1; }
`;

function el(tag, parent, props = {}) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  parent.appendChild(node);
  return node;
}

// root: where the dialog goes. onClose(): after each close, by any path.
export function createWhatsNew({ root = document.body, onClose = () => {} } = {}) {
  if (!document.getElementById("whats-new-style")) el("style", document.head, { id: "whats-new-style", textContent: STYLE });

  const dialog = el("dialog", root, { id: "whats-new" });
  dialog.setAttribute("aria-labelledby", "whats-new-title");
  const head = el("div", dialog, { className: "wn-head" });
  el("h2", head, { id: "whats-new-title", textContent: WHATS_NEW_TEXT.title });
  const closeButton = el("button", head, { id: "whats-new-close", type: "button", textContent: WHATS_NEW_TEXT.close });

  // The list scrolls; the title and the Back button stay in view. It takes
  // the focus, so the arrow keys scroll it.
  const list = el("div", dialog, { id: "whats-new-list", className: "wn-list", tabIndex: 0 });
  list.setAttribute("role", "region");
  list.setAttribute("aria-label", WHATS_NEW_TEXT.list);
  for (const e of releasedEntries()) {
    const section = el("section", list, { className: "wn-entry" });
    section.dataset.version = e.version;
    section.setAttribute("aria-labelledby", `whats-new-${e.version}`);
    el("h3", section, { id: `whats-new-${e.version}`, textContent: `${WHATS_NEW_TEXT.version(e.version)}: ${e.title}` });
    const meta = el("p", section, { className: "wn-meta" });
    el("time", meta, { dateTime: e.date, textContent: formatDate(e.date) });
    const ul = el("ul", section);
    for (const n of e.notes) el("li", ul, { textContent: n });
  }

  const row = el("div", dialog, { className: "wn-row" });
  const backButton = el("button", row, { id: "whats-new-back", type: "button", textContent: WHATS_NEW_TEXT.back });

  // The one close path. Escape closes the dialog through the browser
  // ("cancel", then "close").
  const close = () => {
    if (dialog.open) dialog.close();
  };
  closeButton.addEventListener("click", close);
  backButton.addEventListener("click", close);
  dialog.addEventListener("close", () => onClose());
  // Keys in the dialog stay in it: the settings menu (O), the game and the
  // map do not see them.
  dialog.addEventListener("keydown", (e) => e.stopPropagation());
  dialog.addEventListener("keyup", (e) => e.stopPropagation());

  return {
    get isOpen() {
      return dialog.open;
    },
    open() {
      if (dialog.open) return;
      dialog.showModal();
      // After showModal(): a closed dialog has no box to scroll.
      list.scrollTop = 0;
      list.focus();
    },
    close,
  };
}
