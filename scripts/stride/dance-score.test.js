import { expect, it } from "vitest";
import { targetSpan } from "./bankhead.js";
import { bankheadScore, danceScore } from "./dance-score.mjs";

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
    const span = targetSpan(phase);
    const shoulder = frame.hip + 0.5 - 0.03 * Math.cos(4 * Math.PI * phase);
    return {
      ...frame, phase, shoulderY: [shoulder, shoulder],
      wrists: [[0.2, 1, -span / 2], [0.4, 1, span / 2]],
    };
  });
}

it("measures signed Bankhead spacing separately from depth and isolates double-time shrugs", () => {
  const frames = bankheadReplay();
  const score = bankheadScore(frames, frames);
  expect(score.meanErrorCm).toBeCloseTo(0);
  expect(score.openCm).toBeCloseTo(60, 0);
  expect(score.crossCm).toBeCloseTo(16, 0);
  expect(score.minWristDistanceCm).toBeGreaterThanOrEqual(20);
  expect(score.shoulderRangeCm).toBeCloseTo(6, 0);
  expect(score.maxShrugOffsetBeats).toBeLessThan(1 / 30);
});

it("detects a skipped second cross, a late shrug and wrists touching on exit", () => {
  const frames = bankheadReplay();
  for (const frame of frames) {
    if (frame.phase >= 4 && frame.phase < 4.5) {
      frame.wrists.reverse();
      frame.shoulderY.fill(frame.hip + frame.phase);
    }
  }
  frames.at(-1).wrists[1] = frames.at(-1).wrists[0];
  const score = bankheadScore(frames, bankheadReplay());
  expect(score.crossCm).toBeLessThan(0);
  expect(score.maxShrugOffsetBeats).toBeGreaterThan(0.2);
  expect(score.minWristDistanceCm).toBe(0);
});
