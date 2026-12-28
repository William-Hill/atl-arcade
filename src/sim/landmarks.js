// Landmark discovery (#217). Pure and immutable: no DOM, no Three.js, no
// file access. Every function returns a new object.
//
// Design: design/gdd/landmark-discovery.md (Core Rules 2 to 6, States and
// Transitions, Formulas, Edge Cases). The data is levels/<level>/landmarks.json
// (#216); the tier values of the challenges come from LANDMARK_RULES in
// src/landmarks/validate.js.
//
// A spot is Unknown, Found or Claimed, per save. The skater finds a spot in
// its find zone and claims it with its challenge (gap, grind, line, combo).
// An `edge` marker has no challenge and stops at Found.
//
// This module reads the controller output and does not change the
// controller. One step takes an observation:
//   { position: [x, y, z], airborne, landed, bailed, teleported,
//     grind: { id, s } | null, linked, banked }
// landmarkObs(run) makes it from a run of src/sim/skate/run.js.
//
// The save goes through an injected storage object (getItem / setItem), so
// this module never touches window.localStorage itself.

import { LANDMARK_RULES, outlineDistance } from "../landmarks/validate.js";
import { COMBO } from "./skate/constants.js";

export const LANDMARKS = {
  claimPoints: { easy: 200, typical: 300, hard: 500 }, // P[tier]. min 100 / max 600 per tier.
  runCap: 1000, // claim points per run. min 600 / typical 1000 / max 1500.
  checkpointR: 4, // m, r_cp of a line checkpoint. Fixed.
  // A return to ring 1 restarts the line (#269). It counts as a restart when
  // the attempt passed ring 2, or ran this long outside ring 1. The HUD then
  // shows "Ring line restarted" until the attempt is this old or reaches ring 2.
  lineRestartAfter: 1.0, // s
  lineRestartShow: 2.0, // s
  minAirTime: COMBO.minAirTime, // s in the air for a gap, the same as the gap goals.
  banner: {
    found: 3.0, // s, t_base of a Found banner. min 2 / typical 3 / max 4.
    claimed: 2.5, // s, t_base of a Claimed banner. min 1.5 / typical 2.5 / max 3.5.
    min: 1.5, // s, t_min.
    queueStep: 0.3, // each banner that waits takes this share off t_base.
    foundQueueMax: 2, // Found banners that can wait. More Found banners merge into the last one (#270). Claimed banners have no cap.
    mergedNamesMax: 2, // names a merged Found banner shows; a count stands for the rest (#277).
  },
  unlockFractions: [0.35, 0.7, 1.0], // f_i, of the claim spots of the level. Tune 0.25 to 1.0.
  saveKey: "atl.landmarks",
  saveVersion: 1,
};

export const CLAIMED_TITLE = "SPOT CLAIMED";

// The title of a Found banner that holds `n` spots (#270): "2 SPOTS FOUND".
export const mergedTitle = (n) => `${n} SPOTS FOUND`;

// The text of a merged Found banner (#277): at most `max` names, then a
// count for the rest, for example "Freedom Park, Skatepark +2". The limit
// keeps the banner to a short line on a phone.
export function mergedText(names, max = LANDMARKS.banner.mergedNamesMax) {
  const keep = Math.max(1, Math.floor(max));
  const shown = names.slice(0, keep).join(", ");
  const rest = names.length - keep;
  return rest > 0 ? `${shown} +${rest}` : shown;
}

const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// True when (x, z) is in a challenge zone. A zone is a circle { x, z, r },
// or an area outline with a margin (#365): { shapes, margin, box }, from
// `zone.area` of the file (prepareChallenge). The edge is inside the zone.
export function inZone(zone, x, z) {
  if (zone.shapes) {
    const b = zone.box;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    return zone.shapes.some((rings) => outlineDistance([x, z], rings) <= zone.margin + 1e-9);
  }
  return dist2(zone.x, zone.z, x, z) <= zone.r;
}

// ---------------------------------------------------------------- formulas

// awarded = min(first_claim ? P[tier] : 0, run_cap - run_claim_sum)
export function claimAward({ tier, firstClaim = true, runClaimSum = 0 }, k = LANDMARKS) {
  const points = firstClaim ? (k.claimPoints[tier] ?? 0) : 0;
  return Math.max(0, Math.min(points, k.runCap - runClaimSum));
}

// The claim points of every claim spot of a file, with no run cap.
export function claimPointsTotal(spots, k = LANDMARKS) {
  return spots.reduce((sum, s) => sum + (s.kind === "edge" ? 0 : (k.claimPoints[s.tier ?? s.challenge?.tier] ?? 0)), 0);
}

// T = ceil((n - 1) * d * s / v_line)
export function lineSeconds(tier, checkpoints, R = LANDMARK_RULES) {
  return Math.ceil(((checkpoints - 1) * R.lineSpacing[tier] * R.lineSlack[tier]) / R.lineSpeed);
}

// t_show = clamp(t_base * (1 - 0.3 * q), t_min, t_base), to 1 ms.
export function bannerTime(type, waiting, k = LANDMARKS) {
  const base = k.banner[type];
  const t = Math.min(base, Math.max(k.banner.min, base * (1 - k.banner.queueStep * waiting)));
  return Math.round(t * 1000) / 1000;
}

// unlock_i = ceil(f_i * N). N is the count of claim spots that ship. The
// fractions count in whole percent, so 0.35 * 20 is 7 and not 7.000000000000001.
export function unlockCounts(claimSpots, k = LANDMARKS) {
  return k.unlockFractions.map((f) => Math.ceil((Math.round(f * 100) * claimSpots) / 100));
}

// The count of mural prints (v1 save field "outfits") that `claimed` claims unlock.
export function outfitsFor(claimed, claimSpots, k = LANDMARKS) {
  if (claimSpots <= 0) return 0;
  return unlockCounts(claimSpots, k).filter((n) => claimed >= n).length;
}

// Claim points count toward the medals only, not toward the score goal.
export function medalScore(bankedScore, state) {
  return bankedScore + state.run.claimSum;
}

// ------------------------------------------------------------------- spots

function shapesOf(spot, level) {
  const fp = spot.footprint ?? {};
  const pick = (list, id, what) => {
    const hit = (list ?? []).find((x) => x.id === id);
    if (!hit) throw new Error(`landmarks: spot "${spot.id}" names the ${what} "${id}", and the level does not have it`);
    return [hit.outer, ...(hit.holes ?? [])];
  };
  if (typeof fp.building === "string") return [pick(level.buildings, fp.building, "building")];
  if (Array.isArray(fp.areas) && fp.areas.length) return fp.areas.map((id) => pick(level.areas, id, "area"));
  throw new Error(`landmarks: spot "${spot.id}" has find.edge and no footprint`);
}

function boxOf(shapes, pad) {
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const rings of shapes) {
    for (const [x, z] of rings[0]) {
      box.minX = Math.min(box.minX, x - pad);
      box.maxX = Math.max(box.maxX, x + pad);
      box.minZ = Math.min(box.minZ, z - pad);
      box.maxZ = Math.max(box.maxZ, z + pad);
    }
  }
  return box;
}

// A zone of the file. With `area` (#365), the zone is the outline of that
// level area (a skatepark pad) plus `margin` m: { x, z, r, area, margin,
// shapes, box }. `x`, `z` stay the target point of the guide line, and `r`
// the reach of the zone from that point.
function prepareZone(zone, level, spotId) {
  if (typeof zone.area !== "string") return { ...zone };
  const hit = (level.areas ?? []).find((a) => a.id === zone.area);
  if (!hit) throw new Error(`landmarks: spot "${spotId}" names the zone area "${zone.area}", and the level does not have it`);
  const shapes = [[hit.outer, ...(hit.holes ?? [])]];
  const margin = zone.margin ?? 0;
  return { ...zone, margin, shapes, box: boxOf(shapes, margin) };
}

function prepareChallenge(c, k, R, level = {}, spotId = "") {
  if (!c) return null;
  const base = { type: c.type, tier: c.tier, hint: c.hint ?? "" };
  if (c.type === "gap") {
    return { ...base, zone: { ...c.zone, r: c.zone.r ?? R.gapR[c.tier] }, landing: c.landing ? { ...c.landing, r: c.landing.r ?? R.gapLanding } : null, goal: c.goal ?? null };
  }
  if (c.type === "grind") return { ...base, feature: c.feature, zone: { ...c.zone }, meters: c.meters ?? R.grindMeters[c.tier] };
  if (c.type === "line") {
    const checkpoints = c.checkpoints.map((p) => [p[0], p[1]]);
    return { ...base, checkpoints, r: k.checkpointR, seconds: c.seconds ?? lineSeconds(c.tier, checkpoints.length, R) };
  }
  if (c.type === "combo") return { ...base, zone: prepareZone({ ...c.zone, r: c.zone.r ?? R.comboR }, level, spotId), points: c.points ?? R.comboPoints[c.tier] };
  throw new Error(`landmarks: unknown challenge type "${c.type}"`);
}

// The spots of a data file, ready for the checks. `level` gives the building
// and area outlines for the edge distance ({ buildings, areas }); a file with
// no `find.edge` needs no level. A value that the file leaves out comes from
// the tier (LANDMARK_RULES).
export function prepareLandmarks(data, level = {}, k = LANDMARKS, R = LANDMARK_RULES) {
  return data.spots.map((s) => {
    let find;
    if (s.find.edge != null) {
      const shapes = shapesOf(s, level);
      find = { edge: s.find.edge, shapes, box: boxOf(shapes, s.find.edge) };
      // A large spot (a park) counts as found only near its icon (#270).
      if (s.find.reach != null) find.reach = { at: [s.at[0], s.at[1]], r: s.find.reach };
    } else {
      const at = s.find.at ?? s.at;
      find = { r: s.find.r, at: [at[0], at[1]] };
    }
    const challenge = s.kind === "edge" ? null : prepareChallenge(s.challenge, k, R, level, s.id);
    return { id: s.id, kind: s.kind, name: s.name, short: s.short ?? "", at: [s.at[0], s.at[1]], tier: challenge?.tier ?? null, find, challenge, card: s.card ?? [] };
  });
}

// The find distance of a spot from (x, z): the distance to the footprint (0
// inside it) or to the find point. Null when the skater is outside the zone.
// The edge of the zone is inside it (8.0 m of 8 m is Found). With
// `find.reach`, the footprint zone stops `reach` m from the icon (`at`):
// a park is found near its icon, not at the far edge of its land (#270).
export function findDistance(spot, x, z) {
  const f = spot.find;
  if (f.edge != null) {
    if (f.reach && dist2(f.reach.at[0], f.reach.at[1], x, z) > f.reach.r) return null;
    if (x < f.box.minX || x > f.box.maxX || z < f.box.minZ || z > f.box.maxZ) return null;
    let best = Infinity;
    for (const rings of f.shapes) best = Math.min(best, outlineDistance([x, z], rings));
    return best <= f.edge ? best : null;
  }
  const d = dist2(f.at[0], f.at[1], x, z);
  return d <= f.r ? d : null;
}

// The id of the gap goal (goals.json) that a claim of this spot completes,
// or null. Only a `gap` challenge at the same zone completes a gap goal: a
// bridge with a grind or a line challenge does not.
export function gapGoalOf(spot, goalDef) {
  const c = spot.challenge;
  if (!c || c.type !== "gap") return null;
  const goal = (goalDef?.goals ?? []).find((g) => g.type === "gap" && g.zone.x === c.zone.x && g.zone.z === c.zone.z && g.zone.r === c.zone.r);
  return goal ? goal.id : null;
}

// ------------------------------------------------------------------- state

const NO_TRACK = { air: null, grind: null, lines: {}, link: null };
const NO_BANNER = { current: null, queue: [], merged: 0 };
const NO_EVENTS = { found: [], claimed: [] };
const newRunPart = () => ({ found: [], claimed: [], claimSum: 0 });

// `progress` is { found, claimed, outfits } from the save (levelProgress).
// Ids that the spot list does not have are ignored. An edge marker is never
// Claimed. A Claimed spot is also Found.
export function createLandmarks(spots, { level = null, progress = {} } = {}, k = LANDMARKS) {
  const ids = (list) => (Array.isArray(list) ? list : []);
  const claimed = spots.filter((s) => s.challenge && ids(progress.claimed).includes(s.id)).map((s) => s.id);
  const found = spots.filter((s) => ids(progress.found).includes(s.id) || claimed.includes(s.id)).map((s) => s.id);
  const claimSpots = spots.filter((s) => s.challenge).length;
  const saved = Number.isInteger(progress.outfits) ? Math.max(0, Math.min(k.unlockFractions.length, progress.outfits)) : 0;
  return {
    level,
    spots,
    claimSpots,
    found,
    claimed,
    outfits: Math.max(saved, outfitsFor(claimed.length, claimSpots, k)), // the most outfits this save unlocked; a reset keeps it
    run: newRunPart(), // what this run found and claimed: { found: [ids], claimed: [{ id, points, first }], claimSum }
    track: NO_TRACK, // the open attempts
    banner: NO_BANNER,
    events: NO_EVENTS, // this step: { found: [ids], claimed: [{ id, points, first, goal }] }
  };
}

// A new run: the states stay, the run record and the attempts start again.
export function startLandmarkRun(state) {
  return { ...state, run: newRunPart(), track: NO_TRACK, banner: NO_BANNER, events: NO_EVENTS };
}

// "Reset progress": every spot is Unknown again. The unlocked prints stay.
export function resetLandmarks(state) {
  return { ...state, found: [], claimed: [], run: newRunPart(), track: NO_TRACK, banner: NO_BANNER, events: NO_EVENTS };
}

export function spotState(state, id) {
  if (state.claimed.includes(id)) return "claimed";
  return state.found.includes(id) ? "found" : "unknown";
}

// The challenge of `spot` that the skater does now (#264), from the open
// attempts: a line in progress, a grind on its feature, the air of a gap
// that started in its zone, or an open combo with its last link in its zone.
// `grindMeters` is the length of the grind on its feature, or null.
export function activeOf(state, spot) {
  const c = spot.challenge;
  const t = state.track;
  const none = { active: false, grindMeters: null };
  if (!c || state.claimed.includes(spot.id)) return none;
  if (c.type === "line") return { active: Boolean(t.lines[spot.id]), grindMeters: null };
  if (c.type === "grind") return t.grind && t.grind.id === c.feature ? { active: true, grindMeters: t.grind.length ?? 0 } : none;
  if (c.type === "gap") return { active: Boolean(t.air && t.air.zones.includes(spot.id)), grindMeters: null };
  if (c.type === "combo") return { active: Boolean(t.link && inZone(c.zone, t.link[0], t.link[1])), grindMeters: null };
  return none;
}

// What the maps, the HUD and the results screen read.
export function landmarkView(state, k = LANDMARKS) {
  const spots = state.spots.map((s) => {
    const st = spotState(state, s.id);
    const edge = s.kind === "edge";
    return {
      id: s.id,
      kind: s.kind,
      name: s.name,
      at: s.at,
      short: s.short,
      state: st,
      gold: st === "claimed" || (edge && st === "found"),
      cardUnlocked: st === "claimed" || (edge && st === "found"),
      ring: st === "found" && !edge, // the challenge ring and the HUD hint show
      hint: st === "found" && !edge ? s.challenge.hint : null,
      challenge: s.challenge,
      attempt: state.track.lines[s.id] ?? null, // a line in progress: { next, t, restarted }
      ...activeOf(state, s), // the challenge the skater does now (#264): { active, grindMeters }
    };
  });
  return {
    spots,
    counts: { spots: state.spots.length, claimSpots: state.claimSpots, found: state.found.length, claimed: state.claimed.length },
    unlocks: { at: unlockCounts(state.claimSpots, k), unlocked: state.outfits },
    run: state.run,
    banner: state.banner.current,
  };
}

// ------------------------------------------------------------------ banner

// One banner shows at a time. A Claimed banner goes before a Found banner.
// At most `foundQueueMax` Found banners wait. When one more comes, the
// Found banners that wait past the first `foundQueueMax - 1` merge into one
// banner ("3 SPOTS FOUND", with the names), so no find is lost (#270). A
// Claimed banner never merges. The time of a banner is set when it starts
// to show, from the count of banners that still wait.

// The spots of a Found banner: [{ id, title, text }].
const partsOf = (b) => b.spots ?? [{ id: b.id, title: b.title, text: b.text }];

// One Found banner for a list of parts: a single banner, or a merged one.
// `id` of a merged banner is the ids joined with "+", so the HUD sees a new
// banner when the list changes.
export function foundBannerOf(parts) {
  if (parts.length === 1) return { type: "found", id: parts[0].id, title: parts[0].title, text: parts[0].text };
  return { type: "found", id: parts.map((p) => p.id).join("+"), title: mergedTitle(parts.length), text: mergedText(parts.map((p) => p.title)), spots: parts };
}

// Merges the Found banners of a queue past the cap. Returns { queue, merged }:
// `merged` is the count of Found banners that went into another one.
function capFound(queue, max) {
  if (queue.length <= max) return { queue, merged: 0 };
  const found = queue.filter((q) => q.type === "found");
  if (found.length <= max) return { queue, merged: 0 };
  const keep = Math.max(0, max - 1);
  const tail = found.slice(keep);
  const one = foundBannerOf(tail.flatMap(partsOf));
  const out = [];
  let put = false;
  for (const q of queue) {
    if (!tail.includes(q)) out.push(q);
    else if (!put) {
      out.push(one);
      put = true;
    }
  }
  return { queue: out, merged: tail.length - 1 };
}

// Takes the spots in `ids` out of the waiting Found banners (they are now
// Claimed: their Found banner is stale). A merged banner with one spot left
// becomes a single banner; a banner with none goes.
export function dropFound(banner, ids) {
  let changed = false;
  const queue = [];
  for (const q of banner.queue) {
    if (q.type !== "found") {
      queue.push(q);
      continue;
    }
    const parts = partsOf(q);
    const left = parts.filter((p) => !ids.includes(p.id));
    if (left.length === parts.length) queue.push(q);
    else {
      changed = true;
      if (left.length) queue.push(foundBannerOf(left));
    }
  }
  return changed ? { ...banner, queue } : banner;
}

// Adds a banner to the queue, in show order. No cap here (stepBanner).
export function pushBanner(banner, item) {
  if (item.type !== "claimed") return { ...banner, queue: [...banner.queue, item] };
  const at = banner.queue.findIndex((b) => b.type !== "claimed");
  const queue = at < 0 ? [...banner.queue, item] : [...banner.queue.slice(0, at), item, ...banner.queue.slice(at)];
  return { ...banner, queue };
}

// One tick: the banner on show loses `dt`, the new banners join the queue,
// the next one starts when none shows, and the Found banners past the cap
// merge into one.
//
// `hold` is true while the fact card pop-up shows (#219, GDD Edge Cases): a
// banner and the pop-up never show at the same time. Then no banner starts,
// and a banner that was on show goes back to its full time: the game hides
// it, and it shows again, for its whole time, when the pop-up closes.
export function stepBanner(banner, dt, items = [], k = LANDMARKS, { hold = false } = {}) {
  if (!banner.current && !banner.queue.length && !items.length) return banner;
  let b = banner;
  if (b.current && hold) {
    if (b.current.left !== b.current.time) b = { ...b, current: { ...b.current, left: b.current.time } };
  } else if (b.current) {
    const left = b.current.left - dt;
    b = { ...b, current: left > 1e-9 ? { ...b.current, left } : null };
  }
  for (const item of items) b = pushBanner(b, item);
  let next = null;
  if (!hold && !b.current && b.queue.length) {
    next = b.queue[0];
    b = { ...b, queue: b.queue.slice(1) };
  }
  const capped = capFound(b.queue, k.banner.foundQueueMax);
  if (capped.merged) b = { ...b, queue: capped.queue, merged: (b.merged ?? 0) + capped.merged };
  if (next) {
    const time = bannerTime(next.type, b.queue.length, k);
    b = { ...b, current: { ...next, time, left: time } };
  }
  return b;
}

const foundBanner = (spot) => foundBannerOf([{ id: spot.id, title: spot.name, text: spot.short }]);
const claimedBanner = (spot, points) => ({ type: "claimed", id: spot.id, title: CLAIMED_TITLE, text: spot.name, points });

// -------------------------------------------------------------------- step

// Applies the claims and the finds of one step, in that order. A spot that
// is claimed before it is Found becomes Found and Claimed here, with the
// Claimed banner only. `finds` is in banner order (the nearer spot first).
function applyChanges(state, dt, claims, finds, k, hold = false) {
  if (!claims.length && !finds.length) {
    const banner = stepBanner(state.banner, dt, [], k, { hold });
    return banner === state.banner && state.events === NO_EVENTS ? state : { ...state, banner, events: NO_EVENTS };
  }
  let { found, claimed, run, outfits } = state;
  const items = [];
  const events = { found: [], claimed: [] };
  for (const spot of claims) {
    const first = !claimed.includes(spot.id);
    const points = claimAward({ tier: spot.tier, firstClaim: first, runClaimSum: run.claimSum }, k);
    if (!found.includes(spot.id)) found = [...found, spot.id];
    if (first) claimed = [...claimed, spot.id];
    run = { ...run, claimed: [...run.claimed, { id: spot.id, points, first }], claimSum: run.claimSum + points };
    events.claimed.push({ id: spot.id, points, first, goal: spot.challenge?.goal ?? null });
    const banner = claimedBanner(spot, points);
    const earned = outfitsFor(claimed.length, state.claimSpots, k);
    if (earned > outfits) {
      outfits = earned;
      banner.unlocked = true;
    }
    items.push(banner);
  }
  for (const spot of finds) {
    if (found.includes(spot.id)) continue;
    found = [...found, spot.id];
    run = { ...run, found: [...run.found, spot.id] };
    events.found.push(spot.id);
    items.push(foundBanner(spot));
  }
  // A Found banner that still waits for a spot that is now Claimed is stale.
  const banner = claims.length ? dropFound(state.banner, claims.map((s) => s.id)) : state.banner;
  return { ...state, found, claimed, outfits, run, banner: stepBanner(banner, dt, items, k, { hold }), events };
}

// One sim tick. `active` is false before the run timer starts and after the
// run ends (the overtime is part of the run): then no spot changes and the
// open attempts are dropped. The banners count down in both cases. The game
// does not call this while the simulation is paused (photo mode). `hold`
// keeps the banners back while the fact card pop-up shows (stepBanner).
export function stepLandmarks(state, obs, dt, { active = true, hold = false } = {}, k = LANDMARKS) {
  if (!active) {
    const idle = state.track === NO_TRACK ? state : { ...state, track: NO_TRACK };
    return applyChanges(idle, dt, [], [], k, hold);
  }
  const [x, , z] = obs.position;
  const open = state.spots.filter((s) => s.challenge && !state.claimed.includes(s.id));
  const done = [];
  const claim = (spot) => {
    if (!done.includes(spot)) done.push(spot);
  };
  let { air, grind, lines, link } = state.track;

  if (obs.teleported || obs.bailed) {
    // A travel step or a bail ends every attempt. The rings stay.
    air = null;
    grind = null;
    lines = {};
    link = null;
  }
  if (!obs.teleported) {
    // Gap: in the air inside the zone, then a landing with no bail (the rule
    // of the gap goals in src/sim/skate/goals.js). A hard gap also needs the
    // landing inside its landing zone.
    if (!obs.bailed) {
      if (obs.airborne) {
        const zones = air ? [...air.zones] : [];
        for (const s of open) if (s.challenge.type === "gap" && !zones.includes(s.id) && inZone(s.challenge.zone, x, z)) zones.push(s.id);
        air = { time: (air ? air.time : 0) + dt, zones };
      } else if (air && !obs.grind) {
        if (obs.landed && air.time >= k.minAirTime) {
          for (const s of open) if (air.zones.includes(s.id) && (!s.challenge.landing || inZone(s.challenge.landing, x, z))) claim(s);
        }
        air = null;
      }
    }

    // Grind: one grind on the feature, `meters` or more, that touches the
    // zone. A grind that leaves the zone counts its full length.
    if (obs.grind && !obs.bailed) {
      if (!grind || grind.id !== obs.grind.id) grind = { id: obs.grind.id, from: obs.grind.s, touched: [], length: 0 };
      const length = Math.abs(obs.grind.s - grind.from);
      grind = { ...grind, length };
      for (const s of open) {
        if (s.challenge.type !== "grind" || s.challenge.feature !== grind.id) continue;
        if (!grind.touched.includes(s.id) && inZone(s.challenge.zone, x, z)) grind = { ...grind, touched: [...grind.touched, s.id] };
        if (grind.touched.includes(s.id) && length >= s.challenge.meters) claim(s);
      }
    } else grind = null;

    // Line: the checkpoints in order within `seconds`. The timer starts at
    // the first checkpoint, and starts again each tick the skater is in it.
    // A late finish drops the attempt.
    if (!obs.bailed) {
      for (const s of open) {
        const c = s.challenge;
        if (c.type !== "line") continue;
        const near = (i) => dist2(c.checkpoints[i][0], c.checkpoints[i][1], x, z) <= c.r;
        const prev = lines[s.id] ?? null;
        let a = prev;
        if (a) {
          a = { ...a, t: a.t + dt };
          if (a.t > c.seconds + 1e-9) a = null;
        }
        if (near(0)) {
          // A restart keeps its flag while the skater stays in ring 1.
          const restart = Boolean(prev) && (prev.next > 1 || prev.t >= k.lineRestartAfter || Boolean(prev.restarted));
          a = restart ? { next: 1, t: 0, restarted: true } : { next: 1, t: 0 };
        } else if (a && near(a.next)) a = { next: a.next + 1, t: a.t };
        if (a && a.next >= c.checkpoints.length) {
          claim(s);
          a = null;
        }
        if (a) lines = { ...lines, [s.id]: a };
        else if (lines[s.id]) {
          lines = { ...lines };
          delete lines[s.id];
        }
      }

      // Combo: the banked value (pending * multiplier) is `points` or more,
      // and the last link was inside the zone. The bank comes about 0.8 s
      // after the last link, so the bank position does not count.
      if (obs.linked) link = [x, z];
      if (obs.banked > 0) {
        if (link) for (const s of open) if (s.challenge.type === "combo" && obs.banked >= s.challenge.points && inZone(s.challenge.zone, link[0], link[1])) claim(s);
        link = null;
      }
    }
  }

  // Find: after the challenges, so a claim of an Unknown spot shows no Found
  // banner. The nearer spot shows its banner first.
  const finds = state.spots
    .filter((s) => !state.found.includes(s.id) && !done.includes(s))
    .map((s) => ({ s, d: findDistance(s, x, z) }))
    .filter((f) => f.d !== null)
    .sort((a, b) => a.d - b.d)
    .map((f) => f.s);

  const idle = !air && !grind && !link && Object.keys(lines).length === 0;
  const track = idle ? NO_TRACK : { air, grind, lines, link };
  const claims = state.spots.filter((s) => done.includes(s)); // file order
  return applyChanges(state.track === track ? state : { ...state, track }, dt, claims, finds, k, hold);
}

// Sets a spot to Found or Claimed with the normal effects (banner, points,
// run record). For the dev test hook; the game uses stepLandmarks.
export function markSpot(state, id, to, k = LANDMARKS) {
  const spot = state.spots.find((s) => s.id === id);
  if (!spot) return state;
  if (to === "claimed" && spot.challenge && !state.claimed.includes(id)) return applyChanges(state, 0, [spot], [], k);
  if (to === "found" || to === "claimed") return applyChanges(state, 0, [], [spot], k);
  return state;
}

// The observation of one tick from a run (src/sim/skate/run.js, after
// stepRun). `teleported` is true on the tick of a "Travel here" step.
export function landmarkObs(run, { teleported = false } = {}) {
  const s = run.skater;
  return {
    position: s.position,
    airborne: s.state === "air",
    landed: Boolean(s.justLanded),
    bailed: Boolean(s.justFell || s.respawned),
    teleported,
    grind: s.grind ? { id: s.grind.id, s: s.grind.s } : null,
    linked: run.moves.length > 0,
    banked: run.banked,
  };
}

// -------------------------------------------------------------------- save

// The save: { v: 1, levels: { <level>: { found: [ids], claimed: [ids], outfits } } }
// under the key `atl.landmarks`. `outfits` is the most outfits the level
// unlocked, so "Reset progress" can keep them.

const idList = (v) => (Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === "string"))] : []);

function cleanSave(raw, k) {
  const entries = [];
  if (raw && typeof raw === "object" && raw.v === k.saveVersion && raw.levels && typeof raw.levels === "object" && !Array.isArray(raw.levels)) {
    for (const [name, p] of Object.entries(raw.levels)) {
      if (!p || typeof p !== "object") continue;
      entries.push([name, { found: idList(p.found), claimed: idList(p.claimed), outfits: Number.isInteger(p.outfits) && p.outfits > 0 ? p.outfits : 0 }]);
    }
  }
  // Object.fromEntries defines own keys: a level named "__proto__" in a
  // hostile save is a plain entry and never the prototype of `levels`.
  return { v: k.saveVersion, levels: Object.fromEntries(entries) };
}

// Returns { save, ok, foreign }. `ok` is false when the storage is missing
// or throws (a private window, blocked site data): then the progress lasts
// for this page only. `foreign` is true when the stored value is from
// another version; the game reads it as empty.
export function readLandmarkSave(storage, k = LANDMARKS) {
  const empty = { v: k.saveVersion, levels: {} };
  let text;
  try {
    if (!storage) return { save: empty, ok: false, foreign: false };
    text = storage.getItem(k.saveKey);
  } catch {
    return { save: empty, ok: false, foreign: false };
  }
  if (text == null) return { save: empty, ok: true, foreign: false };
  try {
    const raw = JSON.parse(text);
    if (raw && typeof raw === "object" && raw.v === k.saveVersion) return { save: cleanSave(raw, k), ok: true, foreign: false };
  } catch {
    // Not JSON: read as empty.
  }
  return { save: empty, ok: true, foreign: true };
}

export function levelProgress(save, level) {
  return (level != null && Object.hasOwn(save.levels, level) ? save.levels[level] : null) ?? { found: [], claimed: [], outfits: 0 };
}

// The save with the progress of the level of `state`. The other levels stay.
export function withLevelProgress(save, state) {
  return { ...save, levels: { ...save.levels, [state.level]: { found: [...state.found], claimed: [...state.claimed], outfits: state.outfits } } };
}

// Writes the progress of `state`. Returns false when the storage is missing
// or throws.
export function writeLandmarkSave(storage, state, k = LANDMARKS) {
  return persistLevel(storage, state, k).saved;
}

// A different tab may have unlocked another print since this level loaded.
// Only rewards are permanent. Reset still deliberately clears the spots.
function persistLevel(storage, state, k) {
  const read = readLandmarkSave(storage, k);
  if (!read.ok) return { state, saved: false };
  const earned = Math.min(levelProgress(read.save, state.level).outfits, k.unlockFractions.length);
  if (earned > state.outfits) state = { ...state, outfits: earned };
  try {
    storage.setItem(k.saveKey, JSON.stringify(withLevelProgress(read.save, state)));
    return { state, saved: true };
  } catch {
    return { state, saved: false };
  }
}

// "Reset progress" for the levels that are not loaded: found and claimed
// clear, the outfits stay. Returns false when the storage is missing or throws.
export function resetLandmarkSave(storage, k = LANDMARKS) {
  const read = readLandmarkSave(storage, k);
  if (!read.ok) return false;
  const levels = Object.fromEntries(Object.entries(read.save.levels).map(([name, p]) => [name, { found: [], claimed: [], outfits: p.outfits }]));
  try {
    storage.setItem(k.saveKey, JSON.stringify({ v: k.saveVersion, levels }));
    return true;
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------- tracker

// The landmark state of one loaded level, with its save. Not pure: it holds
// the state and writes to `storage` when a spot changes. `tracker.saved` is
// false when the progress does not reach the storage (the settings menu then
// shows "Progress is not saved in this browser.").
export function createLandmarkTracker({ data, level = {}, storage = null, k = LANDMARKS } = {}) {
  const spots = prepareLandmarks(data, level, k);
  const read = readLandmarkSave(storage, k);
  let state = createLandmarks(spots, { level: data.level, progress: levelProgress(read.save, data.level) }, k);
  // Try one write at the start: some browsers read and then refuse to write.
  // A value from another version stays until the first change.
  let saved = read.ok;
  const persist = () => {
    ({ state, saved } = persistLevel(storage, state, k));
  };
  if (read.ok && !read.foreign) persist();
  const changed = () => state.events.found.length > 0 || state.events.claimed.length > 0;
  return {
    get state() {
      return state;
    },
    get saved() {
      return saved;
    },
    view: () => landmarkView(state, k),
    // One sim tick. Returns the events of the tick.
    step(obs, dt, opts) {
      state = stepLandmarks(state, obs, dt, opts, k);
      if (changed()) persist();
      return state.events;
    },
    startRun() {
      state = startLandmarkRun(state);
    },
    mark(id, to) {
      state = markSpot(state, id, to, k);
      if (changed()) persist();
      return spotState(state, id);
    },
    // "Reset progress", after the confirm dialog.
    reset() {
      state = resetLandmarks(state);
      saved = resetLandmarkSave(storage, k);
      if (saved) persist();
    },
  };
}

// The test hook for the e2e tests (GDD Open Question 2). The caller puts it
// at window.__atl.landmarks in a dev build only: with `dev` false this
// returns null, so a release build has no way to set a spot.
export function landmarkTestHook(tracker, { dev = false } = {}) {
  if (!dev) return null;
  return {
    states: () => Object.fromEntries(tracker.state.spots.map((s) => [s.id, spotState(tracker.state, s.id)])),
    view: () => tracker.view(),
    banner: () => ({ current: tracker.state.banner.current, waiting: tracker.state.banner.queue.length, merged: tracker.state.banner.merged }),
    run: () => tracker.state.run,
    saved: () => tracker.saved,
    find: (id) => tracker.mark(id, "found"),
    claim: (id) => tracker.mark(id, "claimed"),
    reset: () => tracker.reset(),
  };
}
