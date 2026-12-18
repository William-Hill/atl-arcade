// Beat accents (#503): the pure part. No Web Audio here.
//
// Four recorded sounds from SFX Kit (CC0, assets/sfx/provenance.json) mark
// the peaks of the skate effects:
// - grind: a zip when the skater snaps onto a rail (the spark burst);
// - trick: a pop when a scored move shows its name (the comic word);
// - beatTrick: a bigger pop for a move on the beat;
// - dust: a soft thud under the landing dust puff.
//
// The sync point of a sound is its peak (SFX Kit `sync.at`, in s from the
// start of the file). It falls at the event, or on the nearest beat of the
// music when that beat is less than `window` s away. A beat that is later
// delays the sound; a beat that passed starts the file part way, at the
// same place it would be at on that beat. So a peak is never early and
// never more than `window` s late.
//
// The synthesized sounds of sfx.js (bonk, landing reads, scrape) do not
// move: they mark the contact itself. Real skaters must review these sounds
// and this tuning (AGENTS.md).

// `gain` is the linear gain (the music plays at 0.8). `window` is in s.
// `minStrength` is the least landing dust strength (feel.js) for a sound.
export const ACCENTS = {
  grind: { id: "zip-in-medium", sync: 0.233, gain: 0.35, window: 0.08 },
  trick: { id: "pop-medium-in", sync: 0.011, gain: 0.45, window: 0.12 },
  beatTrick: { id: "pop-large-in", sync: 0.011, gain: 0.55, window: 0.12 },
  dust: { id: "impact-light-soft", sync: 0.012, gain: 0.4, window: 0.06, minStrength: 0.05 },
};

// The sound files to load (assets/sfx/<id>.ogg and .m4a), each one once.
export function accentIds(k = ACCENTS) {
  return [...new Set(Object.values(k).map((a) => a.id))];
}

// Pure: the accents one simulation tick asks for, in a fixed order. `land`
// is feel.js feelTriggers().land (null with no landing). A tick gives one
// trick accent at most: the bigger pop if one of its moves is on the beat.
export function accentKinds(prev, next, moves = [], land = null, k = ACCENTS) {
  const out = [];
  if (!prev || !next) return out;
  if (next.justSnapped) out.push("grind");
  const scored = moves.filter((m) => (m.points ?? 0) > 0);
  if (scored.length) out.push(scored.some((m) => m.onBeat) ? "beatTrick" : "trick");
  if (land && land.strength >= k.dust.minStrength) out.push("dust");
  return out;
}

// Pure: the beat of the grid { start, bpm } nearest to the time `t` (s, on
// the audio clock). Null with no grid.
export function nearestBeat(t, grid) {
  if (!grid || !(grid.bpm > 0) || !Number.isFinite(grid.start)) return null;
  const len = 60 / grid.bpm;
  return grid.start + Math.round((t - grid.start) / len) * len;
}

// Pure: when to play the accent `kind` for an event at `now` (s, on the
// audio clock). `grid` is the music grid { start, bpm } or null.
// Returns { id, at, offset, gain, peak, shift }: start the file at `at`
// from `offset` s into it. `peak` is the time of the sync point; `shift`
// is peak minus the unmoved peak (0 when no beat is near).
export function accentPlan(kind, now, grid, k = ACCENTS) {
  const a = k[kind];
  if (!a) return null;
  const free = now + a.sync;
  const beat = nearestBeat(free, grid);
  // A beat before `now` is gone: the file cannot start before its peak.
  const onBeat = beat !== null && beat >= now && Math.abs(beat - free) <= a.window;
  const peak = onBeat ? beat : free;
  let at = peak - a.sync;
  let offset = 0;
  if (at < now) {
    offset = now - at;
    at = now;
  }
  return { id: a.id, at, offset, gain: a.gain, peak, shift: peak - free };
}
