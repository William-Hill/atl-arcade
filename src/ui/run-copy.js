import { runLink } from "../run-link.js";

export function createRunCopy(card, level) {
  const group = document.createElement("div");
  card.append(group);
  group.addEventListener("keydown", (event) => event.stopPropagation());

  return (score) => {
    group.replaceChildren();
    const run = runLink(level, score);
    if (!run) return;

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "results-copy";
    copy.textContent = "Copy run link";
    copy.setAttribute("aria-live", "polite");
    group.append(copy);
    copy.onclick = async (event) => {
      event.stopPropagation();
      try {
        await navigator.clipboard.writeText(run.url);
        copy.textContent = "Run link copied";
      } catch {
        if (!group.contains(copy)) return;
        const field = document.createElement("input");
        field.readOnly = true;
        field.className = "results-copy";
        field.setAttribute("aria-label", "Run link to copy");
        field.value = run.url;
        group.replaceChildren(field);
        field.select();
      }
    };
  };
}
