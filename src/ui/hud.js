// HUD: combo string, pending score and multiplier, banked score, style
// meter, balance meter while grinding. Plain DOM, updated once per frame
// from the run state. The simulation never sees this.

import { TRICK } from "../sim/skate/constants.js";
import { danceNamed } from "../sim/skate/tricks.js";
import { formatClock } from "../sim/skate/goals.js";
import { isCompact, startHint } from "./layout.js";
import { nearEdge } from "../level/edge-fence.js";
import { createHudGoals } from "./hud-goals.js";
import { TRICK_LINE, beatPips, createChip, holdBar, stepChip, trickLine } from "./trick-hud-text.js";

// The hint near the level edge fence (#229).
export const EDGE_HINT = "Edge of the map. Turn around and keep skating.";

// The style meter label, and the label when the signature move is ready
// (#97, MOB-12). The ready label has a text and a star shape, so the cue
// does not need color vision. The full bar also gets stripes (shell.css).
export const STYLE_LABEL = "STYLE";
export const STYLE_READY_LABEL = "\u2605 READY";

export function styleLabel(ready) {
  return ready ? STYLE_READY_LABEL : STYLE_LABEL;
}

// Pure: the beat pulse at a beat phase (0 at the beat, 1 just before the
// next). The ring flashes and grows on each beat. With reduced motion
// (#97, MOB-11) it does not grow; it only gets brighter and darker, so the
// beat still shows.
export function pulseLook(beatPhase, reducedMotion = false) {
  const fade = 1 - beatPhase;
  return { opacity: 0.25 + 0.75 * fade * fade, scale: reducedMotion ? 1 : 1 + 0.6 * fade * fade };
}

// The "+N" of a banked combo shows for BANKED_SHOW_MS, then fades out in
// BANKED_FADE_MS (the opacity transition in shell.css), then goes (#269).
export const BANKED_SHOW_MS = 2500;
export const BANKED_FADE_MS = 400;

// Pure: the "+N" line after a bank. `bankedAt` is the time of the bank, or
// null before the first bank. Returns { text, fade }.
export function bankedLine(lastBanked, bankedAt, nowMs, showMs = BANKED_SHOW_MS, fadeMs = BANKED_FADE_MS) {
  if (!(lastBanked > 0) || bankedAt === null) return { text: "", fade: false };
  const age = nowMs - bankedAt;
  if (age >= showMs + fadeMs) return { text: "", fade: false };
  return { text: `+${lastBanked.toLocaleString("en-US")}`, fade: age >= showMs };
}

// The short reason when a dance press does not count (#264). The keys are
// the reasons of the skater (src/sim/skate/skater.js, `refused`).
export const REFUSED_TEXT = {
  air: "Dance on the ground, not in the air",
  grind: "Dance after the grind",
  slow: "Roll faster to dance",
};
export const REFUSED_SHOW_MS = 1400;

// Pure: the reason text of a refusal, or null.
export function refusedText(refused) {
  return refused ? (REFUSED_TEXT[refused.reason] ?? null) : null;
}

function el(tag, className, parent) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  parent.appendChild(node);
  return node;
}

// `touch` is true when the touch controls show: the hints name a tap.
// `fence` is the level edge fence (src/level/edge-fence.js), or null.
// `reducedMotion()` is true when the beat pulse must not move (#97).
// `goalDef` is the goal definition of the level, or null for free skate.
// `tour` is true in a tour (#260): the timer place reads TOUR_LABEL.
export const TOUR_LABEL = "TOUR";
// `oneButton()` is true in one-button mode (R12.1): no arrows on the trick
// line and the chip, and no Busy cue (docs/ux/trick-hud.md 5.1, 6.1).
export function createHud(root, { onCards = null, touch = false, fence = null, reducedMotion = () => false, goalDef = null, tour = false, oneButton = () => false } = {}) {
  root.innerHTML = "";
  // The score and the run timer (M1-05) share the top line.
  const top = el("div", "hud-top", root);
  const score = el("div", "hud-score", top);
  score.id = "hud-score";
  const timer = el("div", "hud-timer", top);
  timer.id = "hud-timer";
  timer.hidden = true;
  // The round goals and the confirmation of a met goal (#268).
  const roundGoals = createHudGoals(top, root, { onCards });
  const combo = el("div", "hud-combo", root);
  combo.id = "hud-combo";
  const pending = el("div", "hud-pending", root);
  pending.id = "hud-pending";
  // E1 (docs/ux/trick-hud.md 5): the fold and the links, then the
  // multiplier in bold.
  const comboText = document.createTextNode("");
  const comboMult = document.createElement("b");
  comboMult.className = "hud-mult";
  // The nodes go in at the first line (an empty line has no child nodes).

  // E2 and E3 (6): the chip text, the hold bar of a grab, the beat pips of
  // a dance. The text is the only text node of #hud-tag.
  const tag = el("div", "hud-tag", root);
  tag.id = "hud-tag";
  tag.dataset.look = "";
  const tagText = el("span", "hud-tag-text", tag);
  const hold = el("div", "hud-hold", tag);
  hold.id = "hud-hold";
  hold.hidden = true;
  const holdFill = el("div", "hud-hold-fill", hold);
  const pips = el("div", "hud-pips", tag);
  pips.id = "hud-pips";
  pips.hidden = true;
  const pulse = el("div", "hud-pulse", root);
  pulse.id = "hud-pulse";
  const hint = el("div", "hud-hint", root);
  hint.id = "hud-hint";
  hint.textContent = startHint(touch);
  const edge = el("div", "hud-hint hud-edge", root);
  edge.id = "hud-edge";
  edge.textContent = EDGE_HINT;
  edge.hidden = true;
  // A one-time line from the game, for example the look step-down (#246).
  const notice = el("div", "hud-hint hud-notice", root);
  notice.id = "hud-notice";
  notice.setAttribute("role", "status");
  notice.hidden = true;
  let noticeTimer = null;
  // The round line (#260): why the input stops at the end of a timed round.
  // It uses the notice line, and stays until status(null).
  let statusText = null;
  // The goal line of landmark discovery (#219): the challenge of the nearest
  // Found spot. The text is plain text from the data file (textContent).
  const goal = el("div", "hud-hint hud-goal", root);
  goal.id = "hud-goal";
  goal.hidden = true;

  const styleWrap = el("div", "hud-meter hud-style", root);
  const styleText = el("span", "hud-label", styleWrap);
  styleText.id = "hud-style-label";
  styleText.textContent = STYLE_LABEL;
  const styleBar = el("div", "hud-bar", styleWrap);
  const styleFill = el("div", "hud-fill", styleBar);
  styleFill.id = "hud-style-fill";

  const balanceWrap = el("div", "hud-meter hud-balance", root);
  balanceWrap.id = "hud-balance";
  el("span", "hud-label", balanceWrap).textContent = "BALANCE";
  const balanceBar = el("div", "hud-bar", balanceWrap);
  const balanceDot = el("div", "hud-dot", balanceBar);
  balanceDot.id = "hud-balance-dot";

  let chipState = createChip();
  let seenSeq = 0;
  let seenRefused = 0;
  let seenIgnored = 0;
  let seenBails = 0;
  let comboKey = "";
  const setCombo = (body, mult) => {
    const key = `${body}\u0000${mult}`;
    if (key === comboKey) return;
    comboKey = key;
    comboText.data = body;
    comboMult.textContent = mult;
    // An empty line has no child nodes, so .hud-combo:empty hides its pill.
    if (!body && !mult) combo.replaceChildren();
    else if (combo.firstChild !== comboText || comboMult.parentNode !== combo) combo.replaceChildren(comboText, comboMult);
  };
  // The time of the last bank: the combo was active, and now it is not.
  let wasActive = false;
  let bankedAt = null;

  return {
    // `goals` is the goal state (src/sim/skate/goals.js), or null for free skate.
    // `goalLine` is the landmark goal line (src/landmarks/play.js), or null.
    update(run, nowMs = performance.now(), beatPhase = null, goals = null, goalLine = null, holdGoals = false) {
      if (goal.hidden !== !goalLine) goal.hidden = !goalLine;
      if (goalLine && goal.textContent !== goalLine) goal.textContent = goalLine;
      const c = run.combo;
      timer.hidden = !goals && !tour;
      if (!goals && tour && timer.textContent !== TOUR_LABEL) timer.textContent = TOUR_LABEL;
      roundGoals.update(goals ? goalDef : null, goals, nowMs, holdGoals);
      if (goals) {
        timer.textContent = formatClock(goals.timeLeft);
        timer.dataset.low = goals.timeLeft <= 10 ? "1" : "0";
      }
      score.textContent = (goals?.score ?? c.score).toLocaleString("en-US");
      const compact = isCompact(window.innerWidth, window.innerHeight);
      const ob = Boolean(oneButton());
      // A bail banks at multiplier 1: its "+N" has a dashed border (5.2).
      if ((c.bails ?? 0) !== seenBails) {
        seenBails = c.bails ?? 0;
        combo.dataset.bail = "1";
      }
      if (c.active) {
        // The links use the HUD short form of their names (#335).
        const line = trickLine(c.links, { ...(compact ? TRICK_LINE.compact : TRICK_LINE.desktop), oneButton: ob, multiplier: c.multiplier });
        setCombo(`${line.fold}${line.body}`, line.mult);
        pending.textContent = c.pending.toLocaleString("en-US");
        combo.dataset.active = "1";
        combo.dataset.fade = "0";
        combo.dataset.bail = "0";
        bankedAt = null;
      } else {
        if (wasActive) bankedAt = nowMs;
        const line = bankedLine(c.lastBanked, bankedAt, nowMs);
        setCombo(line.text, "");
        if (!line.text) combo.dataset.bail = "0";
        combo.dataset.rm = reducedMotion() ? "1" : "0";
        combo.dataset.fade = line.fade ? "1" : "0";
        pending.textContent = "";
        combo.dataset.active = "0";
      }
      wasActive = c.active;
      styleFill.style.width = `${Math.round(c.style * 100)}%`;
      styleWrap.dataset.ready = c.signatureReady ? "1" : "0";
      const label = styleLabel(c.signatureReady);
      if (styleText.textContent !== label) styleText.textContent = label;

      const s = run.skater;
      edge.hidden = !nearEdge(fence, s.position[0], s.position[2]);
      if (s.state === "grind" && s.grind) {
        balanceWrap.style.display = "";
        balanceDot.style.left = `${50 + Math.max(-1, Math.min(1, s.grind.balance)) * 48}%`;
      } else {
        balanceWrap.style.display = "none";
      }

      // E2: the live trick chip (docs/ux/trick-hud.md 6.1). moveSeq counts
      // every scored move, so a move on any tick of a multi-tick frame still
      // shows. The times are on the wall clock (`nowMs`), so the PERFECT hit
      // stop (#338) does not make a tag longer or shorter.
      const last = run.moveSeq !== seenSeq ? run.lastMove : null;
      seenSeq = run.moveSeq;
      const refused = s.refused && s.refused.seq !== seenRefused ? refusedText(s.refused) : null;
      seenRefused = s.refused?.seq ?? 0;
      const ignored = s.ignored && s.ignored.seq !== seenIgnored ? s.ignored : null;
      seenIgnored = s.ignored?.seq ?? 0;
      const step = stepChip(chipState, { nowMs, trick: s.trick ?? null, manual: s.manual ?? null, move: last, ignored, refused, compact, oneButton: ob, capMeters: TRICK.manualCapMeters });
      chipState = step.state;
      const chip = step.chip;
      if (chip) {
        if (tagText.textContent !== chip.text) tagText.textContent = chip.text;
        tag.dataset.look = chip.look;
        tag.dataset.beat = chip.look === "perfect" ? "PERFECT" : chip.look === "good" ? "GOOD" : "";
        tag.dataset.refused = chip.look === "refused" ? "1" : "0";
      }
      tag.dataset.shown = chip ? "1" : "0";
      tag.style.opacity = chip ? "1" : "0";
      // E3: the hold bar of a grab (6.2), the beat pips of a dance (6.3).
      const bar = chip && chip.look === "progress" ? holdBar(s.trick, s.grab?.hold, TRICK.holdCap) : null;
      hold.hidden = !bar;
      if (bar) {
        holdFill.style.width = `${Math.round(bar.fill * 100)}%`;
        hold.dataset.capped = bar.capped ? "1" : "0";
      }
      const beats = s.style ? (danceNamed(s.style.name)?.beats ?? null) : null;
      const pip = chip && (chip.look === "progress" || chip.look === "busy") && s.trick?.kind === "dance" ? beatPips(s.style, beats) : null;
      pips.hidden = !pip;
      if (pip) {
        if (pips.childElementCount !== pip.total) {
          pips.replaceChildren();
          for (let i = 0; i < pip.total; i += 1) el("span", "hud-pip", pips);
        }
        for (let i = 0; i < pip.total; i += 1) pips.children[i].dataset.past = i < pip.past ? "1" : "0";
      }

      // Beat pulse: a ring that flashes on each beat and fades through the beat.
      // Browsers start audio only after a key or a click, and a gamepad
      // press does not count, so the hint stays until the beat runs.
      hint.style.display = beatPhase === null ? "" : "none";
      if (beatPhase === null) {
        pulse.style.display = "none";
      } else {
        pulse.style.display = "";
        const look = pulseLook(beatPhase, reducedMotion());
        pulse.style.opacity = String(look.opacity);
        pulse.style.transform = `scale(${look.scale})`;
      }
    },
    // Shows one plain line for `ms`, then hides it.
    notice(text, ms = 6000) {
      if (statusText) return;
      notice.textContent = text;
      notice.hidden = false;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        notice.hidden = true;
      }, ms);
    },
    // Shows the round line (#260) until the next call with null. While it
    // shows, it takes the place of a notice.
    status(text) {
      statusText = text || null;
      clearTimeout(noticeTimer);
      notice.textContent = statusText ?? "";
      notice.hidden = !statusText;
      notice.dataset.round = statusText ? "1" : "0";
    },
    elements: { score, timer, roundGoals: roundGoals.elements.list, goalMet: roundGoals.elements.met, combo, pending, tag, tagText, hold, pips, pulse, edge, notice, goal, styleWrap, styleText, styleFill, balanceWrap, balanceDot },
  };
}
