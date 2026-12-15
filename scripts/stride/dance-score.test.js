import { expect, it } from "vitest";
import { bankheadScore, danceScore, stompScore } from "./dance-score.mjs";

function stompFrames() {
  // At 130 BPM tick 55 is closer to beat two than tick 56, but precedes it.
  return Array.from({ length: 112 }, (_, tick) => {
    const beat = tick * 130 / 3600;
    const phase = beat % 2;
    const side = beat < 2 || beat >= 4 ? 1 : -1;
    let reach = 0;
    if (Math.abs(phase - 1) < 0.06) reach = 0.32;
    if (Math.abs(phase - 1.5) < 0.06) reach = 0.4;
    const feet = [-1, 1].map(sign => ({
      x: sign === side ? reach : 0,
      z: -side * 0.19 + sign * (0.11 + (sign === side ? reach : 0)),
      gap: phase > 1.6 || (sign === side && phase > 0.7) ? 0.16 : 0,
    }));
    const hipZ = -0.30 * Math.sin(Math.PI * beat / 2);
    const spread = 0.8 * Math.sin(Math.PI * phase / 2) - 0.05;
    return {
      beat, feet, hipZ, height: Math.abs(phase - 0.26) < 0.05 ? 0.9 : 1,
      span: 2 * spread, wrists: [[0, 1, -spread], [0, 1, spread]],
    };
  });
}

it("checks both Stomp kicks and the first two-skate contact after a fractional beat", () => {
  const frames = stompFrames();
  expect(Object.values(stompScore(frames)).every(Boolean)).toBe(true);
  frames[97].feet[0].x = 0;
  frames[56].feet[1].gap = 0.03;
  expect(stompScore(frames)).toMatchObject({ kicks: false, catch: false });
});

it("rejects repeated identical kicks, stationary hips and a wrist snap on the Stomp loop", () => {
  const frames = stompFrames();
  for (const frame of frames) frame.hipZ = 0;
  frames[42].feet[1].x = frames[28].feet[1].x;
  frames.at(-1).wrists[0][0] += 0.2;
  expect(stompScore(frames)).toMatchObject({ kicks: true, accent: false, transfer: false, smooth: false });
});

function replay(lift) {
  return Array.from({ length: 180 }, (_, tick) => {
    const beat = Math.floor(tick / 30);
    const offset = tick % 30 - 15;
    const hip = 1 + offset ** 2 / 1000;
    const wrists = [[0, 1, 0], [0, 1, 0]];
    wrists[beat % 2][1] = hip + lift - (offset - 2) ** 2 / 500;
    return {
      tick, hip, head: hip + 0.5, wrists,
      feet: [0, 1].map(z => ({ x: tick / 60, z, yaw: 0, gap: 0 })),
    };
  });
}

it("compares alternating wrists to the moving head across each dip, skipping entry", () => {
  const frames = replay(0.6);
  frames[15].wrists[0][1] = 2;
  const score = danceScore(frames, replay(0.3), 120);
  expect(score.meanLiftCm).toBeCloseTo(30);
  expect(score.meanErrorCm).toBeCloseTo(1.6);
  expect(score.peakOffsetMs).toBeCloseTo(4000 / 60);
});

it("includes a skate change on exit and rejects out-of-sync replays", () => {
  const frames = replay(0.6);
  frames.at(-1).feet[1].gap = 0.002;
  expect(danceScore(frames, replay(0.3), 120).skateDeltaMm).toBeCloseTo(2);
  frames[80].tick++;
  expect(() => danceScore(frames, replay(0.3), 120)).toThrow("out of sync");
});

function bankheadReplay() {
  return replay(0).map(frame => {
    const phase = frame.tick / 30;
    const center = 0.05 * Math.sin(Math.PI * phase);
    const height = 1.5 + 0.03 * Math.cos(2 * Math.PI * phase);
    return {
      ...frame, phase, hip: 1, hipX: 0, hipZ: 0, hands: { extension: -0.02, thumbGap: 0.015 },
      shoulders: [-1, 1].map(sign => [0, height, center + sign * 0.2]),
      elbows: [-1, 1].map(sign => [0.1, height - 0.25, center + sign * 0.22]),
      wrists: [-1, 1].map(sign => [0.25, height - 0.1, center + sign * 0.155]),
    };
  });
}

it("scores a compact Bankhead Bounce relative to the moving chest and hips", () => {
  const frames = bankheadReplay();
  const score = bankheadScore(frames, frames);
  expect(score.meanErrorCm).toBeCloseTo(0);
  expect(score.meanSpanCm).toBeCloseTo(31);
  expect(score.minSideMarginCm).toBeCloseTo(15.5);
  expect(score.minWristAboveElbowCm).toBeCloseTo(15);
  expect(score.minArcCm).toBeGreaterThan(5);
  expect(score.minShrugCm).toBeGreaterThan(5);
  expect(score.shoulderRmsPerBeat2).toBeLessThan(1);
  expect(score.wristRmsPerBeat2).toBeLessThan(1);
});

it("detects either forearm crossing even with correct wrist spacing and during exit", () => {
  const frames = bankheadReplay();
  frames[60].wrists.forEach(wrist => { wrist[2] += 0.2; });
  const score = bankheadScore(frames, bankheadReplay());
  expect(score.meanErrorCm).toBeCloseTo(0);
  expect(score.minSideMarginCm).toBeCloseTo(-4.5);
  frames.at(-1).elbows[1][2] = -0.1;
  expect(bankheadScore(frames, bankheadReplay()).minSideMarginCm).toBeLessThan(-5);
});

it("catches an open hand even with the wrists in position", () => {
  const frames = bankheadReplay();
  frames[91].hands.extension = 0.10;
  frames[112].hands.thumbGap = 0.06;
  const score = bankheadScore(frames, bankheadReplay());
  expect(score.meanErrorCm).toBeCloseTo(0);
  expect(score.maxFingerExtensionCm).toBeCloseTo(10);
  expect(score.maxThumbGapCm).toBeCloseTo(6);
});

it("measures each wrist's delay and a flared elbow independently of spacing", () => {
  const frames = bankheadReplay();
  const original = bankheadReplay();
  expect(bankheadScore(frames, original).minWristDelayBeats).toBeCloseTo(0);
  for (const frame of frames) {
    for (const wrist of frame.wrists) {
      wrist[1] = 1.4 + 0.03 * Math.cos(2 * Math.PI * (frame.phase - 0.05));
    }
  }
  const score = bankheadScore(frames, original);
  expect(score.minWristDelayBeats).toBeCloseTo(0.05);
  expect(score.maxWristDelayBeats).toBeCloseTo(0.05);
  expect(score.maxElbowReachCm).toBeCloseTo(22);

  frames[60].elbows[0][2] = -0.36;
  frames[59].wrists[1][1] = 1.45;
  const missed = bankheadScore(frames, original);
  expect(missed.minWristDelayBeats).toBeLessThan(0);
  expect(missed.maxElbowReachCm).toBeCloseTo(36);
  expect(missed.meanErrorCm).toBeCloseTo(0);
});

it("requires the chest and both fists to advance and return relative to the hips", () => {
  const frames = bankheadReplay();
  const original = bankheadReplay();
  for (const frame of frames) {
    const dip = -Math.cos(2 * Math.PI * frame.phase);
    frame.hipX = 0.15 * dip;
    for (const shoulder of frame.shoulders) shoulder[0] = frame.hipX;
    for (const wrist of frame.wrists) wrist[0] += frame.hipX + 0.08 * dip;
  }
  const translated = bankheadScore(frames, original);
  expect(translated.minTorsoAdvanceCm).toBeCloseTo(0);
  expect(translated.minWristAdvanceCm).toBeGreaterThan(10);

  for (const frame of frames) {
    for (const shoulder of frame.shoulders) shoulder[0] -= 0.07 * Math.cos(2 * Math.PI * frame.phase);
    // One fist stays forward through the final rise.
    if (frame.phase >= 4.75) frame.wrists[0][0] = frame.hipX + 0.33;
  }
  const missed = bankheadScore(frames, original);
  expect(missed.minTorsoAdvanceCm).toBeGreaterThan(10);
  expect(missed.minWristAdvanceCm).toBeLessThan(0);
});

it("requires a smaller shoulder rebound at every side turn", () => {
  const frames = bankheadReplay();
  const original = bankheadReplay();
  expect(bankheadScore(frames, original).maxReboundCm).toBeLessThan(1);
  for (const frame of frames) {
    for (const shoulder of frame.shoulders) {
      shoulder[1] += 0.03 * Math.cos(4 * Math.PI * frame.phase);
    }
  }
  const score = bankheadScore(frames, original);
  expect(score.minReboundCm).toBeGreaterThan(2);
  expect(score.maxReboundCm).toBeLessThan(4);

  for (const frame of frames) {
    if (frame.phase >= 3 && frame.phase < 4) frame.shoulders = original[frame.tick].shoulders;
  }
  expect(bankheadScore(frames, original).minReboundCm).toBeLessThan(1);
});

it("catches the old double bounce and a hitch in just one wrist", () => {
  const frames = bankheadReplay();
  for (const frame of frames) {
    for (const shoulder of frame.shoulders) {
      shoulder[1] = 1.5 - 0.045 * Math.cos(4 * Math.PI * frame.phase);
    }
  }
  frames[95].wrists[1][1] += 0.03;
  const score = bankheadScore(frames, bankheadReplay());
  expect(score.minArcCm).toBeCloseTo(0);
  expect(score.shoulderRmsPerBeat2).toBeGreaterThan(3.8);
  expect(score.wristRmsPerBeat2).toBeGreaterThan(5);
});

it("detects a late shrug and a dropped hand", () => {
  const frames = bankheadReplay();
  for (const frame of frames) {
    if (frame.phase >= 3.75 && frame.phase < 4.75) {
      for (const shoulder of frame.shoulders) {
        shoulder[1] = 1.5 - 0.03 * Math.cos(2 * Math.PI * frame.phase);
      }
    }
  }
  frames[90].wrists[0][1] = frames[90].elbows[0][1] - 0.01;
  const score = bankheadScore(frames, bankheadReplay());
  expect(score.minShrugCm).toBeLessThan(0);
  expect(score.minWristAboveElbowCm).toBeCloseTo(-1);
});

it("requires the wrists to travel with the torso on every alternating beat", () => {
  const frames = bankheadReplay();
  const original = bankheadReplay();
  expect(bankheadScore(frames, original).minHandFollowCm).toBeCloseTo(0);
  for (const frame of frames) {
    const rock = Math.sin(Math.PI * frame.phase);
    for (const wrist of frame.wrists) wrist[2] += 0.04 * rock;
  }
  const score = bankheadScore(frames, original);
  expect(score.torsoTravelCm).toBeCloseTo(10);
  expect(score.handTravelCm).toBeCloseTo(18);
  expect(score.minTorsoRockCm).toBeGreaterThan(4);
  expect(score.minHandFollowCm).toBeGreaterThan(3);

  const oneHand = bankheadReplay();
  for (const frame of oneHand) {
    const rock = Math.sin(Math.PI * frame.phase);
    frame.hipZ = 0.05 * rock;
    frame.wrists[0][2] += 0.08 * rock;
  }
  const translated = bankheadScore(oneHand, original);
  expect(translated.minHandFollowCm).toBeCloseTo(0);
  expect(translated.torsoTravelCm).toBeCloseTo(0);

  // Missing one beat can leave the overall range undisturbed.
  for (const frame of frames) {
    if (frame.phase >= 3 && frame.phase < 4) {
      for (const shoulder of frame.shoulders) shoulder[2] = 0;
    }
  }
  const missed = bankheadScore(frames, original);
  expect(missed.torsoTravelCm).toBeCloseTo(10);
  expect(missed.minTorsoRockCm).toBeCloseTo(0);
});
