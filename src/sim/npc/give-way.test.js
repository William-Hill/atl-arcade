import { describe, expect, it } from "vitest";
import { GIVE_WAY, closestApproach, giveWay, niaMotion } from "./give-way.js";
import { CROWD, chainWidth, createCrowd, crowdLines, minGap, stepCrowd } from "./crowd.js";
import { createPath } from "./path.js";

const DT = 1 / 60;
const NIA_R = CROWD.niaRadius;

// An NPC on a straight line to the north (-z), at offset `offset` (+ is east).
function npcAt({ z = 0, offset = 0, dir = 1, speed = 1.3, radius = 0.35, yieldSide = 0 } = {}) {
  // dir 1 goes north (-z). The right of north is east (+x).
  return { x: offset, z, fx: 0, fz: -dir, speed, cruise: speed, dir, offset: offset * dir, radius, yieldSide };
}

const room = { maxOff: 1.15, niaRadius: NIA_R, lateralSpeed: CROWD.lateralSpeed };

describe("niaMotion", () => {
  it("reads Nia's velocity from her last position", () => {
    const m = niaMotion({ x: 0, z: 0 }, [0, 5, -0.1], 0.02);
    expect(m.vx).toBeCloseTo(0, 9);
    expect(m.vz).toBeCloseTo(-5, 9);
  });

  it("reads a respawn as no motion, and a first step as no motion", () => {
    expect(niaMotion({ x: 0, z: 0 }, [40, 0, 0], DT)).toEqual({ x: 40, z: 0, vx: 0, vz: 0 });
    expect(niaMotion(null, [1, 0, 2], DT)).toEqual({ x: 1, z: 2, vx: 0, vz: 0 });
    expect(niaMotion({ x: 0, z: 0 }, null, DT)).toBeNull();
  });
});

describe("closestApproach", () => {
  it("finds the meeting time of a head-on pass", () => {
    const npc = npcAt({ speed: 1 });
    // Nia 24 m north, 1 m east, at 7 m/s south: the gap closes at 8 m/s.
    const { t, gap } = closestApproach(npc, { x: 1, z: -24, vx: 0, vz: 7 });
    expect(t).toBeCloseTo(3, 6);
    expect(gap).toBeCloseTo(1, 6);
  });
});

describe("giveWay (#483)", () => {
  it("moves a wide group outside a bend while it can still cross at North Avenue", () => {
    const path = createPath([[4, 20], [0, 0], [4, -20]]);
    const group = { ...npcAt({ radius: 0.8, speed: 1, offset: 1.1 }), s: path.length / 2 - 2 };
    const plan = giveWay(group, { x: 0, z: -20, vx: 0, vz: 7 }, { ...room, path, maxOff: 1.35 });
    expect(plan.target).toBeLessThan(0);
    expect(plan.want).toBe(group.cruise);
    expect(Math.abs(plan.target - group.offset)).toBeLessThan(plan.t * CROWD.lateralSpeed);
  });

  it("clears Nia's line on the keep-right side before a fast Nia arrives", () => {
    // A walker on the center of a 3 m path; Nia 18 m ahead on the same line at 7 m/s.
    const npc = npcAt();
    const plan = giveWay(npc, { x: 0, z: -18, vx: 0, vz: 7 }, room);
    expect(plan).not.toBeNull();
    expect(plan.side).toBe(1);
    expect(plan.room).toBe(true);
    expect(plan.target - 0).toBeGreaterThanOrEqual(npc.radius + NIA_R + GIVE_WAY.margin - 1e-9);
    // She is 2.2 s away: the walker steps aside and keeps its pace for now.
    expect(plan.t).toBeGreaterThan(GIVE_WAY.slowTime);
    expect(plan.want).toBe(npc.cruise);
    // The old rule saw her only at 9 m. The new one sees her at 18 m, so
    // the 0.85 m side step (0.7 s at the lateral speed) ends in time.
    expect(plan.target / CROWD.lateralSpeed).toBeLessThan(plan.t);
  });

  it("does not slow down for a Nia who rides away or who passes wide", () => {
    const npc = npcAt();
    // Behind the walker and riding away.
    expect(giveWay(npc, { x: 0, z: 3, vx: 0, vz: 7 }, room)).toBeNull();
    // 3 m to the side, on a parallel line.
    expect(giveWay(npc, { x: -3, z: -20, vx: 0, vz: 7 }, room)).toBeNull();
  });

  it("does not cross Nia's line when it cannot get across before she arrives", () => {
    // The walker is 0.5 m west of Nia's line; she is 4 m away at 7 m/s. It
    // took the east side on the last step, so the east side comes first, but
    // it cannot get there before she arrives.
    const npc = npcAt({ offset: -0.5, yieldSide: 1 });
    const plan = giveWay(npc, { x: 0, z: -4, vx: 0, vz: 7 }, room);
    expect(plan.side).toBe(-1);
    expect(plan.target).toBeLessThan(npc.offset);
  });

  it("keeps the side that it took on the last step", () => {
    const left = giveWay(npcAt({ yieldSide: -1 }), { x: 0, z: -18, vx: 0, vz: 7 }, room);
    const right = giveWay(npcAt({ yieldSide: 1 }), { x: 0, z: -18, vx: 0, vz: 7 }, room);
    expect(left.side).toBe(-1);
    expect(right.side).toBe(1);
  });

  it("keeps giving way at its spot, so it does not step back into her line", () => {
    const nia = { x: 0, z: -12, vx: 0, vz: 7 };
    const need = 0.35 + NIA_R + GIVE_WAY.margin;
    // At its spot the walker clears her line by need + slack.
    const at = npcAt({ offset: need + GIVE_WAY.slack });
    const wide = { ...room, maxOff: 1.5 };
    expect(giveWay(at, nia, wide)).toBeNull();
    const held = giveWay({ ...at, yieldSide: 1 }, nia, wide);
    expect(held.side).toBe(1);
    expect(held.target).toBeCloseTo(at.offset, 9);
  });

  it("holds its place and slows down when Nia crosses its line", () => {
    // A walker going north on the right of its line; Nia 4 m to the west,
    // 6 m ahead, riding east across the line at 7 m/s (a junction).
    const npc = npcAt({ offset: 0.5 });
    const plan = giveWay(npc, { x: -4, z: -1.3, vx: 7, vz: 0 }, room);
    expect(plan).not.toBeNull();
    expect(plan.target).toBe(npc.offset);
    expect(plan.side).toBe(1);
    expect(plan.want).toBeCloseTo(npc.cruise * GIVE_WAY.wait, 9);
  });

  it("waits at the edge when the line has no room for Nia", () => {
    // A 1.2 m line: the walker can get only 0.25 m off the center.
    const plan = giveWay(npcAt(), { x: 0, z: -5, vx: 0, vz: 7 }, { ...room, maxOff: 0.25 });
    expect(plan.room).toBe(false);
    expect(Math.abs(plan.target)).toBeCloseTo(0.25, 9);
    expect(plan.want).toBeCloseTo(1.3 * GIVE_WAY.wait, 9);
  });

  it("does not slow down for a moving Nia who goes away, but holds its spot", () => {
    // A walker going north; Nia 1 m behind it and riding south, away from it.
    const nia = { x: 0, z: 1, vx: 0, vz: 7 };
    expect(giveWay(npcAt(), nia, room)).toBeNull();
    // A walker that gives way keeps its spot at the side at its own pace.
    const held = giveWay(npcAt({ offset: 0.5, yieldSide: 1 }), nia, room);
    expect(held.target).toBe(0.5);
    expect(held.want).toBe(1.3);
    // A Nia who stands there is still an obstacle.
    expect(giveWay(npcAt(), { x: 0, z: 1, vx: 0, vz: 0 }, room)).not.toBeNull();
  });

  it("checks a crossing from the side that it is on, near her line", () => {
    // The walker is 0.2 m west of Nia's line (inside onLine), with 0.8 s to
    // the meeting and a slow side step: the keep-right side would cross her
    // line and still not clear it. It goes west, the side it is on.
    const npc = npcAt({ offset: 1 });
    const plan = giveWay(npc, { x: 1.2, z: -6.64, vx: 0, vz: 7 }, { ...room, maxOff: 1.75, lateralSpeed: 1 });
    expect(plan.t).toBeCloseTo(0.8, 6);
    expect(plan.side).toBe(-1);
    expect(plan.target).toBeLessThan(npc.offset);
  });

  it("steps aside for a Nia who waits on its line, as before", () => {
    const plan = giveWay(npcAt(), { x: 0, z: -5, vx: 0, vz: 0 }, room);
    expect(plan).not.toBeNull();
    expect(Math.abs(plan.target)).toBeGreaterThan(0.5);
  });
});

// A straight 4.3 m trail to the north, 400 m long, with the spawn halfway.
const STRAIGHT = {
  strips: [{ id: "t", kind: "trail", width: 4.3, points: [[0, 0], [0, -400]] }],
  spawn: { position: [0, 0, -200] },
};

describe("crowd with the give-way rule (#483)", () => {
  it("clears a readable line for Nia in both directions, with no bump and no stop", () => {
    for (const dir of [1, -1]) {
      let crowd = createCrowd(STRAIGHT, { seed: 4, mix: { trail: { walker: 4, jogger: 4, dogWalker: 3, family: 3, cyclist: 3, skater: 3 } } });
      const z0 = dir > 0 ? -20 : -380;
      let bumps = 0;
      let stops = 0;
      let worst = Infinity;
      for (let t = 0; t < 360 / 7; t += DT) {
        const nia = [0, 0, z0 - dir * 7 * t];
        const before = crowd.npcs;
        crowd = stepCrowd(crowd, DT, nia);
        bumps = crowd.bumps;
        crowd.npcs.forEach((n, i) => {
          if (before[i].speed > 0.5 && n.speed === 0) stops += 1;
          worst = Math.min(worst, Math.hypot(n.x - nia[0], n.z - nia[2]) - n.radius - NIA_R);
        });
        expect(minGap(crowd.npcs)).toBeGreaterThanOrEqual(0);
      }
      expect(bumps, `dir ${dir}`).toBe(0);
      expect(stops, `dir ${dir}`).toBe(0);
      // Nia met the crowd: she passed NPCs on the line, with no contact.
      expect(worst, `dir ${dir}`).toBeGreaterThan(0);
      expect(worst, `dir ${dir}`).toBeLessThan(1.5);
    }
  });

  it("does not slow down an NPC that Nia has passed", () => {
    let crowd = createCrowd(STRAIGHT, { seed: 1, mix: { trail: { jogger: 1 } } });
    const n = crowd.npcs[0];
    // Nia 4 m behind the jogger and riding away from it at 7 m/s.
    const back = [n.x - n.fx * 4, 0, n.z - n.fz * 4];
    for (let t = 0; t < 60; t += 1) crowd = stepCrowd(crowd, DT, [back[0] - n.fx * 7 * t * DT, 0, back[2] - n.fz * 7 * t * DT]);
    expect(crowd.npcs[0].speed).toBeCloseTo(n.cruise, 6);
  });
});

describe("walk line width (#483)", () => {
  it("gives a walk line the width of its own strips", () => {
    const level = {
      strips: [
        { id: "a", kind: "path", width: 3, points: [[0, 0], [100, 0]] },
        { id: "b", kind: "path", width: 1.8, points: [[0, 50], [100, 50]] },
      ],
      spawn: { position: [50, 0, 10] },
    };
    const [a, b] = crowdLines(level, { sidewalkLines: 2 });
    expect(a.halfWidth).toBe(1.5);
    expect(a.lane).toBe(0.75);
    expect(b.halfWidth).toBe(0.9);
    expect(b.lane).toBe(0.45);
    expect(chainWidth(level.strips, "path", [[7, 7]], 2)).toBe(2);
  });

  it("takes only the strips that form the line, not a strip that touches it at two points", () => {
    const strips = [
      { id: "a", kind: "path", width: 3, points: [[0, 0], [20, 0], [80, 0], [100, 0]] },
      { id: "b", kind: "path", width: 1.8, points: [[20, 0], [50, 60], [80, 0]] },
    ];
    expect(chainWidth(strips, "path", strips[0].points, 2)).toBe(3);
    // A strip in reverse order is a part of the line too.
    expect(chainWidth(strips, "path", strips[0].points.slice().reverse(), 2)).toBe(3);
    expect(chainWidth(strips, "path", strips[1].points, 2)).toBe(1.8);
  });
});

describe("crowd passes (#483)", () => {
  it("does not step toward a faster NPC that comes by at its side", () => {
    let crowd = createCrowd(STRAIGHT, { seed: 1, mix: { trail: { walker: 2, cyclist: 1 } } });
    const at = (n, s, offset, speed) => ({ ...n, s, offset, dir: 1, x: offset, z: -s, fx: 0, fz: -1, speed, vx: 0, vz: -speed, stuck: 0, bump: 0 });
    const [w1, w2, c] = ["walker", "walker", "cyclist"].map((type, i) => crowd.npcs.filter((n) => n.type === type)[type === "walker" ? i : 0]);
    // A walker in the keep-right lane behind a slow walker: it wants the
    // pass lane. A cyclist comes by on its left, from just behind it.
    const npcs = [at(w1, 100, 1.1, w1.cruise), at(w2, 103, 1.1, 0.3), at(c, 99.8, -0.4, 5)];
    crowd = { ...crowd, npcs };
    const next = stepCrowd(crowd, DT, null);
    expect(next.npcs[0].offset).toBeCloseTo(1.1, 9);
    // With no cyclist, it steps toward the pass lane.
    const alone = stepCrowd({ ...crowd, npcs: npcs.slice(0, 2) }, DT, null);
    expect(alone.npcs[0].offset).toBeLessThan(1.1);
  });
});
