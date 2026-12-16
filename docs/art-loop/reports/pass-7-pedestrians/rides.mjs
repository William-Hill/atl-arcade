import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { level } from "../../../../scripts/zones/eastside-zone-6/geometry.mjs";
import { createLevelEnv } from "../../../../src/level/ground.js";
import { zone3Ways } from "../../../../src/level/geo/zone3/park.js";
import { chainStrips, followLineScript, pointAt, projectOnLine } from "../../../../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../../../../src/sim/skate/body.js";

const [out, mode = "measure", seed = "1"] = process.argv.slice(2);
const port = Number(process.env.E2E_PORT ?? 5377);
const trail = chainStrips(level.strips, "trail")[0];
const env = createLevelEnv(level);
const ways = zone3Ways(level);
const plans = [];
for (const [name, direction, junction] of [["willoughby", 1, ways.willoughby.points[0]], ["freedom", -1, ways.westConnector.points.at(-1)]]) {
  const s = projectOnLine(trail, ...junction).s - direction * 34;
  const [x,z] = pointAt(trail,s);
  const [u,v] = pointAt(trail,s + direction * 2);
  const start = {position:[x,env.sampleGround(x,z).height,z],yaw:Math.atan2(z-v,u-x)};
  const {script} = followLineScript(trail,start,env,{frames:420, cruise:10, finishPushStrokes:true, k:skateFor(bodyFor("nia"))});
  plans.push({name, start, script});
}

// Reverse-order High repeat without changing the checkout. Serve all
// three affected runtime entry points from the base commit on the B run.
const repeat = mode.startsWith("repeat-");
const base = mode === "repeat-before";
const original = new Map();
if (base) for (const file of ["src/sim/peds.js", "src/render/ped-models.js", "src/render/ped-crowd.js"]) {
  original.set(process.cwd()+"/"+file, execFileSync("git", ["show","3f702c2e5974cb018460caa91f0fe324b6dac067:"+file], {cwd:process.cwd(),encoding:"utf8"}));
}
const served = new Set();
const plugin = { name:"pedestrian-baseline", enforce:"pre", load(id) {
  if (!original.has(id)) return null;
  served.add(id);
  return original.get(id);
}};
const server = await createServer({plugins: [plugin], configFile:"e2e/vite-e2e.config.js", server:{port,strictPort:true}});
await server.listen();
const browser = await chromium.launch({channel:"chromium",headless:true,args:["--enable-gpu","--ignore-gpu-blocklist","--use-angle=metal"]});
const results = [];
const digest = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
mkdirSync(out,{recursive:true});
try {
  for (const quality of (repeat ? ["high"] : ["phone","high"])) {
    const phone = quality === "phone";
    const viewport = phone ? {width:844,height:390} : {width:1280,height:720};
    const query = new URLSearchParams({level:"beltline",run:"free",quality,look:"pbr",skater:"nia",npcseed:seed,
      time:14,weather:"clear",season:"summer",date:"10-15",governor:0,buildin:0,intro:0,mute:1,teach:0});
    const page = await browser.newPage({viewport,isMobile:phone,hasTouch:phone,reducedMotion:mode==="reduce"?"reduce":"no-preference"});
    const errors = [], warnings = [];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{
      if(m.type()==="error") errors.push(m.text().slice(0,240));
      if(m.type()==="warning" && warnings.length<5) warnings.push(m.text().slice(0,180));
    });
    await page.goto("http://localhost:"+port+"/?"+query,{timeout:90000});
    await page.waitForFunction(()=>window.__atl?.frames>=5,null,{timeout:90000});
    const ready = await page.evaluate(()=>performance.now());
    await page.waitForFunction(()=>__atl.level.props.loaded && __atl.skaterModel.loaded && (__atl.skaters?.settled??true)
      && (__atl.level.landmarks?.loaded??true) && __atl.pedModels.loaded,null,{timeout:90000});
    const meta = await page.evaluate(()=>{
      const a=__atl;
      a.capture.hold(60);
      return {gpu:a.gpu,loaded:performance.now(),motion:document.body.classList.contains("reduced-motion"),
        frames:a.pedModels.crowdFrames,verts:a.pedModels.crowdVerts,count:a.peds.count};
    });
    console.log(quality,meta);
    const result={quality,query:String(query),viewport,version:browser.version(),ready,...meta,errors,warnings,rides:[]};
    results.push(result);
    for (const plan of plans) {
      const {name}=plan;
      const run=()=>page.evaluate(({script,start})=>{__atl.runScript(script,start)},plan);
      const step=n=>page.evaluate(n=>__atl.capture.step(n),n);
      await run();
      await step(120);
      await run();
      const ride={name};
      result.rides.push(ride);
      if (mode==="measure" || repeat) {
        const {d,trace,bumps,cheers}=await page.evaluate(async()=>{
          const a=__atl, d=[], trace=[];
          await a.capture.step(60);
          let last;
          await new Promise(resolve=>{
            function frame(t){
              if(last!==undefined){
                d.push(+(t-last).toFixed(2));
                trace.push([a.skater.tick,...a.skater.position,...a.cameraPosition]);
                if(d.length===60) a.peds.cheer(5000);
              } else a.capture.step(360);
              last=t;
              if(d.length===360)resolve();
              else requestAnimationFrame(frame);
            }
            requestAnimationFrame(frame);
          });
          return {d,trace,bumps:a.npcs.bumps,cheers:a.peds.cheers};
        });
        assert(trace.every(([tick],i)=>tick===i+61));
        Object.assign(ride,{intervals:d,trace:digest(trace),end:trace.at(-1),bumps,cheers});
      }
      await run();
      await step(120);
      if (repeat) continue;
      const trace=[], shots=[];
      let prev;
      const people = {};
      for (const tick of [0,1,4,8,12,16,20,24,30,40,60,100,140,180,210]) {
        if(tick===1) await page.evaluate(()=>__atl.peds.cheer(5000));
        if(tick) await step(tick-prev);
        prev=tick;
        const frame=await page.evaluate(()=>{
          const a=__atl;
          return {tick:a.skater.tick,pos:a.skater.position,cam:a.cameraPosition,bumps:a.npcs.bumps,
            people:a.peds.list.map(p=>[p.id,p.x,p.z,p.fx,p.fz,p.pose,p.role])};
        });
        assert.equal(frame.tick,120+tick);
        trace.push([frame.tick,frame.pos,frame.cam]);
        const [x,,z]=frame.pos;
        for(const [id,px,pz,fx,fz,pose,role] of frame.people){
          if(!tick && Math.hypot(px-x,pz-z)<=22)people[id]={role,dx:+(px-x).toFixed(2),dz:+(pz-z).toFixed(2),poses:[]};
          if(people[id])people[id].poses.push([tick,pose,+Math.atan2(fx,fz).toFixed(4)]);
        }
        if([0,1,12,24,40,60,180,210].includes(tick)){
          const file=quality+"-"+name+"-"+tick+".jpg";
          await page.screenshot({path:out+"/"+file,quality:92});
          shots.push(file);
        }
        ride.shotBumps=frame.bumps;
      }
      Object.assign(ride,{shots,shotTrace:digest(trace),people});
      console.log(name,ride.bumps,ride.cheers,ride.shotTrace,Object.keys(people));
    }
    await page.close();
    assert.equal(served.size, original.size);
    writeFileSync(out+(repeat ? "/repeat.json" : "/rides.json"),JSON.stringify(results)+"\n");
    assert.deepEqual(errors,[]);
  }
} finally {
  await browser.close();
  await server.close();
}
