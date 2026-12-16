import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSkateAudio } from "./skate-audio.js";
import { GREYBOX } from "../level/greybox.js";
import { placement, skateWorld } from "./skate-world.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// Record the Web Audio graph and its automation without opening a device.
function setup(level, options) {
  const pans = [];
  const gains = [];
  const sources = [];
  const tones = [];
  const filters = [];
  const param = () => ({
    cancelScheduledValues: vi.fn(),
    setTargetAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  function node(fields, list) {
    const n = { ...fields, disconnect: vi.fn(), connect(out) { this.out = out; return out; } };
    list?.push(n);
    return n;
  }
  const ctx = {
    currentTime: 1,
    destination: {},
    createBuffer: vi.fn((channels, length) => ({ getChannelData: () => new Float32Array(length) })),
    createGain: () => node({ gain: param() }, gains),
    createStereoPanner: () => node({ pan: param() }, pans),
    createBiquadFilter: () => node({ frequency: param(), Q: {} }, filters),
    createBufferSource: () => node({ start: vi.fn(), stop: vi.fn(), playbackRate: param() }, sources),
    createOscillator: () => node({ start: vi.fn(), stop: vi.fn(), frequency: param() }, tones),
  };
  const beat = { ctx, running: true, muted: false, beatLen: 0.6 };
  const audio = createSkateAudio(beat, level, options);
  const step = (skater = {}, banked = 0) => audio.update({ state: "rolling", speed: 6, position: [0, 0, 0], ...skater }, banked);
  return { ctx, beat, audio, step, filters, sources, tones, gains, pans };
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
    vi.advanceTimersByTime(60);
    expect(sources[0].stop).toHaveBeenCalledOnce();
    step();
    beat.muted = true;
    step();
    vi.advanceTimersByTime(60);
    expect(sources[1].stop).toHaveBeenCalledOnce();
    beat.muted = false;
    step();
    ctx.currentTime += 1;
    step({ speed: 0 });
    vi.advanceTimersByTime(60);
    expect(sources[2].stop).toHaveBeenCalledOnce();
    expect(ctx.createBuffer).toHaveBeenCalledOnce();
  });

  it("uses one loop, brightens under speed and crossfades wheels, rail and air", () => {
    const { step, filters, sources } = setup();
    step({ speed: 2 });
    const [wheels, , rail] = filters;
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
  it("uses the sampled id, including a raised deck, junctions and unknown ids", () => {
    const world = skateWorld({
      strips: [{ id: "a", kind: "street" }, { id: "b", kind: "sidewalk" }, { id: "c", kind: "trail", bridge: true }],
      areas: [{ id: "grass", kind: "park" }],
      skateSurfaces: [{ id: "bowl" }],
    });
    expect(["a", "b", "c", "grass", "bowl", "skatepark:pad", "junction:8", null, "toString"].map(world.surface))
      .toEqual(["asphalt", "slabs", "concrete", "turf", "concrete", "concrete", "asphalt", "pavement", "pavement"]);
  });

  it("smooths three materials at equal speed without rebuilding the graph", () => {
    const { step, sources, filters } = setup(GREYBOX, { spectators: false });
    const tones = ["street", "sidewalk-south", "quarter-pipe"].map(groundId => {
      step({ groundId });
      return target(filters[0].frequency);
    });
    expect(new Set(tones).size).toBe(3);
    expect(filters[0].frequency.setTargetAtTime.mock.calls.every(([, , fade]) => fade > 0)).toBe(true);
    step({ state: "air" });
    for (const filter of filters) expect(target(filter.out.gain)).toBe(0);
    expect(sources).toHaveLength(1);
  });

  it("clicks twice at a crossed panel, never on a first sample, jump, reset or parallel ride", () => {
    const { step, ctx, audio, sources } = setup(GREYBOX);
    const roll = (x, state = "rolling") => {
      ctx.currentTime += 0.25;
      step({ position: [x, 0.15, -8], state, groundId: "sidewalk-north" });
    };
    roll(-12.1);
    const click = sources[0].out.gain;
    roll(-12.04);
    expect(click.linearRampToValueAtTime).not.toHaveBeenCalled();
    roll(-11.98);
    const hits = click.linearRampToValueAtTime.mock.calls;
    expect(hits).toHaveLength(2);
    expect(hits[0][1]).toBeCloseTo(ctx.currentTime + 0.001);
    expect(hits[1][1] - hits[0][1]).toBeCloseTo(0.15 / 6);
    roll(-10, "air");
    roll(-9.9);
    audio.pause();
    roll(-7.9);
    expect(hits).toHaveLength(2);
    roll(-8.04);
    expect(hits).toHaveLength(4);
    expect(sources).toHaveLength(3);
  });

  it("uses distance along the Freedom slabs, leaving adjacent unscored pavement quiet", () => {
    const id = "w83291377";
    const world = skateWorld({ spawn: { position: [0, 0, 0] }, strips: [{ id, kind: "trail", width: 4.3, points: [[0, -100], [0, 100]] }] });
    expect(world.panel(id, [0, 0, -1.1])).toBe(5);
    expect(world.panel(id, [0, 0, -0.9])).toBe(6);
    expect(world.panel(id, [0, 0, 88])).toBeNull();
    expect(world.panel("street", [0, 0, 0])).toBeNull();
  });

  it("pans relative to heading with finite centre, distance falloff and a hard range limit", () => {
    const place = { x: 0, z: 0, radius: 20 };
    expect(placement(place, [0, 0, 0])).toEqual({ gain: 1, pan: 0 });
    expect(placement(place, [0, 0, -10])).toEqual({ gain: 0.25, pan: 1 });
    expect(placement(place, [0, 0, -10], Math.PI).pan).toBeCloseTo(-1);
    expect(placement(place, [20, 0, 0]).gain).toBe(0);
  });

  it("keeps balcony voices local even at rest and answers only the bank tick", () => {
    const { step, ctx, sources, pans } = setup(GREYBOX);
    const here = { speed: 0, position: [-11, 0, -6] };
    step(here);
    expect(target(pans[0].pan)).toBeLessThan(0);
    expect(target(pans[0].out.gain)).toBeGreaterThan(0);
    expect(target(pans[1].out.gain)).toBe(0);
    step({ ...here, bailBanked: 40 });
    expect(sources).toHaveLength(3);
    step(here, 200);
    expect(sources[3].start).toHaveBeenCalledWith(ctx.currentTime);
    for (let i = 0; i < 90; i++) {
      ctx.currentTime += 1 / 60;
      step({ ...here, score: 200 });
    }
    expect(sources).toHaveLength(4);
    step(here, 200);
    expect(sources).toHaveLength(5);
  });

  it("bounds the graph across repeated resets and cancels pending tails on mute", () => {
    const { ctx, beat, audio, step, filters, gains, sources, pans } = setup(GREYBOX);
    for (let i = 0; i < 100; i++) {
      step({ groundId: i % 2 ? "street" : "plaza" });
      audio.pause();
      vi.advanceTimersByTime(5);
    }
    step({}, 125);
    expect([sources.length, filters.length, gains.length, pans.length]).toEqual([4, 3, 9, 3]);
    beat.muted = true;
    step({}, 250);
    expect(sources[3].stop).toHaveBeenLastCalledWith(ctx.currentTime);
    vi.advanceTimersByTime(60);
    for (const source of sources.slice(0, 3)) expect(source.stop).toHaveBeenCalledOnce();
    expect(gains[0].disconnect).toHaveBeenCalledOnce();
    expect(sources).toHaveLength(4);
  });

  it("releases a replaced context even mid-fade and never tears down its successor", () => {
    const { beat, step, audio, sources } = setup();
    step();
    audio.pause();
    const next = setup();
    beat.ctx = next.ctx;
    step({ speed: 0 });
    vi.advanceTimersByTime(60);
    step();
    expect(sources[0].stop).toHaveBeenCalledOnce();
    expect(next.sources[0].stop).not.toHaveBeenCalled();
  });
});
