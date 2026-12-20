import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CLIPS, clipNamesFor, createAnimState, fadeFor, respawnAnim, stepAnim } from "./skater-anim.js";
import { RESPONSE, contactEvents, createResponseState, isHardLanding, landingHold, stepResponse } from "./skater-response.js";
import { ikWanted } from "./foot-ik.js";
import { stepFace, createFaceState } from "./face-anim.js";
import { GREYBOX } from "../level/greybox.js";
import { createLevelEnv } from "../level/ground.js";
import { createSkateState, stepSkate } from "../sim/skate/controller.js";
import { COSMETIC_HIT_STOP } from "../sim/skate/hit-stop.js";
import { FEEL } from "./effects/feel.js";
import { FX } from "./effects/fx.js";

// The contact responses of the skater (#107): the audit table of
// docs/decisions.md, 2026-12-19. Each row is one skater state or event, and
// the clip that plays. Each row runs for both rigs: the clip must be a clip
// of the table of that rig and an animation of its GLB files.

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
function play(states, dt = DT) {
  let anim = createAnimState();
  for (const s of times(30, rolling())) anim = stepAnim(anim, s, dt).anim;
  const clips = [];
  const changes = [];
  for (const s of states) {
    const r = stepAnim(anim, s, dt);
    anim = r.anim;
    clips.push(anim.clip);
    if (r.change) changes.push(r.change);
  }
  return { clips, changes, anim };
}

// The first slide tick turns the heading by `turn` rad along the wall.
const slide = (turn, extra = {}) => [rolling({ yaw: turn, wallSlide: true, ...extra }), ...times(20, rolling({ yaw: turn, wallSlide: true, ...extra }))];
const landing = (extra = {}) => ({ result: "clean", airTime: 0.3, airFrom: "jump", ...extra });

// The audit table. `clip` is the clip that plays after the states.
const TABLE = [
  { name: "wall slide, the wall on the right", states: slide(0.3), clip: "carve_left" },
  { name: "wall slide, the wall on the left", states: slide(-0.3), clip: "carve_right" },
  { name: "wall slide with the push held", states: slide(0.3, { pushing: true }), clip: "carve_left" },
  { name: "wall slide with the brake held", states: slide(0.3, { braking: true }), clip: "brake" },
  { name: "wall slide in the backward ride", states: slide(0.3, { backward: true }), clip: "ride_back" },
  { name: "wall slide in a manual", states: slide(0.3, { manual: { dir: "n" } }), clip: "manual" },
  { name: "wall slide with no turn (a graze)", states: times(10, rolling({ wallSlide: true })), clip: "coast" },
  { name: "wall slide in the air", states: [air(), air({ yaw: 0.3, wallSlide: true })], clip: "jump" },
  { name: "glance off a prop to the left", states: [rolling({ yaw: 0.9, wallSlide: true, glanced: true })], clip: "carve_left" },
  { name: "glance off a prop to the right", states: [rolling({ yaw: -0.9, wallSlide: true, glanced: true })], clip: "carve_right" },
  { name: "bonk at speed", states: [rolling({ speed: 0, bonked: true })], clip: "land_stumble" },
  { name: "bonk at a low speed", states: [rolling({ speed: 2 }), rolling({ speed: 2 }), rolling({ speed: 0, bonked: true })], clip: "land" },
  { name: "bonk at a walk", states: [rolling({ speed: 1 }), rolling({ speed: 1 }), rolling({ speed: 0, bonked: true })], clip: "idle" },
  { name: "bonk in the air", states: [air(), air({ speed: 0, bonked: true })], clip: "jump" },
  { name: "bonk in the backward ride", states: [rolling({ backward: true }), rolling({ speed: 0, backward: true, bonked: true })], clip: "idle" },
  { name: "clean landing", states: [air(), rolling({ landing: landing(), landFall: 3 })], clip: "land", stretch: 1 },
  { name: "hard landing after a long air", states: [air(), rolling({ landing: landing({ airTime: 1.1 }), landFall: 3 })], clip: "land", stretch: RESPONSE.hardStretch },
  { name: "hard landing after a fast fall", states: [air(), rolling({ landing: landing(), landFall: 8 })], clip: "land", stretch: RESPONSE.hardStretch },
  { name: "stumble landing", states: [air(), rolling({ landing: landing({ result: "stumble" }), landFall: 3 })], clip: "land_stumble", stretch: 1 },
  { name: "hard stumble landing", states: [air(), rolling({ landing: landing({ result: "stumble", airTime: 1.1 }), landFall: 8 })], clip: "land_stumble", stretch: 1 },
  { name: "bail in the air", states: [air({ airFrom: "fall" })], clip: "bail" },
  { name: "bail, then the touchdown", states: [air({ airFrom: "fall" }), rolling({ speed: 2, landFall: 8 })], clip: "bail" },
  { name: "missed GRIND press", states: [rolling({ grindMissed: { id: "rail-a" } })], clip: "coast", miss: true },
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
      }
    });
  }
});

describe("wall slide and glance", () => {
  it("holds the lean for the slide, and for slideHold after the last slide tick", () => {
    const after = Math.round(RESPONSE.slideHold / DT);
    const { clips } = play([...slide(0.3), ...times(after + 3, rolling({ yaw: 0.3 }))]);
    expect(clips.slice(0, 21 + after - 1).every((c) => c === "carve_left")).toBe(true);
    expect(clips.at(-1)).toBe("coast");
  });

  it("shows a graze of one tick for slideHold, and a glance for glanceHold", () => {
    const count = (first) => play([first, ...times(60, rolling({ yaw: first.yaw }))]).clips.filter((c) => c === "carve_left").length;
    const graze = count(rolling({ yaw: 0.2, wallSlide: true }));
    const glance = count(rolling({ yaw: 0.9, wallSlide: true, glanced: true }));
    expect(graze * DT).toBeCloseTo(RESPONSE.slideHold, 1);
    expect(glance * DT).toBeCloseTo(RESPONSE.glanceHold, 1);
    expect(RESPONSE.glanceHold).toBeGreaterThan(RESPONSE.slideHold);
  });

  it("changes the side when the wall turns the skater the other way", () => {
    const { clips } = play([...slide(0.3), ...times(5, rolling({ yaw: -0.2, wallSlide: true }))]);
    expect(clips.at(-1)).toBe("carve_right");
  });

  it("uses the carve fades, so the lean has no pop", () => {
    const { changes } = play(slide(0.3));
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
      expect([...seen], `steer ${steer}`).toEqual(["carve_right"]);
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
    expect(at.clip).toBe(at.turn > 0 ? "carve_left" : "carve_right");
  });
});

describe("bonk", () => {
  it("has the speed limits of the camera shake and of the impact frame", () => {
    expect(RESPONSE.bonkMinSpeed).toBe(FEEL.shake.minSpeed);
    expect(RESPONSE.bonkHardSpeed).toBe(FX.impact.bonkSpeed);
  });

  it("reads at once, holds for the lock of the clip, then stands", () => {
    const frames = Math.round(CLIPS.land_stumble.lock / DT);
    const { clips, changes } = play([rolling({ speed: 0, bonked: true }), ...times(frames + 2, rolling({ speed: 0 }))]);
    expect(changes[0]).toMatchObject({ from: "coast", to: "land_stumble", fade: 0.05 });
    expect(clips.slice(0, frames).every((c) => c === "land_stumble")).toBe(true);
    expect(clips.at(-1)).toBe("idle");
  });

  it("does not start again while the player pushes into the wall", () => {
    const { changes } = play([rolling({ speed: 0, bonked: true }), ...times(90, rolling({ speed: 0.2, bonked: true, pushing: true }))]);
    expect(changes.filter((c) => c.to === "land_stumble" || c.to === "land")).toHaveLength(1);
  });

  it("does not replace a bail or a dance", () => {
    const bail = play([air({ airFrom: "fall" }), rolling({ speed: 0, bonked: true })]);
    expect(bail.clips.at(-1)).toBe("bail");
    const dance = play([rolling({ style: { clip: "dance_bankhead" } }), rolling({ speed: 0, bonked: true, style: { clip: "dance_bankhead" } })]);
    expect(dance.clips.at(-1)).toBe("dance_bankhead");
  });

  it("plays the stumble at the north wall of the greybox level in the pure sim", () => {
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
    expect(at).toBe("land_stumble");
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
    expect(clips.at(-1)).toBe("land_stumble");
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

  it("shows the focus face of a trick input and changes no clip", () => {
    const { changes, anim } = play([rolling({ grindMissed: { id: "rail-a" } })]);
    expect(changes).toEqual([]);
    const face = stepFace(stepFace(createFaceState(), "coast", DT, false), "coast", DT, anim.response.miss > 0);
    expect(face.intent).toBeGreaterThan(0);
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
