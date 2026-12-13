import { describe, expect, it } from "vitest";
import { STAGES, createActivationTrace, frameStats, percentile, stagesOverBudget } from "./activation-trace.js";

function clock() {
  const c = { t: 0 };
  return { c, now: () => c.t };
}

describe("createActivationTrace", () => {
  it("keeps the wall time of each stage of a package", () => {
    const { c, now } = clock();
    const trace = createActivationTrace({ now });
    trace.start("bridge", "fetch");
    c.t = 120;
    trace.end("bridge", "fetch");
    trace.start("bridge", "decode");
    c.t = 200;
    trace.end("bridge", "decode");
    const snap = trace.snapshot();
    expect(snap.bridge.fetch).toMatchObject({ start: 0, end: 120, wallMs: 120 });
    expect(snap.bridge.decode).toMatchObject({ start: 120, end: 200, wallMs: 80 });
  });

  it("keeps the longest and the total block of the calls of a stage", () => {
    const { c, now } = clock();
    const trace = createActivationTrace({ now });
    for (const ms of [3, 9, 4]) {
      const value = trace.block("bridge", "upload", () => {
        c.t += ms;
        return ms;
      });
      expect(value).toBe(ms);
    }
    expect(trace.snapshot().bridge.upload).toMatchObject({ blockMs: 9, totalBlockMs: 16, calls: 3 });
  });

  it("keeps the block time when the work throws", () => {
    const { c, now } = clock();
    const trace = createActivationTrace({ now });
    expect(() => trace.block("park", "compile", () => {
      c.t += 7;
      throw new Error("lost context");
    })).toThrow("lost context");
    expect(trace.get("park").stages.compile.blockMs).toBe(7);
  });

  it("starts the wall time again on a retry", () => {
    const { c, now } = clock();
    const trace = createActivationTrace({ now });
    trace.start("bridge", "fetch");
    c.t = 4000;
    trace.start("bridge", "fetch");
    c.t = 4300;
    trace.end("bridge", "fetch");
    expect(trace.snapshot().bridge.fetch.wallMs).toBe(300);
  });

  it("names the five stages of an activation in order", () => {
    expect(STAGES).toEqual(["fetch", "decode", "upload", "compile", "attach"]);
  });

  it("clears its packages", () => {
    const trace = createActivationTrace({ now: () => 0 });
    trace.start("a", "fetch");
    trace.clear();
    expect(trace.snapshot()).toEqual({});
    expect(trace.get("a")).toBe(null);
  });
});

describe("frame statistics", () => {
  it("gives the nearest-rank percentile", () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(values, 95)).toBe(95);
    expect(percentile(values, 100)).toBe(100);
    expect(percentile([5], 95)).toBe(5);
    expect(percentile([], 95)).toBe(null);
  });

  it("gives the mean, p95, worst and the frames over the budget", () => {
    const frames = [...Array(19).fill(16), 80];
    expect(frameStats(frames)).toEqual({ count: 20, meanMs: 19.2, p95Ms: 16, worstMs: 80, overBudget: 1 });
    expect(frameStats([], 16).count).toBe(0);
  });

  it("lists the stages that block longer than the budget, the worst first", () => {
    const snap = {
      bridge: { upload: { blockMs: 4 }, compile: { blockMs: 40 } },
      park: { decode: { blockMs: 12 }, attach: { blockMs: 0.2 } },
    };
    expect(stagesOverBudget(snap, 8)).toEqual([
      { id: "bridge", stage: "compile", blockMs: 40 },
      { id: "park", stage: "decode", blockMs: 12 },
    ]);
  });
});
