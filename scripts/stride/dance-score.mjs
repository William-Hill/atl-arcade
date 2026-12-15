import { targetSpan } from "./bankhead.js";

const mean = values => values.reduce((sum, x) => sum + x, 0) / values.length;
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));

// Pick the lowest hip on each beat from the original take. Skip entry,
// which starts partway through the first dip. Include transitions in guards.
export function accents(original, bpm) {
  const dips = [];
  for (let beat = 1; beat < 6; beat++) {
    const start = Math.round(beat * 3600 / bpm);
    const end = Math.round((beat + 1) * 3600 / bpm);
    const indices = original.flatMap(({ tick }, i) => tick >= start && tick < end ? [i] : []);
    const dip = indices.reduce((a, b) => original[a].hip < original[b].hip ? a : b);
    dips.push({ indices, dip, side: beat % 2 });
  }
  return dips;
}

export function danceScore(frames, original, bpm) {
  const guards = motionGuards(frames, original);
  const errors = [];
  const lifts = [];
  const offsets = [];
  for (const { indices, dip, side } of accents(original, bpm)) {
    const height = i => frames[i].wrists[side][1];
    lifts.push(height(dip) - original[dip].wrists[side][1]);
    const peak = indices.reduce((a, b) => height(a) > height(b) ? a : b);
    offsets.push(Math.abs(peak - dip) / 60);
    // A 100 ms window centred on each dip. The artistic target is a
    // wrist 10 cm above the head joint throughout that accent.
    for (let i = dip - 3; i <= dip + 3; i++) {
      errors.push(Math.abs(height(i) - frames[i].head - 0.10));
    }
  }
  return validate({
    meanErrorCm: mean(errors) * 100, meanLiftCm: mean(lifts) * 100, peakOffsetMs: mean(offsets) * 1000,
    ...guards,
  });
}

export function bankheadScore(frames, original) {
  const guards = motionGuards(frames, original);
  const active = frames.filter(frame => frame.phase >= 1 && frame.phase < 5);
  const span = frame => frame.wrists[1][2] - frame.wrists[0][2];
  const errors = active.map(frame => Math.abs(span(frame) - targetSpan(frame.phase)));
  // Subtract the knee dip. Expect one shoulder peak in the middle of
  // each half-beat, including both the cross and the open counts.
  const pulses = [];
  const offsets = [];
  for (let start = 1; start < 5; start += 0.5) {
    const window = active.filter(frame => frame.phase >= start && frame.phase < start + 0.5);
    const heights = window.map(frame => mean(frame.shoulderY) - frame.hip);
    const peak = Math.max(...heights);
    pulses.push(peak - Math.min(...heights));
    offsets.push(Math.abs(window[heights.indexOf(peak)].phase - start - 0.25));
  }
  const atCount = beat => mean(active
    .filter(frame => Math.abs(frame.phase - beat - 0.125) < 0.06)
    .map(span));
  return validate({
    meanErrorCm: mean(errors) * 100,
    // Score the weaker accent so a single good cross cannot hide a missed one.
    crossCm: -Math.max(atCount(2), atCount(4)) * 100,
    openCm: Math.min(atCount(1), atCount(3)) * 100,
    maxShrugOffsetBeats: Math.max(...offsets),
    shoulderRangeCm: mean(pulses) * 100,
    minWristDistanceCm: Math.min(...frames.map(frame => distance(...frame.wrists))) * 100,
    ...guards,
  });
}

function motionGuards(frames, original) {
  if (frames.length !== original.length) throw Error("Mismatched dance replays");
  let peakSpeed = 0;
  let peakAcceleration = 0;
  let skateDelta = 0;
  let yawDelta = 0;
  for (const [i, frame] of frames.entries()) {
    if (frame.tick !== original[i].tick) throw Error("Dance ticks out of sync");
    for (const [side, wrist] of frame.wrists.entries()) {
      const foot = frame.feet[side];
      const base = original[i].feet[side];
      skateDelta = Math.max(skateDelta, Math.hypot(foot.x - base.x, foot.z - base.z, foot.gap - base.gap));
      yawDelta = Math.max(yawDelta, Math.abs(foot.yaw - base.yaw));
      if (i < 1) continue;
      const last = frames[i - 1].wrists[side];
      peakSpeed = Math.max(peakSpeed, distance(wrist, last) * 60);
      if (i < 2) continue;
      const prev = frames[i - 2].wrists[side];
      const predicted = last.map((x, j) => 2 * x - prev[j]);
      peakAcceleration = Math.max(peakAcceleration, distance(wrist, predicted) * 3600);
    }
  }
  return { peakSpeed, peakAcceleration, skateDeltaMm: skateDelta * 1000, yawDelta };
}

function validate(result) {
  if (!Object.values(result).every(Number.isFinite)) throw Error("Invalid dance score");
  return result;
}
