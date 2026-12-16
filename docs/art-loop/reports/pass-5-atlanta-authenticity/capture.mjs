// Run with Node 24 from the worktree root and Vite on port 5225.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const root = process.cwd();
const { chromium } = createRequire(root + "/package.json")("@playwright/test");
const { level } = await import(root + "/scripts/zones/eastside-zone-6/geometry.mjs");
const { createLevelEnv } = await import(root + "/src/level/ground.js");
const { bodyFor, skateFor } = await import(root + "/src/sim/skate/body.js");
const { chainStrips, followLineScript, pointAt, projectOnLine } = await import(root + "/src/playtest/trail-script.js");
const [out, quality, mode, ...stations] = process.argv.slice(2);
const phone = quality === "phone";
const film = mode === "film";
const bench = mode === "bench";
const viewport = phone ? {width:844,height:390} : {width:1280,height:720};
const query = new URLSearchParams({level:"beltline",run:"free",quality,look:"pbr",skater:"nia",npcseed:1,
  time:14,weather:"clear",season:"summer",date:"10-15",governor:0,buildin:0,intro:0,mute:1,teach:0});
const env = createLevelEnv(level);
const trail = chainStrips(level.strips,"trail")[0].reverse();
const origin = projectOnLine(trail,-111.13,-893.97).s;
function plan(s) {
  const [x,z] = pointAt(trail,s+origin);
  const [u,v] = pointAt(trail,s+origin+2);
  const start = {position:[x,env.sampleGround(x,z).height,z],yaw:Math.atan2(z-v,u-x)};
  const {script,state} = followLineScript(trail,start,env,{frames:film?18000:480,meters:film?2075-s:Infinity,
    k:skateFor(bodyFor("nia")),finishPushStrokes:true, cruise:10});
  return {start,script,expected:state.position,ticks:script.reduce((n,e)=>n+e.frames,0)};
}
mkdirSync(out,{recursive:true});
const browser = await chromium.launch({headless:true,channel:"chromium",args:["--enable-gpu","--ignore-gpu-blocklist","--use-angle=metal"]});
const errors = [], files = [], rides = [];
try {
  const page = await browser.newPage({viewport,isMobile:phone,hasTouch:phone});
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error") errors.push(m.text().slice(0,200))});
  page.on("response",r=>{
    const url = new URL(r.url());
    if (r.status()>=400) errors.push(url.pathname);
    if(url.pathname.endsWith(".glb") && !url.search.includes("import")) files.push([url.pathname,Number(r.headers()["content-length"])]);
  });
  await page.goto("http://localhost:5225/?"+query,{timeout:120000});
  await page.waitForFunction(()=>window.__atl?.frames>=5,null,{timeout:120000});
  const ready = await page.evaluate(()=>performance.now());
  await page.waitForFunction(()=>__atl.level.props.loaded && __atl.skaterModel.loaded && (__atl.skaters?.settled??true)
    && (__atl.level.landmarks?.loaded??true) && (!__atl.pedModels||__atl.pedModels.loaded),null,{timeout:90000});
  if (film) await page.evaluate(async()=>{
    const { approachAttempts } = await import("/src/render/approach-loader.js");
    window.loadAttempts = approachAttempts;
  });
  const meta = await page.evaluate(()=>{
    const a=__atl;
    a.capture.hold(60);
    if (!document.querySelector("#attribution").getBoundingClientRect().width) throw Error("Credit hidden");
    return {gpu:a.gpu,loaded:performance.now(),credit:document.querySelector("#attr-full").textContent,props:a.level.props.instances};
  });
  assert.match(meta.credit,/OpenStreetMap contributors/);
  console.log(quality,meta.gpu,meta.loaded);
  for (const s of (film?[-60]:stations.map(Number))) {
    const {start,script,ticks,expected}=plan(s);
    const ride={s,start,expected,ticks,frames:[]};
    rides.push(ride);
    await page.evaluate(async start=>{
      __atl.runScript([],start);
      await __atl.capture.step(110);
    },start);
    await page.evaluate(({start,script,fps})=>{
      __atl.capture.hold(fps);
      __atl.runScript(script,start);
    },{start,script,fps:film?12:60});
    if (bench) {
      ride.timing = await page.evaluate(async()=>{
        const a=__atl;
        await a.capture.step(60);
        const start=a.skater.position.slice();
        let last;
        const d=[];
        await new Promise(resolve=>{
          function frame(t){
            if(last!==undefined)d.push(+(t-last).toFixed(2));
            else a.capture.step(420);
            last=t;
            if(d.length===420)resolve();
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
        return {start,end:a.skater.position,d};
      });
    } else {
      const step = film?3:30;
      let lastLoads;
      ride.transitions=[];
      for(let n=step;n<=Math.ceil(ticks/(film?5:1));n+=step){
        const data=await page.evaluate(async step=>{
          const a=__atl;
          await a.capture.step(step);
          return {pos:a.skater.position,cam:a.cameraPosition,tick:a.skater.tick,
            loads:window.loadAttempts?.(),bumps:a.npcs?.bumps};
        },step);
        if(data.loads) {
          const loadState=JSON.stringify(data.loads);
          if(loadState!==lastLoads)ride.transitions.push({tick:data.tick,loads:data.loads});
          lastLoads=loadState;
          delete data.loads;
        }
        const [x,,z]=data.pos;
        const at=+(projectOnLine(trail,x,z).s-origin).toFixed(2);
        const id=film?String(n/step).padStart(4,"0"):s+"-"+n;
        await page.screenshot({path:out+"/"+id+".jpg",quality:film?78:90});
        ride.frames.push({id,at,...data});
        if(!film || n%180===0) console.log(id,at,data.tick);
      }
    }
    ride.end=await page.evaluate(()=>__atl.skater.position);
    console.log(s,ticks,expected,ride.end,errors);
  }
  const zones=await page.evaluate(()=>[2,3,4,5,6,7].map(i=>__atl.level["zone"+i]));
  writeFileSync(out+"/ride.json",JSON.stringify({query:String(query),viewport,ready,...meta,version:browser.version(),errors,files,zones,rides}));
  assert.deepEqual(errors,[]);
  await page.close();
} finally { await browser.close(); }
