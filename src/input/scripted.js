// Scripted input: a list of { frames, input } entries played back one fixed
// tick at a time. Pure. Playwright and Vitest drive the controller with it,
// so no real keyboard or gamepad is needed.

export function createScriptPlayer(script) {
  const entries = script.map((e) => ({ frames: Math.max(0, Math.floor(e.frames ?? 0)), input: e.input ?? {} }));
  let index = 0;
  let left = entries.length ? entries[0].frames : 0;
  while (index < entries.length && left === 0) {
    index += 1;
    left = index < entries.length ? entries[index].frames : 0;
  }
  const total = entries.reduce((n, e) => n + e.frames, 0);
  let played = 0;

  return {
    get done() {
      return index >= entries.length;
    },
    get played() {
      return played;
    },
    get total() {
      return total;
    },
    // The input for this tick, or null when the script is over.
    next() {
      if (index >= entries.length) return null;
      const input = entries[index].input;
      left -= 1;
      played += 1;
      while (index < entries.length && left <= 0) {
        index += 1;
        left = index < entries.length ? entries[index].frames : 0;
      }
      return input;
    },
  };
}

// The fault of a script start, or null. `ground` is the ground sample at the
// start ({ height, id }) or null. A skater that starts more than `maxStep`
// (m) below the ground hits a wall on each tick and goes nowhere: the planner
// of the ride and the page then use different levels (#711).
export function startFault(position, ground, maxStep) {
  if (!position || !ground || position[1] >= ground.height - maxStep) return null;
  const at = position.map((v) => Number(v).toFixed(3)).join(", ");
  return `runScript: the start [${at}] is ${(ground.height - position[1]).toFixed(3)} m below the ground (${ground.id}, height ${ground.height.toFixed(3)} m). Plan the ride on the level of the page.`;
}
