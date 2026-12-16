import { describe, expect, it, vi } from "vitest";
import { createSkateAudio } from "./skate-audio.js";

// Record the Web Audio graph and its automation without opening a device.
function setup() {
  const sources = [];
  const tones = [];
  const filters = [];
  const param = () => ({
    setTargetAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  function node(fields, list) {
    const n = { ...fields, connect(out) { this.out = out; return out; } };
    list?.push(n);
    return n;
  }
  const ctx = {
    currentTime: 1,
    destination: {},
    createBuffer: vi.fn((channels, length) => ({ getChannelData: () => new Float32Array(length) })),
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: {} }, filters),
    createBufferSource: () => node({ start: vi.fn(), stop: vi.fn(), playbackRate: param() }, sources),
    createOscillator: () => node({ start: vi.fn(), stop: vi.fn(), frequency: param() }, tones),
  };
  const beat = { ctx, running: true, muted: false, beatLen: 0.6 };
  const audio = createSkateAudio(beat);
  const step = (skater = {}) => audio.update({ state: "rolling", speed: 6, ...skater });
  return { ctx, beat, audio, step, filters, sources, tones };
}

const target = (param) => param.setTargetAtTime.mock.lastCall?.[0] ?? param.value;

describe("skate audio", () => {
  it("waits for unlocked, unmuted movement and silences the graph on pause, mute or idle", () => {
    const { ctx, beat, audio, step, sources } = setup();
    beat.running = false;
    step();
    beat.running = true;
    beat.muted = true;
    step();
    beat.muted = false;
    step({ speed: 0 });
    expect(ctx.createBuffer).not.toHaveBeenCalled();
    step();
    audio.pause();
    audio.pause();
    expect(sources[0].stop).toHaveBeenCalledOnce();
    step();
    beat.muted = true;
    step();
    expect(sources[1].stop).toHaveBeenCalledOnce();
    beat.muted = false;
    step();
    ctx.currentTime += 1;
    step({ speed: 0 });
    expect(sources[2].stop).toHaveBeenCalledOnce();
    expect(ctx.createBuffer).toHaveBeenCalledOnce();
  });

  it("uses one loop, brightens under speed and crossfades wheels, rail and air", () => {
    const { step, filters, sources } = setup();
    step({ speed: 2 });
    const [wheels, rail] = filters;
    const slowGain = target(wheels.out.gain);
    const slowHz = target(wheels.frequency);
    for (let n = 0; n < 100; n++) step({ speed: 10 });
    expect(target(wheels.out.gain)).toBeGreaterThan(slowGain);
    expect(target(wheels.frequency)).toBeGreaterThan(slowHz);
    expect(wheels.out.gain.setTargetAtTime).toHaveBeenCalledTimes(2);
    expect(sources).toHaveLength(1);
    expect(sources[0].loop).toBe(true);
    step({ state: "grind" });
    expect(target(wheels.out.gain)).toBe(0);
    expect(target(rail.out.gain)).toBeGreaterThan(0);
    step({ state: "air" });
    expect(target(rail.out.gain)).toBe(0);
  });

  it("answers a rail lock and jump exit, and leaves landing sounds to SFX", () => {
    const { step, tones } = setup();
    step({ state: "grind", justSnapped: true });
    expect(tones).toHaveLength(2);
    step({ state: "air", exitReason: "jump" });
    expect(tones).toHaveLength(3);
    step({ justLanded: true, landFall: 2 });
    expect(tones).toHaveLength(3);
  });
});
