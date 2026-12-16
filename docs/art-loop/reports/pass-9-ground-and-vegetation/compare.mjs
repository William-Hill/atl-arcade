// Run after capture.mjs has produced before-{phone,high} and after-{phone,high}.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const [root, out] = process.argv.slice(2);
const read = path => JSON.parse(readFileSync(path));
const mean = a => a.reduce((x,y)=>x+y,0)/a.length;
const round = v => +v.toFixed(3);
function stats(rows) {
  const dt = rows.map(r=>r[0]).sort((a,b)=>a-b);
  const quantile = q => dt[Math.ceil(dt.length*q)-1];
  return {frames:dt.length,fps:round(1000/mean(dt)),p95:quantile(.95),p99:quantile(.99),max:dt.at(-1),
    over25:dt.filter(t=>t>25).length,calls:round(mean(rows.map(r=>r[1]))),
    triangles:Math.round(mean(rows.map(r=>r[2]))),textures:round(mean(rows.map(r=>r[3])))};
}
const results = {};
// Report high-contrast, one-frame reversals among green pixels as a
// motion-review cue. Moving edges and other green objects also count.
function reversals(manifest, width, height) {
  const ff = spawnSync("ffmpeg",["-nostdin","-v","error","-threads","2","-r","30","-f","concat","-safe","1","-i",manifest,
    "-vf","scale=640:-2","-f","rawvideo","-pix_fmt","rgb24","pipe:1"],{maxBuffer:160e6});
  assert.equal(ff.status,0);
  const rgb=ff.stdout, stride=rgb.length/180;
  assert.equal(stride,640*2*Math.round(height*320/width)*3);
  let hits=0, count=0, peak=0;
  for(let i=1;i<179;i++) {
    if (i%60===59 || i%60===0) continue;
    let n=0, changed=0;
    for(let k=i*stride;k<(i+1)*stride;k+=3) {
      const g=rgb[k+1];
      if(g<rgb[k]+15 || g<rgb[k+2]+15) continue;
      const a=g-rgb[k+1-stride], b=g-rgb[k+1+stride];
      if ((a>35 && b>35) || (a< -35 && b< -35)) changed++;
      n++;
    }
    peak=Math.max(peak,changed/n);
    count+=n;
    hits+=changed;
  }
  return {percent:round(hits*100/count),peakPercent:round(peak*100)};
}

for (const tier of ["phone","high"]) {
  let baseline, reference, settings;
  const inputs = [];
  for (const version of ["before","after"]) {
    const name = version+"-"+tier;
    const dir = join(root,name);
    const data = read(join(dir,"bench.json"));
    const motion = read(join(dir,"motion.json"));
    assert.deepEqual(data.errors,[]);
    assert.deepEqual(motion.errors,[]);
    const config = ({query,viewport,gpu,version}) => ({query,viewport,gpu,version});
    settings ??= config(data);
    assert.deepEqual(config(data),settings);
    assert.deepEqual(config(motion),settings);
    const frames = motion.rides.flatMap(r=>r.frames);
    const trace = data.rides.map(({s,timing:{start,end,cam}})=>({s,start,end,cam}));
    if (baseline) {
      assert.deepEqual(trace,baseline);
      assert.deepEqual(frames,reference);
    } else {
      baseline=trace;
      reference=frames;
    }
    const statsByStop = data.rides.map(r=>({s:r.s,...stats(r.timing.samples)}));
    const overall = stats(data.rides.flatMap(r=>r.timing.samples));
    console.log(name,data.ready,data.loaded,overall);
    results[name]={...data,overall,statsByStop,motionFrames:frames.length,motionWarnings:motion.warnings,
      matchedCameras: version==="after" ? frames : undefined};
    for(const key of ["225-180","812-90","1610-240"]) copyFileSync(join(dir,key+".jpg"), join(out,name+"-"+key+".jpg"));
    // Stream 30 Hz stills directly, with no interpolation or duplicate frames.
    const sequence = frames.filter(f=>f.tick>=180 && f.tick<300);
    assert.equal(sequence.length,180);
    const manifest = join(dir,"sequence.txt");
    writeFileSync(manifest,sequence.map(f=>{
      assert.match(f.id,/^\d+-\d+$/);
      return "file '"+f.id+".jpg'\n";
    }).join(""));
    results[name].reversals = reversals(manifest,data.viewport.width,data.viewport.height);
    console.log(results[name].reversals);
    inputs.push("-r","30","-f","concat","-safe","1","-i",manifest);
  }
  const layout = tier === "phone" ? "vstack" : "hstack,scale=1920:540";
  const result = spawnSync("ffmpeg",["-nostdin","-v","error","-y",...inputs,"-filter_complex",layout,
    "-c:v","libx264","-preset","medium","-crf","24","-threads","3","-pix_fmt","yuv420p","-movflags","+faststart",join(out,tier+".mp4")],{stdio:"inherit"});
  assert.equal(result.status,0);
}
writeFileSync(join(out,"rides.json"),JSON.stringify(results)+"\n");
