import { describe, expect, it } from "vitest";
import { ACT, POSE } from "../ped-activity.js";
import { cueCheers, stepCheer } from "./reaction.js";

const person = (id, extra = {}) => ({
  id, x: id, z: 0, fx: 0, fz: 1, phase: 0, speed: 1.2, pose: POSE.walk,
  look: 75, spawns: 1, lead: -1, with: -1, live: true, cheer: ACT.cheer.time[0], ...extra,
});
const rider = [0, 0, -4];
const dt = 1 / 60;

describe("nearby bank reactions", () => {
  it("staggers a pair and a trio by relationship, independent of iteration order", () => {
    const run = (ids) => {
      const group = [
        person(0), person(1, {lead:0,leadSpawns:1,k:1}), person(2, {lead:0,leadSpawns:1,k:2}),
        person(3, {with:4,withSpawns:1,talk:8}), person(4, {with:3,withSpawns:1,talk:8}),
      ];
      cueCheers(group, ids, rider);
      return group.map(p=>{
        let tick = 0;
        while(p.pose!==POSE.cheer && tick<60){
          stepCheer(p,rider,dt);
          tick++;
        }
        return tick;
      });
    };
    const ticks = run([0,1,2,3,4]);
    expect(run([4,3,2,1,0])).toEqual(ticks);
    expect(ticks[0]).toBe(1);
    expect(ticks[1]-ticks[0]).toBeGreaterThan(6);
    expect(ticks[2]-ticks[1]).toBeGreaterThan(6);
    expect(ticks[4]-ticks[3]).toBeGreaterThan(6);
    expect(Math.max(...ticks)).toBeLessThan(36);
  });

  it("tracks a pass across the angle seam then eases back to the original heading", () => {
    const p = person(0);
    cueCheers([p],[0],rider);
    let peak = 0;
    for(let i=0;p.cheer>0;i++){
      const {fx,fz} = p;
      stepCheer(p,[(i-60)/6,0,-2],dt);
      expect(Math.hypot(p.fx,p.fz)).toBeCloseTo(1);
      expect(Math.acos(Math.min(1,fx*p.fx+fz*p.fz))).toBeLessThan(0.091);
      if(i===60) expect(p.fz).toBeCloseTo(-1);
      peak = Math.max(peak,p.reaction?.weight ?? 0);
    }
    expect(peak).toBe(1);
    expect(p.fx).toBeCloseTo(0);
    expect(p.fz).toBeCloseTo(1);
    expect(p.reaction).toBeNull();
    expect(p.pose).toBe(POSE.walk);
  });

  it("keeps the seat and holds the original direction through a repeat bank", () => {
    const p = person(0,{pose:POSE.sit});
    cueCheers([p],[0],rider);
    for(let i=0;p.cheer>0;i++){
      if(i===60){
        p.cheer=3;
        cueCheers([p],[0],rider);
      }
      stepCheer(p,[1,0,0],dt);
      expect(p.pose).toBe(POSE.sit);
      expect(Math.abs(p.fx)).toBeLessThan(0.3);
      if(i===60) expect(p.fx).toBeGreaterThan(0.25);
    }
    expect(p.fx).toBeCloseTo(0);
  });

  it("does not follow a recycled leader or restart an active response", () => {
    const group = [person(0),person(1,{lead:0,leadSpawns:2,k:2,look:0})];
    cueCheers(group,[0,1],rider);
    const p = group[1];
    for(let i=0;i<24;i++) stepCheer(p,rider,dt);
    expect(p.reaction.weight).toBe(1);
    const before = {...p.reaction};
    cueCheers(group,[0,1],rider);
    expect(p.reaction).toEqual(before);
  });
});
