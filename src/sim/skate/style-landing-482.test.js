// #482: the style input at the landing. The sweep presses TRICK or SPIN on
// each tick from 14 ticks before the touchdown tick to 8 ticks after it, and
// records what the game does with the press. Offset 0 is the touchdown tick.
// One tick is 1/60 s. docs/decisions.md, 2026-12-19.
//
// "before" is the game with TRICK.spinBuffer 0 (the rules before #482).
// "after" is the game with the constant as it is.
import { describe, expect, it } from "vitest";
import { TRICK } from "./constants.js";
import { rig, straightGrindable } from "./trick-rig.js";

const FROM = -14;
const TO = 8;
const BEFORE = { k: { spinBuffer: 0 } };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// A hop on flat ground at 6 m/s. `press(f)` gives the input of frame f.
// The jump press is on frame 2.
function hop(press = () => ({}), opts = {}) {
  const r = rig({ speed: 6, ...opts });
  r.step({ push: true });
  const o = { r, land: -1, dance: null, refusals: [], landing: null };
  for (let f = 2; f < 260; f += 1) {
    const prev = r.s;
    r.step({ ...(f === 2 ? { jump: true } : {}), ...press(f) });
    if (r.s.justLanded && o.land < 0) {
      o.land = f;
      o.landing = r.s.landing;
    }
    if (!prev.style && r.s.style && !o.dance) o.dance = { at: f, name: r.s.style.name };
    if ((r.s.refused?.seq ?? 0) > (prev.refused?.seq ?? 0)) o.refusals.push({ at: f, reason: r.s.refused.reason });
    if (o.land > 0 && f >= o.land + 100) break;
  }
  return o;
}

const LAND = hop().land;

// One press of `button` at `offset` ticks from the touchdown tick, held for
// `hold` ticks. `dir` is a touch flick direction, or null for a neutral press.
function pressAt(offset, { button = "style2", hold = 2, dir = null, tricks = true, ...opts } = {}) {
  const at = LAND + offset;
  const o = hop((f) => (f >= at && f < at + hold ? { [button]: true, ...(dir && f === at ? { flick: { [button]: dir } } : {}) } : {}), { tricks, ...opts });
  expect(o.land).toBe(LAND);
  return o;
}

// The result of a press in one word:
//   dance+N  a dance starts N ticks after the touchdown tick
//   grab     the air scores a grab and the landing is clean
//   stumble  the landing is a stumble (the speed and the style meter go down)
//   void     the game starts a grab and makes it void at the touchdown: no result
//   air      the game refuses the press with the "air" message: no result
//   none     no result and no message
function outcome(o) {
  if (o.landing.result === "stumble") return "stumble";
  if (o.dance) return `dance+${o.dance.at - o.land}`;
  if (o.landing.grab) return "grab";
  if (o.landing.voided) return "void";
  if (o.refusals.some((x) => x.reason === "air")) return "air";
  return "none";
}

const sweep = (opts) => Object.fromEntries(range(FROM, TO).map((n) => [n, outcome(pressAt(n, opts))]));
// The offsets of the sweep with a given result.
const offsets = (table, test) =>
  range(FROM, TO).filter((n) => (typeof test === "string" ? table[n] === test : test(table[n])));
const isDance = (x) => x.startsWith("dance");

describe("#482: the hop of the sweep", () => {
  it("lands 30 ticks after the jump press (0.5 s), and the window constants are whole ticks", () => {
    expect(LAND).toBe(32);
    expect(TRICK.spinBuffer * 60).toBeCloseTo(6);
    expect(TRICK.landingGrace * 60).toBeCloseTo(6);
    expect(TRICK.dirAfter * 60).toBeCloseTo(3.6); // a neutral press starts on the 4th tick
  });
});

describe("#482 before: SPIN at the landing with no buffer", () => {
  for (const [label, opts] of [["tap", { hold: 2 }], ["hold", { hold: 40 }]]) {
    it(`a SPIN ${label} with a direction starts a dance from offset 0; each press before the touchdown gets "air"`, () => {
      const t = sweep({ ...opts, dir: "l", tricks: BEFORE });
      expect(offsets(t, "air")).toEqual(range(FROM, -1));
      for (const n of range(0, TO)) expect(t[n]).toBe(`dance+${n}`);
    });

    it(`a neutral SPIN ${label} starts a dance 4 ticks after the press, from offset 0`, () => {
      const t = sweep({ ...opts, tricks: BEFORE });
      expect(offsets(t, "air")).toEqual(range(FROM, -1));
      for (const n of range(0, TO)) expect(t[n]).toBe(`dance+${n + 4}`);
    });
  }

  it("a SPIN press 1 tick (17 ms) before the touchdown is dropped", () => {
    const o = pressAt(-1, { dir: "l", tricks: BEFORE });
    expect(o.dance).toBe(null);
    expect(o.refusals).toEqual([{ at: LAND - 1, reason: "air" }]);
    expect(o.r.moves.map((m) => m.name)).toEqual(["Hop"]);
  });
});

describe("#482 after: the SPIN buffer", () => {
  for (const [label, opts] of [["tap", { hold: 2 }], ["hold", { hold: 40 }]]) {
    it(`a SPIN ${label} with a direction is accepted from 6 ticks before the touchdown`, () => {
      const t = sweep({ ...opts, dir: "l" });
      expect(offsets(t, "air")).toEqual(range(FROM, -7));
      expect(offsets(t, isDance)).toEqual(range(-6, TO));
      // A press in the buffer starts its dance on the touchdown tick.
      for (const n of range(-6, 0)) expect(t[n]).toBe("dance+0");
      for (const n of range(1, TO)) expect(t[n]).toBe(`dance+${n}`);
    });

    it(`a neutral SPIN ${label} is accepted from 6 ticks before the touchdown and keeps its 4 ticks of direction time`, () => {
      const t = sweep(opts);
      expect(offsets(t, "air")).toEqual(range(FROM, -7));
      expect(offsets(t, isDance)).toEqual(range(-6, TO));
      // The 4 ticks start at the press. They do not start again at the touchdown.
      for (const n of range(-6, -4)) expect(t[n]).toBe("dance+0");
      for (const n of range(-3, TO)) expect(t[n]).toBe(`dance+${n + 4}`);
    });
  }

  it("the tap starts one dance and scores it one time", () => {
    const o = pressAt(-3, { dir: "l" });
    expect(o.dance).toEqual({ at: LAND, name: "Toe Spin" });
    expect(o.r.moves.map((m) => m.name)).toEqual(["Hop", "Toe Spin"]);
    expect(o.r.s.stats.styles).toBe(1);
    expect(o.r.s.spinBuffer).toBe(null);
    expect(o.refusals).toEqual([]);
  });

  it("a press that is too early expires in the air: no dance, and the \"air\" message comes when the buffer ends", () => {
    const o = pressAt(-7, { dir: "l" });
    expect(o.dance).toBe(null);
    // 6 ticks of buffer, then the message on the 7th tick: the touchdown tick here.
    expect(o.refusals).toEqual([{ at: LAND, reason: "air" }]);
    expect(pressAt(-12, { dir: "l" }).refusals).toEqual([{ at: LAND - 5, reason: "air" }]);
  });

  it("a different press on the tick that the buffer ends does not hide the \"air\" message", () => {
    // SPIN at -12 ends at -5. A neutral TRICK press at -5 starts to wait for a direction on that tick.
    const o = hop((f) => ({ ...(f === LAND - 12 ? { style2: true, flick: { style2: "l" } } : {}), ...(f === LAND - 5 || f === LAND - 4 ? { style1: true } : {}) }));
    expect(o.refusals).toEqual([{ at: LAND - 5, reason: "air" }]);
    // SPIN at -7 ends on the touchdown tick. A TRICK press on that tick starts a dance.
    const g = hop((f) => ({ ...(f === LAND - 7 ? { style2: true, flick: { style2: "l" } } : {}), ...(f === LAND ? { style1: true, flick: { style1: "l" } } : {}) }));
    expect(g.dance?.at).toBe(LAND);
    expect(g.refusals).toEqual([{ at: LAND, reason: "air" }]);
  });

  it("follows the constant: 0.15 s accepts 9 ticks before and refuses 10", () => {
    const tricks = { k: { spinBuffer: 0.15 } };
    expect(outcome(pressAt(-9, { dir: "l", tricks }))).toBe("dance+0");
    expect(outcome(pressAt(-10, { dir: "l", tricks }))).toBe("air");
  });

  it("is the same in one-button mode: SPIN plays its neutral slot on the touchdown tick", () => {
    const o = pressAt(-6, { tricks: { oneButton: true } });
    expect(o.dance).toEqual({ at: LAND, name: "Cross Step" });
    expect(outcome(pressAt(-7, { tricks: { oneButton: true } }))).toBe("air");
  });

  it("a roll-out under STYLE.minSpeed starts no dance and gets the \"slow\" message", () => {
    const o = hop((f) => (f === LAND - 3 ? { style2: true, flick: { style2: "l" } } : {}), { speed: 1 });
    expect(o.land).toBe(LAND);
    expect(o.dance).toBe(null);
    expect(o.refusals).toEqual([{ at: LAND, reason: "slow" }]);
    expect(o.r.s.spinBuffer).toBe(null);
  });
});

describe("#482 after: the buffer clears", () => {
  const spin = { style2: true, flick: { style2: "l" } };

  it("at a stumble: a grab held through the touchdown, with a SPIN press in the buffer, starts no dance", () => {
    const o = hop((f) => ({ ...(f >= LAND - 10 ? { style1: true } : {}), ...(f === LAND - 10 ? { flick: { style1: "l" } } : {}), ...(f === LAND - 3 ? spin : {}) }));
    expect(o.landing.result).toBe("stumble");
    expect(o.dance).toBe(null);
    expect(o.r.states[LAND - 1].skater.spinBuffer).toBe(null);
  });

  it("in a bail air (the air after a grind balance out): the press has no buffer", () => {
    const run = (airFrom) => {
      const r = rig({ speed: 6 }).air({ airFrom, vy: 5 });
      r.steps(26, {});
      r.step(spin);
      const buffered = Boolean(r.s.spinBuffer);
      r.steps(10, {}, (x) => x.skater.justLanded);
      return { buffered, landed: r.s.justLanded, dance: r.s.style?.name ?? null };
    };
    expect(run("grind")).toEqual({ buffered: true, landed: true, dance: "Toe Spin" });
    expect(run("fall")).toEqual({ buffered: false, landed: true, dance: null });
  });

  it("at a respawn (a reset)", () => {
    const env = { sampleGround: () => ({ height: 0, normal: [0, 1, 0], id: "flat" }), bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 }, spawn: { position: [0, 0, 0], yaw: 0 } };
    const r = rig({ speed: 1, env }).air({ airFrom: "launch", vy: 5, vx: 1 });
    r.steps(10, {});
    r.step(spin);
    expect(r.s.spinBuffer).not.toBe(null);
    r.set({ position: [20, 0, 0] }); // out of the bounds: the next step respawns
    r.step({});
    expect(r.s.respawned).toBe(true);
    expect(r.s.spinBuffer).toBe(null);
    r.steps(10, {});
    expect(r.s.style).toBe(null);
  });

  it("on a rail: the air ends in a grind, and the roll-out after the grind has no dance", () => {
    const rail = straightGrindable("rail:482", 1, 40);
    const ride = (pressBeforeSnap) => {
      const r = rig({ speed: 6, grindables: [rail], position: [0, 0, 0] });
      r.step({ push: true });
      let snap = -1;
      for (let f = 2; f < 80 && snap < 0; f += 1) {
        const at = pressBeforeSnap == null ? null : pressBeforeSnap(f);
        r.step({ ...(f === 2 ? { jump: true } : {}), grind: f > 4, ...(at ? spin : {}) });
        if (r.s.justSnapped) snap = f;
      }
      return { r, snap };
    };
    const SNAP = ride(null).snap;
    expect(SNAP).toBeGreaterThan(4);
    const { r, snap } = ride((f) => f === SNAP - 2);
    expect(snap).toBe(SNAP);
    expect(r.s.state).toBe("grind");
    expect(r.s.spinBuffer).toBe(null);
  });
});

describe("#482 after: the combo and the beat on the same clock", () => {
  // A beat clock on the sim time: 100 BPM, beat 0 at 0.05 s. GOOD is 60 ms and PERFECT is 20 ms.
  const beat = {
    judge(t) {
      const period = 0.6;
      const index = Math.round((t - 0.05) / period);
      const offsetMs = (t - 0.05 - index * period) * 1000;
      const tag = Math.abs(offsetMs) <= 20 ? "PERFECT" : Math.abs(offsetMs) <= 60 ? "GOOD" : null;
      return { index, offsetMs, tag, onBeat: tag !== null };
    },
  };
  const links = (o) => o.r.moves.map((m) => ({ tick: m.tick, name: m.name, points: m.points, earned: m.earned, onBeat: m.onBeat, beatTag: m.beatTag, offsetMs: m.offsetMs, landing: m.landing }));

  it("a press in the buffer gives the same links, points and beat results as a press on the touchdown tick", () => {
    const onTick = pressAt(0, { dir: "l", beat });
    expect(onTick.r.moves.map((m) => m.name)).toEqual(["Hop", "Toe Spin"]);
    for (const n of range(-6, -1)) {
      const early = pressAt(n, { dir: "l", beat });
      expect(links(early)).toEqual(links(onTick));
      expect(early.r.run.combo).toEqual(onTick.r.run.combo);
      expect(early.r.run.banked).toBe(onTick.r.run.banked);
    }
  });

  it("the dance is judged at its end, 36 ticks after the touchdown tick, and adds one link", () => {
    const o = pressAt(-4, { dir: "l", beat });
    const [hopLink, spinLink] = o.r.moves;
    expect(spinLink.tick - hopLink.tick).toBe(36);
    expect(spinLink.points).toBe(160);
    const none = pressAt(-7, { dir: "l", beat });
    expect(none.r.moves.map((m) => m.name)).toEqual(["Hop"]);
  });
});

describe("#482: TRICK at the landing (no change)", () => {
  for (const tricks of [BEFORE, true]) {
    const when = tricks === true ? "after" : "before";

    it(`${when}: a TRICK tap with a direction is a grab to 6 ticks before, void from 5 ticks to 1 tick before, and a dance from offset 0`, () => {
      const t = sweep({ button: "style1", dir: "l", tricks });
      expect(offsets(t, "grab")).toEqual(range(FROM, -6));
      expect(offsets(t, "void")).toEqual(range(-5, -1));
      for (const n of range(0, TO)) expect(t[n]).toBe(`dance+${n}`);
    });

    it(`${when}: a neutral TRICK tap is a grab to 10 ticks before, has no result from 9 ticks to 1 tick before, and a dance from offset 0`, () => {
      const t = sweep({ button: "style1", tricks });
      expect(offsets(t, "grab")).toEqual(range(FROM, -10));
      expect(offsets(t, "void")).toEqual(range(-9, -5)); // the grab starts 4 ticks after the press
      expect(offsets(t, "none")).toEqual(range(-4, -1)); // the press waits for a direction; the touchdown ends it
      for (const n of range(0, TO)) expect(t[n]).toBe(`dance+${n + 4}`);
    });

    it(`${when}: a TRICK hold is a stumble only when the grab is 6 ticks old or more at the touchdown`, () => {
      const dir = sweep({ button: "style1", hold: 40, dir: "l", tricks });
      expect(offsets(dir, "stumble")).toEqual(range(FROM, -6));
      expect(offsets(dir, "void")).toEqual(range(-5, -1));
      const neutral = sweep({ button: "style1", hold: 40, tricks });
      expect(offsets(neutral, "stumble")).toEqual(range(FROM, -10));
      expect(offsets(neutral, "void")).toEqual(range(-9, -5));
      expect(offsets(neutral, "none")).toEqual(range(-4, -1));
    });

    it(`${when}: no TRICK press from 5 ticks before the touchdown is punished`, () => {
      for (const hold of [2, 4, 40]) {
        for (const dir of [null, "l"]) {
          const t = sweep({ button: "style1", hold, dir, tricks });
          expect(offsets(t, "stumble").filter((n) => n >= -5)).toEqual([]);
        }
      }
    });
  }
});
