// The settings menu (#94): the button, the dialog, and the O key. The pure
// logic is in src/ui/settings.js.
//
// A native <dialog> opened with showModal(): the browser keeps the focus in
// it, Escape closes it, and the page behind it is inert. The game stops while
// it is open. Each change saves at once. The ink and the bloom apply at
// once, and so do the reduced motion (#97) and the effect time (#502); the
// tier, the look, the walkers and the shadows need a reload, and
// the menu says so and offers a "Reload now" button.

import { PED_CHOICES, TIERS, applicableKeys, effectiveReducedMotion, effectiveSettings, liveToggles, normalizeSettings, reduceMotionChoice, reloadKeys, tierPeds } from "./settings.js";

export const SETTINGS_KEY_CODE = "KeyO";

const TIER_TEXT = {
  low: ["Low", "Fastest. No shadows, no effects."],
  phone: ["Phone", "Ink outlines, no shadows."],
  high: ["High", "Shadows, soft light, bloom, longer view."],
};
const LOOK_TEXT = { toon: "Toon (cel shading)", pbr: "PBR (realistic light)" };
// The effect time (#502): the sparks, the trails and the comic effects.
export const FX_TIME_TEXT = {
  legend: "Effect time",
  smooth: ["Smooth", "Effects move on each frame."],
  stepped: ["Stepped", "Effects hold each picture for 1/12 s, as in a cartoon."],
  url: "The page address set this. The address wins after a reload.",
  reduced: "Reduce motion is on, so the effects stay smooth.",
};
// "Reset progress" (#220, GDD Edge Cases E-5 and E-8).
export const PROGRESS_TEXT = {
  legend: "Progress",
  reset: "Reset progress",
  confirmTitle: "Reset progress?",
  confirm: "Every landmark spot goes back to not found, and the claims clear. Unlocked outfits stay.",
  yes: "Reset",
  no: "Cancel",
  done: "Progress reset.",
  notSaved: "Progress is not saved in this browser.",
};
// The version button (#453). The list loads when it opens.
export const VERSION_TEXT = {
  legend: "About",
  button: (v) => `Version ${v}`,
  label: (v) => `Version ${v}: what is new`,
  failed: "The list did not load. Try again.",
};
const KEY_TEXT = { quality: "the quality tier", look: "the look", peds: "the walkers", shadows: "the shadows" };

// Colors: paper #f3f3f7 on #14141c is 17:1, the pink #ff5fb2 is 6.9:1,
// and the muted text #c4c4d0 is 11:1. All pass WCAG AA (4.5:1).
const STYLE = `
#settings-toggle {
  position: fixed; right: 16px; bottom: 60px; z-index: 20;
  min-width: 44px; min-height: 36px; padding: 8px 14px; border: 2px solid var(--ui-line-strong); border-radius: var(--ui-radius);
  background: var(--ui-pill); color: var(--ui-text);
  font: var(--ui-weight-medium) var(--ui-text-sm) var(--ui-font); letter-spacing: 0.08em; cursor: pointer;
}
#settings-toggle kbd { font: inherit; color: var(--ui-text-muted); margin-left: 6px; }
#settings-menu {
  width: min(420px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; box-sizing: border-box;
  padding: 16px 18px; border: 2px solid var(--ui-line); border-radius: var(--ui-radius-lg);
  background: var(--ui-surface); color: var(--ui-text); font: var(--ui-text-base)/1.4 var(--ui-font);
}
#settings-menu::backdrop { background: var(--ui-backdrop); }
#settings-menu h2 { margin: 0 0 8px; font-size: var(--ui-text-xl); letter-spacing: 0.1em; color: var(--ui-pink-text); }
#settings-menu fieldset { margin: 0 0 12px; padding: 8px 10px 10px; border: 1px solid var(--ui-line); border-radius: var(--ui-radius); }
#settings-menu legend { padding: 0 4px; font-weight: var(--ui-weight-bold); }
#settings-menu .settings-option { display: flex; align-items: flex-start; gap: 10px; min-height: 32px; padding: 4px 0; cursor: pointer; }
#settings-menu .settings-option input { width: 20px; height: 20px; margin: 2px 0 0; flex: none; accent-color: var(--ui-pink); }
#settings-menu .settings-option small { display: block; color: var(--ui-text-muted); font-size: var(--ui-text-sm); }
#settings-menu .settings-option.is-off { cursor: default; }
#settings-menu .settings-option.is-off span { color: var(--ui-text-muted); }
#settings-menu .settings-field { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 12px; font-weight: var(--ui-weight-bold); }
#settings-menu select { min-height: 36px; padding: 4px 8px; border-radius: var(--ui-radius-sm); border: 1px solid var(--ui-line-strong); background: var(--ui-surface-2); color: var(--ui-text); font: inherit; }
#settings-menu .settings-note { margin: 4px 0 0; color: var(--ui-text-muted); font-size: var(--ui-text-sm); }
#settings-menu .settings-status { min-height: 1.4em; margin: 0 0 10px; font-size: var(--ui-text-md); }
#settings-menu .settings-status.is-reload { color: var(--ui-gold); }
#settings-menu .settings-row { display: flex; gap: 8px; }
#settings-menu .settings-row button {
  flex: 1; min-height: 44px; padding: 8px 12px; border: 2px solid var(--ui-line-strong); border-radius: var(--ui-radius);
  background: var(--ui-surface-2); color: var(--ui-text); font: var(--ui-weight-medium) var(--ui-text-base) var(--ui-font); cursor: pointer;
}
#settings-menu #settings-reload { border-color: var(--ui-pink); background: var(--ui-pink); color: var(--ui-surface); }
#settings-menu #settings-reload[hidden] { display: none; }
#settings-menu #settings-progress-note { color: var(--ui-gold); margin: 0 0 8px; }
#settings-menu #settings-progress-note[hidden] { display: none; }
#settings-menu #settings-level, #settings-menu #settings-practice, #settings-menu #settings-reset, #settings-menu #settings-version, #settings-menu #settings-controls-open, #settings-menu #settings-tricks-open, #settings-reset-dialog button {
  min-height: 44px; padding: 8px 14px; border: 2px solid var(--ui-line-strong); border-radius: var(--ui-radius);
  background: var(--ui-surface-2); color: var(--ui-text); font: var(--ui-weight-medium) var(--ui-text-base) var(--ui-font); cursor: pointer;
}
#settings-menu #settings-practice { border-color: var(--ui-mint); margin-top: 4px; }
#settings-reset-dialog {
  width: min(360px, calc(100vw - 32px)); box-sizing: border-box; padding: 16px 18px;
  border: 2px solid var(--ui-gold); border-radius: var(--ui-radius-lg); background: var(--ui-surface); color: var(--ui-text); font: var(--ui-text-base)/1.4 var(--ui-font);
}
#settings-reset-dialog::backdrop { background: var(--ui-backdrop); }
#settings-reset-dialog h2 { margin: 0 0 8px; font-size: var(--ui-text-xl); color: var(--ui-gold); }
#settings-reset-dialog p { margin: 0 0 14px; }
#settings-reset-dialog .settings-row { display: flex; gap: 8px; }
#settings-reset-dialog .settings-row button { flex: 1; }
#settings-reset-dialog #settings-reset-yes { border-color: var(--ui-gold); background: var(--ui-gold); color: var(--ui-surface); }
/* Over the photo button, at the same right edge (src/shell.css moves that
   button left of the minimap). */
body:not(.touch):has(#minimap) #settings-toggle { right: calc(16px + 180px + 10px + env(safe-area-inset-right)); }
body.photo-open #settings-toggle { visibility: hidden; }
/* On a touch screen the photo button sits at the top center; this one sits
   to its right. */
body.touch #settings-toggle { bottom: auto; top: calc(30px + env(safe-area-inset-top)); right: auto; left: calc(50% + 56px); min-height: 44px; }
/* Tap targets of 44 px on a touch screen (WCAG 2.5.5). The button above
   starts 10 px higher than the photo button, so its 44 px end above the map. */
body.touch #settings-menu .settings-option, body.touch #settings-menu select { min-height: 44px; }
body.touch #settings-menu .settings-option { align-items: center; }
body.touch #settings-menu .settings-option input { margin: 0; }
`;

function el(tag, parent, props = {}) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  parent.appendChild(node);
  return node;
}

function option(parent, { type, name, value, id, title, hint }) {
  const label = el("label", parent, { className: "settings-option" });
  const input = el("input", label, { type, name, value, id });
  if (hint) input.setAttribute("aria-describedby", `${id}-hint`);
  const text = el("span", label, { textContent: title });
  const small = hint ? el("small", text, { id: `${id}-hint`, textContent: hint }) : null;
  return { label, input, text, small };
}

// running: effectiveSettings() of what runs now. choice: the menu's start
// (choiceFrom()). sources: sourcesOf(). autoQuality: the device tier.
// post(): { kind, look } of the running chain, for the live toggles.
// onSave(settings): saves. onLive(settings): applies the ink and the bloom.
// reload(keys, carry): reloads the page; `carry` is the choice when storage
// did not keep it, else null. canOpen(): false while photo mode or the
// full map is open. onChange(open). deviceMotion(): the
// prefers-reduced-motion media query now (#97). onMotion(settings) applies
// the reduced-motion choice at once. onFxTime(settings) applies the effect
// time (settings.fxTime, #502) at once. `progress` (#220), when given, adds
// "Reset progress": { saved() is false when the landmark progress does not
// reach the browser storage, onReset() clears it after the confirm }.
// `version` (#453), when given, adds the version button: the newest released
// version of src/content/changelog.js. It opens "What is new"; loadWhatsNew()
// loads that dialog (src/ui/whats-new.js) on the first open.
export function createSettingsMenu({ root = document.body, running, choice, sources, autoQuality, post = () => ({ kind: null, look: running.look }), onSave = () => {}, onLive = () => {}, onMotion = () => {}, onFxTime = () => {}, deviceMotion = () => false, reload = () => {}, canOpen = () => true, onChange = () => {}, progress = null, destination = null, switchLevel = null, onPractice = null, controls = null, tricks = null, version = null, loadWhatsNew = () => import("./whats-new.js") }) {
  if (!document.getElementById("settings-menu-style")) el("style", document.head, { id: "settings-menu-style", textContent: STYLE });

  let state = normalizeSettings(choice);
  let pending = [];
  // False after a save fails: then a reload carries the choice in the URL
  // flags, and the shadows (no URL flag) cannot apply.
  let stored = true;
  let blocked = [];

  const toggleButton = el("button", root, { id: "settings-toggle", type: "button", innerHTML: 'SETTINGS<kbd aria-hidden="true">O</kbd>', title: "Settings (O)" });
  toggleButton.setAttribute("aria-keyshortcuts", "O");
  toggleButton.setAttribute("aria-haspopup", "dialog");
  toggleButton.setAttribute("aria-controls", "settings-menu");
  toggleButton.setAttribute("aria-expanded", "false");

  const dialog = el("dialog", root, { id: "settings-menu" });
  dialog.setAttribute("aria-labelledby", "settings-title");
  el("h2", dialog, { id: "settings-title", textContent: "SETTINGS" });

  if (switchLevel) {
    const level = el("fieldset", dialog);
    el("legend", level, { textContent: "Location" });
    const go = el("button", level, { type: "button", id: "settings-level", textContent: `New run · ${destination}` });
    go.addEventListener("click", switchLevel);
    if (onPractice) {
      const practice = el("button", level, { type: "button", id: "settings-practice", textContent: "Practice park · Combo lesson" });
      practice.addEventListener("click", onPractice);
      el("p", level, { className: "settings-note", textContent: "Learn three moves without a timer. Skip or retry anytime." });
    }
  }

  const tierSet = el("fieldset", dialog, { id: "settings-quality" });
  el("legend", tierSet, { textContent: "Render quality" });
  const tierInputs = {};
  const autoTier = option(tierSet, { type: "radio", name: "settings-quality", value: "auto", id: "settings-quality-auto", title: `Auto: ${TIER_TEXT[autoQuality][0]}`, hint: "The tier the game picked for this device." });
  tierInputs.auto = autoTier.input;
  for (const t of TIERS) tierInputs[t] = option(tierSet, { type: "radio", name: "settings-quality", value: t, id: `settings-quality-${t}`, title: TIER_TEXT[t][0], hint: TIER_TEXT[t][1] }).input;
  const tierNote = el("p", tierSet, { className: "settings-note", id: "settings-quality-note" });

  const lookSet = el("fieldset", dialog, { id: "settings-look" });
  el("legend", lookSet, { textContent: "Look" });
  const lookInputs = { auto: option(lookSet, { type: "radio", name: "settings-look", value: "auto", id: "settings-look-auto", title: "Auto" }) };
  for (const l of ["toon", "pbr"]) lookInputs[l] = option(lookSet, { type: "radio", name: "settings-look", value: l, id: `settings-look-${l}`, title: LOOK_TEXT[l] });
  const lookNote = el("p", lookSet, { className: "settings-note", id: "settings-look-note" });

  const pedsField = el("div", dialog, { className: "settings-field" });
  el("label", pedsField, { htmlFor: "settings-peds", textContent: "Walkers" });
  const peds = el("select", pedsField, { id: "settings-peds" });
  const pedsAuto = el("option", peds, { value: "auto" });
  for (const n of PED_CHOICES) el("option", peds, { value: String(n), textContent: n === 0 ? "None" : String(n) });
  const pedsNote = el("p", dialog, { className: "settings-note", id: "settings-peds-note" });
  pedsNote.style.margin = "-8px 0 12px";
  peds.setAttribute("aria-describedby", "settings-peds-note");

  const fxSet = el("fieldset", dialog, { id: "settings-effects" });
  el("legend", fxSet, { textContent: "Effects" });
  const fx = {
    shadows: option(fxSet, { type: "checkbox", name: "shadows", value: "on", id: "settings-shadows", title: "Shadows", hint: "Sun shadows. Applies after a reload." }),
    ink: option(fxSet, { type: "checkbox", name: "ink", value: "on", id: "settings-ink", title: "Ink outlines", hint: "Applies at once." }),
    bloom: option(fxSet, { type: "checkbox", name: "bloom", value: "on", id: "settings-bloom", title: "Bloom", hint: "Applies at once." }),
    // #97 (MOB-11): the camera shake, the wider view at speed, the beat
    // pulse motion and the comic effects. The sounds stay.
    reduceMotion: option(fxSet, { type: "checkbox", name: "reduce-motion", value: "on", id: "settings-reduce-motion", title: "Reduce motion", hint: "Applies at once." }),
  };

  // The effect time (#502): smooth or stepped. It applies at once.
  const fxTimeSet = el("fieldset", dialog, { id: "settings-fx-time" });
  el("legend", fxTimeSet, { textContent: FX_TIME_TEXT.legend });
  const fxTimeInputs = {};
  for (const mode of ["smooth", "stepped"]) fxTimeInputs[mode] = option(fxTimeSet, { type: "radio", name: "settings-fx-time", value: mode, id: `settings-fx-time-${mode}`, title: FX_TIME_TEXT[mode][0], hint: FX_TIME_TEXT[mode][1] }).input;
  const fxTimeNote = el("p", fxTimeSet, { className: "settings-note", id: "settings-fx-time-note" });

  // Controls (#328): a button that opens the Controls screen
  // (src/ui/remap-screen.js): the remap, One-button tricks, Relaxed timing.
  let controlsButton = null;
  if (controls) {
    const controlsSet = el("fieldset", dialog, { id: "settings-controls" });
    el("legend", controlsSet, { textContent: "Controls" });
    controlsButton = el("button", controlsSet, { id: "settings-controls-open", type: "button", className: "settings-controls-open", textContent: "Keys, buttons, and tricks" });
    controlsButton.setAttribute("aria-haspopup", "dialog");
  }

  // The trick list (#330, docs/ux/trick-hud.md 9.1): a button that closes
  // this dialog and opens the trick list dialog. `tricks.open()` opens it.
  let tricksButton = null;
  if (tricks) {
    const tricksSet = controlsButton ? controlsButton.parentElement : el("fieldset", dialog, { id: "settings-controls" });
    if (!controlsButton) el("legend", tricksSet, { textContent: "Controls" });
    tricksButton = el("button", tricksSet, { id: "settings-tricks-open", type: "button", className: "settings-controls-open", textContent: "Trick list" });
    tricksButton.style.marginLeft = controlsButton ? "8px" : "0";
    tricksButton.setAttribute("aria-haspopup", "dialog");
  }

  // Progress (#220): the notice when the storage fails, and "Reset progress"
  // with its own confirm dialog. Cancel (or Escape) changes nothing.
  let progressNote = null;
  let resetButton = null;
  let resetDialog = null;
  if (progress) {
    const progressSet = el("fieldset", dialog, { id: "settings-progress" });
    el("legend", progressSet, { textContent: PROGRESS_TEXT.legend });
    progressNote = el("p", progressSet, { className: "settings-note", id: "settings-progress-note", textContent: PROGRESS_TEXT.notSaved });
    progressNote.setAttribute("role", "note");
    resetButton = el("button", progressSet, { id: "settings-reset", type: "button", textContent: PROGRESS_TEXT.reset });
    resetButton.setAttribute("aria-haspopup", "dialog");
    resetDialog = el("dialog", root, { id: "settings-reset-dialog" });
    resetDialog.setAttribute("role", "alertdialog");
    resetDialog.setAttribute("aria-labelledby", "settings-reset-title");
    resetDialog.setAttribute("aria-describedby", "settings-reset-text");
    el("h2", resetDialog, { id: "settings-reset-title", textContent: PROGRESS_TEXT.confirmTitle });
    el("p", resetDialog, { id: "settings-reset-text", textContent: PROGRESS_TEXT.confirm });
    const confirmRow = el("div", resetDialog, { className: "settings-row" });
    const yes = el("button", confirmRow, { id: "settings-reset-yes", type: "button", textContent: PROGRESS_TEXT.yes });
    const no = el("button", confirmRow, { id: "settings-reset-no", type: "button", textContent: PROGRESS_TEXT.no });
    resetButton.addEventListener("click", () => {
      if (resetDialog.open) return;
      resetDialog.returnValue = "";
      resetDialog.showModal();
      // Cancel has the focus first: a stray Enter changes nothing.
      no.focus();
    });
    yes.addEventListener("click", () => resetDialog.close("reset"));
    no.addEventListener("click", () => resetDialog.close("cancel"));
    resetDialog.addEventListener("close", () => {
      if (resetDialog.returnValue === "reset") {
        progress.onReset();
        say(PROGRESS_TEXT.done, false);
      }
      show();
      if (dialog.open) resetButton.focus();
    });
    // Keys in the confirm stay in it (the menu, the game and the map do not
    // see them). Escape cancels.
    resetDialog.addEventListener("keydown", (e) => e.stopPropagation());
    resetDialog.addEventListener("keyup", (e) => e.stopPropagation());
  }

  // About (#453): the version, and the "What is new" list over this dialog.
  // The close button, Back and Escape close the list; the settings stay open
  // and the focus comes back to this button.
  let versionButton = null;
  let whatsNew = null;
  let whatsNewLoading = false;
  if (version) {
    const aboutSet = el("fieldset", dialog, { id: "settings-about" });
    el("legend", aboutSet, { textContent: VERSION_TEXT.legend });
    versionButton = el("button", aboutSet, { id: "settings-version", type: "button", textContent: VERSION_TEXT.button(version) });
    versionButton.setAttribute("aria-label", VERSION_TEXT.label(version));
    versionButton.setAttribute("aria-haspopup", "dialog");
    versionButton.addEventListener("click", async () => {
      if (whatsNewLoading || whatsNew?.isOpen) return;
      if (!whatsNew) {
        whatsNewLoading = true;
        versionButton.setAttribute("aria-busy", "true");
        try {
          const mod = await loadWhatsNew();
          whatsNew = mod.createWhatsNew({ root, onClose: () => dialog.open && versionButton.focus() });
          // The dialog exists now: aria-controls must name an element of the page.
          versionButton.setAttribute("aria-controls", "whats-new");
        } catch {
          say(VERSION_TEXT.failed, true);
        } finally {
          whatsNewLoading = false;
          versionButton.removeAttribute("aria-busy");
        }
      }
      if (whatsNew && dialog.open) whatsNew.open();
    });
  }

  const status = el("p", dialog, { className: "settings-status", id: "settings-status" });
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const row = el("div", dialog, { className: "settings-row" });
  const reloadButton = el("button", row, { id: "settings-reload", type: "button", textContent: "Reload now", hidden: true });
  const closeButton = el("button", row, { id: "settings-close", type: "button", textContent: "Close" });

  const urlNote = (key) => (sources[key] === "url" ? "The page address set this. A reload from here uses your choice." : "");

  function show() {
    const next = effectiveSettings(state, autoQuality);
    const nextAuto = effectiveSettings({ ...state, look: "auto", peds: "auto", shadows: "auto" }, autoQuality);
    for (const [k, input] of Object.entries(tierInputs)) input.checked = state.quality === k;
    tierNote.textContent = urlNote("quality");
    tierNote.hidden = !tierNote.textContent;
    for (const [k, o] of Object.entries(lookInputs)) o.input.checked = state.look === k;
    lookInputs.auto.text.textContent = `Auto: ${nextAuto.look === "pbr" ? "PBR" : "Toon"}`;
    lookNote.textContent = urlNote("look");
    lookNote.hidden = !lookNote.textContent;
    pedsAuto.textContent = `Auto (${tierPeds(next.quality)})`;
    peds.value = state.peds === "auto" ? "auto" : String(state.peds);
    if (peds.value !== String(state.peds) && state.peds !== "auto") {
      // A count from the URL that is not in the list.
      el("option", peds, { value: String(state.peds), textContent: String(state.peds) });
      peds.value = String(state.peds);
    }
    pedsNote.textContent = urlNote("peds");
    pedsNote.hidden = !pedsNote.textContent;

    fx.shadows.input.checked = next.shadows;
    const device = deviceMotion();
    for (const [k, input] of Object.entries(fxTimeInputs)) input.checked = state.fxTime === k;
    fxTimeNote.textContent = [sources.fxTime === "url" ? FX_TIME_TEXT.url : "", effectiveReducedMotion(state.reduceMotion, device) ? FX_TIME_TEXT.reduced : ""].filter(Boolean).join(" ");
    fxTimeNote.hidden = !fxTimeNote.textContent;
    fx.reduceMotion.input.checked = effectiveReducedMotion(state.reduceMotion, device);
    fx.reduceMotion.small.textContent = `No camera shake, wider view, beat pulse motion or comic effects. Sounds stay. ${state.reduceMotion === "auto" ? `Follows your device (${device ? "on" : "off"}).` : "Your choice."} Applies at once.`;
    // The live toggles need the matching pass in the running chain.
    const p = post();
    const live = liveToggles(p.kind, p.look);
    for (const key of ["ink", "bloom"]) {
      const o = fx[key];
      o.input.checked = state[key];
      o.input.disabled = !live[key];
      o.label.classList.toggle("is-off", !live[key]);
      o.small.textContent = live[key] ? "Applies at once." : key === "bloom" ? "Needs the High tier." : p.look === "pbr" && p.kind === "full" ? "The PBR look has no ink outlines." : "Needs the Phone or High tier.";
    }

    const wanted = reloadKeys(running, next);
    pending = applicableKeys(wanted, stored);
    blocked = wanted.filter((k) => !pending.includes(k));
    reloadButton.hidden = pending.length === 0;
    if (progressNote) progressNote.hidden = progress.saved() !== false;
    toggleButton.setAttribute("aria-expanded", String(dialog.open));
  }

  function say(text, reload) {
    status.textContent = text;
    status.classList.toggle("is-reload", Boolean(reload));
  }

  function change(patch, key) {
    state = normalizeSettings({ ...state, ...patch });
    const saved = onSave(state) !== false;
    stored = saved;
    if (key === "ink" || key === "bloom") onLive(state);
    if (key === "reduceMotion") onMotion(state);
    if (key === "fxTime") onFxTime(state);
    show();
    const note = saved ? "Saved." : "Your browser does not keep settings, so this lasts for this page only.";
    const list = blocked.map((k) => KEY_TEXT[k]).join(", ");
    const cannot = blocked.length ? ` ${list[0].toUpperCase()}${list.slice(1)} cannot apply without saved settings.` : "";
    if (pending.length) say(`${note} Reload to apply ${pending.map((k) => KEY_TEXT[k]).join(", ")}.${cannot}`, true);
    else say(`${note}${cannot || " Applied."}`, Boolean(cannot));
  }

  function open() {
    if (dialog.open || !canOpen()) return;
    say("", false);
    show();
    dialog.showModal();
    onChange(true);
    show();
  }
  function close() {
    if (!dialog.open) return;
    if (resetDialog?.open) resetDialog.close("cancel");
    whatsNew?.close();
    dialog.close();
  }
  function toggle() {
    if (dialog.open) close();
    else open();
  }

  for (const [k, input] of Object.entries(tierInputs)) input.addEventListener("change", () => input.checked && change({ quality: k }, "quality"));
  for (const [k, o] of Object.entries(lookInputs)) o.input.addEventListener("change", () => o.input.checked && change({ look: k }, "look"));
  peds.addEventListener("change", () => change({ peds: peds.value === "auto" ? "auto" : Number(peds.value) }, "peds"));
  fx.shadows.input.addEventListener("change", () => {
    const def = effectiveSettings({ ...state, shadows: "auto" }, autoQuality).shadows;
    change({ shadows: fx.shadows.input.checked === def ? "auto" : fx.shadows.input.checked }, "shadows");
  });
  for (const [k, input] of Object.entries(fxTimeInputs)) input.addEventListener("change", () => input.checked && change({ fxTime: k }, "fxTime"));
  fx.reduceMotion.input.addEventListener("change", () => change({ reduceMotion: reduceMotionChoice(fx.reduceMotion.input.checked, deviceMotion()) }, "reduceMotion"));
  for (const key of ["ink", "bloom"]) fx[key].input.addEventListener("change", () => change({ [key]: fx[key].input.checked }, key));

  toggleButton.addEventListener("click", () => toggle());
  controlsButton?.addEventListener("click", () => {
    close();
    controls.open();
  });
  tricksButton?.addEventListener("click", () => {
    close();
    tricks.open();
  });
  closeButton.addEventListener("click", () => close());
  reloadButton.addEventListener("click", () => reload(pending, stored ? null : { ...state }));
  // The browser closes the dialog on Escape ("cancel") and returns the focus
  // to the button that opened it.
  dialog.addEventListener("close", () => {
    show();
    onChange(false);
    toggleButton.focus();
  });
  // Keys in the menu stay in the menu: the game, photo mode and the map do
  // not see them. O closes it.
  dialog.addEventListener("keydown", (e) => {
    if (e.code === SETTINGS_KEY_CODE && !e.repeat && !(e.ctrlKey || e.metaKey || e.altKey)) {
      e.preventDefault();
      close();
    }
    e.stopPropagation();
  });
  dialog.addEventListener("keyup", (e) => e.stopPropagation());
  window.addEventListener("keydown", (e) => {
    if (e.code !== SETTINGS_KEY_CODE || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")) return;
    e.preventDefault();
    toggle();
  });
  show();

  return {
    // The Controls screen also stops the game.
    get isOpen() {
      return dialog.open || Boolean(controls?.isOpen);
    },
    get state() {
      return { ...state };
    },
    get pending() {
      return [...pending];
    },
    // The progress part (#220): the notice and the confirm dialog.
    get progress() {
      return progress ? { notSaved: !progressNote.hidden, confirmOpen: resetDialog.open } : null;
    },
    // The version on screen and "What is new" (#453). loaded is false until
    // the first open loads the list.
    get whatsNew() {
      return version ? { version, loaded: Boolean(whatsNew), open: Boolean(whatsNew?.isOpen) } : null;
    },
    open,
    close,
    toggle,
  };
}
