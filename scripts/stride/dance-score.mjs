import { wristOffset } from "../../src/render/bankhead.js";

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

// Measure vertical acceleration per beat so the same arc scores alike
// at different tempos. Keep the entry/exit speed guards separate.
function rmsBounce(frames, height) {
  const step = frames[1].phase - frames[0].phase;
  const y = frames.map(height);
  const squared = y.slice(2).map((next, i) => {
    const acceleration = (next - 2 * y[i + 1] + y[i]) / (step * step);
    return acceleration ** 2;
  });
  return Math.sqrt(mean(squared));
}

// At 60 Hz a shoulder and wrist can peak in the same sampled frame.
// Estimate the crest between ticks with a parabola through three samples.
function crestPhase(frames, height) {
  const y = frames.map(height);
  const i = y.indexOf(Math.max(...y));
  if (i === 0 || i === y.length - 1) return frames[i].phase;
  const offset = (y[i + 1] - y[i - 1]) / (2 * (2 * y[i] - y[i - 1] - y[i + 1]));
  return frames[i].phase + offset * (frames[i + 1].phase - frames[i].phase);
}

export function bankheadScore(frames, original) {
  const guards = motionGuards(frames, original);
  const active = frames.filter(frame => frame.phase >= 1 && frame.phase < 5);
  // Both endpoints of each forearm must stay on their side of the
  // moving chest, including the blends into and out of the dance.
  const midpoint = pair => mean(pair.map(point => point[2]));
  const margins = frames.flatMap(({ shoulders, elbows, wrists }) => {
    const center = midpoint(shoulders);
    return wrists.map((wrist, side) => {
      const sign = side === 0 ? -1 : 1;
      return Math.min(sign * (wrist[2] - center), sign * (elbows[side][2] - center));
    });
  });
  const spans = active.map(frame => frame.wrists[1][2] - frame.wrists[0][2]);
  const lifts = active.flatMap(frame => frame.wrists.map((wrist, i) => wrist[1] - frame.elbows[i][1]));
  const elbowReach = active.flatMap(frame =>
    frame.elbows.map(elbow => Math.abs(elbow[2] - midpoint(frame.shoulders))));
  // The replay faces +X. Measure lateral travel relative to the pelvis
  // so a whole-body translation cannot stand in for the rock.
  const torsoZ = frame => midpoint(frame.shoulders) - frame.hipZ;
  const torsoX = frame => mean(frame.shoulders.map(point => point[0])) - frame.hipX;
  const wristX = frame => mean(frame.wrists.map(point => point[0])) - frame.hipX;
  const wristZ = (frame, i) => frame.wrists[i][2] - midpoint(frame.shoulders);
  const neutral = [0, 1].map(i => mean(active.map(frame => wristZ(frame, i))));
  const travel = points => Math.max(...points) - Math.min(...points);
  const torso = [];
  const follow = [];
  const torsoDepth = [];
  const wristDepth = [];
  const shoulderY = frame => mean(frame.shoulders.map(point => point[1]));
  const wristHeights = [0, 1].map(i => frame => frame.wrists[i][1]);
  const arcs = [];
  const shrugs = [];
  const rebounds = [];
  const delays = [];
  for (let beat = 1; beat < 5; beat++) {
    const side = beat % 2 ? -1 : 1;
    const accent = active.filter(frame => Math.abs(frame.phase - beat - 0.5) <= 0.125);
    // High through center, low at each side. Check both the visible arc
    // and the shoulder lift relative to the hips on every sweep.
    const centerFrames = frames.filter(frame => Math.abs(frame.phase - beat) <= 0.125);
    // The chest and each fist move forward on the dip and draw back
    // on the next rise. Use the nearer of the two bracketing rises.
    const nextCenter = frames.filter(frame => Math.abs(frame.phase - (beat + 1)) <= 0.125);
    const advance = depth => mean(accent.map(depth))
      - Math.max(mean(centerFrames.map(depth)), mean(nextCenter.map(depth)));
    torsoDepth.push(advance(torsoX));
    const drop = height => mean(centerFrames.map(height)) - mean(accent.map(height));
    arcs.push(drop(shoulderY), ...wristHeights.map(drop));
    shrugs.push(drop(frame => shoulderY(frame) - frame.hip));
    // A rebound has a valley on both sides of the smaller crest.
    const valley = start => Math.min(...active
      .filter(frame => Math.abs(frame.phase - beat - start) <= 0.125)
      .map(shoulderY));
    rebounds.push(Math.max(...accent.map(shoulderY)) - Math.max(valley(0.25), valley(0.75)));
    const sweep = frames.filter(frame => Math.abs(frame.phase - beat) <= 0.25);
    torso.push(side * mean(accent.map(torsoZ)));
    // Check each hand. One sweeping wrist can mask a stationary one.
    for (const [i, center] of neutral.entries()) {
      wristDepth.push(advance(frame => frame.wrists[i][0] - frame.hipX));
      follow.push(side * (mean(accent.map(frame => wristZ(frame, i))) - center));
      const shoulder = crestPhase(sweep, frame => frame.shoulders[i][1]);
      delays.push(crestPhase(sweep, wristHeights[i]) - shoulder);
    }
  }
  return validate({
    meanErrorCm: mean(spans.map(span => Math.abs(span - 2 * wristOffset))) * 100,
    meanSpanCm: mean(spans) * 100,
    torsoTravelCm: travel(active.map(torsoZ)) * 100,
    handTravelCm: travel(active.map(frame => midpoint(frame.wrists) - frame.hipZ)) * 100,
    torsoDepthCm: travel(active.map(torsoX)) * 100,
    handDepthCm: travel(active.map(wristX)) * 100,
    minTorsoAdvanceCm: Math.min(...torsoDepth) * 100,
    minWristAdvanceCm: Math.min(...wristDepth) * 100,
    minTorsoRockCm: Math.min(...torso) * 100,
    minHandFollowCm: Math.min(...follow) * 100,
    maxFingerExtensionCm: Math.max(...active.map(frame => frame.hands.extension)) * 100,
    maxThumbGapCm: Math.max(...active.map(frame => frame.hands.thumbGap)) * 100,
    minSideMarginCm: Math.min(...margins) * 100,
    minWristAboveElbowCm: Math.min(...lifts) * 100,
    maxElbowReachCm: Math.max(...elbowReach) * 100,
    minWristDelayBeats: Math.min(...delays),
    maxWristDelayBeats: Math.max(...delays),
    minArcCm: Math.min(...arcs) * 100,
    minShrugCm: Math.min(...shrugs) * 100,
    minReboundCm: Math.min(...rebounds) * 100,
    maxReboundCm: Math.max(...rebounds) * 100,
    shoulderRmsPerBeat2: rmsBounce(active, shoulderY),
    wristRmsPerBeat2: Math.max(...wristHeights.map(height => rmsBounce(active, height))),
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

// The cycle starts on the preceding landing. Each new lead kicks on
// 1-and and lands on 2. Measure the played clip, including interpolation.
export function stompScore(frames) {
  // Use metres per beat so the same limits apply at every tempo.
  const smooth = frames.slice(1).every((frame, i) => {
    const prev = frames[i];
    const dt = frame.beat - prev.beat;
    return Math.abs(frame.hipZ - prev.hipZ) < 0.9 * dt
      && frame.wrists.every((point, j) => distance(point, prev.wrists[j]) < 4 * dt);
  });
  const checks = {
    floor: frames.every(f => f.feet.every(foot => foot.gap >= -0.002)),
    kicks: true, support: true, hop: true, catch: true, accent: true, transfer: true, smooth,
  };
  const at = beat => frames.reduce((a, b) =>
    Math.abs(a.beat - beat) < Math.abs(b.beat - beat) ? a : b);
  for (const start of [0, 2]) {
    const side = start === 0 ? 1 : -1;
    const lead = start === 0 ? 1 : 0;
    // At fractional ticks the closest frame can still be airborne.
    const base = frames.find(f => f.beat >= start);
    const first = at(start + 1);
    const second = at(start + 1.5);
    const recoil = at(start + 1.25).feet[lead];
    for (const { feet, span } of [first, second]) {
      const advance = feet[lead].x - recoil.x;
      const lateral = side * (feet[lead].z - recoil.z);
      checks.kicks &&= advance > 0.25 && lateral > 0.22 && Math.abs(advance - lateral) < 0.12 && span > 1;
    }
    const kicks = frames.filter(f => f.beat >= start + 0.8 && f.beat <= start + 1.55);
    const planted = base.feet[1 - lead];
    checks.accent &&= second.feet[lead].x - first.feet[lead].x > 0.05
      && side * (second.feet[lead].z - first.feet[lead].z) > 0.05;
    checks.transfer &&= Math.abs(first.hipZ - planted.z) < 0.04
      && side * (second.hipZ - first.hipZ) > 0.08;
    checks.support &&= kicks.every(f => {
      const foot = f.feet[1 - lead];
      return f.feet[lead].gap > 0.10 && foot.gap < 0.005
        && Math.hypot(foot.x - planted.x, foot.z - planted.z) < 0.005;
    });
    checks.hop &&= at(start + 1.8).feet.every(foot => foot.gap > 0.06);
    const landing = frames.find(f => f.beat >= start + 2);
    checks.catch &&= base.height - at(start + 0.26).height > 0.08;
    checks.catch &&= landing.span < 0 && landing.feet.every((foot, i) =>
      foot.gap < 0.005 && side * (foot.z - base.feet[i].z) > 0.3);
  }
  return checks;
}
