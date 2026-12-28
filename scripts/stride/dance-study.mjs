import { chromium } from "@playwright/test";
import { mkdirSync,writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const [out,mode] = process.argv.slice(2);
mkdirSync(out,{recursive:true});
const browser = await chromium.launch({ channel:"chromium" });
try {
  for (const skater of ["marcus","nia"]) for (const small of [false,true]) {
    if (mode==="tune" && small) continue;
    for (const issue of skater==="marcus" ? [621,623,627,631,626] : [627,631,626]) {

      const page = await browser.newPage();
      await page.route("**/blank.html",r=>r.fulfill({ contentType:"text/html",body:"<!doctype html>" }));
      await page.goto("http://127.0.0.1:5912/blank.html");
      const pair = [];
      for (const trial of issue===626 && mode!=="tune" ? [false,true,"source"] : [false,true]) {
        const {gate,...row} = JSON.parse(await page.evaluate(async args => {
          const {study} = await import("/scripts/stride/dance-study.js");
          return JSON.stringify(await study(...args));
        },[skater,small,issue,trial,mode==="tune"?[100]:[100,90,115,130]]));
        const result = spawnSync("python3",["-B","scripts/stride/dance-gate.py"],{ input:JSON.stringify(gate),encoding:"utf8" });
        if (result.status) throw Error(result.stderr);
        row.joints = JSON.parse(result.stdout);
        const r = row.runs[0];
        console.log(issue,skater,small,trial,row.duration.toFixed(2),row.runs.map(x=>x.loaded[0]).join(""),
          r.hipSpan.toFixed(3),r.steady.minTruck.toFixed(3),r.steady.tireMargin.toFixed(3),r.steady.maxSupport.toFixed(4),
          row.joints[0].steady.fail.map(x=>x.name),row.joints[0].steady.anatomy.warn);
        pair.push(row);
      }
      const file = out+"/"+issue+"-"+skater+"-"+(small?"phone":"high")+".json";
      writeFileSync(file,JSON.stringify(pair,(_,v)=>typeof v==="number"? +v.toFixed(5):v,2)+"\n");
      for (const [i,r] of pair[1].runs.entries()) {
        const joints = pair[1].joints[i].complete;
        if (joints.status==="FAIL" || joints.anatomy.status==="FAIL") {
          console.error(file,r.bpm,r.approach,joints.fail,joints.anatomy.fail);
          process.exitCode = 1;
        }
        if (issue===623) {
          const loaded = pair[1].runs.filter(x => x.bpm===r.bpm).map(x => x.loaded);
          assert.equal(new Set(loaded).size,2,"Missing Jam Step support side");
        }
        assert.deepEqual(r.awards,pair[0].runs[i].awards);
        assert.equal(r.exit,"coast");
        assert.ok(r.awards.every(a=>a.points===(issue===631?600:150)));
        if (issue===631) {
          assert.ok(r.counts.every(c=>c.matches));
          if (r.bpm===100) assert.deepEqual(r.awards.map(a=>a.tick),[288,576]);
        }
      }
      await page.close();
    }
  }
} finally { await browser.close(); }
