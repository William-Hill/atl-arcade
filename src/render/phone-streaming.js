// Connect the optional phone manager before streamed packages begin decoding.
export function useResidency(params, eastsidePhoto, quality) {
  return eastsidePhoto && quality === "phone" && (params.get("residency") ?? (params.get("view") !== "iso" && params.get("tourbudget"))) === "1";
}

export let residency, tourBudget;

export function setPhoneStreaming(manager, tour = null) {
  tourBudget = tour;
  residency = manager;
}

// An implicit lean transfer must wait for renderer detection on automatic
// tiers. A phone-sized software renderer still selects the low tier.
export function compactRequest(params, requested, qualityParam, predicted, confirmed) {
  if (!requested || predicted !== "phone") return false;
  if (params.has("leanphone") || qualityParam === "phone") return true;
  return confirmed == null ? null : confirmed === "phone";
}
