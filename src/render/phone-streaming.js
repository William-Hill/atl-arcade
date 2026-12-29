// Connect the optional phone manager before streamed packages begin decoding.
export function useResidency(params, eastsidePhoto, quality) {
  return eastsidePhoto && quality === "phone" && (params.get("residency") ?? (params.get("view") !== "iso" && params.get("tourbudget"))) === "1";
}

export let residency, tourBudget;

export function setPhoneStreaming(manager, tour = null) {
  tourBudget = tour;
  residency = manager;
}
