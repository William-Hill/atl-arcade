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
