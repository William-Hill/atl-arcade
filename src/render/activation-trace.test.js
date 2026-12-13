import { describe, expect, it } from "vitest";
import { STAGES, attachedRecord, createActivationTrace, frameStats, gapsIn, latestRecord, percentile, stagesOverBudget, traceKey } from "./activation-trace.js";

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

describe("attempts", () => {
  it("names a retry apart from the first attempt", () => {
    expect(traceKey("bridge")).toBe("bridge");
    expect(traceKey("bridge", 1)).toBe("bridge");
    expect(traceKey("bridge", 3)).toBe("bridge#3");
  });

  it("finds the attempt that went into the scene", () => {
    const { c, now } = clock();
    const trace = createActivationTrace({ now });
    // The first attempt stalls; the retry arrives and is attached.
    trace.start(traceKey("bridge", 1), "fetch");
    c.t = 5000;
    trace.start(traceKey("bridge", 2), "fetch");
    c.t = 5400;
    trace.end(traceKey("bridge", 2), "fetch");
    for (const stage of ["decode", "upload", "compile", "attach"]) {
      trace.start(traceKey("bridge", 2), stage);
      c.t += 100;
      trace.end(traceKey("bridge", 2), stage);
    }
    // The first attempt arrives late; it is freed, not attached.
    trace.end(traceKey("bridge", 1), "fetch");
    trace.start(traceKey("park", 1), "fetch");
    const found = attachedRecord(trace.snapshot(), "bridge");
    expect(found.key).toBe("bridge#2");
    expect(found.stages.fetch.wallMs).toBe(400);
    expect(trace.snapshot().bridge.fetch.wallMs).toBe(5800);
    expect(attachedRecord(trace.snapshot(), "park")).toBe(null);
    expect(attachedRecord(trace.snapshot(), "bri")).toBe(null);
  });
});

describe("latestRecord", () => {
  it("gives the attempt in flight after a failed first download", () => {
    const trace = createActivationTrace({ now: () => 0 });
    // Attempt 1 fails: its fetch never ends. Attempt 2 downloads and decodes.
    trace.start(traceKey("bridge", 1), "fetch");
    trace.start(traceKey("bridge", 2), "fetch");
    trace.end(traceKey("bridge", 2), "fetch");
    trace.start(traceKey("bridge", 10), "fetch");
    const snap = trace.snapshot();
    expect(latestRecord(snap, "bridge").key).toBe("bridge#10");
    delete snap["bridge#10"];
    const latest = latestRecord(snap, "bridge");
    expect(latest.key).toBe("bridge#2");
    expect(latest.stages.fetch.end).toBe(0);
    expect(attachedRecord(snap, "bridge")).toBe(null);
    expect(latestRecord(snap, "park")).toBe(null);
  });
});

describe("gapsIn", () => {
  it("counts each gap that overlaps the window, also across its edges", () => {
    const gaps = [[90, 15], [100, 20], [119, 3], [130, 5], [140, 2]];
    // 90+15 crosses the start; 119+3 crosses the end (the continuation stall).
    expect(gapsIn(gaps, { start: 100, end: 120 })).toEqual([15, 20, 3]);
    expect(gapsIn(gaps, { start: 136, end: 139 })).toEqual([]);
    expect(gapsIn(gaps, { start: null, end: 10 })).toEqual([]);
    expect(gapsIn(gaps, undefined)).toEqual([]);
  });
});
