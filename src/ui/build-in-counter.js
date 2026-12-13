// The counter of the build-in (src/render/build-in.js): the level name and
// the number of buildings that have landed. It shows while the buildings
// land, holds the full count for a moment, and then fades out.

const STYLE = `
#build-in-counter {
  position: fixed; left: 50%; top: calc(52px + env(safe-area-inset-top));
  transform: translateX(-50%); z-index: 6; pointer-events: none;
  padding: 6px 14px; border-radius: var(--ui-radius-pill);
  background: var(--ui-pill); color: var(--ui-white);
  font-family: var(--ui-font); font-size: var(--ui-text-md); font-weight: var(--ui-weight-medium); line-height: 1.2;
  letter-spacing: 0.02em; white-space: nowrap;
  font-variant-numeric: tabular-nums;
  transition: opacity 0.6s ease;
}
#build-in-counter.done { opacity: 0; }
#build-in-counter .count { color: var(--ui-gold); }
`;

// The short name of a level: its title up to the first colon.
export function shortLevelName(title) {
  return String(title ?? "").split(":")[0].trim();
}

// The counter text. Pure.
export function counterText(name, landed, total) {
  const n = landed.toLocaleString("en-US");
  const word = total === 1 ? "building" : "buildings";
  return { name, count: n, rest: `/ ${total.toLocaleString("en-US")} ${word}` };
}

// `hold`: the seconds the full count shows before the fade.
export function createBuildInCounter({ name, total, parent = document.body, hold = 1.2 } = {}) {
  if (!document.getElementById("build-in-counter-style")) {
    const style = document.createElement("style");
    style.id = "build-in-counter-style";
    style.textContent = STYLE;
    document.head.append(style);
  }
  const el = document.createElement("div");
  el.id = "build-in-counter";
  el.setAttribute("aria-live", "off");
  const label = document.createElement("span");
  const count = document.createElement("span");
  count.className = "count";
  const rest = document.createElement("span");
  el.append(label, " ", count, " ", rest);
  parent.append(el);
  let shown = -1;
  let fullAt = null;
  return {
    el,
    // `seconds`: the build-in clock.
    update(landed, seconds) {
      if (landed !== shown) {
        const t = counterText(name, landed, total);
        label.textContent = t.name;
        count.textContent = t.count;
        rest.textContent = t.rest;
        shown = landed;
      }
      if (landed >= total && fullAt === null) fullAt = seconds;
      if (fullAt !== null && seconds - fullAt > hold) el.classList.add("done");
    },
    get done() {
      return el.classList.contains("done");
    },
    remove() {
      el.remove();
    },
  };
}
