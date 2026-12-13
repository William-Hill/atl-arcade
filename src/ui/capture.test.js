import { describe, expect, it } from "vitest";
import { advance, createStepper } from "../sim/fixed-step.js";
import { CAPTURE_DEFAULTS, MIN_CAPTURE_FPS, applyCaptureDefaults, captureOn, createCaptureClock, requestFrames, tickCapture } from "./capture.js";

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
    expect(set).toEqual(["teach", "mute", "governor", "quality", "pedrigs", "crowdframes"]);
    expect(params.get("quality")).toBe("high");
    expect(params.get("pedrigs")).toBe("24");
    expect(params.get("crowdframes")).toBe("16");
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
    expect(() => createCaptureClock(MIN_CAPTURE_FPS - 1)).toThrow();
    expect(requestFrames(createCaptureClock(), -4).pending).toBe(0);
    expect(() => requestFrames(createCaptureClock(), NaN)).toThrow();
    expect(() => requestFrames(createCaptureClock(), Infinity)).toThrow();
  });
});

describe("held clock and the 60 Hz sim", () => {
  it("drops no sim time at the lowest rate", () => {
    let clock = requestFrames(createCaptureClock(MIN_CAPTURE_FPS, 0), MIN_CAPTURE_FPS);
    let stepper = createStepper();
    let total = 0;
    for (;;) {
      const t = tickCapture(clock);
      if (!t) break;
      clock = t.clock;
      const out = advance(stepper, t.seconds);
      stepper = out.stepper;
      total += out.steps;
    }
    expect(total).toBe(60);
  });

  it("runs exactly 2 sim steps in every 30 fps frame, from any start time", () => {
    let clock = requestFrames(createCaptureClock(30, 12345.678), 300);
    let stepper = createStepper();
    const steps = new Set();
    for (let i = 0; i < 300; i += 1) {
      const tick = tickCapture(clock);
      clock = tick.clock;
      const r = advance(stepper, tick.seconds);
      stepper = r.stepper;
      steps.add(r.steps);
    }
    expect([...steps]).toEqual([2]);
  });
});
