// Local, silent 100 BPM game captures. Run Vite on 127.0.0.1:5912 first.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const surfSource = process.argv.includes("--surf-source");
const [out,filter] = process.argv.slice(2).filter(arg => arg !== "--surf-source");
const base = "http://127.0.0.1:5912/";
const args = process.platform === "darwin"
  ? ["--use-angle=metal","--enable-gpu","--ignore-gpu-blocklist"] : ["--enable-unsafe-swiftshader"];
const browser = await chromium.launch({ channel:"chromium", args });

async function capture(skater,quality,issue,trial,dir) {
  const phone = quality==="phone";
  const one = issue===621;
  const params = new URLSearchParams({
    quality,skater,level:"beltline-eastside",look:"pbr",run:"free",capture:1,
    time:14,weather:"clear",buildin:0,seed:787,peds:0,cars:0,skaters:0,traffic:0,
    facts:"offline",music:0,hitstop:0,
  });
  if (surfSource && issue===626 && !trial) params.set("dancetrial","surf-source");
  if (trial) params.set("dancetrial","1");
  const viewport = phone ? {width:844,height:390} : {width:960,height:540};
  const url = base+"?"+params;
  // Start each side with a fresh mixer, including bones absent from the target clip.
  const page = await browser.newPage({ viewport,isMobile:phone,hasTouch:phone });
  const errors = [];
  mkdirSync(dir,{recursive:true});
  try {
    page.on("pageerror",e=>errors.push(e.message));
    if (one) await page.addInitScript(()=>localStorage.setItem("atl.controls.v1",JSON.stringify({oneButton:true})));
    await page.goto(url,{waitUntil:"domcontentloaded",timeout:120000});
    await page.waitForFunction(()=>window.__atl?.ready && __atl.skaterModel.loaded && __atl.frames>=5
      && __atl.level.props.loaded && (__atl.level.landmarks?.loaded ?? true),null,{timeout:150000});
    await page.exposeFunction("storeFrame",(i,jpeg,still)=>{
      writeFileSync(dir+"/"+i+".jpg",Buffer.from(jpeg,"base64"));
      if (still) writeFileSync(dir+"/chase.png",Buffer.from(still,"base64"));
    });
    await record({page,errors,dir,issue,skater,trial,phone,url,viewport});
  } finally { await page.close(); }
}

async function record({page,errors,dir,issue,skater,trial,phone,url,viewport}) {
  const take = await page.evaluate(async ({issue,skater,trial,source})=>{
    const a = window.__atl;
    a.capture.hold(30);
    const {replayStudio} = await import("/scripts/stride/video.js");
    const {tap} = await import("/scripts/stride/dance-study.js");
    const studio = window.danceStudio ??= replayStudio(540);
    const [name,button,flick] = {
      621:["jamgroove","style1",null],623:["jamstep","style1","d"],
      626:["swagsurf","style1",skater==="nia"?"u":"n"],
      627:["crisscross","style2","n"],631:["atlrydin","style2","u"],
    }[issue];
    const duration = issue===631 ? 288 : 72;
    const repeats = issue===626 ? 3 : 2;
    const end = duration*repeats;
    const steps = Array.from({length:84+end+48},(_,i)=>{
      const t = i-84;
      const input = { push:t<0 || (issue===631 && t>=108 && t<540) };
      if (issue===621) {
        // Repeat the selector's eleventh release for a controlled seam. Two
        // ordinary consecutive presses would advance to the next slot.
        if (t===0 || t===72) Object.assign(input,tap(skater,11));
      } else {
        input[button] = t>=0 && t<end-36;
        if (t===0) input.flick = { [button]:flick };
      }
      return { frames:1,input };
    });
    const start = {position:[338,24.26,-1.3],yaw:Math.PI/2};
    const stage = document.getElementById("stage");
    const row = document.createElement("canvas");
    row.width = 1280;
    row.height = 456;
    const ctx = row.getContext("2d");
    const trace = [];
    a.runScript(steps,start);
    await a.capture.step(30);
    for (let i=0;i<(end+72)/2;i++) {
      await a.capture.step(1);
      const s = a.skater, m = a.skaterModel;
      trace.push({tick:s.tick,position:s.position.slice(),clip:m.clip,speed:s.speed,points:s.justStyled?.points,
        score:a.combo.score, camera:a.cameraPosition, weight:m.weights["dance_"+name]??0});
      // Read immediately after draw on the held frame, before WebGL clears.
      ctx.fillStyle = "#111827";
      ctx.fillRect(0,0,row.width,row.height);
      const w = 820, h = Math.min(410,w*stage.height/stage.width), width = h*stage.width/stage.height;
      ctx.drawImage(stage,(w-width)/2,46+(410-h)/2,width,h);
      const still = i===29 ? stage.toDataURL("image/png").split(",")[1] : null;
      const group = a.scene.getObjectByName("skater-facing").parent;
      const parent = group.parent;
      const origin = group.position.clone().fromArray(s.position);
      const offset = origin.clone().set(3.48,1.48,2.784).applyAxisAngle(studio.scene.up,s.yaw);
      origin.y += 0.94;
      studio.scene.add(group);
      try {
        studio.capture(origin,offset);
        ctx.drawImage(studio.renderer.domElement,824,46,410,410);
      } finally { parent.add(group); }
      ctx.fillStyle = "#f9fafb";
      ctx.font = "bold 21px system-ui";
      ctx.fillText((trial?"AFTER":source?"SOURCE":"BEFORE")+"    "+skater+"    "+name+"    "+(m.small?"compact":"desktop"),25,30);
      ctx.font = "18px monospace";
      const tick = s.tick - 85;
      const phase = tick<0 ? "Push" : tick>=end ? "Exit" : "Beat "+(tick/36).toFixed(2);
      ctx.fillText(phase+"     100 BPM     tick "+s.tick,820,30);
      await window.storeFrame(i,row.toDataURL("image/jpeg",0.93).split(",")[1],still);
    }

    return { target:"dance_"+name,trace,small:a.skaterModel.small,gpu:a.gpu,start,steps };
  },{issue,skater,trial,source:surfSource && issue===626});

  writeFileSync(dir+"/trace.json",JSON.stringify({url,viewport,errors,...take})+"\n");
  const clips = take.trace.flatMap((r,i)=>r.clip!==take.trace[i-1]?.clip ? [[r.tick,r.clip]] : []);
  console.log(dir,take.gpu,clips,errors);
  assert.equal(take.small,phone);
  assert.deepEqual(errors,[]);
  assert.equal(take.trace.filter(r=>r.clip===take.target).length,issue===631?288:issue===626?108:72);
  assert.equal(take.trace.at(-1).clip,"coast");

}

try {
  mkdirSync(out,{recursive:true});
  for (const skater of ["marcus","nia"]) for (const quality of ["high","phone"]) {
    const cases = skater==="marcus" ? [623,627,631,626,621] : [627,631,626];
    for (const trial of [false,true]) for (const issue of cases) {
      const key = [issue,skater,quality].join("-");
      if (filter && !key.includes(filter)) continue;
      const dir = out+"/"+key;
      if (!trial) mkdirSync(dir); // Reject mixed footage from a previous run.
      const sub = dir+"/"+(trial?"after":"before");
      await capture(skater,quality,issue,trial,sub);
      if (!trial) continue;
      const rows = ["before","after"].map(sub=>JSON.parse(readFileSync(dir+"/"+sub+"/trace.json")));
      assert.deepEqual(rows[0].steps,rows[1].steps);
      assert.deepEqual(rows[0].trace,rows[1].trace);
      const inputs = ["before","after"].flatMap(sub=>["-threads","1","-framerate","30","-i",dir+"/"+sub+"/%d.jpg"]);
      const ff = spawnSync("ffmpeg",["-v","error","-y",...inputs,"-filter_complex_threads","1","-filter_complex",
        "[0:v][1:v]vstack,format=yuv420p,split[normal][slow];[slow]setpts=2*PTS[half];[normal][half]concat=n=2:v=1:a=0,fps=30",
        "-threads","2","-c:v","libx264","-crf","18","-preset","veryfast","-movflags","+faststart",dir+".mp4"],{encoding:"utf8"});
      if (ff.error) throw ff.error;
      if (ff.status !== 0) {
        throw Error(`FFmpeg failed for ${key} (exit ${ff.status}, signal ${ff.signal}): ${ff.stderr}`);
      }
    }
  }
} finally { await browser.close(); }
