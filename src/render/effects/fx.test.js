import { describe, expect, it } from "vitest";
import {
  EFFECT_TIERS,
  FX,
  SEGMENT_STRIDE,
  accentEmissive,
  burstAlpha,
  burstEnvelope,
  burstScale,
  burstSpecs,
  clearRadius,
  createFx,
  createSegmentBuffer,
  edgeDistance,
  effectTriggers,
  effectsPolicy,
  impactFrameDone,
  impactSpikes,
  pulse,
  speedLineSegments,
  speedTarget,
  startImpact,
  stepFx,
  EFFECT_CAPS,
  capScale,
  parseList,
} from "./fx.js";
import { DISTRICT_LOOKS, hexToLinear } from "../pbr-palette.js";
import { createSkateState, stepSkate } from "../../sim/skate/controller.js";

const skater = (over = {}) => ({ ...createSkateState(), ...over });

describe("effectsPolicy (tier and reduced-motion gates)", () => {
  it("turns every effect off on the low tier", () => {
    const p = effectsPolicy("low");
    expect(p).toMatchObject({ lines: 0, impact: 0, spikes: 0, burst: null, enabled: false });
  });

  it("keeps a reduced set on the phone tier: fewer lines, 2 impact frames, ring only, no core", () => {
    const p = effectsPolicy("phone");
    expect(p.enabled).toBe(true);
    expect(p.lines).toBeLessThan(effectsPolicy("high").lines);
    expect(p.impact).toBe(2);
    expect(p.burst).toEqual({ star: false, ring: true, core: false });
  });

  it("keeps the full set on the high tier: 3 impact frames, star with a hot core", () => {
    const p = effectsPolicy("high");
    expect(p.impact).toBe(3);
    expect(p.burst).toEqual({ star: true, ring: true, core: true });
  });

  it("impact frames are 2 or 3 on every tier that has them", () => {
    for (const n of Object.values(EFFECT_TIERS.impact)) if (n) expect([2, 3]).toContain(n);
  });

  it("prefers-reduced-motion turns every effect off on every tier", () => {
    for (const tier of ["low", "phone", "high"]) {
      expect(effectsPolicy(tier, { reducedMotion: true })).toMatchObject({ lines: 0, impact: 0, spikes: 0, burst: null, enabled: false });
    }
  });

  it("?fx=0 turns every effect off", () => {
    expect(effectsPolicy("high", { off: true }).enabled).toBe(false);
  });

  it("an unknown tier gets nothing", () => {
    expect(effectsPolicy("ultra").enabled).toBe(false);
  });

  it("takes extra rows, so a later effect (#221 claim) can add its own tier gate", () => {
    const table = { ...EFFECT_TIERS, claim: { low: { ring: true }, phone: { ring: true }, high: { ring: true, star: true } } };
    expect(effectsPolicy("low", {}, table).claim).toEqual({ ring: true });
    expect(effectsPolicy("low", {}, table).enabled).toBe(true);
    expect(effectsPolicy("low", { reducedMotion: true }, table).claim).toBe(null);
  });
});

describe("effectTriggers (controller flags to effects)", () => {
  it("a bonk at speed starts an impact", () => {
    expect(effectTriggers(skater({ speed: 8 }), skater({ bonked: true }))).toEqual([{ kind: "impact", reason: "bonk" }]);
  });

  it("a bonk from near rest does not (pushing into a wall)", () => {
    expect(effectTriggers(skater({ speed: 1 }), skater({ bonked: true }))).toEqual([]);
  });

  it("a hard landing starts an impact: long air time or a fast fall", () => {
    const land = skater({ justLanded: true });
    expect(effectTriggers(skater({ state: "air", airTime: 1.0, velocity: [0, -2, 0] }), land)).toEqual([{ kind: "impact", reason: "land" }]);
    expect(effectTriggers(skater({ state: "air", airTime: 0.5, velocity: [0, -8, 0] }), land)).toEqual([{ kind: "impact", reason: "land" }]);
  });

  it("a soft landing (a small hop) does not", () => {
    expect(effectTriggers(skater({ state: "air", airTime: 0.5, velocity: [0, -4, 0] }), skater({ justLanded: true }))).toEqual([]);
  });

  it("a grind start and an on-beat move start bursts; an off-beat move does not", () => {
    expect(effectTriggers(skater(), skater({ justSnapped: true }))).toEqual([{ kind: "burst", reason: "grind" }]);
    expect(effectTriggers(skater(), skater(), [{ onBeat: true }])).toEqual([{ kind: "burst", reason: "beat" }]);
    expect(effectTriggers(skater(), skater(), [{ onBeat: false }])).toEqual([]);
  });

  it("reads the real controller: a roll off a 4 m block lands hard", () => {
    // Flat ground at 0, with a 4 m block for x < 1.
    const env = { sampleGround: (x) => ({ height: x < 1 ? 4 : 0, normal: [0, 1, 0], id: x < 1 ? "block" : "flat" }) };
    let s = createSkateState({ position: [0, 4, 0], yaw: 0 });
    s = { ...s, speed: 6 };
    let found = null;
    for (let i = 0; i < 240 && !found; i += 1) {
      const next = stepSkate(s, { push: false }, 1 / 60, env);
      const t = effectTriggers(s, next);
      if (next.justLanded) found = t;
      s = next;
    }
    expect(found).toEqual([{ kind: "impact", reason: "land" }]);
  });

  it("does not change the skater it reads", () => {
    const prev = skater({ speed: 8 });
    const next = skater({ bonked: true });
    const before = JSON.stringify([prev, next]);
    effectTriggers(prev, next, [{ onBeat: true }]);
    expect(JSON.stringify([prev, next])).toBe(before);
  });
});

describe("timers", () => {
  it("the speed lines rise over the attack time and fall over the release time", () => {
    let fx = createFx();
    fx = stepFx(fx, FX.speed.attack / 2, { speed: 20 });
    expect(fx.speed).toBeCloseTo(0.5, 5);
    fx = stepFx(fx, FX.speed.attack, { speed: 20 });
    expect(fx.speed).toBe(1);
    fx = stepFx(fx, FX.speed.release / 2, { speed: 0 });
    expect(fx.speed).toBeCloseTo(0.5, 5);
  });

  it("the speed target is 0 at a normal push speed and 1 at top speed", () => {
    expect(speedTarget(8)).toBe(0);
    expect(speedTarget(FX.speed.full)).toBe(1);
    expect(speedTarget(-FX.speed.full)).toBe(1);
  });

  it("an inactive game (photo mode) fades the lines out", () => {
    let fx = { ...createFx(), speed: 1 };
    fx = stepFx(fx, 1, { speed: 20, active: false });
    expect(fx.speed).toBe(0);
  });

  it("an impact lasts the policy's frame count, counted in rendered frames", () => {
    const policy = effectsPolicy("high");
    let fx = startImpact(createFx(), "bonk", policy);
    const seen = [];
    while (fx.impact.frames > 0) {
      seen.push(fx.impact.frames);
      fx = impactFrameDone(fx);
    }
    expect(seen).toEqual([3, 2, 1]);
    expect(impactFrameDone(fx)).toBe(fx);
  });

  it("a second impact inside the cooldown is dropped; after it a new one starts", () => {
    const policy = effectsPolicy("high");
    let fx = startImpact(createFx(), "bonk", policy);
    const seq = fx.impact.seq;
    expect(startImpact(fx, "land", policy).impact.seq).toBe(seq);
    fx = stepFx(fx, FX.impact.cooldown + 0.01);
    expect(startImpact(fx, "land", policy).impact.seq).toBe(seq + 1);
  });

  it("no impact without the policy", () => {
    const fx = createFx();
    expect(startImpact(fx, "bonk", effectsPolicy("low"))).toBe(fx);
  });

  it("the burst envelope grows, holds, and fades to 0", () => {
    expect(burstEnvelope(0).alpha).toBe(1);
    expect(burstEnvelope(0).scale).toBeCloseTo(0.35, 5);
    expect(burstEnvelope(1)).toEqual({ scale: 1, alpha: 0 });
    expect(burstEnvelope(0.5).scale).toBeGreaterThan(burstEnvelope(0.2).scale);
  });

  it("burstScale and burstAlpha are the parts of the envelope (#492)", () => {
    for (const u of [-1, 0, 0.2, 0.4, 0.7, 1, 2]) expect({ scale: burstScale(u), alpha: burstAlpha(u) }).toEqual(burstEnvelope(u));
  });

  it("the effect state holds no particle list (#492)", () => {
    const fx = stepFx(createFx(), 0.1, { speed: 20 });
    expect(fx.bursts).toBeUndefined();
    expect(Object.keys(fx).sort()).toEqual(["cooldown", "impact", "speed", "time"]);
  });

  it("pulse goes 0 to 1 to 0", () => {
    expect(pulse(0, 1)).toBe(0);
    expect(pulse(0.5, 1)).toBeCloseTo(1, 5);
    expect(pulse(1, 1)).toBe(0);
  });
});

describe("burstSpecs", () => {
  it("high: a ring and a star with a hot core", () => {
    const specs = burstSpecs("grind", [0, 0, 0], [1, 1, 1], effectsPolicy("high"));
    expect(specs.map((s) => s.shape)).toEqual(["ring", "star"]);
    expect(specs.find((s) => s.shape === "star").core).toBe(true);
    expect(specs.find((s) => s.shape === "ring").core).toBe(false);
  });

  it("phone: a ring only, no core", () => {
    const specs = burstSpecs("beat", [0, 0, 0], [1, 1, 1], effectsPolicy("phone"));
    expect(specs.map((s) => s.shape)).toEqual(["ring"]);
    expect(specs.every((s) => !s.core)).toBe(true);
  });

  it("an on-beat burst is bigger than a grind burst", () => {
    const p = effectsPolicy("high");
    expect(burstSpecs("beat", [0, 0, 0], null, p)[1].size).toBeGreaterThan(burstSpecs("grind", [0, 0, 0], null, p)[1].size);
  });

  it("low and reduced motion: none", () => {
    expect(burstSpecs("grind", [0, 0, 0], null, effectsPolicy("low"))).toEqual([]);
    expect(burstSpecs("grind", [0, 0, 0], null, effectsPolicy("high", { reducedMotion: true }))).toEqual([]);
  });
});

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

describe("speed lines layout", () => {
  const aspect = 16 / 9;

  it("no streak comes over the skater, at any time and anchor", () => {
    for (const anchor of [{ x: 0, y: 0, r: 0.2 }, { x: 0, y: -0.2, r: 0.35 }, { x: 0.5, y: 0.3, r: 0.1 }]) {
      const clear = clearRadius(anchor, FX.lines.clear);
      for (let t = 0; t < 3; t += 0.05) {
        for (const s of speedLineSegments(18, t, anchor, aspect, 1)) {
          // In the aspect space the streak is on a ray from the anchor, so
          // its inner end is its nearest point.
          const a = dist(s.ax * aspect, s.ay, anchor.x * aspect, anchor.y);
          const b = dist(s.bx * aspect, s.by, anchor.x * aspect, anchor.y);
          expect(Math.min(a, b)).toBeGreaterThanOrEqual(clear - 1e-9);
        }
      }
    }
  });

  it("the streaks sit at the frame edge: each outer end is past 70% of the way to the edge", () => {
    const anchor = { x: 0, y: -0.1, r: 0.2 };
    for (let t = 0; t < 2; t += 0.1) {
      for (const s of speedLineSegments(18, t, anchor, aspect, 1)) {
        const dx = s.bx * aspect - anchor.x * aspect;
        const dy = s.by - anchor.y;
        const d = Math.hypot(dx, dy);
        const edge = edgeDistance(anchor.x * aspect, anchor.y, dx / d, dy / d, aspect);
        expect(d / edge).toBeGreaterThan(0.7);
        expect(Math.abs(s.bx)).toBeLessThanOrEqual(1.03);
        expect(Math.abs(s.by)).toBeLessThanOrEqual(1.03);
      }
    }
  });

  it("is stable for a time (a screenshot repeats) and moves over time", () => {
    const anchor = { x: 0, y: 0, r: 0.2 };
    expect(speedLineSegments(18, 1.234, anchor, aspect, 1)).toEqual(speedLineSegments(18, 1.234, anchor, aspect, 1));
    expect(speedLineSegments(18, 1.234, anchor, aspect, 1)).not.toEqual(speedLineSegments(18, 1.4, anchor, aspect, 1));
  });

  it("none with no strength or no count", () => {
    expect(speedLineSegments(18, 1, { x: 0, y: 0 }, aspect, 0)).toEqual([]);
    expect(speedLineSegments(0, 1, { x: 0, y: 0 }, aspect, 1)).toEqual([]);
  });

  it("a weaker strength gives fainter streaks", () => {
    const a = speedLineSegments(18, 1, { x: 0, y: 0 }, aspect, 1);
    const b = speedLineSegments(18, 1, { x: 0, y: 0 }, aspect, 0.3);
    const sum = (l) => l.reduce((s, x) => s + x.alpha, 0);
    expect(sum(b)).toBeLessThan(sum(a));
  });
});

describe("impact spikes layout", () => {
  const aspect = 16 / 9;

  it("starts outside the skater and stays in the frame", () => {
    const anchor = { x: 0, y: -0.1, r: 0.25 };
    for (let f = 0; f < 3; f += 1) {
      const spikes = impactSpikes(16, 4, f, anchor, aspect);
      expect(spikes.length).toBeGreaterThan(10);
      for (const s of spikes) {
        expect(dist(s.ax * aspect, s.ay, anchor.x * aspect, anchor.y)).toBeGreaterThanOrEqual(clearRadius(anchor, FX.spikes.inner) - 1e-9);
        expect(Math.abs(s.bx)).toBeLessThanOrEqual(1 + 1e-9);
        expect(Math.abs(s.by)).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  it("is a burst, not a full-screen flash: the spikes cover a small part of the frame", () => {
    const spikes = impactSpikes(16, 1, 0, { x: 0, y: 0, r: 0.2 }, aspect);
    // Each spike is a thin triangle; take a generous 24 px base on a 720 px
    // frame (0.067 NDC units) and sum the triangle areas.
    const base = 0.067;
    const area = spikes.reduce((s, x) => s + 0.5 * base * dist(x.ax * aspect, x.ay, x.bx * aspect, x.by), 0);
    expect(area / (4 * aspect)).toBeLessThan(0.06);
  });

  it("each frame of the impact turns the burst", () => {
    const anchor = { x: 0, y: 0, r: 0.2 };
    expect(impactSpikes(16, 2, 0, anchor, aspect)).not.toEqual(impactSpikes(16, 2, 1, anchor, aspect));
  });
});

// prettier-ignore
const SPEED_LINES_BEFORE = [{"ax":0.8451857916363157,"ay":0.16125424854679424,"bx":1.0034420434900202,"by":0.22533674802498735,"alpha":0.6323063546000397},{"ax":0.8762977347434139,"ay":0.7646348243625175,"bx":0.9896239905027127,"by":0.9095204600970194,"alpha":0.07741871125322308},{"ax":0.6172003654476345,"ay":0.7691236042435139,"bx":0.7227490378187297,"by":0.989005584586118,"alpha":0.7602613093270221},{"ax":0.34070530051043074,"ay":0.7491873366985328,"bx":0.36305419733627065,"by":0.884067828796827,"alpha":0.7984092480630247},{"ax":0.20615146254452596,"ay":0.6759355789789786,"bx":0.2073151216618505,"by":0.8227176660679881,"alpha":0.09021819696395969},{"ax":0.05317239670924496,"ay":0.8073701912519845,"bx":0.032059685260500424,"by":0.9378432398868489,"alpha":0.4017111185399211},{"ax":-0.11143573031482858,"ay":0.7266991770867115,"bx":-0.15747007098439328,"by":0.8488963042782104,"alpha":0.7053964231329957},{"ax":-0.47903332952548944,"ay":0.7495382700912977,"bx":-0.5961232576289681,"by":0.896029422500054,"alpha":0.7987283498101417},{"ax":-0.6525516135484838,"ay":0.11393231721098801,"bx":-0.8574651160077118,"by":0.16535163272487405,"alpha":0.17385519934251},{"ax":-0.6677612836572271,"ay":-0.3679020547531494,"bx":-0.8444090717720727,"by":-0.4224381423786715,"alpha":0.37263103846304285},{"ax":-0.33156491997387644,"ay":-0.8023281336708638,"bx":-0.42448763977152587,"by":-0.9251019246394458,"alpha":0.7949557819580001},{"ax":-0.1333955140536167,"ay":-0.8154636035619949,"bx":-0.21206148676893194,"by":-0.9842800331302631,"alpha":0.7311117033409547},{"ax":0.019452124445681614,"ay":-0.7841975895355167,"bx":-0.02161605185552727,"by":-0.9398280401605266,"alpha":0.7619738829964153},{"ax":0.22486657643758248,"ay":-0.809106817702315,"bx":0.22930966558703614,"by":-0.9358080069651448,"alpha":0.7709947529511252},{"ax":0.3761747093345082,"ay":-0.7704310151101269,"bx":0.4187818930592768,"by":-0.9325722074724354,"alpha":0.6464578803930136},{"ax":0.5591448150961524,"ay":-0.7829653416741817,"bx":0.6169474914338489,"by":-0.8928854155142784,"alpha":0.7546729479949746},{"ax":0.7683228340004212,"ay":-0.6315689104198876,"bx":0.8802687915874846,"by":-0.7362752272180301,"alpha":0.17293699954680264},{"ax":0.807325408440513,"ay":-0.42065897253508977,"bx":0.9032916562473601,"by":-0.4713277540352887,"alpha":0.7563608068640831}];
// prettier-ignore
const IMPACT_SPIKES_BEFORE = [{"ax":0.41914441873167846,"ay":-0.08212344209630151,"bx":0.5933581208399614,"by":-0.06791207704588874,"alpha":1},{"ax":0.3918489749910387,"ay":0.08914220019592156,"bx":0.5879638601170051,"by":0.28249012329860335,"alpha":1},{"ax":0.34409500803280363,"ay":0.19407055794310993,"bx":0.4504128544817116,"by":0.4110451003049296,"alpha":1},{"ax":0.2690109442943907,"ay":0.270200101535104,"bx":0.3256954378572516,"by":0.5742765851565966,"alpha":1},{"ax":0.18473632372782856,"ay":0.2890548402707268,"bx":0.1705735063706453,"by":0.6500499600852354,"alpha":1},{"ax":0.11119012566514878,"ay":0.2566126368297623,"bx":0.02820796986424586,"by":0.5898242938849432,"alpha":1},{"ax":0.026088484663769812,"ay":0.13771870806690267,"bx":-0.13300279848305932,"by":0.35517972104958573,"alpha":1},{"ax":-0.006766066248645574,"ay":0.030314682055795267,"bx":-0.1957528747211807,"by":0.1494239551858547,"alpha":1},{"ax":-0.018818014044477735,"ay":-0.12777360919509467,"bx":-0.13354997019082746,"by":-0.1423360323397895,"alpha":1},{"ax":0.015831723537395093,"ay":-0.3119021367957546,"bx":-0.10809501953008399,"by":-0.45449098090360185,"alpha":1},{"ax":0.05161285260649727,"ay":-0.38724534935979404,"bx":-0.05600972049415148,"by":-0.5955793200056198,"alpha":1},{"ax":0.14863128408798562,"ay":-0.4791573061366514,"bx":0.09427389686763833,"by":-0.8803742752817442,"alpha":1},{"ax":0.2028704583315392,"ay":-0.4899666126901523,"bx":0.2051178012981644,"by":-0.7952797797960977,"alpha":1},{"ax":0.30621058737050116,"ay":-0.4412439779125087,"bx":0.3842497641095801,"by":-0.691976035448017,"alpha":1},{"ax":0.36780297923269134,"ay":-0.3512117055423706,"bx":0.5464327155961249,"by":-0.6186317533724858,"alpha":1},{"ax":0.4108832616623263,"ay":-0.2074584035151874,"bx":0.625464441577809,"by":-0.31680113103352936,"alpha":1}];

describe("segment buffers: a frame makes no object", () => {
  const aspect = 16 / 9;
  const anchors = [{ x: 0, y: 0, r: 0.2 }, { x: 0.5, y: -0.3, r: 0.35 }, { x: -2, y: 2 }, null];
  const flat = (list) => list.flatMap((s) => [s.ax, s.ay, s.bx, s.by, s.alpha]);
  const used = (buffer) => Array.from(buffer.data.subarray(0, buffer.count * SEGMENT_STRIDE));

  // Values recorded from the function before the buffer change (18
  // streaks, time 1.234 s, anchor { x: 0.2, y: -0.1, r: 0.2 }, 16:9,
  // strength 0.8).
  it("the speed lines have the values of the first version", () => {
    const list = speedLineSegments(18, 1.234, { x: 0.2, y: -0.1, r: 0.2 }, aspect, 0.8);
    expect(list.length).toBe(SPEED_LINES_BEFORE.length);
    list.forEach((s, i) => expect(s).toEqual(SPEED_LINES_BEFORE[i]));
  });

  // Values recorded from the function before the buffer change (16 spikes,
  // impact 4, frame 1, anchor { x: 0.2, y: -0.1, r: 0.25 }, 16:9).
  it("the impact spikes have the values of the first version", () => {
    const list = impactSpikes(16, 4, 1, { x: 0.2, y: -0.1, r: 0.25 }, aspect);
    expect(list.length).toBe(IMPACT_SPIKES_BEFORE.length);
    list.forEach((s, i) => expect(s).toEqual(IMPACT_SPIKES_BEFORE[i]));
  });

  it("the buffer of the speed lines holds the same numbers as the returned objects", () => {
    const out = createSegmentBuffer(40);
    for (const anchor of anchors) {
      for (const count of [10, 18]) {
        for (let t = 0; t < 3; t += 0.07) {
          for (const strength of [0.3, 1]) {
            const list = speedLineSegments(count, t, anchor, aspect, strength);
            expect(speedLineSegments(count, t, anchor, aspect, strength, FX, out)).toBe(out);
            expect(out.count).toBe(list.length);
            expect(used(out)).toEqual(flat(list));
          }
        }
      }
    }
  });

  it("the buffer of the impact spikes holds the same numbers as the returned objects", () => {
    const out = createSegmentBuffer(40);
    for (const anchor of anchors) {
      for (const count of [10, 16]) {
        for (let seq = 1; seq < 6; seq += 1) {
          for (let frame = 0; frame < 3; frame += 1) {
            const list = impactSpikes(count, seq, frame, anchor, aspect);
            expect(impactSpikes(count, seq, frame, anchor, aspect, FX, out)).toBe(out);
            expect(out.count).toBe(list.length);
            expect(used(out)).toEqual(flat(list));
          }
        }
      }
    }
  });

  it("a second call makes no new buffer", () => {
    const anchor = { x: 0, y: 0, r: 0.2 };
    for (const call of [(out, t) => speedLineSegments(18, t, anchor, aspect, 1, FX, out), (out, t) => impactSpikes(16, 3, t, anchor, aspect, FX, out)]) {
      const out = createSegmentBuffer(40);
      const data = out.data;
      const first = call(out, 1);
      const second = call(out, 2);
      expect(first).toBe(out);
      expect(second).toBe(out);
      expect(out.data).toBe(data);
      expect(out.data.length).toBe(40 * SEGMENT_STRIDE);
    }
  });

  it("a call with no segment sets the count to 0 and keeps the buffer", () => {
    const out = createSegmentBuffer(40);
    const data = out.data;
    speedLineSegments(18, 1, { x: 0, y: 0 }, aspect, 1, FX, out);
    expect(out.count).toBeGreaterThan(0);
    speedLineSegments(18, 1, { x: 0, y: 0 }, aspect, 0, FX, out);
    expect(out.count).toBe(0);
    impactSpikes(16, 1, 0, { x: 0, y: 0 }, aspect, FX, out);
    expect(out.count).toBeGreaterThan(0);
    impactSpikes(0, 1, 0, { x: 0, y: 0 }, aspect, FX, out);
    expect(out.count).toBe(0);
    expect(out.data).toBe(data);
  });

  it("a small buffer takes no more segments than its size", () => {
    const out = createSegmentBuffer(4);
    speedLineSegments(18, 1, { x: 0, y: 0 }, aspect, 1, FX, out);
    expect(out.count).toBe(4);
    expect(used(out)).toEqual(flat(speedLineSegments(18, 1, { x: 0, y: 0 }, aspect, 1).slice(0, 4)));
    impactSpikes(16, 1, 0, { x: 0, y: 0 }, aspect, FX, out);
    expect(out.count).toBe(4);
    expect(out.data.length).toBe(4 * SEGMENT_STRIDE);
  });
});

describe("accent color", () => {
  it("picks the brightest accent of a district and scales it to the body emissive", () => {
    for (const d of Object.values(DISTRICT_LOOKS)) {
      const c = accentEmissive(d.accent.map(hexToLinear));
      expect(Math.max(...c)).toBeCloseTo(FX.emissive.body, 6);
    }
    // The trail: mustard, not the dark oxblood or navy.
    const trail = accentEmissive(DISTRICT_LOOKS.trail.accent.map(hexToLinear));
    expect(trail[0]).toBeGreaterThan(trail[2]);
    expect(trail[1]).toBeGreaterThan(trail[2]);
  });

  it("the body of every effect stays under the night bloom threshold and the star core passes the day one", () => {
    expect(FX.emissive.body).toBeLessThan(0.92);
    expect(FX.emissive.line).toBeLessThan(0.92);
    expect(FX.emissive.core).toBeGreaterThan(2.4);
  });
});

describe("the isolated toggles and the candidate caps (#495)", () => {
  it("`only` keeps the rows of the list and turns the others off", () => {
    const p = effectsPolicy("phone", { only: ["dust", "trails"] });
    expect(p.dust).toBe(EFFECT_TIERS.dust.phone);
    expect(p.trails).toBe(EFFECT_TIERS.trails.phone);
    expect(p.enabled).toBe(true);
    for (const key of ["lines", "impact", "spikes", "sparks", "petals", "grindSparks", "carveSparks", "landRing", "skid"]) expect(p[key], key).toBe(key in { lines: 1, impact: 1, spikes: 1 } ? 0 : null);
    expect(p.burst).toBe(null);
    expect(p.claim).toBe(null);
  });

  it("\"impact\" keeps its spikes, and an empty list keeps every row", () => {
    const p = effectsPolicy("high", { only: ["impact"] });
    expect(p.impact).toBe(3);
    expect(p.spikes).toBe(16);
    expect(p.lines).toBe(0);
    expect(effectsPolicy("high", { only: [] })).toEqual(effectsPolicy("high"));
    expect(effectsPolicy("high", { only: null })).toEqual(effectsPolicy("high"));
  });

  it("`only` does not turn an effect on: the low tier, reduced motion and ?fx=0 stay off", () => {
    expect(effectsPolicy("low", { only: ["dust"] }).enabled).toBe(false);
    expect(effectsPolicy("high", { only: ["dust"], reducedMotion: true }).enabled).toBe(false);
    expect(effectsPolicy("high", { only: ["dust"], off: true }).enabled).toBe(false);
  });

  it("parseList keeps the names of the table", () => {
    expect(parseList("dust, sparks,nope", EFFECT_TIERS)).toEqual(["dust", "sparks"]);
    expect(parseList("nope", EFFECT_TIERS)).toBe(null);
    expect(parseList("", EFFECT_TIERS)).toBe(null);
    expect(parseList(null, EFFECT_TIERS)).toBe(null);
    expect(parseList("toString", EFFECT_CAPS)).toBe(null);
    expect(parseList("dust", EFFECT_CAPS)).toEqual(["dust"]);
  });

  it("a cap changes a size only when it is on, and only on its tier", () => {
    expect(capScale("dust", "phone", null)).toBe(1);
    expect(capScale("dust", "phone", ["dust"])).toBe(0.8);
    expect(capScale("dust", "high", ["dust"])).toBe(1);
    expect(capScale("sparks", "phone", ["dust"])).toBe(1);
  });
});
