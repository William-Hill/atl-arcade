// Node 24, Vite running in the checkout under test. See README.md.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const root = process.cwd();
const { level } = await import(root + "/scripts/zones/eastside-zone-6/geometry.mjs");
const { createLevelEnv } = await import(root + "/src/level/ground.js");
const { bodyFor, skateFor } = await import(root + "/src/sim/skate/body.js");
const { chainStrips, followLineScript, pointAt, projectOnLine } = await import(root + "/src/playtest/trail-script.js");
const [out, quality, mode = "bench", ...stops] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const phone = quality === "phone";
const viewport = phone ? {width:844,height:390} : {width:1280,height:720};
const query = new URLSearchParams({level:"beltline",run:"free",quality,look:"pbr",skater:"nia",npcseed:1,
  time:14,weather:"clear",season:"summer",date:"10-15",governor:0,buildin:0,intro:0,mute:1,teach:0});
const env = createLevelEnv(level);
const trail = chainStrips(level.strips,"trail")[0].reverse();
const origin = projectOnLine(trail,-111.13,-893.97).s;
const browser = await chromium.launch({headless:true,channel:"chromium",args:["--enable-gpu","--ignore-gpu-blocklist","--use-angle=metal"]});
const errors = [], warnings = new Set(), rides = [];
try {
  const page = await browser.newPage({viewport,isMobile:phone,hasTouch:phone});
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{
    if(m.type()==="error") errors.push(m.text().slice(0,200));
    if(m.type()==="warning") warnings.add(m.text().slice(0,160));
  });
  await page.goto("http://localhost:"+(process.env.E2E_PORT || 5379)+"/?"+query,{timeout:120000});
  await page.waitForFunction(()=>window.__atl?.frames>=5,null,{timeout:120000});
  const ready = await page.evaluate(()=>performance.now());
  await page.waitForFunction(()=>__atl.level.props.loaded && __atl.skaterModel.loaded && (__atl.skaters?.settled??true)
    && (__atl.level.landmarks?.loaded??true) && (!__atl.pedModels||__atl.pedModels.loaded),null,{timeout:90000});
  const meta = await page.evaluate(()=>{
    const a=__atl;
    a.capture.hold(60);
    return {gpu:a.gpu,loaded:performance.now(),credit:document.querySelector("#attr-full").textContent,
      props:a.level.props,trees:a.trees,facade:a.level.facadeGlb?.loaded};
  });
  assert.match(meta.credit,/OpenStreetMap contributors/);
  console.log(quality,meta.gpu,meta.loaded);
  for (const s of (stops.length ? stops.map(Number) : [225, 812, 1610])) {
    const [x,z] = pointAt(trail,s+origin);
    const [u,v] = pointAt(trail,s+origin+2);
    const start = {position:[x,env.sampleGround(x,z).height,z],yaw:Math.atan2(z-v,u-x)};
    const {script} = followLineScript(trail,start,env,{frames:480,
      k:skateFor(bodyFor("nia")),finishPushStrokes:true,cruise:10});
    const ride={s,start,frames:[]};
    rides.push(ride);
    await page.evaluate(async ({start,script})=>{
      __atl.runScript([],start);
      await __atl.capture.step(110);
      __atl.runScript(script,start);
    },{start,script});
    if (mode === "bench") {
      ride.timing = await page.evaluate(async()=>{
        const a=__atl;
        await a.capture.step(60);
        const start=a.skater.position.slice();
        let last;
        const samples=[];
        await new Promise(resolve=>{
          function frame(t){
            const {calls,triangles,textures}=a.rendererInfo;
            if(last!==undefined) samples.push([+(t-last).toFixed(2),calls,triangles,textures]);
            else a.capture.step(420);
            last=t;
            if(samples.length===420) resolve();
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
        return {start,end:a.skater.position,cam:a.cameraPosition,samples};
      });
      console.log(s,ride.timing.start,ride.timing.samples.at(-1));
    } else {
      for (let tick=0;tick<480;) {
        const dt = mode === "motion" && tick>=180 && tick<300 ? 2 : 30;
        tick+=dt;
        const data=await page.evaluate(async dt=>{
          const a=__atl;
          await a.capture.step(dt);
          return {pos:a.skater.position,cam:a.cameraPosition,tick:a.skater.tick};
        },dt);
        const id=s+"-"+tick;
        await page.screenshot({path:out+"/"+id+".jpg",quality:93});
        ride.frames.push({id,...data});
      }
    }
  }
  writeFileSync(out+"/"+mode+".json",JSON.stringify({query:String(query),viewport,ready,...meta,
    version:browser.version(),errors,warnings:[...warnings],rides}));
  console.log([...warnings],errors);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
