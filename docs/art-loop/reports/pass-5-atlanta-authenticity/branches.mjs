// Isolate the walking pool and crowd at the two decisions from #488.
// The #483 Vitest recorder separately includes the NPC skaters.
import { writeFileSync } from "node:fs";
const root = process.cwd();
const { level } = await import(root + "/scripts/zones/eastside-zone-6/geometry.mjs");
const { createLevelEnv } = await import(root + "/src/level/ground.js");
const { zone3Ways } = await import(root + "/src/level/geo/zone3/park.js");
const { createCrowd, stepCrowd, CROWD } = await import(root + "/src/sim/npc/crowd.js");
const { createPedSpawner, stepPeds, PED_COUNT, PED_RADIUS, PEDS } = await import(root + "/src/sim/peds.js");
const { createPath, pathPoint } = await import(root + "/src/sim/npc/path.js");
const { joinLines, slicePath } = await import(root + "/src/sim/npc/line-check.js");
const { projectOnLine } = await import(root + "/src/playtest/trail-script.js");
const env = createLevelEnv(level);
const ways = zone3Ways(level);
const passes = [];
for (const tier of ["phone","high"]) {
  const seed = 1;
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
      const seen = new Map();
      let minGap = Infinity;
      let maxStep = 0;
      let overlaps = 0;
      for (let i=0;i<=Math.floor(path.length*60/7);i++) {
        const [x,z] = pathPoint(path,i*7/60);
        const nia = [x,env.sampleGround(x,z).height,z];
        crowd = stepCrowd(crowd,1/60,nia,[],{focus:[x,z]});
        stepPeds(peds,1/60,{focus:[x,z],nia,others:crowd.npcs});
        function sample(id,kind,person,radius) {
          const distance = Math.hypot(x-person.x,z-person.z);
          const gap = distance-radius-CROWD.niaRadius;
          minGap = Math.min(minGap,gap);
          if(gap<0) overlaps++;
          if (Math.hypot(person.x-branch[0][0],person.z-branch[0][1]) > 20) return;
          const point = [person.x,person.z];
          const prev = seen.get(id);
          if (prev && prev.tick === i-1) maxStep = Math.max(maxStep,Math.hypot(prev.end[0]-point[0],prev.end[1]-point[1]));
          seen.set(id,{id,kind,start:prev?.start??point,end:point,tick:i});
        }
        for (const p of peds.peds) if(p.live) sample("ped"+p.id,peds.routes[p.route].kind,p,PEDS.radius);
        for (const n of crowd.npcs) sample("crowd"+n.id,crowd.lines[n.line].kind,n,n.radius);
      }
      const pass = {name,tier,decision,branch:branch[0],exit:exit.at(-1),minGap,overlaps,bumps:crowd.bumps,maxStep,nearby:[...seen.values()]};
      console.log(name,tier,decision,seen.size,minGap,overlaps,crowd.bumps,maxStep);
      passes.push(pass);
    }
  }
}
writeFileSync(process.argv[2],JSON.stringify(passes,(_,v)=>typeof v==="number"?+v.toFixed(4):v,1)+"\n");
