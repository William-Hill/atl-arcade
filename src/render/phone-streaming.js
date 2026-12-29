// Connect the optional phone manager before streamed packages begin decoding.
export function useResidency(params, eastsidePhoto, quality, eligible = false) {
  return eastsidePhoto && quality === "phone" && (params.get("residency") ?? (eligible ? "1" : null)) === "1";
}

export let residency, tourBudget, compactPavement;

export function setPhoneStreaming(manager, tour = null, compact = false) {
  compactPavement = compact;
  tourBudget = tour;
  residency = manager;
}

export function tourEligible(params, eastsidePhoto, quality, shadows, farTerrain) {
  return params.get("tourbudget") === "1" && params.get("view") !== "iso" &&
    eastsidePhoto && quality === "phone" && !shadows && !farTerrain;
}

// #827 / #831. Read each trial explicitly. The phone switches also need
// the existing single-sample Tour preconditions, including tourbudget=1.
export function eastsideTrials(params, photo, quality, shadows, farTerrain) {
  const eligible = tourEligible(params, photo, quality, shadows, farTerrain);
  const high = photo && quality === "high";
  return {
    eligible,
    tourHeap: eligible && params.get("tourheap") === "1",
    batch: eligible && params.get("tourbatch") === "1",
    tourFrame: high && params.get("tourframe") === "1",
    resolveScene: high && params.get("view") !== "iso" && params.get("tourresolve") === "1",
    reusePath: photo && params.get("tourpaths") === "1",
  };
}
