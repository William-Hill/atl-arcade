import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
const {chromium}=createRequire(process.cwd()+'/package.json')('@playwright/test');
const [out,quality,skater,shots]=process.argv.slice(2);
const phone=quality==='phone';
const viewport=phone?{width:844,height:390}:{width:1280,height:720};
const query=new URLSearchParams({quality,skater,level:'beltline-eastside',capture:1,npcseed:1,run:'free',music:0,time:14,weather:'clear',traffic:0,peds:0,skaters:0});
const browser=await chromium.launch({args:['--enable-gpu','--ignore-gpu-blocklist']});
const errors=[];
const file=out+'/'+skater+'-'+quality;
mkdirSync(out,{recursive:true});
try {
 const page=await browser.newPage({viewport,isMobile:phone,hasTouch:phone});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
 await page.goto('http://127.0.0.1:5226/?'+query);
 await page.waitForFunction(()=>window.__atl?.frames>=5&&__atl.skaterModel.loaded&&__atl.level.props.loaded&&(__atl.level.landmarks?.loaded??true),null,{timeout:90000});
 const load=await page.evaluate(()=>({ready:performance.now(),gpu:__atl.gpu,small:__atl.skaterModel.small}));
 console.log(load);
 const setup=()=> {
  const a=window.__atl;
  a.capture.hold(60);
  const script=Array.from({length:390},(_,i)=>{
   const t=i+1;
   return {frames:1,input:{push:t<=74,grind:t>=60&&t<=109,steer:t>=110&&t<=153?-1:0,jump:[106,188,268].includes(t),style2:t>=171&&t<188,style1:t>=279&&t<=310,flick:t===171?{style2:'l'}:t===279?{style1:'u'}:null}};
  });
  a.runScript(script,{position:[244.334995068193,25.009935844132333,6.405732938705925],yaw:0.32681059976184845});
 };
 await page.evaluate(setup);
 await page.evaluate(()=>__atl.capture.step(390));
 await page.evaluate(setup);
 const ride=await page.evaluate(async()=>{
  const a=__atl, dt=[],trace=[],clips=[];
  let last;
  await new Promise(resolve=>{
   function sample(t){
    if(last!==undefined){
     dt.push(+(t-last).toFixed(2));
     const s=a.skater,m=a.skaterModel;
     trace.push([s.tick,...s.position,s.yaw,a.combo.score,m.clip,+a.skaterRotation.y.toFixed(4),m.weights.land??0]);
     if(m.clip!==clips.at(-1)?.[1])clips.push([s.tick,m.clip]);
    }else a.capture.step(390);
    last=t;
    if(dt.length===390)resolve();else requestAnimationFrame(sample);
   }
   requestAnimationFrame(sample);
  });
  const sorted=dt.slice().sort((x,y)=>x-y);
  const stats=[1000*dt.length/dt.reduce((a,b)=>a+b),...[.95,.99,1].map(p=>sorted[Math.ceil(dt.length*p)-1]),dt.filter(t=>t>25).length];
  return {dt,stats,trace,clips};
 });
 console.log(ride.stats,ride.clips,errors);
 writeFileSync(file+'.json',JSON.stringify({query:String(query),viewport,...load,...ride,errors}));
 if(shots){
  await page.evaluate(setup);
  let start=0;
  for(const t of shots.split(',').map(Number)){
   await page.evaluate(n=>__atl.capture.step(n),t-start);
   await page.screenshot({path:file+'-'+t+'.jpg',quality:90});
   start=t;
  }
 }
 if(errors.length||phone!==load.small)throw Error('Check playback');
} finally {await browser.close()}
