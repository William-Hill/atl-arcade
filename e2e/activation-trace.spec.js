import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createLevelEnv } from "../src/level/ground.js";
import { withCanopy } from "../src/level/levels.js";
import { chainStrips, followLineScript } from "../src/playtest/trail-script.js";
import { bodyFor, skateFor } from "../src/sim/skate/body.js";

// #489: the activation of the approach art, by stage, over 5 approaches.
// Each approach opens a new page and rides the Eastside Trail north to the
// Ralph McGill bridge. The bridge package (zone 3, ralph-mcgill-bridge.glb)
// loads on the way. The page keeps the time of each stage (fetch, decode,
// upload, compile, attach; src/render/activation-trace.js) and the test keeps
// the time of each frame. While the package is only partly active (from the
// end of its download to its attach), each frame samples the ground under
// the skater: the geodata ground and the colliders stay.
//
// ACTIVATION_REPORT=<name> writes the report to docs/perf/489/runs/<name>.json.

const NIA = skateFor(bodyFor("nia"));
const LEVEL = withCanopy(
  JSON.parse(readFileSync(new URL("../levels/beltline-eastside/level.json", import.meta.url), "utf8")),
  JSON.parse(readFileSync(new URL("../levels/beltline-eastside/canopy.json", import.meta.url), "utf8")),
);
const QUERY = "level=beltline-eastside&quality=low&governor=0&run=free&mute=1&time=14&weather=clear&npcs=0&peds=0&cars=0&skaters=0&wind=0";
const APPROACHES = Number(process.env.ACTIVATION_APPROACHES ?? 5);
// The ride starts some 140 m south of the bridge package (it loads at 120 m)
// and ends on the deck.
const LEAD_FRAMES = 900;
const RIDE_FRAMES = 1500;
const PACKAGE = "ralph-mcgill-bridge";
const STATE_ID = "ralph-mcgill";
// The frames after the attach that count as a part of the activation: the
// first draws of the new art.
const AFTER_ATTACH_FRAMES = 30;
const STAGE_NAMES = ["fetch", "decode", "upload", "compile", "attach"];
// The longest block of the main thread that one stage may take in one call:
// half a frame at 60 Hz. A stage over it is a stage to spread across frames.
const BLOCK_BUDGET_MS = 8;

const env = createLevelEnv(LEVEL);
const [trail] = chainStrips(LEVEL.strips, "trail");
const lead = followLineScript(trail, LEVEL.spawn, env, { frames: LEAD_FRAMES, k: NIA, cruise: 9 });
const START = { position: lead.state.position, yaw: lead.state.yaw };
const RIDE = followLineScript(trail, START, env, { frames: RIDE_FRAMES, k: NIA, cruise: 9 });

test.use({ viewport: { width: 480, height: 270 } });

async function approach(page) {
  await page.goto(`/?${QUERY}`);
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 5, null, { timeout: 240000, polling: 200 });
  // Let the art near the spawn settle, so the bridge is the only activation.
  await page.waitForFunction(() => Object.values(window.__atl.level.zone3).every((s) => s !== "loading"), null, { timeout: 300000, polling: 250 });
  return page.evaluate(async ({ script, start, pkg, stateId }) => {
    const atl = window.__atl;
    const { activationTrace, attachedRecord, latestRecord } = await import("/src/render/activation-trace.js");
    const collidersBefore = atl.physics.liveColliderCount;
    const frames = [];
    // The main-thread gap probe: a message loop that runs between the tasks
    // of the page. A gap is the time from one message to the next, so it
    // holds each task in between: a frame, or the continuation of a stage.
    const gaps = [];
    const channel = new MessageChannel();
    let last = performance.now();
    channel.port1.onmessage = () => {
      const now = performance.now();
      // Only the gaps of 2 ms and more: the loop itself turns in microseconds.
      if (now - last >= 2) gaps.push([last, now - last]);
      last = now;
      if (running) channel.port2.postMessage(0);
    };
    let running = true;
    channel.port2.postMessage(0);
    let prev = null;
    const sample = (ts) => {
      if (!running) return;
      const s = atl.skater;
      const [x, y, z] = s.position;
      const ground = atl.level.sample(x, z, y + 1);
      const snapshot = activationTrace.snapshot();
      // After the attach: the attempt in the scene. Before it: the newest
      // attempt (a retry after a failed download writes "<pkg>#2").
      const record = (attachedRecord(snapshot, pkg) ?? latestRecord(snapshot, pkg))?.stages;
      const fetched = record?.fetch?.end != null;
      const attached = record?.attach?.end != null;
      frames.push({
        ms: prev === null ? null : ts - prev,
        ts,
        state: atl.level.zone3[stateId],
        partial: fetched && !attached,
        ground: Boolean(ground),
        gap: ground ? y - ground.height : null,
        rolling: s.state === "rolling",
        colliders: atl.physics.liveColliderCount,
      });
      prev = ts;
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    const end = await atl.runScript(script, start);
    running = false;
    const winner = attachedRecord(activationTrace.snapshot(), pkg);
    return {
      frames,
      gaps,
      collidersBefore,
      attempt: winner?.key ?? null,
      stages: winner?.stages ?? null,
      end: { position: end.position, state: end.state },
      state: atl.level.zone3[stateId],
    };
  }, { script: RIDE.script, start: START, pkg: PACKAGE, stateId: STATE_ID });
}

// The frame statistics of a window, in the page (the module is pure).
async function stats(page, frameMs, budgetMs) {
  return page.evaluate(async ({ list, budget }) => {
    const { frameStats } = await import("/src/render/activation-trace.js");
    return frameStats(list, budget);
  }, { list: frameMs, budget: budgetMs });
}

test("#489: the bridge activation by stage, over repeated approaches", async ({ page }, testInfo) => {
  test.setTimeout(APPROACHES * 600000);
  const runs = [];
  for (let i = 0; i < APPROACHES; i += 1) {
    const run = await approach(page);
    const frames = run.frames.filter((f) => f.ms !== null);
    const { start, end: attachEnd } = { start: run.stages?.fetch?.start, end: run.stages?.attach?.end };
    const attachIndex = frames.findIndex((f) => f.ts >= attachEnd);
    const activation = frames.filter((f, k) => f.ts >= start && (attachIndex < 0 || k <= attachIndex + AFTER_ATTACH_FRAMES));
    const base = frames.filter((f) => f.ts < start);
    const baseStats = await stats(page, base.map((f) => f.ms), 1000 / 60);
    const partial = run.frames.filter((f) => f.partial);
    runs.push({
      approach: i + 1,
      attempt: run.attempt,
      stages: run.stages,
      frames: {
        base: baseStats,
        activation: await stats(page, activation.map((f) => f.ms), 1000 / 60),
        // A hitch: a frame of the activation that is longer than the base p95.
        hitchesOverBaseP95: activation.filter((f) => f.ms > baseStats.p95Ms).map((f) => Math.round(f.ms)),
        all: await stats(page, frames.map((f) => f.ms), 1000 / 60),
        // The main-thread gaps that end inside each stage, against the base.
        // A gap counts in each window that it overlaps. "activation" is the
        // full interval from the fetch start to the attach end, so the work
        // between two stages is in it too.
        gaps: Object.fromEntries(await Promise.all([
          ["base", { start: 0, end: start }],
          ["activation", { start, end: attachEnd }],
          ...STAGE_NAMES.map((stage) => [stage, run.stages?.[stage]]),
        ].map(async ([name, s]) => {
          const inside = await page.evaluate(async ({ list, w }) => {
            const { gapsIn } = await import("/src/render/activation-trace.js");
            return gapsIn(list, w);
          }, { list: run.gaps, w: s ? { start: s.start, end: s.end } : null });
          return [name, { ...(await stats(page, inside, BLOCK_BUDGET_MS)), overBlockBudget: inside.filter((ms) => ms > BLOCK_BUDGET_MS).length }];
        }))),
        // The frames that end inside each stage (its wall time).
        byStage: Object.fromEntries(await Promise.all(STAGE_NAMES.map(async (stage) => {
          const s = run.stages?.[stage];
          const inside = s ? frames.filter((f) => f.ts >= s.start && f.ts <= s.end + 1) : [];
          return [stage, await stats(page, inside.map((f) => f.ms), 1000 / 60)];
        }))),
      },
      partial: {
        frames: partial.length,
        noGround: partial.filter((f) => !f.ground).length,
        rollingFrames: partial.filter((f) => f.rolling && f.gap !== null).length,
        maxAbsGap: Math.max(...partial.filter((f) => f.rolling && f.gap !== null).map((f) => Math.abs(f.gap))),
        colliders: [...new Set(partial.map((f) => f.colliders))],
      },
      collidersBefore: run.collidersBefore,
      noGround: run.frames.filter((f) => !f.ground).length,
      state: run.state,
    });
  }

  const report = {
    issue: 489,
    date: new Date().toISOString().slice(0, 10),
    renderer: await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    }),
    query: QUERY,
    viewport: "480x270",
    package: PACKAGE,
    blockBudgetMs: BLOCK_BUDGET_MS,
    overBudget: await page.evaluate(async ({ list, budget }) => {
      const { stagesOverBudget } = await import("/src/render/activation-trace.js");
      return list.flatMap((stages, i) => stagesOverBudget({ [`approach ${i + 1}`]: stages }, budget));
    }, { list: runs.map((r) => r.stages), budget: BLOCK_BUDGET_MS }),
    runs,
  };
  const name = process.env.ACTIVATION_REPORT;
  if (name) {
    mkdirSync("docs/perf/489/runs", { recursive: true });
    writeFileSync(`docs/perf/489/runs/${name}.json`, `${JSON.stringify(report, null, 2)}\n`);
  }
  writeFileSync(testInfo.outputPath("activation-trace.json"), `${JSON.stringify(report, null, 2)}\n`);

  for (const run of runs) {
    // Each stage of the bridge ran, in order.
    expect(run.state).toBe("ready");
    for (const stage of STAGE_NAMES) expect(run.stages[stage]?.end, `${stage} ended`).not.toBeNull();
    expect(run.stages.decode.start).toBeGreaterThanOrEqual(run.stages.fetch.end);
    expect(run.stages.compile.start).toBeGreaterThanOrEqual(run.stages.upload.end);
    expect(run.stages.attach.start).toBeGreaterThanOrEqual(run.stages.compile.end);
    // No collision gap while the package is only partly active.
    expect(run.partial.frames).toBeGreaterThan(0);
    expect(run.partial.noGround).toBe(0);
    // The skater is on the ground on each rolling frame: not under it, not over it.
    expect(run.partial.rollingFrames).toBeGreaterThan(0);
    expect(run.partial.maxAbsGap).toBeLessThan(0.05);
    expect(run.partial.colliders).toEqual([run.collidersBefore]);
    expect(run.noGround).toBe(0);
  }
});
