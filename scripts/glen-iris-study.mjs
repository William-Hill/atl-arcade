// #775. Diagnostics for the separate OpenCities study build only.
// Do not import the adaptation or change what the shipped game renders.
import { isDeepStrictEqual } from "node:util";

export const order = [null, "w208170013", "w208170013", null];

// Playwright injects this function before Three starts, without module scope.
// Read the main scene's current render list in the same task as rendererInfo.
// An additional page.evaluate can see an entirely different frame.
export function installStudyProbe() {
  let renderer;
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => {
    if (detail.isWebGLRenderer) renderer = detail;
  });
  const packages = () => {
    const { level } = window.__atl;
    return Object.fromEntries([2, 3, 4, 5, 6, 7].map(i => [i, level["zone" + i]]));
  };
  window.glenIrisProbe = {
    packages,
    ready() {
      const a = window.__atl;
      return a.skaterModel.loaded && a.level.props.loaded && a.level.landmarks?.loaded
        && Object.values(packages()).every(zone => zone && !Object.values(zone).includes("loading"));
    },
    snapshot(end) {
      const a = window.__atl;
      const list = renderer.renderLists.get(a.scene, 0);
      const items = [...list.opaque, ...list.transmissive, ...list.transparent];
      const visible = items.map(item => item.object.name).filter(Boolean).sort();
      return {
        building: a.level.roofStudy, gpu: a.gpu, packages: packages(),
        landmarks: { loaded: a.level.landmarks.loaded, failed: a.level.landmarks.failed },
        finish: end && { position: [...end.position], ground: end.groundId, stats: end.stats },
        visible, tiles: visible.filter(name => /^(surface|building|depth|kit|markings)-/.test(name)),
      };
    },
  };
}

// As in frameStats, exclude the first five samples. Keep raw intervals for
// investigating a hitch without recording video during the timing run.
export function frameTail(intervals) {
  const sorted = intervals.slice(5).filter(ms => ms > 0).sort((a, b) => a - b);
  return {
    p99Ms: sorted[Math.floor((sorted.length - 1) * 0.99)] ?? null,
    worstMs: sorted.at(-1) ?? null,
    over25: sorted.filter(ms => ms > 25).length,
    intervals,
  };
}

// Matching fallback scenes are not evidence for a comparison of loaded art.
export function packageMismatch(packages) {
  for (const id of [2, 3, 4, 5, 6, 7]) {
    const zone = packages?.[id];
    if (!zone || !Object.keys(zone).length || Object.values(zone).some(v => v !== "ready" && v !== "idle")) {
      return "missing or unsettled packages in zone " + id;
    }
  }
  return null;
}

function complete(row) {
  return row.finished && row.errors.length === 0 && row.frame.frames > 0;
}

// Varying costs are a finding. Different streamed packages or route endpoints
// invalidate the comparison, even if the two triangle totals happen to agree.
export function studyMismatch(rows, controls = []) {
  if (controls.length && (controls.length !== order.length || !controls.every(complete))) {
    return "expected four complete toon controls";
  }
  if (rows.length !== order.length) return "expected four phone PBR rides";
  for (const [i, row] of rows.entries()) {
    const s = row.study;
    const run = "ride " + (i + 1);
    if (!complete(row) || !s?.finish) return run + ": incomplete ride";
    if (s.building !== order[i]) return run + ": incorrect OpenCities variant";
    if (!s.tiles.length || !s.landmarks.loaded || s.landmarks.failed) return run + ": missing tiles or landmarks";
    for (const key of ["startPackages", "packages"]) {
      const problem = packageMismatch(s[key]);
      if (problem) return run + ": " + key + " " + problem;
    }
    // A fallback-only scene can be identically empty on every pass.
    for (const name of ["corridor", "skatepark", "freedom", "south-join"]) {
      if (s.packages[3][name] !== "ready") return run + ": missing trail package " + name;
    }
    for (const key of ["startPackages", "packages", "finish", "tiles", "visible", "gpu"]) {
      if (!isDeepStrictEqual(s[key], rows[0].study[key])) return run + ": unmatched " + key;
    }
  }
  return null;
}
