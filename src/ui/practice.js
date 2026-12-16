// The practice line starts facing the first rail. Scoring stays with stepRun.
// Only the lesson opts in to this start, leaving free skate and replays alone.
import { promptFor } from "./teach-steps.js";

export const PRACTICE_START = { position: [-28, 0, -2], yaw: 0 };
export const PRACTICE_RAIL = "rail-straight";
export const startPractice = () => ({ step: "push" });

// Read the actual links. A rail scores on exit, an air on landing and a
// dance at its end. A roll off the rail also earns an air, but isn't a jump.
export function stepPractice(state, s, combo, rail) {
  const { step } = state;
  if (step === "retry" || step === "done") return state;
  if (s.justFell || s.respawned) return { step: "retry", hint: "Jump before you lose balance" };
  if (step === "push" || step === "grind") {
    if (s.justSnapped && s.grind.id === rail.id) return { step: "jump" };
    if (s.position[0] > rail.points.at(-1)[0]) return { step: "retry", hint: "Ride straight and grind at the rail" };
    if (step === "push" && s.speed > 1) return { step: "grind" };
  } else if (step === "jump" && s.justExited) {
    if (s.exitReason !== "jump") return { step: "retry", hint: "Jump off the rail before the end" };
    return { step: "land", first: combo.links.length - 1 };
  } else if (step === "land" && s.justLanded) {
    return { ...state, step: "dance" };
  } else if (step === "dance") {
    if (!combo.active) return { step: "retry", hint: "Tap dance as soon as you land" };
    const railLink = combo.links[state.first];
    const hop = combo.links[state.first + 1];
    const dance = combo.links[state.first + 2];
    if (railLink?.move === "grind" && hop?.move === "air" && dance?.move === "style") {
      return { step: "linked", links: combo.links.length };
    }
    if (dance) return { step: "retry", hint: "Release grind and dance on landing" };
    if (s.style && !state.dancing) return { ...state, dancing: true };
    if (!s.style && state.dancing) return { ...state, dancing: false };
  } else if (step === "linked") {
    if (!combo.active) return { step: "done", links: state.links, points: combo.lastBanked };
    if (combo.links.length !== state.links) return { ...state, links: combo.links.length };
  }
  return state;
}

export function practicePrompt(state, kind, bindings, { oneButton }) {
  const { step, links, points } = state;
  const icon = (move) => promptFor(move, kind, bindings).icons.slice(0, 1);
  const grind = icon(oneButton ? "dance" : "grind");
  const jump = icon("jump");
  const dance = icon("dance");
  const cue = (title, hint, icons = [], count = "") => ({ step, title, hint, icons, count });
  switch (step) {
    case "push": return cue("Push straight", "Grind → Jump → Dance", icon("push"), "Combo");
    case "grind": return cue("Hold to grind", kind === "touch" ? "Then tap JUMP" : `Then jump with ${jump[0]?.label ?? "JUMP"}`, grind, "1 / 3");
    case "jump": return cue("Jump off now", `Release ${grind[0]?.label ?? "GRIND"}`, jump, "2 / 3");
    case "land": return cue("Get ready to dance", "Wait for touchdown", dance, "3 / 3");
    case "dance": return state.dancing ? cue("Keep rolling", "Finish the dance", [], "3 / 3") : cue("Dance now", "Tap as you roll", dance, "3 / 3");
    case "retry": return cue("Try the line again", state.hint);
    case "linked": return cue(`${links}-link combo!`, "Coast to bank it");
    case "done": return cue(`${links}-link combo!`, `${points.toLocaleString("en-US")} points banked`);
  }
}
