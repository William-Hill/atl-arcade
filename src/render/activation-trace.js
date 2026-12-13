// The activation trace of the approach art (#489). Pure: no Three.js and no
// DOM, so Vitest covers it (activation-trace.test.js).
//
// A package of zone art goes through these stages before it is in the scene:
//   fetch    the download of the GLB (src/render/approach-art.js)
//   decode   the GLB parse and the Draco decode (approach-art.js)
//   upload   the texture uploads, one for each frame (prepare-trail-art.js)
//   compile  the shader compile before the swap (prepare-trail-art.js)
//   attach   the add to the scene (the approach loader)
// The art adds no collider: the colliders come from the geodata level, so
// they do not change while a package is only partly active.
//
// For each stage the trace keeps the wall time (start to end, other frames
// run in between) and the longest synchronous call of the stage (blockMs).
// A stage can also run work in later promise continuations (the decode
// builds its meshes after the Draco worker replies). That work is not in
// blockMs; the main-thread gap probe of e2e/activation-trace.spec.js
// measures it by stage window.
//
// Each attempt of a package has its own record (traceKey): a retry after a
// stall can run next to the first attempt, and the two must not mix.

export const STAGES = ["fetch", "decode", "upload", "compile", "attach"];

// The record name of an attempt: the package for the first attempt, and
// "<package>#<attempt>" for a retry.
export function traceKey(id, attempt = 1) {
  return attempt > 1 ? `${id}#${attempt}` : id;
}

// The record of the newest attempt of a package ("<id>" or "<id>#<n>" with
// the largest n), or null. Before an attach, this is the attempt in flight.
export function latestRecord(snapshot, id) {
  let best = null;
  for (const [key, stages] of Object.entries(snapshot)) {
    if (key !== id && !key.startsWith(`${id}#`)) continue;
    const attempt = key === id ? 1 : Number(key.slice(id.length + 1));
    if (!Number.isInteger(attempt)) continue;
    if (!best || attempt > best.attempt) best = { key, attempt, stages };
  }
  return best ? { key: best.key, stages: best.stages } : null;
}

// The gaps [start, ms] that overlap the window { start, end }, as a list of
// ms. A gap that crosses the edge of a window counts in it, so a stall that
// starts in a stage and ends after it is not lost.
export function gapsIn(gaps, window) {
  if (window?.start == null || window?.end == null) return [];
  return gaps.filter(([t, ms]) => t < window.end && t + ms > window.start).map(([, ms]) => ms);
}

// The record of the attempt of a package that went into the scene (the one
// with an attach), or null. snapshot: the result of trace.snapshot().
export function attachedRecord(snapshot, id) {
  for (const [key, stages] of Object.entries(snapshot)) {
    if ((key === id || key.startsWith(`${id}#`)) && stages.attach?.end != null) return { key, stages };
  }
  return null;
}

export function createActivationTrace({ now = () => performance.now() } = {}) {
  const packages = new Map();

  function record(id) {
    if (!packages.has(id)) packages.set(id, { id, stages: {} });
    return packages.get(id);
  }

  function stageOf(id, stage) {
    const stages = record(id).stages;
    stages[stage] ??= { start: null, end: null, wallMs: 0, blockMs: 0, calls: 0 };
    return stages[stage];
  }

  return {
    // Marks the start of a stage of a package. A second start (a retry)
    // starts the wall time again.
    start(id, stage) {
      const s = stageOf(id, stage);
      s.start = now();
      s.end = null;
    },
    // Marks the end of a stage and keeps its wall time.
    end(id, stage) {
      const s = stageOf(id, stage);
      s.end = now();
      if (s.start !== null) s.wallMs = s.end - s.start;
    },
    // Runs `work` (synchronous) as a part of a stage and keeps the block time.
    block(id, stage, work) {
      const s = stageOf(id, stage);
      const t0 = now();
      try {
        return work();
      } finally {
        const ms = now() - t0;
        s.blockMs = Math.max(s.blockMs, ms);
        s.calls += 1;
        s.totalBlockMs = (s.totalBlockMs ?? 0) + ms;
      }
    },
    get(id) {
      return packages.get(id) ?? null;
    },
    // A plain copy for a report.
    snapshot() {
      return Object.fromEntries([...packages].map(([id, { stages }]) => [id, Object.fromEntries(
        Object.entries(stages).map(([stage, s]) => [stage, {
          start: s.start, end: s.end, wallMs: s.wallMs, blockMs: s.blockMs, calls: s.calls, totalBlockMs: s.totalBlockMs ?? 0,
        }]),
      )]));
    },
    clear() {
      packages.clear();
    },
  };
}

// The trace of the game. The approach art and the prewarm step write to it,
// and a test or a report reads it.
export const activationTrace = createActivationTrace();

// The p-th percentile (0 to 100) of the values, by the nearest rank.
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

// The frame statistics of a list of frame times (ms): the count, the mean,
// the p95, the worst frame and the frames over the budget.
export function frameStats(frameMs, budgetMs = 1000 / 60) {
  if (!frameMs.length) return { count: 0, meanMs: null, p95Ms: null, worstMs: null, overBudget: 0 };
  const sum = frameMs.reduce((a, b) => a + b, 0);
  return {
    count: frameMs.length,
    meanMs: sum / frameMs.length,
    p95Ms: percentile(frameMs, 95),
    worstMs: Math.max(...frameMs),
    overBudget: frameMs.filter((ms) => ms > budgetMs).length,
  };
}

// The stages whose longest block is more than `budgetMs`: each one can make
// a frame late by itself, so it is a stage to spread across frames.
export function stagesOverBudget(snapshot, budgetMs) {
  const out = [];
  for (const [id, stages] of Object.entries(snapshot)) {
    for (const [stage, s] of Object.entries(stages)) {
      if (s.blockMs > budgetMs) out.push({ id, stage, blockMs: s.blockMs });
    }
  }
  return out.sort((a, b) => b.blockMs - a.blockMs);
}
