// #471: rail and ramp contacts at high speed. The grind snap is a proximity
// test on the skater of each 60 Hz tick (findSnap), and the ramp launch read
// the ground of the last tick. These tests ride a flat bar, a ledge and a
// kicker of the skate feature set on flat ground, at each speed up to 16 m/s
// (the top of the body speed limits; Nia has 11.8 m/s and Marcus 12.4 m/s)
// and at each place of the tick samples along the line (the phase).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GRIND, SKATE } from "./constants.js";
import { FLAT_GROUND, createSkateState, stepSkate, yawFromHeading } from "./controller.js";
import { findSnap } from "./grind.js";
import { createSkater, stepSkater } from "./skater.js";
import { skateparkGrindables, withSkateparkGround } from "../../level/skatepark.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const FEATURES = read("../../../assets/skate-features/features.json").features;
const place = (name, x, z = 0) => ({ id: name, name, position: [x, 0, z], yaw: 0, feature: FEATURES[name] });
// The kicker at x 0 (its face goes up toward -z), the flat bar at x 20 and
// the ledge at x 40, z 10 (both along x).
const LEDGE_Z = 10;
const PARK = { placements: [place("ramp_kicker", 0), place("rail_flatbar_3m", 20), place("ledge_concrete_3m", 40, LEDGE_Z)] };
const ENV = { sampleGround: withSkateparkGround(FLAT_GROUND.sampleGround, PARK) };
const GRINDABLES = skateparkGrindables(PARK);
const BAR = GRINDABLES.find((g) => g.feature === "rail_flatbar_3m");
const DT = 1 / 60;
const BALANCE = GRIND.balanceDrift / GRIND.balanceCorrect;
const SPEEDS = [4, 8, 12, 12.5, 16];
const PHASES = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i / 8);
const rad = (deg) => (deg * Math.PI) / 180;

// The skate constants for a ride at `speed`: the top speed is not under it,
// and the skater keeps the speed on the flat (no roll friction, no drag).
const skateAt = (speed) => ({ ...SKATE, maxSpeed: Math.max(SKATE.maxSpeed, speed), coastDecel: 0, coastDrag: 0 });

// A skater at `speed` on the line through `aim` [x, z] with direction `deg`
// (0 is +x, 90 is -z), `back` m before it, plus `phase` of one tick step.
function skaterOn(aim, deg, speed, phase, back = 5) {
  const d = [Math.cos(rad(deg)), -Math.sin(rad(deg))];
  const far = back + phase * speed * DT;
  const s = createSkater(null, { position: [aim[0] - d[0] * far, 0, aim[1] - d[1] * far], yaw: yawFromHeading(d[0], d[1]) });
  s.speed = speed;
  return s;
}

// Steps the skater with input(s, t) and returns each state.
function ride(start, ticks, input, { grindables = GRINDABLES, env = ENV, speed = Math.abs(start.speed) } = {}) {
  const skaterEnv = { grindables, skate: skateAt(speed) };
  const out = [];
  let s = start;
  for (let t = 0; t < ticks; t += 1) {
    s = stepSkater(s, input(s, t) ?? {}, DT, env, skaterEnv);
    out.push(s);
  }
  return out;
}
// GRIND held. The balance steer is only on the rail: on the ground it is a carve.
const hold = (s) => (s.state === "grind" ? { grind: true, steer: BALANCE } : { grind: true });
const ticksFor = (meters, speed) => Math.ceil(meters / (speed * DT));

describe("the snap of a fast approach (#471)", () => {
  it("snaps on an aligned line at each speed, direction, angle and phase", () => {
    let count = 0;
    for (const speed of SPEEDS) {
      for (const [end, toward] of [[[18.5, 0], 0], [[21.5, 0], 180]]) {
        for (const angle of [0, 20, -20, 40, -40, 55, -55]) {
          for (const phase of PHASES) {
            // The line goes through a point of the bar 0.8 m past its end.
            const aim = [end[0] + Math.cos(rad(toward)) * 0.8, 0];
            const states = ride(skaterOn(aim, toward + angle, speed, phase), ticksFor(7, speed), hold);
            const snap = states.find((s) => s.justSnapped);
            expect(snap, `${speed} m/s, toward ${toward}, angle ${angle}, phase ${phase}`).toBeTruthy();
            expect(snap.grind.id).toBe(BAR.id);
            expect(snap.grind.direction).toBe(toward === 0 ? 1 : -1);
            count += 1;
          }
        }
      }
    }
    expect(count).toBe(560);
  });

  it("leaves the skater free on a pass across the bar (the heading gate)", () => {
    for (const speed of SPEEDS) {
      for (const angle of [65, 90, 115, -90]) {
        for (const phase of PHASES) {
          const states = ride(skaterOn([20, 0], angle, speed, phase), ticksFor(10, speed), () => ({ grind: true }));
          expect(states.some((s) => s.state === "grind"), `${speed} m/s, ${angle} degrees, phase ${phase}`).toBe(false);
          expect(states.at(-1).stats).toMatchObject({ snaps: 0, bonks: 0 });
          // The skater went across the bar.
          expect(Math.abs(states.at(-1).position[2])).toBeGreaterThan(3);
        }
      }
    }
  });

  it("snaps on a parallel line inside the snap radius, and not outside it", () => {
    for (const speed of SPEEDS) {
      for (const phase of PHASES) {
        for (const side of [1, -1]) {
          const inside = ride(skaterOn([20, side * (GRIND.snapRadius - 0.2)], 0, speed, phase), ticksFor(10, speed), hold);
          expect(inside.some((s) => s.justSnapped), `${speed} m/s inside, phase ${phase}`).toBe(true);
          const outside = ride(skaterOn([20, side * (GRIND.snapRadius + 0.2)], 0, speed, phase), ticksFor(10, speed), hold);
          expect(outside.some((s) => s.justSnapped), `${speed} m/s outside, phase ${phase}`).toBe(false);
        }
      }
    }
  });

  it("finds each snap that a sample between two ticks finds", () => {
    // The reference: 7 more samples between two ticks. A line that is free on
    // each tick is free on each of these samples too, at each speed to 16 m/s.
    let missed = 0;
    let lines = 0;
    for (const speed of SPEEDS) {
      for (const angle of [0, 15, 30, 45, 59, 61, 75, 90]) {
        for (const offset of [0, 0.5, 1.0, 1.15, 1.25]) {
          for (const phase of PHASES) {
            const states = ride(skaterOn([19.3, offset], angle, speed, phase), ticksFor(8, speed), hold);
            lines += 1;
            if (states.some((s) => s.justSnapped)) continue;
            let before = skaterOn([19.3, offset], angle, speed, phase);
            for (const s of states) {
              for (let i = 1; i < 8; i += 1) {
                const f = i / 8;
                const between = { ...s, yaw: before.yaw, position: before.position.map((c, j) => c + (s.position[j] - c) * f) };
                if (findSnap(GRINDABLES, between)) missed += 1;
              }
              before = s;
            }
          }
        }
      }
    }
    expect(lines).toBe(1600);
    expect(missed).toBe(0);
  });
});

describe("the gates and the tie-break (#471)", () => {
  const rail = (id, y, z) => ({ id, kind: "rail", points: [[0, y, z], [30, y, z]], total: 30 });
  const flying = (y, vy, speed) => {
    const s = createSkater(null, { position: [2, y, 0], yaw: 0 });
    return { ...s, state: "air", airFrom: "jump", velocity: [speed, vy, 0], speed };
  };

  it("keeps the height gate: no snap from more than snapBelow over the rail or snapAbove under it", () => {
    for (const speed of SPEEDS) {
      // Level flight 0.5 m over a rail at 1 m: free for the first ticks, then the fall brings her into the gate.
      const over = ride(flying(1.5, 2, speed), 12, hold, { grindables: [rail("rail:a", 1, 0)], env: FLAT_GROUND });
      const snap = over.findIndex((s) => s.justSnapped);
      for (const s of over.slice(0, snap < 0 ? over.length : snap)) expect(s.position[1] - 1).toBeGreaterThan(GRIND.snapBelow);
      // A rail 1 m over the feet of a rolling skater.
      const under = ride(skaterOn([10, 0], 0, speed, 0), ticksFor(8, speed), hold, { grindables: [rail("rail:a", GRIND.snapAbove + 0.1, 0)], env: FLAT_GROUND });
      expect(under.some((s) => s.justSnapped)).toBe(false);
      const reach = ride(skaterOn([10, 0], 0, speed, 0), ticksFor(8, speed), hold, { grindables: [rail("rail:a", GRIND.snapAbove - 0.1, 0)], env: FLAT_GROUND });
      expect(reach.some((s) => s.justSnapped)).toBe(true);
    }
  });

  it("takes the nearer of two rails, and the first of the list at an equal distance", () => {
    const a = rail("rail:a", 0.3, 0.4);
    const b = rail("rail:b", 0.3, -0.4);
    for (const speed of SPEEDS) {
      for (const phase of PHASES) {
        const snapOf = (grindables, z) => ride(skaterOn([10, z], 0, speed, phase), 3, hold, { grindables, env: FLAT_GROUND }).find((s) => s.justSnapped).grind.id;
        expect(snapOf([a, b], 0)).toBe("rail:a");
        expect(snapOf([b, a], 0)).toBe("rail:b");
        expect(snapOf([a, b], -0.05)).toBe("rail:b");
        expect(snapOf([b, a], 0.05)).toBe("rail:a");
      }
    }
  });

  it("takes the near edge of the ledge, not the far edge 0.5 m behind it", () => {
    const front = GRINDABLES.find((g) => g.feature === "ledge_concrete_3m" && g.points[0][2] > LEDGE_Z);
    for (const speed of SPEEDS) {
      for (const phase of PHASES) {
        const states = ride(skaterOn([39.3, front.points[0][2] + 0.5], 0, speed, phase), ticksFor(8, speed), hold);
        expect(states.find((s) => s.justSnapped)?.grind.id, `${speed} m/s, phase ${phase}`).toBe(front.id);
      }
    }
  });

  it("keeps the skater free after a jump off the rail, and snaps again only after the cooldown", () => {
    const long = rail("rail:long", 0.3, 0);
    for (const speed of SPEEDS) {
      // GRIND is let go at the jump: no snap again.
      const released = ride(skaterOn([4, 0], 0, speed, 0, 1), 120, (s, t) => (s.state === "grind" ? (s.grind.distance > 1 ? { jump: true } : hold(s)) : t < 10 ? hold(s) : {}), { grindables: [long], env: FLAT_GROUND });
      expect(released.at(-1).stats.snaps, `${speed} m/s, released`).toBe(1);
      expect(released.at(-1).state).toBe("rolling");
      // GRIND stays down: the snap comes again, after the cooldown, inside the height gate.
      let jumped = false;
      const held = ride(skaterOn([4, 0], 0, speed, 0, 1), 70, (s) => {
        if (s.state === "grind" && s.grind.distance > 1 && !jumped) {
          jumped = true;
          return { ...hold(s), jump: true };
        }
        return hold(s);
      }, { grindables: [long], env: FLAT_GROUND });
      const exit = held.findIndex((s) => s.justExited);
      const again = held.findIndex((s, i) => i > exit && s.justSnapped);
      expect(exit, `${speed} m/s`).toBeGreaterThan(0);
      expect(again, `${speed} m/s`).toBeGreaterThan(exit);
      expect((again - exit) * DT).toBeGreaterThanOrEqual(GRIND.resnapCooldown - 1e-9);
      expect(held[again - 1].position[1] - 0.3).toBeLessThanOrEqual(GRIND.snapBelow + 5 * DT);
      expect(held[again].grind.id).toBe("rail:long");
    }
  });
});

describe("grind to air to roll (#471)", () => {
  it("leaves the end of the bar with the end pop, lands and rolls on, at each speed", () => {
    for (const speed of SPEEDS) {
      for (const phase of PHASES) {
        const states = ride(skaterOn([19.3, 0], 0, speed, phase), ticksFor(9, speed) + 60, (s) => (s.state === "grind" || s.stats.snaps === 0 ? hold(s) : {}));
        const kinds = states.flatMap((s) => [s.justSnapped && "snap", s.justExited && `exit:${s.exitReason}`, s.justFell && "fall", s.justLanded && "land", s.bonked && "bonk"].filter(Boolean));
        expect(kinds, `${speed} m/s, phase ${phase}`).toEqual(["snap", "exit:end", "land"]);
        const end = states.at(-1);
        expect(end.state).toBe("rolling");
        expect(end.position[0]).toBeGreaterThan(21.5);
        expect(Math.abs(end.position[2])).toBeLessThan(0.05);
      }
    }
  });
});

describe("the kicker at speed (#471)", () => {
  // Up the face: toward -z, from 4 m before the middle of the kicker.
  const launchOf = (speed, phase, angle = 0, x = 0) => {
    const states = ride(skaterOn([x, 0], 90 + angle, speed, phase, 4), ticksFor(6, speed) + 80, () => ({}));
    const up = states.findIndex((s) => s.state === "air");
    const down = states.findIndex((s, i) => i > up && s.justLanded);
    return { states, up, down, launch: states[up] };
  };

  it("launches off the lip with no bonk on the way in, and lands, at each speed and phase", () => {
    for (const speed of [6, 8, 10, 12, 12.5, 16]) {
      for (let i = 0; i < 20; i += 1) {
        const { states, up, down, launch } = launchOf(speed, i / 20);
        expect(up, `${speed} m/s, phase ${i}`).toBeGreaterThan(0);
        expect(launch.airFrom).toBe("launch");
        expect(states.at(-1).stats.bonks).toBe(0);
        expect(down).toBeGreaterThan(up);
        expect(states[down].state).toBe("rolling");
      }
    }
  });

  it("gives the launch of the lip, not of the last tick sample before it", () => {
    // The last piece of the kicker face is at 39.7 degrees. Before #471 the
    // launch at 12 m/s was 34 to 40 degrees, and its upward speed 6.3 to 7.2 m/s.
    const face = FEATURES.ramp_kicker.surfaces[0].points;
    const [z1, y1] = face.at(-2);
    const [z2, y2] = face.at(-1);
    const lip = Math.atan2(y2 - y1, z1 - z2);
    for (const speed of [8, 10, 12, 12.5, 16]) {
      const up = [];
      for (let i = 0; i < 40; i += 1) {
        const { launch } = launchOf(speed, i / 40);
        const [vx, vy, vz] = launch.velocity;
        expect(Math.atan2(vy, Math.hypot(vx, vz)), `${speed} m/s, phase ${i}`).toBeCloseTo(lip, 2);
        up.push(vy);
      }
      // The spread that stays (under 4 %) is from the slope gravity: it acts for whole ticks.
      expect((Math.max(...up) - Math.min(...up)) / Math.max(...up), `${speed} m/s`).toBeLessThan(0.04);
    }
  });

  it("launches on a line 20 degrees off the face direction, and off its side edge", () => {
    for (const speed of [8, 12, 16]) {
      for (const angle of [20, -20]) {
        for (let i = 0; i < 8; i += 1) {
          const { states, launch, down } = launchOf(speed, i / 8, angle);
          expect(launch?.airFrom, `${speed} m/s, ${angle} degrees`).toBe("launch");
          expect(launch.velocity[1]).toBeGreaterThan(0);
          expect(down).toBeGreaterThan(0);
          expect(states.at(-1).stats.bonks).toBe(0);
        }
      }
    }
  });

  it("is a wall from the side: the skater does not go into the face", () => {
    for (const speed of SPEEDS) {
      for (const phase of PHASES) {
        // Along x into the side of the kicker, where the face is 0.3 m or more over the ground.
        const states = ride(skaterOn([0, -0.45], 0, speed, phase, 4), ticksFor(8, speed), () => ({}));
        for (const s of states) {
          const top = ENV.sampleGround(s.position[0], s.position[2]);
          expect(s.position[1], `${speed} m/s, phase ${phase}, tick ${s.tick}`).toBeGreaterThanOrEqual(top.height - 1e-6);
        }
        expect(states.at(-1).stats.bonks + states.at(-1).stats.slides).toBeGreaterThan(0);
      }
    }
  });
});

describe("a thin wall (#471)", () => {
  it("stops the skater at each speed and phase when it is 0.1 m thick", () => {
    // The body ring and the step of a tick leave no gap for a wall of 0.1 m
    // or more. The thinnest solid of the skate feature set is 0.12 m (the
    // back of the trail bench).
    const thinnest = Math.min(...Object.values(FEATURES).flatMap((f) => (f.solids ?? []).flatMap((b) => [b.size[0], b.size[2]])));
    expect(thinnest).toBeGreaterThanOrEqual(0.1);
    const env = { sampleGround: (x) => ({ height: x >= 10 && x <= 10.1 ? 1 : 0, normal: [0, 1, 0], id: "wall" }) };
    for (const speed of [...SPEEDS, 24]) {
      for (let i = 0; i < 100; i += 1) {
        for (const angle of [0, 20, 40]) {
          let s = createSkateState({ position: [7 - (i / 100) * speed * DT, 0, 0], yaw: rad(angle) });
          s.speed = speed;
          for (let t = 0; t < 60; t += 1) s = stepSkate(s, {}, DT, env, skateAt(speed));
          expect(s.position[0], `${speed} m/s, phase ${i}, ${angle} degrees`).toBeLessThan(10);
        }
      }
    }
  });
});
