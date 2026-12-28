import { turns } from "../scripts/zones/continuity-routes.mjs";
import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import level from "../levels/beltline-eastside/level.json" with {type: "json"};
import { chainStrips, followLineScript } from "../src/playtest/trail-script.js";
import { createLevelEnv } from "../src/level/ground.js";

const [trail] = chainStrips(level.strips, "trail");
const ride = followLineScript(trail, level.spawn, createLevelEnv(level), {frames: 900}).script;
const returning = turns("nia").find(r => r.boundary === 470);
for (const profile of ["desktop", "phone", "phone-standalone"]) {
  const phone = profile !== "desktop";
  const residency = profile !== "phone-standalone";
  test.describe(profile, () => {
    test.use({viewport: phone ? {width:393,height:852} : {width:1280,height:720}, isMobile:phone,hasTouch:phone});
    test("triangle culling preserves the same skating frame", async ({page}, info) => {
      test.setTimeout(240000);
      const errors = [];
      page.on("pageerror",e=>errors.push(e.message));
      await page.goto("/?level=beltline&run=free&quality=" + (phone?"phone":"high") +
        "&look=pbr&governor=0&mute=1&intro=0&teach=0&buildin=0&perf=1" + (residency ? "&residency=1" : "") +
        "&drawpack=1&seed=123&npcseed=1&time=12&date=06-21&wind=0&weather=clear&facts=offline");
      await page.waitForFunction(()=>window.__atl?.ready && __atl.pedModels?.loaded && __atl.level.props.loaded && __atl.skaterModel.loaded, null, {timeout:120000});
      expect(await page.evaluate(() => ({
        packing: !!__atl.phoneDraw,
        trimming: !!__atl.phoneDraw?.trimming,
        streaming: !!__atl.residency,
      }))).toEqual({ packing: phone, trimming: phone, streaming: phone && residency });
      if (await page.locator("#turn-hint button").isVisible()) await page.locator("#turn-hint button").click();
      await page.evaluate(({ride,start})=>{
        __atl.capture.hold(12);
        window.rideDone = __atl.runScript(ride,start);
      },{ride,start:level.spawn});
      const rows = [];
      const turnFrames = Math.floor(returning.script.reduce((t, s) => t + s.frames, 0) / 5);
      for (const [index,n] of [25, 50, 50, 55, turnFrames].entries()) {
        if (index === 4) {
          await page.evaluate(({script,start}) => {
            window.rideDone = __atl.runScript(script,start);
          },returning);
        }
        const pair = await page.evaluate(async n=>{
          const a = __atl;
          await a.capture.step(n);
          const canvas = document.querySelector("#stage");
          const gl = canvas.getContext("webgl2");
          const pixels = () => {
            const p = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
            gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p);
            return p;
          };
          const before = a.skater.position.slice();
          a.redrawTriangles(false);
          const old = a.rendererInfo.triangles;
          const x = pixels();
          const coverage = a.redrawTriangles(true);
          const y = pixels();
          let max = 0, changes = 0;
          for (let i=0;i<x.length;i++) {
            const d=Math.abs(x[i]-y[i]);
            if (d>max) max=d;
            if(d) changes++;
          }
          return {tick:a.capture.held.frames*5,before,after:a.skater.position,old,now:a.rendererInfo.triangles,
            multiDraw: !!gl.getExtension("WEBGL_multi_draw"),coverage,changes,max,nonblank:x.some((v,i)=>i%4!==3 && v>20),bytes:x.length};
        }, n);
        rows.push(pair);
        console.log(profile,JSON.stringify(pair));
        if (index >= 3) {
          for (const variant of ["before","after"]) {
            await page.evaluate(enabled=>{ __atl.redrawTriangles(enabled); }, variant==="after");
            await page.screenshot({path:info.outputPath(profile+(index === 4 ? "-return-" : "-")+variant+".png")});
          }
        }
        expect(pair.nonblank).toBe(true);
        expect(pair.after).toEqual(pair.before);
        expect(pair.changes).toBe(0);
        expect(pair.now).toBeLessThanOrEqual(pair.old);
      }
      await writeFile(info.outputPath(profile+".json"),JSON.stringify(rows,null,2)+"\n");
      expect(rows.some(r=>r.now < r.old)).toBe(phone);
      expect(rows.some(r=>r.coverage?.saved > 0)).toBe(phone && rows[0].multiDraw);
      expect(errors).toEqual([]);
    });
  });
}
