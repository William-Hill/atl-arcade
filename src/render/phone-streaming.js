// Connect the optional phone manager before streamed packages begin decoding.
export function useResidency(params, eastsidePhoto, quality) {
  return eastsidePhoto && quality === "phone" && params.get("residency") === "1";
}

export let residency;

export function setPhoneStreaming(manager) {
  residency = manager;
}
