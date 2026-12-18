import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ACCENTS, accentIds, accentKinds, accentPlan, nearestBeat } from "./accent-math.js";
import { ACCENT_FILES, accentUrl, createAccents } from "./accents.js";
import { createSkateState } from "../sim/skate/controller.js";

const skater = (over = {}) => ({ ...createSkateState(), ...over });
// 120 bpm: a beat each 0.5 s from t = 1.
const grid = { start: 1, bpm: 120 };

describe("accent plan", () => {
  it("finds the nearest beat of the grid", () => {
    expect(nearestBeat(2.2, grid)).toBeCloseTo(2, 9);
    expect(nearestBeat(2.3, grid)).toBeCloseTo(2.5, 9);
    expect(nearestBeat(2.3, null)).toBe(null);
    expect(nearestBeat(2.3, { start: 1, bpm: 0 })).toBe(null);
  });

  it("moves a peak forward onto a beat inside the window", () => {
    // The pop peak would be at 2.461; the beat at 2.5 is 0.039 s later.
    const p = accentPlan("trick", 2.45, grid);
    expect(p.peak).toBeCloseTo(2.5, 9);
    expect(p.at).toBeCloseTo(2.5 - ACCENTS.trick.sync, 9);
    expect(p.offset).toBe(0);
    expect(p.shift).toBeCloseTo(0.039, 9);
  });

  it("keeps the peak at the event when the near beat is already gone", () => {
    // The pop peak would be at 2.541; the beat at 2.5 passed 0.03 s before
    // the event, so the file would start after its peak.
    const p = accentPlan("trick", 2.53, grid);
    expect(p.peak).toBeCloseTo(2.53 + ACCENTS.trick.sync, 9);
    expect(p.at).toBeCloseTo(2.53, 9);
    expect(p.offset).toBe(0);
    expect(p.shift).toBe(0);
  });

  it("starts the file part way for a beat between the event and the unmoved peak", () => {
    // The pop peak would be at 2.506; the beat at 2.5 is after the event at 2.495.
    const p = accentPlan("trick", 2.495, grid);
    expect(p.peak).toBeCloseTo(2.5, 9);
    expect(p.at).toBeCloseTo(2.495, 9);
    expect(p.offset).toBeCloseTo(2.495 - (2.5 - ACCENTS.trick.sync), 9);
    expect(p.shift).toBeLessThan(0);
  });

  it("keeps the peak at the event when no beat is near or no grid plays", () => {
    const far = accentPlan("dust", 2.2, grid);
    expect(far.shift).toBe(0);
    expect(far.at).toBeCloseTo(2.2, 9);
    expect(far.peak).toBeCloseTo(2.2 + ACCENTS.dust.sync, 9);
    expect(accentPlan("dust", 2.2, null).shift).toBe(0);
    expect(accentPlan("nothing", 2.2, grid)).toBe(null);
  });

  it("never moves a peak more than the window of its kind", () => {
    for (const kind of Object.keys(ACCENTS)) {
      for (let now = 1; now < 3; now += 0.013) {
        const p = accentPlan(kind, now, grid);
        expect(Math.abs(p.shift)).toBeLessThanOrEqual(ACCENTS[kind].window + 1e-9);
        expect(p.at).toBeGreaterThanOrEqual(now);
        expect(p.offset).toBeGreaterThanOrEqual(0);
        expect(p.peak).toBeGreaterThanOrEqual(now);
      }
    }
  });
});

describe("accent triggers", () => {
  it("asks for the grind zip, one trick pop and the dust thud", () => {
    const moves = [{ points: 100, onBeat: false }, { points: 50, onBeat: true }];
    expect(accentKinds(skater(), skater({ justSnapped: true }), moves, { strength: 0.5 })).toEqual(["grind", "beatTrick", "dust"]);
    expect(accentKinds(skater(), skater(), [{ points: 10, onBeat: false }])).toEqual(["trick"]);
  });

  it("skips a move with no points and a soft landing", () => {
    expect(accentKinds(skater(), skater(), [{ points: 0, onBeat: true }], { strength: 0 })).toEqual([]);
    expect(accentKinds(null, skater({ justSnapped: true }))).toEqual([]);
  });
});

describe("accent files", () => {
  it("has an Opus and an AAC file for each sound, with a provenance record", () => {
    const prov = JSON.parse(readFileSync(new URL("../../assets/sfx/provenance.json", import.meta.url), "utf8"));
    expect(prov.license).toBe("CC0-1.0");
    for (const id of accentIds()) {
      for (const ext of ["ogg", "m4a"]) {
        const bytes = readFileSync(new URL(`../../assets/sfx/${id}.${ext}`, import.meta.url));
        expect(bytes.length, `${id}.${ext}`).toBeGreaterThan(500);
        expect(bytes.length, `${id}.${ext}`).toBeLessThan(16 * 1024);
      }
      const rec = prov.sounds.find((s) => s.id === id);
      expect(rec, id).toBeTruthy();
      expect(rec.files).toEqual([`${id}.ogg`, `${id}.m4a`]);
    }
  });

  it("picks the AAC file where Opus does not play", () => {
    expect(accentUrl("pop-medium-in", () => "probably")).toMatch(/pop-medium-in\.ogg/);
    expect(accentUrl("pop-medium-in", () => "")).toMatch(/pop-medium-in\.m4a/);
    expect(accentUrl("nothing")).toBe(null);
    expect(Object.keys(ACCENT_FILES).sort()).toEqual(accentIds().sort());
  });
});

// A fake AudioContext: it records the started sources.
function fakeContext() {
  const started = [];
  return {
    started,
    currentTime: 2.45,
    destination: {},
    decodeAudioData: async (bytes) => ({ duration: 0.3, bytes }),
    createGain: () => ({ gain: { value: 0 }, connect: (n) => n }),
    createBufferSource() {
      const src = { buffer: null, connect: (n) => n, start: (at, offset) => started.push({ id: src.buffer.id, at, offset, gain: null }) };
      return src;
    },
  };
}

describe("the accent player", () => {
  const fetchFn = async (u) => ({ ok: true, arrayBuffer: async () => u });

  it("loads the files after the clock runs and plays an accent on the beat", async () => {
    const ctx = fakeContext();
    const clock = { ctx, running: true, muted: false, startTime: 1, bpm: 120 };
    const decoded = [];
    ctx.decodeAudioData = async (u) => {
      const id = String(u).match(/sfx\/([a-z-]+)\./)[1];
      decoded.push(id);
      return { duration: 0.3, id };
    };
    const acc = createAccents(clock, { fetchFn, canPlayType: () => "probably" });
    acc.observe(skater(), skater());
    await acc.loaded;
    expect(decoded.sort()).toEqual(accentIds().sort());
    acc.observe(skater(), skater(), [{ points: 120, onBeat: false }]);
    expect(ctx.started).toHaveLength(1);
    expect(ctx.started[0].id).toBe("pop-medium-in");
    expect(ctx.started[0].at).toBeCloseTo(2.5 - ACCENTS.trick.sync, 9);
    expect(acc.info).toMatchObject({ played: 1, onBeat: 1, missed: 0, loaded: 4, failed: 0 });
    expect(acc.info.counts.trick).toBe(1);
  });

  it("counts an accent before the files load as missed, and plays nothing when muted", async () => {
    const ctx = fakeContext();
    const clock = { ctx, running: true, muted: false, startTime: 1, bpm: 120 };
    const acc = createAccents(clock, { fetchFn, canPlayType: () => "probably" });
    acc.play("grind");
    expect(acc.info.missed).toBe(1);
    await acc.loaded;
    clock.muted = true;
    acc.play("grind");
    expect(ctx.started).toHaveLength(0);
    expect(acc.info.counts.grind).toBe(2);
  });

  it("survives a failed file", async () => {
    const ctx = fakeContext();
    const clock = { ctx, running: true, muted: false, startTime: 1, bpm: 120 };
    const acc = createAccents(clock, { fetchFn: async () => ({ ok: false, status: 404 }), canPlayType: () => "probably" });
    acc.play("dust");
    await acc.loaded;
    expect(acc.info.failed).toBe(4);
    expect(acc.play("dust")).toMatchObject({ id: "impact-light-soft" });
    expect(ctx.started).toHaveLength(0);
  });
});
