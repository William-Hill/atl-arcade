import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = process.env.PASS6_DIR ?? '/private/tmp/atl638';
const report = root + '/report';
mkdirSync(report, {recursive:true});
const measurements = {}, inventory = {}, rides = {};
for(const rev of process.argv.slice(2)){
  for(const key of ['nia-high','nia-phone','marcus-high','marcus-phone']){
    const path = root+'/'+rev+'/'+key;
    const {cases,inventory:clips}=JSON.parse(readFileSync(path+'-audit.json'));
    if(key.startsWith('marcus')) Object.assign(cases, JSON.parse(readFileSync(path+'-manual.json')).cases);
    inventory[rev+'-'+key]=clips;
    const stats={};
    for(const [name,rows] of Object.entries(cases)){
      const hit=rows.find(row=>row.clip.startsWith('land'));
      const transition=rows.filter(r=>name==='toe'||name==='sit'?r.t>=17&&r.t<36:
        hit?r.t>=hit.t-12&&r.t<=hit.t+6:r.t>=36&&r.t<144);
      const peak=field=>Math.max(...transition.map(r=>r[field]));
      const min=field=>Math.min(...transition.map(r=>r[field]).filter(x=>x!==null));
      stats[name]={clips:[...new Set(rows.map(r=>r.clip))],beatTicks:rows.filter(r=>r.scoreBeat).map(r=>r.t),
        window:[transition[0].t,transition.at(-1).t],degrees:peak('deg'),headDegrees:name==='manual'?peak('headDegrees'):undefined,foot:peak('foot'),hand:peak('hand'),head:peak('head'),
        minGap:min('gap'),maxGap:peak('gap'),drift:peak('drift'),balance:peak('balance'),wrists:min('wrists'),cloth:min('cloth'),
        intersections:transition.filter(r=>r.cloth!==null&&r.cloth<0).length,minSpan:min('span'),maxSpan:peak('span'),
        minSeparation:min('separation'),endSpan:rows.at(-1).span,impact:hit?.t,impactGap:hit?.gap,
        prep:hit?rows[hit.t-1].land:undefined};
    }
    console.log(rev,key,clips.length);
    for(const [k,v] of Object.entries(stats))console.log(k,v.clips.join(','),v.degrees,v.foot,v.hand,v.impactGap,v.prep,v.cloth,v.beatTicks.join('/'));
    measurements[rev+'-'+key]=stats;
    try{
      const {trace,...data}=JSON.parse(readFileSync(path+'.json'));
      const hash=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
      rides[rev+'-'+key]={...data,trajectory:hash(trace.map(row=>row.slice(0,5))),scores:hash(trace.map(row=>row[5])),final:trace.at(-1),
        transition:trace.filter(r=>r[0]>=185&&r[0]<=210||r[0]>=280&&r[0]<=304)};
    }catch(e){ if(e.code!=='ENOENT')throw e; }
  }
}
for(const [key,value] of Object.entries({inventory,measurements,rides}))writeFileSync(report+'/'+key+'.json',JSON.stringify(value)+'\n');
