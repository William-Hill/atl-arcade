// Beat accents (#503): recorded SFX Kit sounds on the beat clock's
// AudioContext. The plan of each sound comes from accent-math.js; the
// triggers from the controller flags, the scored moves and the landing
// dust (src/render/effects/feel.js feelTriggers()).
//
// The files load after the first gesture, when the beat clock runs: they
// are not part of the first frame. Until they load, an accent counts in
// `missed` and plays nothing. The accents play only when the beat clock
// runs and is not muted (?mute=1). As in sfx.js, prefers-reduced-motion
// does not turn them off: it is about motion on the screen.

import { feelTriggers } from "../render/effects/feel.js";
import { ACCENTS, accentIds, accentKinds, accentPlan } from "./accent-math.js";
// `?no-inline`: the files are under the inline limit of Vite (4 KB). Inline
// data would go into the main bundle and count in the first-frame bytes
// (#561); as files, they load only after the first gesture.
import zipOgg from "../../assets/sfx/zip-in-medium.ogg?no-inline";
import zipM4a from "../../assets/sfx/zip-in-medium.m4a?no-inline";
import popOgg from "../../assets/sfx/pop-medium-in.ogg?no-inline";
import popM4a from "../../assets/sfx/pop-medium-in.m4a?no-inline";
import bigPopOgg from "../../assets/sfx/pop-large-in.ogg?no-inline";
import bigPopM4a from "../../assets/sfx/pop-large-in.m4a?no-inline";
import dustOgg from "../../assets/sfx/impact-light-soft.ogg?no-inline";
import dustM4a from "../../assets/sfx/impact-light-soft.m4a?no-inline";

// The file URLs of each sound id (accent-math.js accentIds()).
export const ACCENT_FILES = {
  "zip-in-medium": { ogg: zipOgg, m4a: zipM4a },
  "pop-medium-in": { ogg: popOgg, m4a: popM4a },
  "pop-large-in": { ogg: bigPopOgg, m4a: bigPopM4a },
  "impact-light-soft": { ogg: dustOgg, m4a: dustM4a },
};

// Opus in Ogg where the browser plays it, else the AAC fallback (older
// Safari), as for the music (music-tracks.js trackUrl()).
export function accentUrl(id, canPlayType = () => "probably") {
  const f = ACCENT_FILES[id];
  if (!f) return null;
  return canPlayType('audio/ogg; codecs="opus"') ? f.ogg : f.m4a;
}

// `clock` has `ctx`, `running`, `muted`, `startTime` and `bpm` (a
// BeatClock). With no music (the click), the accents go on the click grid.
export function createAccents(clock, { fetchFn = globalThis.fetch, canPlayType = null, k = ACCENTS } = {}) {
  const can = canPlayType ?? defaultCanPlay();
  let ctxOf = null;
  let buffers = null; // id -> AudioBuffer, for ctxOf
  let loading = null;
  const counts = Object.fromEntries(Object.keys(k).map((kind) => [kind, 0]));
  const info = { counts, played: 0, missed: 0, onBeat: 0, loaded: 0, failed: 0, last: null };

  function ready() {
    if (!clock || !clock.running || clock.muted) return null;
    const c = clock.ctx;
    if (!c) return null;
    if (c !== ctxOf) {
      ctxOf = c;
      buffers = new Map();
      loading = load(c);
    }
    return c;
  }

  async function load(c) {
    await Promise.all(
      accentIds(k).map(async (id) => {
        try {
          const u = accentUrl(id, can);
          if (!u) throw new Error(`sfx ${id}: no file`);
          const res = await fetchFn(u);
          if (!res.ok) throw new Error(`sfx ${id}: HTTP ${res.status}`);
          const buffer = await c.decodeAudioData(await res.arrayBuffer());
          if (c === ctxOf) buffers.set(id, buffer);
          info.loaded += 1;
        } catch {
          info.failed += 1;
        }
      }),
    );
  }

  function play(kind) {
    if (!(kind in k)) return null;
    counts[kind] += 1;
    const c = ready();
    if (!c) return null;
    const grid = clock.bpm > 0 ? { start: clock.startTime, bpm: clock.bpm } : null;
    const plan = accentPlan(kind, c.currentTime, grid, k);
    info.last = { kind, ...plan };
    const buffer = buffers.get(plan.id);
    if (!buffer) {
      info.missed += 1;
      return plan;
    }
    if (plan.offset >= buffer.duration) return plan;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const g = c.createGain();
    g.gain.value = plan.gain;
    src.connect(g).connect(c.destination);
    src.start(plan.at, plan.offset);
    info.played += 1;
    if (plan.shift !== 0) info.onBeat += 1;
    return plan;
  }

  return {
    // A simulation tick: the skater before and after, and its scored moves.
    observe(prev, next, moves = []) {
      // Starts the load as soon as the clock runs, before the first accent.
      ready();
      const land = feelTriggers(prev, next).land;
      for (const kind of accentKinds(prev, next, moves, land, k)) play(kind);
    },
    play,
    // Resolves when the files of the current context have loaded (or failed).
    get loaded() {
      return loading ?? Promise.resolve();
    },
    get info() {
      return { ...info, counts: { ...counts }, last: info.last ? { ...info.last } : null, running: Boolean(clock?.running), muted: Boolean(clock?.muted) };
    },
  };
}

function defaultCanPlay() {
  const audio = typeof Audio === "function" ? new Audio() : null;
  return (type) => (audio ? audio.canPlayType(type) : "probably");
}
