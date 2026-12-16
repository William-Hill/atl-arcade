// Serve the selected revision with Vite. Run from the checkout root with Node 24.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { level } from "../../../../scripts/zones/eastside-zone-6/geometry.mjs";
import { createLevelEnv } from "../../../../src/level/ground.js";
import { bodyFor, skateFor } from "../../../../src/sim/skate/body.js";
import { chainStrips, followLineScript, pointAt, projectOnLine } from "../../../../src/playtest/trail-script.js";

const [out, mode, ...cases] = process.argv.slice(2);
const fixed = mode === "fixed";
const bench = mode === "bench";
const env = createLevelEnv(level);
const trail = chainStrips(level.strips, "trail")[0].reverse();
const station = projectOnLine(trail, -152, 799).s;
const street = ["w30872856", "w44331706"].flatMap(id => level.strips.find(s => s.id === id).points);
const routes = { east: street, west: street.toReversed(), south: trail };
const cameras = {
  irwin: [-155, 787, -171, 36.4, 776],
  market: [-185, 790, -187, 36.5, 778],
  lake: [-146, 797, -131, 35.1, 791],
  trail: [-146, 769, -140, 35.8, 785],
  crossing: [-156, 799, -136, 36, 787],
  // Lake GLB radius 24.94 m. At z=799, the x offsets cross d=30 and 35.
  ...Object.fromEntries([29,31,34,36].map(d => ["lod"+d, [-124.778-Math.sqrt((24.941+d)**2-(799-778.264)**2),799,-125,36,790]])),
  ...Object.fromEntries([119,121].map(d => ["tile"+d, [-125-Math.sqrt(d*d-24*24),799,-125,36,790]])),
};
function plan(name, line) {
  const s = name === "south" ? station-52 : projectOnLine(line,name==="east"?-216:-85,800).s;
  const [x,z] = pointAt(line,s);
  const [u,v] = pointAt(line,s+1);
  const start = {position:[x,env.sampleGround(x,z).height,z], yaw:Math.atan2(z-v,u-x)};
  const {script,state} = followLineScript(line,start,env,{frames:480,meters:Infinity,
    k:skateFor(bodyFor("nia")),finishPushStrokes:true,cruise:10});
  return {start,script,expected:state.position};
}
const browser = await chromium.launch({headless:true,channel:"chromium",
  args:["--enable-gpu","--ignore-gpu-blocklist","--use-angle=metal"]});
try {
  for (const item of cases) {
    const [quality,look] = item.split("-");
    const phone = quality === "phone";
    const viewport = phone ? {width:844,height:390} : {width:1280,height:720};
    const page = await browser.newPage({viewport,isMobile:phone,hasTouch:phone,deviceScaleFactor:1});
    const query = new URLSearchParams({level:"beltline",run:"free",quality,look,skater:"nia",npcseed:1,
      time:14,weather:"clear",season:"summer",date:"10-15",governor:0,buildin:0,intro:0,mute:1,teach:0,
      ...(fixed ? {view:"fixed",capture:1,wind:0} : {})});
    const dir = out+"/"+item;
    mkdirSync(dir,{recursive:true});
    const data = {query:String(query),viewport,version:browser.version(),errors:[],warnings:[],shots:{},rides:{}};
    const save = async key => {
      data.shots[key] = await page.evaluate(()=>({cam:__atl.cameraPosition,pos:__atl.skater.position,
        tick:__atl.skater.tick,kit:__atl.level.facadeGlb,depth:__atl.level.facadeDepth,info:__atl.rendererInfo}));
      await page.screenshot({path:dir+"/"+key+".jpg",quality:91});
    };
    page.on("pageerror",e=>data.errors.push(e.message));
    page.on("console",m=>{
      if(m.type()==="error") data.errors.push(m.text());
      if(m.type()==="warning" && /facade/i.test(m.text())) data.warnings.push(m.text());
    });
    await page.goto("http://localhost:"+(process.env.E2E_PORT||5378)+"/?"+query,{timeout:120000});
    await page.waitForFunction(()=>window.__atl?.frames>=5,null,{timeout:120000});
    data.ready = await page.evaluate(()=>performance.now());
    await page.waitForFunction(()=>__atl.level.props.loaded && __atl.skaterModel.loaded &&
      (__atl.skaters?.settled??true) && (__atl.level.landmarks?.loaded??true) &&
      (!__atl.pedModels||__atl.pedModels.loaded),null,{timeout:90000});
    Object.assign(data,await page.evaluate(()=>{
      __atl.capture.hold(60);
      return {loaded:performance.now(),gpu:__atl.gpu,render:__atl.render,kit:__atl.level.facadeGlb,
        credit:document.querySelector("#attr-full").textContent};
    }));
    console.log(item,mode,data.gpu,data.loaded,data.kit);
    assert.match(data.credit,/OpenStreetMap contributors/);
    assert.equal(data.kit.loaded,!phone && look==="pbr");
    if (fixed) {
      for(const [key,[x,z,...aim]] of Object.entries(cameras)) {
        const pose = [x,env.sampleGround(x,z).height+1.62,z,...aim];
        await page.evaluate(async ({pose,key})=>{
          if(!__atl.setFixedCamera(...pose)) throw Error("fixed camera unavailable");
          await __atl.capture.step(key==="irwin"?130:12);
        },{pose,key});
        await save(key);
      }
    } else {
      for (const [name,line] of Object.entries(routes)) {
        const {start,script,expected} = plan(name,line);
        const ride = data.rides[name] = {start,expected};
        await page.evaluate(async ({start,script})=>{
          __atl.runScript([],start);
          await __atl.capture.step(110);
          __atl.runScript(script,start);
        },{start,script});
        if (bench) {
          ride.timing = await page.evaluate(async()=>{
            const a=__atl;
            await a.capture.step(60);
            const start=a.skater.position.slice(), cam=a.cameraPosition, kit=a.level.facadeGlb;
            const intervals=[];
            await new Promise(resolve=>{
              let last;
              function frame(t) {
                if(last===undefined) a.capture.step(420);
                else intervals.push(+(t-last).toFixed(2));
                last=t;
                if(intervals.length===420) resolve();
                else requestAnimationFrame(frame);
              }
              requestAnimationFrame(frame);
            });
            return {start,cam,kit,intervals};
          });
        } else {
          for(let tick=60;tick<=480;tick+=60) {
            await page.evaluate(()=>__atl.capture.step(60));
            await save(name+tick);
          }
        }
        ride.end = await page.evaluate(()=>({pos:__atl.skater.position,cam:__atl.cameraPosition,
          tick:__atl.skater.tick,kit:__atl.level.facadeGlb,depth:__atl.level.facadeDepth}));
        console.log(name,ride.end.tick,ride.end.pos);
        assert.equal(ride.end.tick,480);
        assert.equal(ride.end.kit.loaded,data.kit.loaded);
      }
    }
    writeFileSync(dir+"/"+mode+".json",JSON.stringify(data));
    assert.deepEqual(data.errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
