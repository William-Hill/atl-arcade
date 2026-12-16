// Repeat pass 5 at both junctions with a bank 14 m before the decision.
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { level } from "../../../../scripts/zones/eastside-zone-6/geometry.mjs";
import { createLevelEnv } from "../../../../src/level/ground.js";
import { zone3Ways } from "../../../../src/level/geo/zone3/park.js";
import { createCrowd, stepCrowd, CROWD } from "../../../../src/sim/npc/crowd.js";
import { createPedSpawner, stepPeds, PED_COUNT, PED_RADIUS, PEDS } from "../../../../src/sim/peds.js";
import { createPath, pathPoint } from "../../../../src/sim/npc/path.js";
import { joinLines, slicePath } from "../../../../src/sim/npc/line-check.js";
import { projectOnLine } from "../../../../src/playtest/trail-script.js";
import { POSE } from "../../../../src/sim/ped-activity.js";

const env = createLevelEnv(level);
const ways = zone3Ways(level);
const passes = [];
const control = process.argv.includes("--no-bank");
const dt = 1/60;
const bank = Math.round(26/7/dt);
for (const tier of ["phone","high"]) for (const seed of [1,2,3]) {
  const spawn = createPedSpawner(level, { seed, count: PED_COUNT[tier], radius: PED_RADIUS[tier], props: env.props });
  for (const [name, branch] of [["Willoughby",ways.willoughby.points],["Freedom",ways.westConnector.points.toReversed()]]) {
    for (const decision of ["continue","turn"]) {
      let crowd = createCrowd(level, { seed, ground:env.sampleGround });
      const peds = spawn();
      const line = crowd.lines[0].path;
      const s = projectOnLine(line.points,...branch[0]).s;
      const sign = name === "Freedom" ? -1 : 1;
      const approach = slicePath(line,s-sign*40,s);
      const exit = decision === "continue" ? slicePath(line,s,s+sign*40) : slicePath(createPath(branch),0,40);
      const path = createPath(joinLines(approach,exit));
      const seen = new Map(), starts = new Map(), seated = new Set();
      const trace = createHash("sha256");
      let closest, jump, gap = Infinity, maxStep = 0, overlaps = 0, stops = 0, bankStops = 0, maxYaw = 0, seatPops = 0;
      for (let i=0;i<=Math.floor(path.length/7/dt);i++) {
        const [x,z] = pathPoint(path,i*7*dt);
        const nia = [x,env.sampleGround(x,z).height,z];
        crowd = stepCrowd(crowd,dt,nia,[],{focus:[x,z]});
        stepPeds(peds,dt,{focus:[x,z],nia,others:crowd.npcs,banked:!control && i===bank?5000:0});
        function sample(id,p,radius) {
          const d = Math.hypot(x-p.x,z-p.z);
          const clear = d-radius-CROWD.niaRadius;
          if(clear<gap) closest=[id,i,p.cheer>0,p.pose,p.x,p.z,p.speed];
          gap = Math.min(gap,clear);
          if(clear<0) overlaps++;
          if(d>25 && !p.cheer) return;
          const prev = seen.get(id);
          trace.update(JSON.stringify([i,id,p.x,p.z,p.speed]));
          if(prev && prev.tick===i-1){
            const step = Math.hypot(prev.x-p.x,prev.z-p.z);
            if(step>maxStep) jump=[id,i,p.cheer>0,p.pose];
            maxStep = Math.max(maxStep,step);
            if(prev.speed>0.5 && p.speed===0 && d<=15){
              if(p.cheer>0 && i===bank) bankStops++;
              else stops++;
            }
            if(p.cheer>0 || prev.cheering){
              const angle = Math.atan2(prev.fz*p.fx-prev.fx*p.fz,prev.fx*p.fx+prev.fz*p.fz);
              maxYaw = Math.max(maxYaw,Math.abs(angle)*180/Math.PI);
              if(i===bank && prev.pose===POSE.sit) seated.add(id);
              if(seated.has(id) && p.pose!==POSE.sit && i===bank) seatPops++;
            }
          }
          if(p.pose===POSE.cheer && !starts.has(id)) starts.set(id,i-bank);
          seen.set(id,{tick:i,x:p.x,z:p.z,speed:p.speed,fx:p.fx,fz:p.fz,pose:p.pose,cheering:p.cheer>0});
        }
        for (const p of peds.peds) if(p.live) sample("p"+p.id,p,PEDS.radius);
        for (const n of crowd.npcs) sample("n"+n.id,n,n.radius);
      }
      passes.push({name,tier,seed,decision,gap,closest,jump,overlaps,bumps:crowd.bumps,maxStep,stops,bankStops,maxYaw,
        seats:seated.size,seatPops,cheers:peds.cheers,starts:[...starts.values()],trace:trace.digest("hex")});
    }
  }
}
console.table(passes.map(({trace,closest,jump,starts,...p})=>({...p,gap:+p.gap.toFixed(3),maxStep:+p.maxStep.toFixed(3),maxYaw:Math.round(p.maxYaw),starts:starts.join(",")})));
writeFileSync(process.argv[2],JSON.stringify(passes,(_,v)=>typeof v==="number"?+v.toFixed(4):v,1)+"\n");
