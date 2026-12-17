// The intro and the title screen (#301): the DOM part. The phase logic and
// the camera flight are pure, in src/ui/intro.js.
//
// One element, #front, over the game canvas. In the intro it shows the logo
// over the camera flight. On the title screen it adds "Press any key" (or
// "Tap to start" on a touch screen), the skater select, and a Settings
// button. While #front shows, body has the class "front-open": the HUD,
// the touch controls, and the game buttons hide. The OpenStreetMap
// attribution stays (ODbL).
//
// A key handler on window in the capture phase takes every key while #front
// shows, so the game input, the photo key and the map key do not see it.
// When the settings dialog is open, the handler does nothing.

import logoUrl from "../../assets/brand/logo/skate-atl-logo.svg?url";
import { introLayout } from "./intro-layout.js";
import { FACTS_LINK_TEXT, FACTS_PAGE } from "./front-screen-text.js";
import { createFront, frontPress, frontStep, keyStarts, logoOpacity } from "./intro.js";

// Colors: each text sits on the dark pill of the HUD (--ui-pill), so paper
// #f3f3f7 keeps 4.5:1 or more over any scene (e2e/a11y.spec.js measures it).
const STYLE = `
#front {
  position: fixed; inset: 0; z-index: 40;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: clamp(10px, 3vh, 28px);
  padding: calc(16px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) calc(40px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left));
  box-sizing: border-box; color: var(--ui-text); font: var(--ui-weight-medium) var(--ui-text-lg) var(--ui-font); text-align: center;
  background: linear-gradient(180deg, var(--ui-ink-35) 0%, var(--ui-ink-0) 35%, var(--ui-ink-0) 55%, var(--ui-backdrop) 100%);
  cursor: pointer; -webkit-user-select: none; user-select: none; touch-action: none;
}
#front .front-logo { width: min(78vw, 620px); max-height: 34vh; height: auto; object-fit: contain; filter: drop-shadow(0 6px 18px var(--ui-shade)); pointer-events: none; }
/* On the title screen the logo goes to the top and the controls to the
   bottom, so the skater in the middle of the view shows. */
#front[data-phase="title"] { justify-content: space-between; }
#front .front-title { display: none; flex-direction: column; align-items: center; gap: clamp(10px, 2.4vh, 20px); }
#front[data-phase="title"] .front-title { display: flex; }
/* The prompt and the skip line sit on the dark pill of the HUD, so the text
   keeps 4.5:1 or more over any scene (#259). The pulse moves a ring around
   the pill, not the opacity of the text. */
#front .front-press { margin: 0; padding: 6px 16px; border-radius: var(--ui-radius-lg); background: var(--ui-pill); font-size: clamp(var(--ui-text-xl), 3.2vh, var(--ui-text-3xl)); font-weight: var(--ui-weight-heavy); letter-spacing: 0.12em; text-transform: uppercase; animation: front-pulse 1.6s ease-in-out infinite; }
#front .front-skip { position: absolute; bottom: calc(40px + env(safe-area-inset-bottom)); margin: 0; padding: 4px 10px; border-radius: var(--ui-radius-sm); background: var(--ui-pill); font-size: var(--ui-text-sm); }
#front[data-phase="title"] .front-skip { display: none; }
#front .front-row { display: flex; flex-wrap: wrap; align-items: stretch; justify-content: center; gap: 10px; cursor: default; }
#front #skater-select { position: static; }
#front .front-park {
  display: grid; align-content: center; min-height: 44px; padding: 3px 14px;
  font: var(--ui-weight-heavy) var(--ui-text-base)/1.15 var(--ui-font);
  background: var(--ui-mint); color: var(--ui-ink); border: 2px solid var(--ui-ink);
  border-radius: var(--ui-radius); cursor: pointer;
}
#front .front-park span { font-size: var(--ui-text-xs); font-weight: var(--ui-weight-medium); }
@media (max-width: 760px) {
  #front .front-row { gap: 6px; }
  #front .front-facts { max-width: 166px; padding: 2px 8px; }
  #front .front-settings, #front .front-park { padding-inline: 8px; }
}
#front .front-settings {
  min-width: 96px; min-height: 44px; padding: 6px 14px; border: 2px solid var(--ui-line-strong); border-radius: var(--ui-radius);
  background: var(--ui-pill); color: var(--ui-text); font: var(--ui-weight-medium) var(--ui-text-sm) var(--ui-font); letter-spacing: 0.08em; cursor: pointer;
}
#front .front-settings kbd { font: inherit; color: var(--ui-text-muted); margin-left: 6px; }
#front .front-facts {
  display: inline-flex; align-items: center; min-height: 44px; padding: 6px 14px; border: 2px solid var(--ui-line-strong); border-radius: var(--ui-radius);
  background: var(--ui-pill); color: var(--ui-text); font: var(--ui-weight-medium) var(--ui-text-sm) var(--ui-font); letter-spacing: 0.04em; text-decoration: underline; cursor: pointer;
}
body.reduced-motion #front .front-press { animation: none; }
@media (prefers-reduced-motion: reduce) { #front .front-press { animation: none; } }
@keyframes front-pulse { 0%, 100% { box-shadow: 0 0 0 0 var(--ui-pink-ring); } 50% { box-shadow: 0 0 0 6px var(--ui-pink-ring-0); } }
/* The game UI hides under the front screen. The canvas, the load screen,
   dialogs, the ODbL attribution, and the front screen stay. */
body.front-open > :not(#stage):not(#front):not(#loader):not(#attribution):not(dialog):not(style):not(script) { visibility: hidden !important; }
/* A short phone in landscape: a smaller logo and a tighter gap. */
@media (max-height: 480px) {
  #front .front-logo { max-height: 30vh; }
  #front { gap: 8px; padding-bottom: calc(28px + env(safe-area-inset-bottom)); }
  #front .front-skip { bottom: calc(28px + env(safe-area-inset-bottom)); }
}
`;

// Creates the front screen. `plan` is from introPlan(). Callbacks:
// - onPhase(phase, from): after each phase change ("title" or "play").
// - onSettings(): the Settings button and the O key on the title screen.
// - onGesture(): each key or press (the music needs a user gesture).
// - settingsOpen(): true while the settings dialog is open.
// - skaterNav: the skater select <nav>; it moves into the title screen and
//   back to `body` when the game starts.
export function createFrontScreen({ plan, touch = false, root = document.body, skaterNav = null, onPhase = () => {}, onSettings = () => {}, onPractice = null, onGesture = () => {}, settingsOpen = () => false, settingsCode = "KeyO", factsHref = FACTS_PAGE, reducedMotion = () => false, win = window } = {}) {
  let state = createFront(plan);
  if (state.phase === "play") return null;

  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.appendChild(style);

  const el = document.createElement("div");
  el.id = "front";
  el.dataset.phase = state.phase;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Skate ATL title screen");
  const logo = Object.assign(document.createElement("img"), { className: "front-logo", src: logoUrl, alt: "Skate ATL" });
  logo.draggable = false;
  el.appendChild(logo);

  // Keep the mark still while the camera cranes away. Only an intro can
  // restart from the title, so a direct title visit needs no resize handler.
  function placeLogo() {
    const box = state.phase === "intro" && introLayout(win.innerWidth, win.innerHeight)?.logo;
    Object.assign(logo.style, {
      position: box ? "absolute" : "",
      left: box ? box.left + "px" : "",
      top: box ? box.top + "px" : "",
      width: box ? box.width + "px" : "",
      height: box ? box.height + "px" : "",
    });
  }
  if (plan.start === "intro") {
    placeLogo();
    win.addEventListener("resize", placeLogo);
  }

  const title = Object.assign(document.createElement("div"), { className: "front-title" });
  const press = Object.assign(document.createElement("p"), { className: "front-press", textContent: touch ? "Tap to start" : "Press any key" });
  press.setAttribute("aria-live", "polite");
  title.appendChild(press);
  const row = Object.assign(document.createElement("div"), { className: "front-row" });
  const navHome = skaterNav?.parentNode ?? null;
  if (skaterNav) row.appendChild(skaterNav);
  // The keyboard path to the skater select: the digit keys 1, 2, ... select
  // the skater buttons in menu order.
  const skaterButtons = skaterNav ? [...skaterNav.querySelectorAll("button[data-skater]")] : [];
  const shortcutsBefore = skaterButtons.map((b) => b.getAttribute("aria-keyshortcuts"));
  skaterButtons.forEach((b, i) => b.setAttribute("aria-keyshortcuts", String(i + 1)));
  const settings = Object.assign(document.createElement("button"), { type: "button", className: "front-settings", textContent: "SETTINGS" });
  settings.setAttribute("aria-keyshortcuts", "O");
  if (!touch) settings.append(Object.assign(document.createElement("kbd"), { textContent: "O", ariaHidden: "true" }));
  // As the skater select: a tap or a click removes the focus, so Space and
  // Enter start the game, also after the settings dialog closes. The O key
  // opens the settings from the keyboard. A keyboard user can also move the
  // focus here with Tab and press Enter or Space; then the focus stays, and
  // it comes back to this button when the dialog closes (#259).
  settings.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.detail > 0) settings.blur();
    openSettings();
  });
  row.appendChild(settings);
  if (onPractice) {
    const park = Object.assign(document.createElement("button"), { type: "button", className: "front-park", textContent: "Practice park" });
    park.append(Object.assign(document.createElement("span"), { textContent: "Learn a combo" }));
    park.addEventListener("click", onPractice);
    row.appendChild(park);
  }
  // The accessible text page (#259): all the facts and the story cards,
  // with their sources, for a player who cannot use the 3D game.
  const facts = Object.assign(document.createElement("a"), { className: "front-facts", href: factsHref, textContent: FACTS_LINK_TEXT });
  facts.addEventListener("click", (e) => e.stopPropagation());
  row.appendChild(facts);
  title.appendChild(row);
  el.appendChild(title);
  const skip = Object.assign(document.createElement("p"), { className: "front-skip", textContent: touch ? "Tap to skip" : "Press any key to skip" });
  el.appendChild(skip);
  root.appendChild(el);
  document.body.classList.add("front-open");

  function apply(next) {
    const changed = next.changed;
    const from = next.from;
    state = next;
    if (!changed) return;
    el.dataset.phase = state.phase;
    if (state.phase === "title") placeLogo();
    if (state.phase === "play") {
      win.removeEventListener("resize", placeLogo);
      if (skaterNav && navHome) navHome.appendChild(skaterNav);
      skaterButtons.forEach((b, i) => (shortcutsBefore[i] === null ? b.removeAttribute("aria-keyshortcuts") : b.setAttribute("aria-keyshortcuts", shortcutsBefore[i])));
      el.remove();
      style.remove();
      document.body.classList.remove("front-open");
      win.removeEventListener("keydown", onKey, true);
    }
    onPhase(state.phase, from);
  }

  // The frame loop does not call update() while the settings dialog is
  // open. After the dialog closes, the first poll only sets the baseline of
  // the pad: a button that is still held is not a new press.
  let padResync = false;
  function openSettings() {
    padResync = true;
    onSettings();
  }

  function onKey(e) {
    if (state.phase === "play" || settingsOpen() || e.target.closest?.("dialog")) return;
    // A key in the skater select, on the Settings button or on the text page
    // link: Enter and Space press it, Tab moves the focus.
    const inButton = e.target instanceof Element && e.target.closest?.("#front button, #front a");
    if (inButton && (e.code === "Enter" || e.code === "Space" || e.code === "Tab")) {
      // The game input cancels each bound key (Space is the jump). Stop the
      // key here, so the browser still presses the button or the link.
      e.stopImmediatePropagation();
      return;
    }
    e.stopImmediatePropagation();
    onGesture();
    if (state.phase === "title" && e.code === settingsCode && !e.repeat) {
      e.preventDefault();
      openSettings();
      return;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    const pick = state.phase === "title" && digit && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey ? skaterButtons[Number(digit[1]) - 1] : null;
    if (pick) {
      e.preventDefault();
      pick.click();
      return;
    }
    if (state.phase === "intro" ? !e.repeat : keyStarts(e, { settingsCode })) {
      // In the intro every new key skips, but only the keys that start the
      // game lose their browser action (F5 and Ctrl+R still reload).
      if (state.phase !== "intro" || keyStarts(e, { settingsCode: null })) e.preventDefault();
      apply(frontPress(state));
    }
  }
  win.addEventListener("keydown", onKey, true);

  // On a portrait phone the facts link can appear under "Tap to skip".
  // Chromium dispatches the touch click to the newly exposed link even
  // when the skip line captured pointerup. Consume only that same tap.
  let skipTap = false;
  el.addEventListener("click", (e) => {
    if (!skipTap || e.detail === 0) return;
    skipTap = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  el.addEventListener("pointerdown", (e) => {
    skipTap = false;
    if (state.phase === "play" || settingsOpen()) return;
    onGesture();
    if (e.target instanceof Element && e.target.closest("button, nav, a")) return;
    e.preventDefault();
    skipTap = state.phase === "intro" && e.pointerType === "touch" && win.innerHeight > win.innerWidth;
    apply(frontPress(state));
  });

  // A gamepad button counts as a key: a press is a button that is down now
  // and was up in the last poll. Each button of each pad has its own state,
  // so a held button does not block a press of a different button.
  let padDown = new Set();
  function pollPad() {
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    const down = new Set();
    for (const p of pads ?? []) if (p) p.buttons.forEach((b, i) => b.pressed && down.add(`${p.index}:${i}`));
    let pressed = false;
    for (const k of down) if (!padDown.has(k)) pressed = true;
    padDown = down;
    return pressed;
  }

  return {
    get phase() {
      return state.phase;
    },
    get state() {
      return { ...state };
    },
    // True while the intro or the title screen shows.
    get active() {
      return state.phase !== "play";
    },
    // One frame: the clock, the flight, the logo, and the pad.
    update(dt, { moving = true } = {}) {
      if (state.phase === "play") return state;
      if (settingsOpen()) padResync = true;
      else if (padResync) {
        pollPad();
        padResync = false;
      } else if (pollPad()) {
        // A pad press is a user gesture too: it starts the beat clock.
        onGesture();
        apply(frontPress(state));
      }
      if (state.phase === "play") return state;
      apply(frontStep(state, dt, { moving }));
      logo.style.opacity = String(logoOpacity(state, { reducedMotion: reducedMotion() }));
      return state;
    },
    // Starts the intro or the title screen again, at its first frame (for
    // the capture filmer: the page runs the intro while it loads).
    restart() {
      if (state.phase === "play") return state.phase;
      state = createFront(plan);
      el.dataset.phase = state.phase;
      placeLogo();
      logo.style.opacity = String(logoOpacity(state, { reducedMotion: reducedMotion() }));
      return state.phase;
    },
    // The same as a key or a tap (for the tests).
    press() {
      apply(frontPress(state));
      return state.phase;
    },
  };
}
