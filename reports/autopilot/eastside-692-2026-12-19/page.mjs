// A copy of reports/autopilot/ponce-gate-page.mjs for #692. It adds two logs and changes nothing else:
// - `contacts`: each group of bonk or glance ticks (from the counts in skater.stats), with the speed before the hit;
// - `fine`: one sample for each 0.25 s of game time (speed, state, position), to find a stop longer than 1 s.
// usage: node reports/autopilot/eastside-692-2026-12-19/page.mjs <R> <scratch dir> [port] [extra query, e.g. fxtime=stepped]
// AP_PORT sets the port of the Autopilot bridge (default 8765, as `autopilot play --port`).
// Run from the repo (it uses the repo's Playwright). The dev server must run on <port> (default 5191).
// Opens the real game with the Autopilot bridge, puts the skater at the start of the
// first Ponce block (the lap start of e2e/skate-objects-ride.js), and adds a gate log as
// window.__atl.gate (metrics, rows). The agent reads it through the bridge:
// game.call("atl.gate", "metrics").
// A restart from the bridge (resetSkater with no arguments) also goes to the Ponce start.
// The script ends when the file <scratch dir>/gdump<R> exists: it writes gdump<R>.json (one segment per page load)
// and an end screenshot. It also saves up to 16 screenshots that the log asks for
// (first grind, first 3-link bank, each rail fall, each missed grind press).
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const [R, SP, PORT = "5191", EXTRA = ""] = process.argv.slice(2);
const require = createRequire(process.cwd() + "/package.json");
const { chromium } = require("@playwright/test");
const log = (l) => appendFileSync(`${SP}/game${R}.log`, l + "\n");

// The lap start of the first Ponce block (BLOCKS[0] in scripts/place-skate-objects.mjs).
const PONCE = { position: [-111.13157390293142, 12.638323192565629, -893.9720909957432], yaw: -1.3617778315760427 };

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (m) => log(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => log(`[pageerror] ${e.message}`));

await page.addInitScript((PONCE) => {
  const DT = 1 / 60;
  const rows = []; // one row for each event of note
  const presses = []; // GRIND presses
  const banks = [];
  const shots = []; // screenshot requests for the node side
  let shotTotal = 0; // all screenshot requests of this page load (shots() empties `shots`)
  const samples = []; // one speed sample per game second
  let evIdx = 0;
  let lastLinks = [];
  let started = null; // the game time of the first key press of the agent
  let gameT = 0; // game seconds since the page was ready (sums over resets)
  let lastTicks = null;
  let resets = 0;
  let prevState = null;
  let lastSample = -1;
  const contacts = []; // groups of bonk or glance ticks (#692)
  const fine = []; // one sample for each 0.25 s of game time (#692)
  let lastFine = -1;
  let lastStats = null;
  let lastSpeed = 0;
  const shot = (name) => {
    if (shotTotal >= 16) return;
    shots.push(`${String(shotTotal).padStart(2, "0")}-${name}`);
    shotTotal += 1;
  };
  const since = () => (started === null ? null : +(gameT - started).toFixed(2));
  const pos = (s) => s.position.map((v) => +v.toFixed(2));

  addEventListener(
    "keydown",
    (e) => {
      const s = window.__atl?.skater;
      if (!s || e.repeat) return;
      if (started === null) started = gameT;
      if (e.code === "KeyF") presses.push({ t: since(), state: s.state, speed: +Math.abs(s.speed).toFixed(2), position: pos(s), snapped: null });
    },
    true,
  );

  function tick() {
    requestAnimationFrame(tick);
    const atl = window.__atl;
    if (!atl?.skater || !atl.ready) return;
    if (!atl.__gateWrapped) {
      const reset = atl.resetSkater;
      atl.resetSkater = (p, y) => {
        resets += 1;
        rows.push({ t: since(), type: "reset" });
        return reset(p ?? PONCE.position, y ?? PONCE.yaw);
      };
      atl.__gateWrapped = true;
      atl.resetSkater();
      resets = 0;
      rows.length = 0;
    }
    if (lastTicks === null || atl.ticks < lastTicks) lastTicks = atl.ticks;
    gameT += (atl.ticks - lastTicks) * DT;
    lastTicks = atl.ticks;
    const s = atl.skater;
    const t = since();
    if (t !== null && Math.floor(t) > lastSample) {
      lastSample = Math.floor(t);
      samples.push({ t: lastSample, speed: +Math.abs(s.speed).toFixed(2), state: s.state, position: pos(s) });
    }
    if (t !== null && Math.floor(t * 4) > lastFine) {
      lastFine = Math.floor(t * 4);
      fine.push([+t.toFixed(2), +Math.abs(s.speed).toFixed(2), s.state, +s.position[0].toFixed(2), +s.position[2].toFixed(2)]);
    }
    {
      const st = s.stats ?? {};
      const now = { bonks: st.bonks ?? 0, glances: st.glances ?? 0, slides: st.slides ?? 0 };
      if (lastStats && t !== null) {
        for (const kind of ["bonks", "glances"]) {
          const n = now[kind] - lastStats[kind];
          if (n <= 0) continue;
          const c = contacts[contacts.length - 1];
          if (c && c.kind === kind && t - c.to <= 0.5) {
            c.to = t;
            c.ticks += n;
            c.end = pos(s);
          } else contacts.push({ t, to: t, kind, ticks: n, speedBefore: +lastSpeed.toFixed(2), speedAfter: +Math.abs(s.speed).toFixed(2), position: pos(s), end: pos(s), yaw: +s.yaw.toFixed(3), groundId: s.groundId ?? null });
        }
      }
      lastStats = now;
      lastSpeed = Math.abs(s.speed);
    }
    const ev = atl.events;
    if (ev.length < evIdx) evIdx = 0;
    for (; evIdx < ev.length; evIdx++) {
      const e = ev[evIdx];
      if (t === null) continue;
      if (e.type === "snap") {
        rows.push({ t, type: "snap", id: e.id, speed: +Math.abs(s.speed).toFixed(2) });
        if (!rows.some((r) => r.type === "snap" && r !== rows[rows.length - 1])) shot("first-grind");
        const p = presses.filter((x) => x.snapped === null && t - x.t <= 1.5);
        for (const x of p) x.snapped = t;
      } else if (e.type === "fall") {
        rows.push({ t, type: "fall", position: e.position, grindId: prevState?.grindId ?? null });
        shot("rail-fall");
      } else if (e.type === "respawn") rows.push({ t, type: "respawn" });
      else if (e.type === "bank") {
        const links = Math.max(lastLinks.length, atl.combo?.links?.length ?? 0);
        const b = { t, points: e.points, links, moves: lastLinks.map((l) => l.move ?? l.kind ?? l.name) };
        banks.push(b);
        rows.push({ t, type: "bank", ...b });
        if (links >= 3 && banks.filter((x) => x.links >= 3).length === 1) shot("first-3-link-bank");
      } else if (e.type === "move") rows.push({ t, type: "move", move: e.move, name: e.name, points: e.points, landing: e.landing });
      else if (e.type === "exit") rows.push({ t, type: "exit", reason: e.reason });
      else if (e.type === "land") rows.push({ t, type: "land", fall: e.fall, speed: +(e.speed ?? 0).toFixed(2) });
      else if (e.type === "bail") rows.push({ t, type: "bail" });
    }
    lastLinks = [...(atl.combo?.links ?? [])];
    for (const x of presses) {
      if (x.snapped === null && t !== null && t - x.t > 1.5) {
        x.snapped = false;
        shot("missed-grind-press");
      }
    }
    prevState = { state: s.state, grindId: s.grind?.id ?? null };
  }
  requestAnimationFrame(tick);

  const gate = {
    metrics() {
      const t = since() ?? 0;
      const minutes = t / 60;
      const snaps = rows.filter((r) => r.type === "snap");
      const falls = rows.filter((r) => r.type === "fall");
      const three = banks.find((b) => b.links >= 3);
      const missed = presses.filter((x) => x.snapped === false);
      // Slow spans: 3 or more game seconds in a row under 1 m/s on the ground.
      const slow = [];
      let run = null;
      for (const x of samples) {
        if (x.speed < 1 && x.state !== "air" && x.state !== "grind") run = run ?? { from: x.t, position: x.position };
        else if (run) {
          if (x.t - run.from >= 3) slow.push({ ...run, to: x.t });
          run = null;
        }
      }
      // A slow span that is still open at the last sample also counts.
      const last = samples[samples.length - 1];
      if (run && last && last.t - run.from >= 3) slow.push({ ...run, to: last.t, open: true });
      return {
        playSeconds: +t.toFixed(1),
        firstGrind: snaps[0]?.t ?? null,
        firstThreeLink: three?.t ?? null,
        grinds: snaps.length,
        grindPresses: presses.length,
        missedGrindPresses: missed.length,
        railFalls: falls.length,
        railFallsPerMinute: minutes > 0 ? +(falls.length / minutes).toFixed(2) : null,
        respawns: rows.filter((r) => r.type === "respawn").length,
        resets,
        banks: banks.length,
        bestLinks: banks.reduce((m, b) => Math.max(m, b.links), 0),
        threeLinkBanks: banks.filter((b) => b.links >= 3).length,
        slowSpans: slow,
      };
    },
    rows: () => ({ rows, presses, banks, samples, contacts, fine, stats: { ...(window.__atl?.skater?.stats ?? {}) } }),
    shots: () => shots.splice(0),
  };
  const attach = () => (window.__atl ? (window.__atl.gate = gate) : setTimeout(attach, 100));
  attach();
}, PONCE);

const q = "level=beltline-eastside&run=free&look=toon&quality=low&governor=0&weather=clear&time=14&teach=0&facts=0&cars=0&npcs=0";
await page.goto(`http://localhost:${PORT}/?${q}${EXTRA ? `&${EXTRA}` : ""}&autopilot=1&autopilot_url=ws%3A%2F%2F127.0.0.1%3A${process.env.AP_PORT ?? "8765"}%2Fv1%2Fbridge`);
await page.waitForFunction(() => window.__atl?.gate && window.__atl.ready && window.__atl.__gateWrapped, null, { timeout: 180000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: `${SP}/gstart${R}.jpg`, quality: 60 });
// A page can load again during a run (the bridge reconnects). The log of the page
// starts again then, so the script keeps the last copy of each page load as a segment.
const segments = [];
let latest = null;
let load = 0;
let shotN = 0;
page.on("framenavigated", (f) => {
  if (f !== page.mainFrame()) return;
  if (latest) segments.push({ load, ...latest });
  latest = null;
  load += 1;
  log(`[gate] page load ${load}`);
});
const read = () => page.evaluate(() => (window.__atl?.gate ? { metrics: window.__atl.gate.metrics(), ...window.__atl.gate.rows() } : null)).catch(() => null);
let tick = 0;
while (!existsSync(`${SP}/gdump${R}`)) {
  const names = await page.evaluate(() => window.__atl?.gate?.shots() ?? []).catch(() => []);
  for (const n of names) await page.screenshot({ path: `${SP}/g${R}-${String(shotN++).padStart(2, "0")}-${n.slice(3)}.jpg`, quality: 60 }).catch(() => {});
  if (++tick % 4 === 0) latest = (await read()) ?? latest;
  await page.waitForTimeout(500);
}
latest = (await read()) ?? latest;
if (latest) segments.push({ load, ...latest });
await page.screenshot({ path: `${SP}/gend${R}.jpg`, quality: 60 });
writeFileSync(`${SP}/gdump${R}.json`, JSON.stringify({ segments }, null, 1));
await browser.close();
