import { describe, expect, it } from "vitest";
import { CAPTURE_DEFAULTS, applyCaptureDefaults, captureOn, createCaptureClock, requestFrames, tickCapture } from "./capture.js";

describe("capture mode", () => {
  it("reads the ?capture= flag", () => {
    expect(captureOn("1")).toBe(true);
    expect(captureOn(" ON ")).toBe(true);
    expect(captureOn("0")).toBe(false);
    expect(captureOn(null)).toBe(false);
    expect(captureOn("")).toBe(false);
  });

  it("sets only the defaults that the URL leaves out", () => {
    const params = new URLSearchParams("capture=1&intro=1&date=06-21");
    const set = applyCaptureDefaults(params);
    expect(params.get("intro")).toBe("1");
    expect(params.get("date")).toBe("06-21");
    expect(params.get("teach")).toBe(CAPTURE_DEFAULTS.teach);
    expect(params.get("governor")).toBe("0");
    expect(set).toEqual(["teach", "mute", "governor", "quality"]);
    expect(params.get("quality")).toBe("high");
  });
});

describe("held capture clock", () => {
  it("draws nothing until frames are requested", () => {
    expect(tickCapture(createCaptureClock(30, 500))).toBe(null);
  });

  it("advances exactly 1/fps per frame, then holds", () => {
    let clock = requestFrames(createCaptureClock(30, 1000), 3);
    const times = [];
    for (;;) {
      const t = tickCapture(clock);
      if (!t) break;
      expect(t.now - t.last).toBeCloseTo(1000 / 30, 9);
      times.push(t.now);
      clock = t.clock;
    }
    expect(times).toHaveLength(3);
    expect(times[2]).toBeCloseTo(1100, 9);
    expect(clock.frames).toBe(3);
    expect(clock.pending).toBe(0);
  });

  it("rejects a bad frame rate and ignores a negative request", () => {
    expect(() => createCaptureClock(0)).toThrow();
    expect(() => createCaptureClock("x")).toThrow();
    expect(requestFrames(createCaptureClock(), -4).pending).toBe(0);
  });
});
