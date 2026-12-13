// The approach loader of the Eastside zone art (#475). Pure: no Three.js and
// no DOM, so Vitest covers it (approach-loader.test.js).
//
// Each zone splits its art into packages. A package has bounds on the ground
// plan and a prefetch distance. When the view comes nearer than that
// distance, the package loads. The geodata level (ground, buildings and
// colliders) stays as the fallback until the package is ready, so a slow or
// failed package never makes a hole under the skater.
//
// The states of a package:
//   "disabled": the package does not load (a before/after check).
//   "idle":     not asked for yet.
//   "loading":  an attempt is in flight.
//   "ready":    the art is in the scene.
//   "failed":   the last attempt failed or its download stalled. The loader tries again
//               after a wait while the view is near, until the attempts end.
//
// A stalled attempt is not cancelled: if it arrives later, the package
// uses it. When two attempts arrive, the second goes to `discard`, so the
// scene never gets two copies of one package.

// The retry policy. Shared and read on each update, so a test can shorten it.
// timeoutMs: a download that gets no bytes for this time counts as failed,
//   and the loader tries again. A slow download that still gets bytes, and
//   the decode after the download, have no limit: a slow phone is not a fault.
// delaysMs: the wait after each failed attempt (the last value repeats).
// maxAttempts: after this number of failed attempts, the package stays
//   "failed" with the fallback.
export const APPROACH_RETRY = {
  timeoutMs: 60000,
  delaysMs: [2000, 5000, 15000, 30000],
  maxAttempts: 5,
};

// Each loader of the page, for a test or a report that reads the attempts of
// all the zones (approachAttempts()). A loader lives as long as its zone view.
const loaders = new Set();

// The attempts of each package of each loader: { label: { id: { attempts,
// failures, inFlight } } }.
export function approachAttempts() {
  return Object.fromEntries([...loaders].map((loader) => [loader.label, loader.attempts]));
}

// The flat distance (m) from (x, z) to the bounds [minX, maxX, minZ, maxZ].
// Zero inside. An infinite bound makes a band or a half-plane.
export function distanceToBounds(x, z, [minX, maxX, minZ, maxZ]) {
  return Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));
}

// The wait (ms) after `failures` failed attempts, or null when the attempts end.
export function retryDelay(failures, retry = APPROACH_RETRY) {
  if (failures >= retry.maxAttempts) return null;
  const { delaysMs } = retry;
  return delaysMs[Math.min(failures - 1, delaysMs.length - 1)];
}

// The URL of an attempt. While an older attempt of the same file is still in
// flight, the browser loader would join that request, so a retry after a
// stall asks for a new URL. A retry after a plain failure keeps the URL.
export function attemptUrl(href, { attempt, inFlight }) {
  if (!inFlight) return href;
  return `${href}${href.includes("?") ? "&" : "?"}retry=${attempt}`;
}

// entries: [{ id, bounds, prefetch, enabled = true, ... }]. The extra fields
// stay on the state objects for the zone views.
// load(entry, info, ...args): a promise of the art. info is
//   { attempt, inFlight, alive, fetched }: call alive() when bytes arrive and
//   fetched() when the download is complete (the timeout then stops). The
//   update arguments after (x, z) go to load (the prewarm step).
// attach(entry, art): puts the art in the scene. Called once for each package.
// discard(entry, art): frees an art that arrived after another attempt.
// warn(message, error): the console output of a failure (not an error).
// now(): the time in ms.
export function createApproachLoader(entries, {
  load,
  attach,
  discard = () => {},
  warn = (message, error) => console.warn(message, error),
  now = () => performance.now(),
  retry = APPROACH_RETRY,
  label = "Approach art",
}) {
  const states = entries.map((entry) => ({
    ...entry,
    state: entry.enabled === false ? "disabled" : "idle",
    art: null,
    distance: Infinity,
    attempts: 0,
    failures: 0,
    inFlight: 0,
    stallSince: null,
    retryAt: null,
    current: 0,
  }));

  function fail(entry, error, timedOut) {
    entry.failures += 1;
    entry.state = "failed";
    entry.stallSince = null;
    const wait = retryDelay(entry.failures, retry);
    entry.retryAt = wait === null ? null : now() + wait;
    const why = timedOut ? `got no bytes for ${retry.timeoutMs} ms` : "could not load";
    const next = wait === null ? "the fallback stays" : `retry in ${wait} ms`;
    warn(`${label} ${entry.id} ${why} (attempt ${entry.attempts}, ${next})`, error);
  }

  function settle(entry, attempt, art) {
    entry.inFlight -= 1;
    if (entry.art || entry.state === "disabled") {
      discard(entry, art);
      return;
    }
    entry.art = art;
    entry.state = "ready";
    entry.stallSince = null;
    entry.retryAt = null;
    attach(entry, art);
  }

  function start(entry, args) {
    entry.attempts += 1;
    const attempt = entry.attempts;
    const mine = () => entry.current === attempt && entry.state === "loading";
    const info = {
      attempt,
      inFlight: entry.inFlight,
      alive: () => { if (mine() && entry.stallSince !== null) entry.stallSince = now(); },
      fetched: () => { if (mine()) entry.stallSince = null; },
    };
    entry.inFlight += 1;
    entry.current = attempt;
    entry.state = "loading";
    entry.stallSince = now();
    entry.retryAt = null;
    let pending;
    try {
      pending = Promise.resolve(load(entry, info, ...args));
    } catch (error) {
      pending = Promise.reject(error);
    }
    pending.then(
      (art) => settle(entry, attempt, art),
      (error) => {
        entry.inFlight -= 1;
        // A late failure of an attempt that stalled was already counted.
        if (entry.current === attempt && entry.state === "loading") fail(entry, error, false);
      },
    );
  }

  const loader = {
    label,
    entries: states,
    // Starts the packages near (x, z) and fails the stalled downloads. The
    // other arguments go to load.
    update(x, z, ...args) {
      const time = now();
      for (const entry of states) {
        entry.distance = distanceToBounds(x, z, entry.bounds);
        const stalled = entry.state === "loading" && entry.stallSince !== null && time - entry.stallSince > retry.timeoutMs;
        if (stalled) fail(entry, null, true);
        const due = entry.state === "idle" || (entry.state === "failed" && entry.retryAt !== null && time >= entry.retryAt);
        if (due && entry.distance <= entry.prefetch) start(entry, args);
      }
    },
    get status() {
      return Object.fromEntries(states.map(({ id, state }) => [id, state]));
    },
    // The attempts of each package, for the tests and the reports.
    get attempts() {
      return Object.fromEntries(states.map(({ id, attempts, failures, inFlight }) => [id, { attempts, failures, inFlight }]));
    },
    get(id) {
      return states.find((entry) => entry.id === id);
    },
  };
  loaders.add(loader);
  return loader;
}
