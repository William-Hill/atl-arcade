import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CLIPS, clipNamesFor, createAnimState, fadeFor, respawnAnim, stepAnim } from "./skater-anim.js";
import { RESPONSE, RESPONSE_CLIPS, wallIsTall, wallSideOf, contactEvents, createResponseState, isHardLanding, landingHold, hardClipHold, stepResponse } from "./skater-response.js";
import { ikWanted } from "./foot-ik.js";
import { stepFace, createFaceState } from "./face-anim.js";
import { GREYBOX } from "../level/greybox.js";
import { createLevelEnv } from "../level/ground.js";
import { createSkateState, stepSkate } from "../sim/skate/controller.js";
import { COSMETIC_HIT_STOP } from "../sim/skate/hit-stop.js";
import { FEEL } from "./effects/feel.js";
import { FX } from "./effects/fx.js";

// The contact responses of the skater (#107): the audit table of
// docs/decisions.md, 2026-12-19, with the response clips of 2026-12-20. Each
// row is one skater state or event, and the clip that plays. Each row runs
// for both rigs: the clip must be a clip of the table of that rig and an
// animation of its GLB files. Each row also runs for a model with no
// response clip (an NPC body, an old GLB): the fallback must play.

const DT = 1 / 60;
const SKATERS = ["nia", "marcus"];
const rolling = (extra = {}) => ({ state: "rolling", speed: 6, yaw: 0, style: null, ...extra });
const air = (extra = {}) => ({ state: "air", speed: 6, yaw: 0, airTime: 0.3, airFrom: "jump", style: null, ...extra });
const times = (n, s) => Array.from({ length: n }, () => s);

// The animation names of the GLB files of one rig.
const GLB = Object.fromEntries(
  SKATERS.map((skater) => {
    const files = ["skater.glb", "skater-1024.glb", ...(skater === "nia" ? ["hero/skater.glb"] : [])];
    return [
      skater,
      files.map((file) => {
        const buf = readFileSync(new URL(`../../assets/skaters/${skater}/${file}`, import.meta.url));
        const json = JSON.parse(buf.toString("utf8", 20, 20 + buf.readUInt32LE(12)));
        return { file, names: new Set(json.animations.map((a) => a.name)) };
      }),
    ];
  }),
);

// Runs the states from a steady coast. Returns the clip after each state,
// the changes, and the last anim state.
function play(states, dt = DT, model = null) {
  let anim = createAnimState();
  for (const s of times(30, rolling())) anim = stepAnim(anim, s, dt, model).anim;
  const clips = [];
  const changes = [];
  for (const s of states) {
    const r = stepAnim(anim, s, dt, model);
    anim = r.anim;
    clips.push(anim.clip);
    if (r.change) changes.push(r.change);
  }
  return { clips, changes, anim };
}

// The first slide tick turns the heading by `turn` rad along the wall.
const slide = (turn, extra = {}) => [rolling({ yaw: turn, wallSlide: true, ...extra }), ...times(20, rolling({ yaw: turn, wallSlide: true, ...extra }))];
const landing = (extra = {}) => ({ result: "clean", airTime: 0.3, airFrom: "jump", ...extra });

// A model with no response clip: the clip set before 2026-12-20.
const OLD_MODEL = new Set(Object.keys(CLIPS).filter((name) => !(name in RESPONSE_CLIPS)));

// The audit table. `clip` is the clip that plays after the states, and
// `old` the clip on a model with no response clip (the same when not given).
const TABLE = [
  { name: "wall slide, the wall on the right", states: slide(0.3), clip: "wall_slide_right", old: "carve_left" },
  { name: "wall slide, the wall on the left", states: slide(-0.3), clip: "wall_slide_left", old: "carve_right" },
  { name: "wall slide with the push held", states: slide(0.3, { pushing: true }), clip: "wall_slide_right", old: "carve_left" },
  { name: "wall slide with the brake held", states: slide(0.3, { braking: true }), clip: "brake" },
  { name: "wall slide in the backward ride", states: slide(0.3, { backward: true }), clip: "ride_back" },
  { name: "wall slide in a manual", states: slide(0.3, { manual: { dir: "n" } }), clip: "manual" },
  { name: "wall slide with no turn (a graze)", states: times(10, rolling({ wallSlide: true })), clip: "coast" },
  { name: "wall slide in the air", states: [air(), air({ yaw: 0.3, wallSlide: true })], clip: "jump" },
  { name: "glance off a prop to the left", states: [rolling({ yaw: 0.9, wallSlide: true, glanced: true })], clip: "glance_left", old: "carve_left" },
  { name: "glance off a prop to the right", states: [rolling({ yaw: -0.9, wallSlide: true, glanced: true })], clip: "glance_right", old: "carve_right" },
  { name: "glance, then slide ticks at the prop", states: [rolling({ yaw: 0.9, wallSlide: true, glanced: true }), ...times(4, rolling({ yaw: 0.9, wallSlide: true }))], clip: "glance_left", old: "carve_left" },
  { name: "bonk at speed", states: [rolling({ speed: 0, bonked: true })], clip: "bonk", old: "land_stumble" },
  { name: "bonk at a low speed", states: [rolling({ speed: 2 }), rolling({ speed: 2 }), rolling({ speed: 0, bonked: true })], clip: "bonk", old: "land" },
  { name: "bonk at a walk", states: [rolling({ speed: 1 }), rolling({ speed: 1 }), rolling({ speed: 0, bonked: true })], clip: "idle" },
  { name: "bonk in the air", states: [air(), air({ speed: 0, bonked: true })], clip: "jump" },
  { name: "bonk in the backward ride", states: [rolling({ backward: true }), rolling({ speed: 0, backward: true, bonked: true })], clip: "idle" },
  { name: "clean landing", states: [air(), rolling({ landing: landing(), landFall: 3 })], clip: "land", stretch: 1 },
  { name: "hard landing after a long air", states: [air(), rolling({ landing: landing({ airTime: 1.1 }), landFall: 3 })], clip: "land_hard", stretch: 1, old: "land", oldStretch: RESPONSE.hardStretch },
  { name: "hard landing after a fast fall", states: [air(), rolling({ landing: landing(), landFall: 8 })], clip: "land_hard", stretch: 1, old: "land", oldStretch: RESPONSE.hardStretch },
  { name: "stumble landing", states: [air(), rolling({ landing: landing({ result: "stumble" }), landFall: 3 })], clip: "land_stumble", stretch: 1 },
  { name: "hard stumble landing", states: [air(), rolling({ landing: landing({ result: "stumble", airTime: 1.1 }), landFall: 8 })], clip: "land_stumble", stretch: 1 },
  { name: "bail in the air", states: [air({ airFrom: "fall" })], clip: "bail" },
  { name: "bail, then the touchdown", states: [air({ airFrom: "fall" }), rolling({ speed: 2, landFall: 8 })], clip: "bail" },
  { name: "missed GRIND press, the rail on the left", states: [rolling({ grindMissed: { id: "rail-a", side: 1 } })], clip: "rail_miss_left", old: "coast", miss: true },
  { name: "missed GRIND press, the rail on the right", states: [rolling({ grindMissed: { id: "rail-a", side: -1 } })], clip: "rail_miss_right", old: "coast", miss: true },
  { name: "missed GRIND press with the push held", states: [rolling({ pushing: true, grindMissed: { id: "rail-a", side: 1 } })], clip: "rail_miss_left", old: "push", miss: true },
  { name: "missed GRIND press with the brake held", states: [rolling({ braking: true, grindMissed: { id: "rail-a", side: 1 } })], clip: "brake", miss: true },
  { name: "missed GRIND press, the side not known", states: [rolling({ grindMissed: { id: "rail-a" } })], clip: "coast", miss: true },
  { name: "missed GRIND press at a wall slide", states: [...slide(0.3), rolling({ yaw: 0.3, wallSlide: true, grindMissed: { id: "rail-a", side: 1 } })], clip: "wall_slide_right", old: "carve_left", miss: true },
];

describe("the response table (#107)", () => {
  for (const skater of SKATERS) {
    describe(skater, () => {
      for (const row of TABLE) {
        it(`${row.name} -> ${row.clip}`, () => {
          const { clips, changes, anim } = play(row.states);
          expect(clips.at(-1)).toBe(row.clip);
          if (row.stretch) expect(changes.at(-1).stretch).toBe(row.stretch);
          if (row.miss) expect(anim.response.miss).toBe(RESPONSE.missTime);
          // The clip is a clip of this rig: in the table and in each GLB.
          for (const clip of new Set(clips)) {
            expect(clipNamesFor(skater), clip).toContain(clip);
            for (const { file, names } of GLB[skater]) expect(names.has(clip), `${clip} in ${skater}/${file}`).toBe(true);
          }
        });
        const old = row.old ?? row.clip;
        it(`${row.name}, a model with no response clip -> ${old}`, () => {
          const { clips, changes, anim } = play(row.states, DT, OLD_MODEL);
          expect(clips.at(-1)).toBe(old);
          const stretch = row.oldStretch ?? row.stretch;
          if (stretch) expect(changes.at(-1).stretch).toBe(stretch);
          if (row.miss) expect(anim.response.miss).toBe(RESPONSE.missTime);
          for (const clip of clips) expect(clip in RESPONSE_CLIPS, clip).toBe(false);
        });
      }
    });
  }
});

describe("the response clips", () => {
  it("each has a table entry, and a fallback that is not a response clip", () => {
    for (const [clip, fallback] of Object.entries(RESPONSE_CLIPS)) {
      expect(CLIPS[clip], clip).toBeDefined();
      if (fallback !== null) {
        expect(CLIPS[fallback], fallback).toBeDefined();
        expect(fallback in RESPONSE_CLIPS).toBe(false);
      }
    }
  });

  it("the one-time clips hold for their lock, and the wall slide is a loop", () => {
    expect(CLIPS.bonk).toMatchObject({ once: true });
    expect(CLIPS.land_hard).toMatchObject({ once: true });
    expect(CLIPS.land_hard.lock).toBeCloseTo(CLIPS.land.lock * RESPONSE.hardStretch);
    expect(CLIPS.wall_slide_left.once ?? false).toBe(false);
    expect(CLIPS.wall_slide_right.once ?? false).toBe(false);
  });

  it("the clip of each GLB is as long as its hold", () => {
    for (const skater of SKATERS) {
      for (const file of ["skater.glb", "skater-1024.glb"]) {
        const buf = readFileSync(new URL(`../../assets/skaters/${skater}/${file}`, import.meta.url));
        const json = JSON.parse(buf.toString("utf8", 20, 20 + buf.readUInt32LE(12)));
        const length = (name) => {
          const clip = json.animations.find((a) => a.name === name);
          const times = clip.samplers.map((sampler) => json.accessors[sampler.input]);
          return Math.max(...times.map((t) => t.max[0])) - Math.min(...times.map((t) => t.min[0]));
        };
        expect(length("bonk"), `${skater}/${file}`).toBeGreaterThanOrEqual(CLIPS.bonk.lock);
        expect(length("land_hard"), `${skater}/${file}`).toBeGreaterThanOrEqual(RESPONSE.hardSpan);
        for (const side of ["left", "right"]) {
          expect(length(`glance_${side}`)).toBeGreaterThanOrEqual(RESPONSE.glanceHold);
          expect(length(`rail_miss_${side}`)).toBeGreaterThanOrEqual(RESPONSE.missHold);
        }
      }
    }
  });

  it("the impact clips fade in at once, and the contact clips in 0.1 s", () => {
    expect(fadeFor("coast", "bonk")).toBe(0.05);
    expect(fadeFor("jump", "land_hard")).toBe(0.05);
    expect(fadeFor("air_mute", "land_hard")).toBe(0.05);
    for (const clip of ["wall_slide_left", "wall_slide_right", "glance_left", "glance_right", "rail_miss_left", "rail_miss_right"]) {
      expect(fadeFor("coast", clip), clip).toBe(0.1);
      expect(fadeFor("push", clip), clip).toBe(0.1);
      expect(fadeFor(clip, "coast"), clip).toBe(0.25);
    }
    expect(fadeFor("bonk", "idle")).toBe(0.25);
    expect(fadeFor("land_hard", "coast")).toBe(0.25);
    // A bail and a jump still read at once from a response clip.
    expect(fadeFor("wall_slide_left", "bail")).toBe(0.05);
    expect(fadeFor("wall_slide_left", "jump")).toBe(0.06);
  });
});

describe("wall slide and glance", () => {
  it("holds the clip for the slide, and for slideHold after the last slide tick", () => {
    const after = Math.round(RESPONSE.slideHold / DT);
    const { clips } = play([...slide(0.3), ...times(after + 3, rolling({ yaw: 0.3 }))]);
    expect(clips.slice(0, 21 + after - 1).every((c) => c === "wall_slide_right")).toBe(true);
    expect(clips.at(-1)).toBe("coast");
  });

  it("shows a graze of one tick for slideHold, and a glance for glanceHold", () => {
    const count = (first) => play([first, ...times(60, rolling({ yaw: first.yaw }))]).clips.filter((c) => c === "wall_slide_right" || c === "glance_left").length;
    const graze = count(rolling({ yaw: 0.2, wallSlide: true }));
    const glance = count(rolling({ yaw: 0.9, wallSlide: true, glanced: true }));
    expect(graze * DT).toBeCloseTo(RESPONSE.slideHold, 1);
    expect(glance * DT).toBeCloseTo(RESPONSE.glanceHold, 1);
    expect(RESPONSE.glanceHold).toBeGreaterThan(RESPONSE.slideHold);
  });

  it("changes the side when the wall turns the skater the other way", () => {
    const { clips } = play([...slide(0.3), ...times(5, rolling({ yaw: -0.2, wallSlide: true }))]);
    expect(clips.at(-1)).toBe("wall_slide_left");
  });

  it("starts the clip one time for a slide, with the contact fade", () => {
    const { changes } = play(slide(0.3));
    expect(changes).toEqual([{ from: "coast", to: "wall_slide_right", fade: 0.1, stretch: 1 }]);
  });

  it("uses the carve fades on a model with no response clip, so the lean has no pop", () => {
    const { changes } = play(slide(0.3), DT, OLD_MODEL);
    expect(changes).toEqual([{ from: "coast", to: "carve_left", fade: fadeFor("coast", "carve_left"), stretch: 1 }]);
    expect(changes[0].fade).toBeGreaterThanOrEqual(0.3);
  });

  it("keeps the skates on the ground: the foot IK stays on", () => {
    const { anim } = play(slide(0.3));
    expect(ikWanted(rolling({ wallSlide: true }), anim.clip)).toBe(true);
  });

  it("leans away from the north wall of the greybox level in the pure sim", () => {
    // The face of building-north is at z = -10. Yaw 0.1 turns the heading
    // to the north, so the wall is on the left of the skater. With no
    // steer the slide lasts one tick. With the steer held into the wall
    // (steer 1: left) the slide comes again each second tick or so, and the
    // lean must hold between the slide ticks.
    for (const [steer, least] of [[0, 1], [1, 20]]) {
      const env = createLevelEnv(GREYBOX);
      let s = createSkateState({ position: [0, 0.15, -9.2], yaw: 0.1 });
      s.speed = 8;
      let anim = respawnAnim(s);
      const seen = new Set();
      let slides = 0;
      for (let i = 0; i < 60; i += 1) {
        s = stepSkate(s, { steer }, DT, env);
        anim = stepAnim(anim, { ...s, tick: i + 1 }, DT).anim;
        if (slides > 0 && (steer || s.wallSlide)) seen.add(anim.clip);
        if (s.wallSlide) {
          slides += 1;
          seen.add(anim.clip);
        }
      }
      expect(slides, `steer ${steer}`).toBeGreaterThanOrEqual(least);
      expect([...seen], `steer ${steer}`).toEqual(["wall_slide_left"]);
    }
  });

  it("leans round a post after a glance in the pure sim (#692)", () => {
    const UP = [0, 1, 0];
    const env = { sampleGround: (x, z) => (Math.hypot(x - 5, z) <= 0.45 ? { height: 2.2, normal: UP, id: "prop:tree_round", glance: true } : { height: 0, normal: UP, id: "ground" }) };
    let s = createSkateState({ position: [0, 0, 0], yaw: 0 });
    s.speed = 8;
    s.velocity = [8, 0, 0];
    let anim = respawnAnim(s);
    let at = null;
    for (let i = 0; i < 60 && !at; i += 1) {
      const yaw = s.yaw;
      s = stepSkate(s, {}, DT, env);
      anim = stepAnim(anim, { ...s, tick: i + 1 }, DT).anim;
      if (s.glanced) at = { turn: s.yaw - yaw, clip: anim.clip };
    }
    expect(at).not.toBeNull();
    expect(at.clip).toBe(at.turn > 0 ? "glance_left" : "glance_right");
  });
});

describe("the wall height for the hand of the wall slide clip", () => {
  const env = createLevelEnv(GREYBOX);
  const sample = (x, z, y) => env.sampleGround(x, z, y);

  it("names the wall side of the two wall slide clips only", () => {
    expect(wallSideOf("wall_slide_left")).toBe(1);
    expect(wallSideOf("wall_slide_right")).toBe(-1);
    for (const clip of Object.keys(CLIPS).filter((c) => !c.startsWith("wall_slide_"))) expect(wallSideOf(clip), clip).toBe(0);
  });

  it("is tall at the north building of the greybox level, on the side of the wall only", () => {
    // The face is at z = -10, and the body stops 0.3 m from it. A heading
    // to the east (yaw 0) has the wall on the left.
    const east = { position: [0, 0.15, -9.7], yaw: 0 };
    expect(wallIsTall(east, 1, sample)).toBe(true);
    expect(wallIsTall(east, -1, sample)).toBe(false);
    const west = { position: [0, 0.15, -9.7], yaw: Math.PI };
    expect(wallIsTall(west, -1, sample)).toBe(true);
    expect(wallIsTall(west, 1, sample)).toBe(false);
  });

  it("is not tall at the north ledge (0.55 m), and tall with no sampler", () => {
    // The street face of ledge-north is at z = -6.7.
    const atLedge = { position: [-12, 0.15, -6.4], yaw: 0 };
    expect(wallIsTall(atLedge, 1, sample)).toBe(false);
    expect(wallIsTall(atLedge, 1, null)).toBe(true);
    expect(RESPONSE.wallProbe).toBeGreaterThan(0.3);
  });

  it("plays the lean at a low wall when the view takes the clip out of the set", () => {
    const low = { has: (name) => !wallSideOf(name) };
    expect(play(slide(0.3), DT, low).clips.at(-1)).toBe("carve_left");
    // The other response clips still play.
    expect(play([rolling({ speed: 0, bonked: true })], DT, low).clips.at(-1)).toBe("bonk");
  });
});

describe("a slide is not a brake", () => {
  // A slide tick takes speed. On a long frame (10 frames per second) the
  // slow-down time of one frame is the brake time (ANIM.brakeHold).
  it("plays the wall slide clip, not the brake clip, on a long frame", () => {
    const { clips } = play([rolling({ speed: 4, yaw: 0.3, wallSlide: true }), rolling({ speed: 4, yaw: 0.3, wallSlide: true })], 0.1);
    expect(clips).toEqual(["wall_slide_right", "wall_slide_right"]);
  });

  it("still plays the brake clip for a hard slow-down with no slide", () => {
    const { clips } = play([rolling({ speed: 4 }), rolling({ speed: 2.5 })], 0.1);
    expect(clips.at(-1)).toBe("brake");
  });
});

describe("bonk", () => {
  it("has the speed limits of the camera shake and of the impact frame", () => {
    expect(RESPONSE.bonkMinSpeed).toBe(FEEL.shake.minSpeed);
    expect(RESPONSE.bonkHardSpeed).toBe(FX.impact.bonkSpeed);
  });

  it("reads at once, holds for the lock of the clip, then stands", () => {
    const frames = Math.round(CLIPS.bonk.lock / DT);
    const { clips, changes } = play([rolling({ speed: 0, bonked: true }), ...times(frames + 2, rolling({ speed: 0 }))]);
    expect(changes[0]).toMatchObject({ from: "coast", to: "bonk", fade: 0.05 });
    expect(clips.slice(0, frames).every((c) => c === "bonk")).toBe(true);
    expect(clips.at(-1)).toBe("idle");
  });

  it("plays the stumble for its lock on a model with no bonk clip", () => {
    const frames = Math.round(CLIPS.land_stumble.lock / DT);
    const { clips, changes } = play([rolling({ speed: 0, bonked: true }), ...times(frames + 2, rolling({ speed: 0 }))], DT, OLD_MODEL);
    expect(changes[0]).toMatchObject({ from: "coast", to: "land_stumble", fade: 0.05 });
    expect(clips.slice(0, frames).every((c) => c === "land_stumble")).toBe(true);
    expect(clips.at(-1)).toBe("idle");
  });

  it("does not start again while the player pushes into the wall", () => {
    const { changes } = play([rolling({ speed: 0, bonked: true }), ...times(90, rolling({ speed: 0.2, bonked: true, pushing: true }))]);
    expect(changes.filter((c) => c.to === "bonk")).toHaveLength(1);
    expect(changes.filter((c) => c.to === "land_stumble" || c.to === "land")).toHaveLength(0);
  });

  it("does not replace a bail or a dance", () => {
    const bail = play([air({ airFrom: "fall" }), rolling({ speed: 0, bonked: true })]);
    expect(bail.clips.at(-1)).toBe("bail");
    const dance = play([rolling({ style: { clip: "dance_bankhead" } }), rolling({ speed: 0, bonked: true, style: { clip: "dance_bankhead" } })]);
    expect(dance.clips.at(-1)).toBe("dance_bankhead");
  });

  it("plays the bonk clip at the north wall of the greybox level in the pure sim", () => {
    const env = createLevelEnv(GREYBOX);
    let s = createSkateState({ position: [0, 0.15, -8], yaw: Math.PI / 2 - 0.2 });
    s.speed = 6;
    let anim = respawnAnim(s);
    let at = null;
    for (let i = 0; i < 60 && !at; i += 1) {
      s = stepSkate(s, {}, DT, env);
      anim = stepAnim(anim, { ...s, tick: i + 1 }, DT).anim;
      if (s.bonked) at = anim.clip;
    }
    expect(at).toBe("bonk");
  });
});

describe("events from the stats counters", () => {
  // A render frame can hold two sim ticks. The flag of the first tick is
  // then gone, and the counter of skater.stats still shows the event.
  const stats = (extra = {}) => ({ bonks: 0, slides: 0, glances: 0, ...extra });

  it("reads a bonk, a slide and a glance from a counter that went up", () => {
    const prev = { ...createResponseState(), bonks: 0, slides: 0, glances: 0 };
    expect(contactEvents(prev, { stats: stats() })).toEqual({ bonk: false, slide: false, glance: false, missed: false });
    expect(contactEvents(prev, { stats: stats({ bonks: 1 }) }).bonk).toBe(true);
    expect(contactEvents(prev, { stats: stats({ slides: 1 }) })).toMatchObject({ slide: true, glance: false });
    expect(contactEvents(prev, { stats: stats({ slides: 1, glances: 1 }) })).toMatchObject({ slide: true, glance: true });
  });

  it("plays the bonk when only the counter shows it", () => {
    const { clips } = play([rolling({ stats: stats() }), rolling({ speed: 0, stats: stats({ bonks: 1 }) })]);
    expect(clips.at(-1)).toBe("bonk");
  });

  it("plays nothing on the first frame, on a new run, or after a respawn", () => {
    // The first frame has no counters from before.
    expect(contactEvents(createResponseState(), { stats: stats({ bonks: 4 }) }).bonk).toBe(false);
    // A new run starts its counters at 0.
    expect(contactEvents({ ...createResponseState(), bonks: 4 }, { stats: stats() }).bonk).toBe(false);
    const anim = respawnAnim(rolling({ speed: 0, stats: stats({ bonks: 4, slides: 9 }) }));
    expect(stepAnim(anim, rolling({ speed: 0, stats: stats({ bonks: 4, slides: 9 }) }), DT).change).toBeNull();
  });
});

describe("hard landing", () => {
  it("has the limits of the cosmetic hit stop", () => {
    expect(RESPONSE.hardAirTime).toBe(COSMETIC_HIT_STOP.hardAirTime);
    expect(RESPONSE.hardFallSpeed).toBe(COSMETIC_HIT_STOP.hardFallSpeed);
    expect(RESPONSE.hardStretch).toBeGreaterThan(1);
  });

  it("is a long air or a fast fall", () => {
    expect(isHardLanding({ landing: landing(), landFall: 3 })).toBe(false);
    expect(isHardLanding({ landing: landing({ airTime: 0.9 }), landFall: 0 })).toBe(true);
    expect(isHardLanding({ landing: landing(), landFall: 7 })).toBe(true);
    expect(isHardLanding({ landing: "clean", landFall: 7 })).toBe(true);
    expect(isHardLanding({})).toBe(false);
  });
});

describe("missed GRIND press (#694)", () => {
  it("starts the focus time once for one miss, and lets it run out", () => {
    const miss = { id: "rail-a" };
    let r = stepResponse(createResponseState(), rolling({ grindMissed: miss }), { dt: DT }).response;
    expect(r.miss).toBe(RESPONSE.missTime);
    // The same object on the next frame (a frame with no tick) is not a new miss.
    r = stepResponse(r, rolling({ grindMissed: miss }), { dt: DT }).response;
    expect(r.miss).toBeCloseTo(RESPONSE.missTime - DT, 6);
    for (let i = 0; i < 30; i += 1) r = stepResponse(r, rolling(), { dt: DT }).response;
    expect(r.miss).toBe(0);
  });

  it("shows the focus face of a trick input and changes no clip when the side is not known", () => {
    const { changes, anim } = play([rolling({ grindMissed: { id: "rail-a" } })]);
    expect(changes).toEqual([]);
    const face = stepFace(stepFace(createFaceState(), "coast", DT, false), "coast", DT, anim.response.miss > 0);
    expect(face.intent).toBeGreaterThan(0);
  });

  it("looks to the rail for missHold, one time for one miss", () => {
    const miss = { id: "rail-a", side: -1 };
    const { clips, changes } = play([rolling({ grindMissed: miss }), rolling({ grindMissed: miss }), ...times(60, rolling())]);
    expect(changes.map((c) => c.to)).toEqual(["rail_miss_right", "coast"]);
    expect(changes[0].fade).toBe(0.1);
    expect(clips.filter((c) => c === "rail_miss_right").length * DT).toBeCloseTo(RESPONSE.missHold, 1);
  });

  it("stops the look at a jump, a bonk or a wall slide", () => {
    const miss = rolling({ grindMissed: { id: "rail-a", side: 1 } });
    expect(play([miss, air()]).clips.at(-1)).toBe("jump");
    expect(play([miss, rolling({ speed: 0, bonked: true })]).clips.at(-1)).toBe("bonk");
    expect(play([miss, ...slide(0.3)]).clips.at(-1)).toBe("wall_slide_right");
    // After the air, the look does not come back.
    const { clips } = play([miss, air(), air(), rolling({ landing: landing(), landFall: 3 }), ...times(30, rolling())]);
    expect(clips.slice(2)).not.toContain("rail_miss_left");
  });
});

// #749: Marcus already scales the hold of a landing with the impact (#606,
// rail-motion.js touchdown). The hard stretch must not multiply that hold.
describe("the hold of a landing (#749)", () => {
  const land = CLIPS.land.lock;
  const stumble = CLIPS.land_stumble.lock;
  // The hold that rail-motion.js touchdown gives Marcus at the full impact.
  const marcus = (lock) => lock + 0.18 - 0.06;

  it("stretches a hard landing that has no impact scale (Nia)", () => {
    expect(landingHold(land, land, RESPONSE.hardStretch)).toBeCloseTo(land * RESPONSE.hardStretch);
  });
  it("does not stretch a hold that the impact scale already made as long (Marcus)", () => {
    expect(landingHold(land, marcus(land), RESPONSE.hardStretch)).toBeCloseTo(Math.max(marcus(land), land * RESPONSE.hardStretch));
    expect(landingHold(land, marcus(land), RESPONSE.hardStretch)).toBeLessThan(marcus(land) * RESPONSE.hardStretch);
  });
  it("keeps a hard landing shorter than a stumble from the same fall", () => {
    expect(landingHold(land, marcus(land), RESPONSE.hardStretch)).toBeLessThan(marcus(stumble));
  });
  it("gives a hard landing after a long air and a slow fall the full stretch", () => {
    expect(landingHold(land, land - 0.06, RESPONSE.hardStretch)).toBeCloseTo(land * RESPONSE.hardStretch);
  });
  it("does not change a landing that is not hard", () => {
    expect(landingHold(land, land, 1)).toBe(land);
    expect(landingHold(land, land - 0.06, 1)).toBe(land - 0.06);
    expect(landingHold(stumble, marcus(stumble), 1)).toBe(marcus(stumble));
  });
});

// #107 with #749: the land_hard clip holds as long as a hard `land`. The
// test e2e/rail-balance.spec.js gives a hard landing 40 ticks with 5 ticks
// of hit stop, thus 35 ticks of hold at most.
describe("the hold of the land_hard clip (#107, #749)", () => {
  const land = CLIPS.land.lock;
  const stumble = CLIPS.land_stumble.lock;
  // The time that rail-motion.js touchdown adds for Marcus at the full impact.
  const extra = 0.18 - 0.06;

  it("holds for the lock of the clip table with no impact scale (Nia)", () => {
    expect(hardClipHold(land).hold).toBeCloseTo(CLIPS.land_hard.lock);
    expect(hardClipHold(land).hold).toBeCloseTo(land * RESPONSE.hardStretch);
  });
  it("does not add the impact scale of Marcus to the stretch", () => {
    expect(hardClipHold(land, extra).hold).toBeCloseTo(Math.max(land + extra, land * RESPONSE.hardStretch));
    expect(hardClipHold(land, extra).hold).toBeLessThan(CLIPS.land_hard.lock + extra);
  });
  it("stays shorter than a stumble from the same fall (Marcus) and goes back to coast in 35 ticks", () => {
    expect(hardClipHold(land, extra).hold).toBeLessThan(stumble + extra);
    for (const add of [0, -0.06, extra]) {
      expect(hardClipHold(land, add).hold).toBeCloseTo(landingHold(land, land + add, RESPONSE.hardStretch));
      expect(Math.ceil(hardClipHold(land, add).hold * 60)).toBeLessThanOrEqual(35);
    }
  });
  it("plays hardSpan seconds of the clip in the hold", () => {
    for (const add of [0, extra]) {
      const { hold, rate } = hardClipHold(land, add);
      expect(hold * rate).toBeCloseTo(RESPONSE.hardSpan);
      expect(rate).toBeGreaterThan(1);
    }
  });
});
