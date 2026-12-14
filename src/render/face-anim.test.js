import { describe, expect, it } from "vitest";
import { EYES, FACE, MOUTHS, cheer, createFaceState, moodFor, stepFace } from "./face-anim.js";

const run = (state, clip, seconds, dt = 1 / 60) => {
  const seen = [];
  let s = state;
  for (let t = 0; t < seconds; t += dt) {
    s = stepFace(s, clip, dt);
    seen.push(s);
  }
  return { state: s, seen };
};

describe("face moods", () => {
  it("gives every mood a known eye state and mouth state", () => {
    for (const clip of ["idle", "push", "coast", "bail", "land", "dance_prep", "air_mute", "grind_soul", "manual", "unknown", null]) {
      const m = moodFor(clip);
      expect(EYES).toContain(m.eyes);
      expect(MOUTHS).toContain(m.mouth);
    }
  });

  it("smiles while cruising, cheers in the air, and closes the eyes on a bail", () => {
    expect(moodFor("coast")).toEqual({ eyes: "open", mouth: "smile" });
    expect(moodFor("air_japan")).toEqual({ eyes: "open", mouth: "open" });
    expect(moodFor("dance_swagsurf")).toEqual({ eyes: "happy", mouth: "smile" });
    expect(moodFor("bail")).toEqual({ eyes: "closed", mouth: "open" });
  });
});

describe("blinks", () => {
  it("blinks every 2.2 to 5 s while the eyes are open", () => {
    const { seen } = run(createFaceState(7), "coast", 30);
    const closings = seen.filter((s, i) => s.eyes === "closed" && seen[i - 1]?.eyes !== "closed").length;
    expect(closings).toBeGreaterThanOrEqual(Math.floor(30 / FACE.blinkMax));
    expect(closings).toBeLessThanOrEqual(Math.ceil(30 / FACE.blinkMin));
    // A blink goes open, half, closed, half, open.
    const seq = seen.map((s) => s.eyes).filter((e, i, a) => e !== a[i - 1]);
    expect(seq.slice(0, 5)).toEqual(["open", "half", "closed", "half", "open"]);
  });

  it("is deterministic for one seed", () => {
    const a = run(createFaceState(3), "idle", 12).seen.map((s) => s.eyes).join();
    const b = run(createFaceState(3), "idle", 12).seen.map((s) => s.eyes).join();
    expect(a).toBe(b);
  });

  it("does not blink during a dance (happy eyes)", () => {
    const { seen } = run(createFaceState(1), "dance_prep", 10);
    expect(new Set(seen.map((s) => s.eyes))).toEqual(new Set(["happy"]));
  });
});

describe("cheer and landing", () => {
  it("follows a completed cheer with a grin even while pushing", () => {
    let s = cheer(createFaceState(1));
    s = stepFace(s, "push", 1 / 60);
    expect([s.eyes, s.mouth]).toEqual(["happy", "open"]);
    s = run(s, "push", FACE.cheerTime).state;
    expect(s.mouth).toBe("smile");
    s = run(s, "push", FACE.grinTime).state;
    expect(s.mouth).toBe("neutral");
  });

  it("smiles for a moment after a landing", () => {
    let s = stepFace(createFaceState(1), "land", 1 / 60);
    s = stepFace(s, "push", 1 / 60);
    expect(s.mouth).toBe("smile");
    s = run(s, "push", FACE.landSmile).state;
    expect(s.mouth).toBe("neutral");
  });
});

describe("overlapping reactions", () => {
  const dt = 1 / 60;

  it.each(["jump", "land_stumble", "bail", "air_mute", "dance_prep", "grind_soul", "manual_toe"])("cancels a bank on %s", (clip) => {
    const mid = run(cheer(createFaceState()), "coast", 0.5).state;
    expect(mid.jawOpen).toBeGreaterThan(0.9);
    const cut = stepFace(mid, clip, dt);
    expect(cut).toMatchObject({ cheer: 0, jawOpen: 0, lipRaise: 0, cheekRaise: 0, lookUp: 0 });
    expect(run(cut, "coast", 1).seen.every((s) => s.grin === 0)).toBe(true);
  });

  it("replaces a grin or relief with a single pending effort", () => {
    const grin = run(cheer(createFaceState()), "coast", 1.4).state;
    const relief = stepFace(createFaceState(), "land", dt);
    for (const prev of [grin, relief]) {
      const first = stepFace(prev, "push", dt, true);
      expect(first).toMatchObject({ grin: 0, smile: 0, mouth: "neutral", focus: FACE.focusTime });
      expect(stepFace(first, "push", dt, true).focus).toBeLessThan(first.focus);
    }
  });

  it("finishes a blink through a cheer and freezes both during pause", () => {
    const blink = stepFace({ ...createFaceState(), untilBlink: 0 }, "coast", dt);
    const overlap = stepFace(cheer(blink), "coast", 0.05);
    expect(overlap).toMatchObject({ blink: "closed", eyes: "happy", mouth: "open" });
    expect(stepFace(overlap, "jump", 0, true)).toBe(overlap);
    expect(stepFace(overlap, "coast", 0.12)).toMatchObject({ blink: null, eyes: "happy" });
  });

  it("defers a due blink at takeoff and counts the wince as a blink", () => {
    const jump = stepFace({ ...createFaceState(), untilBlink: 0 }, "jump", dt);
    expect(jump.blink).toBeNull();
    const rough = run(jump, "land_stumble", 0.4);
    expect(rough.seen.every((s) => !s.blink && !s.smile)).toBe(true);
    expect(rough.state.untilBlink).toBeGreaterThan(1);
    expect(stepFace(rough.state, "coast", dt).squint).toBe(0);
  });
});

it.each([30, 60, 120])("retimes the reference peaks at %i Hz", (fps) => {
  const dt = 1 / fps;
  function peak(frames, channel) {
    const values = frames.map((frame) => frame[channel]);
    return values.indexOf(Math.max(...values));
  }
  const focus = run(createFaceState(), "jump", FACE.focusTime, dt).seen;
  const rough = run(createFaceState(), "land_stumble", FACE.winceTime, dt).seen;
  const bank = run(cheer(createFaceState()), "coast", FACE.cheerTime + FACE.grinTime, dt).seen;
  // Jump and impact start on entry. A bank is signaled before the first step.
  expect(Math.abs(peak(focus, "intent") * dt - 0.18)).toBeLessThanOrEqual(dt);
  expect(Math.abs(peak(rough, "squint") * dt - 0.2)).toBeLessThanOrEqual(dt);
  for (const [channel, time] of [["jawOpen", 0.5], ["lipRaise", 0.8], ["cheekRaise", 1.2], ["cornerPull", 1.51]]) {
    expect(Math.abs((peak(bank, channel) + 1) * dt - time)).toBeLessThanOrEqual(dt + 1e-6);
  }
});
