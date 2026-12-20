// usage: node reports/autopilot/eastside-692-2026-12-19/analyze.mjs <gdump json> [out json]
// Run from the repo. Reads the gate log of page.mjs and counts, for #692:
// - stops: a span of more than 1 s under 0.5 m/s on the ground (0.25 s samples);
// - head-on stops: a stop with a bonk or a glance in the 1 s before it or during it;
// - bonk and glance ticks, and the groups of them, with the solid props within 3 m
//   and the ids of the solid ground samples on a ring round the contact position;
// - the rail falls for each minute, the first grind and the first 3-link bank.
// The level data comes from the source of the commit under test, through the Vite module loader.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [IN, OUT] = process.argv.slice(2);
const require = createRequire(process.cwd() + "/package.json");
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "silent", optimizeDeps: { noDiscovery: true } });
const { LEVELS } = await server.ssrLoadModule("/src/level/levels.js");
const { createLevelEnv } = await server.ssrLoadModule("/src/level/ground.js");
const { PROP_SOLID } = await server.ssrLoadModule("/src/level/geo/props.js");
const level = await LEVELS["beltline-eastside"]();
const env = createLevelEnv(level);
await server.close();

const solid = env.props.filter((p) => !p.roof && PROP_SOLID[p.kind]);
const r2 = (v) => +v.toFixed(2);
function near(x, z, d = 3) {
  return solid
    .map((p) => ({ kind: p.kind, center: [r2(p.x), r2(p.z)], distance: r2(Math.hypot(p.x - x, p.z - z)) }))
    .filter((p) => p.distance <= d)
    .sort((a, b) => a.distance - b.distance);
}
// The ids of the ground samples that stand more than 0.25 m (maxStep) over the feet, 0.5 m to 1 m round a point.
function walls(x, y, z) {
  const ids = new Set();
  for (const rad of [0.5, 0.75, 1]) {
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const g = env.sampleGround(x + Math.cos(a) * rad, z + Math.sin(a) * rad, y + 3);
      if (g && g.height - y > 0.25) ids.add(g.id ?? "?");
    }
  }
  return [...ids];
}

const dump = JSON.parse(readFileSync(IN, "utf8"));
const out = { segments: [] };
for (const seg of dump.segments) {
  const { fine = [], contacts = [], rows = [], samples = [], metrics } = seg;
  const yAt = (t) => samples.reduce((b, s) => (Math.abs(s.t - t) < Math.abs(b.t - t) ? s : b), samples[0] ?? { t: 0, position: [0, 0, 0] }).position[1];
  // Stops.
  const stops = [];
  let run = null;
  const close = (endT) => {
    if (run && endT - run.from > 1) stops.push({ ...run, to: endT, seconds: r2(endT - run.from) });
    run = null;
  };
  for (const [t, speed, state, x, z] of fine) {
    if (speed < 0.5 && state !== "air" && state !== "grind") run = run ?? { from: t, position: [x, z] };
    else close(t);
  }
  if (fine.length) close(fine[fine.length - 1][0]);
  const resets = rows.filter((r) => r.type === "reset" || r.type === "respawn");
  for (const s of stops) {
    const hits = contacts.filter((c) => c.to >= s.from - 1 && c.t <= s.to);
    s.bonkTicks = hits.filter((c) => c.kind === "bonks").reduce((n, c) => n + c.ticks, 0);
    s.glanceTicks = hits.filter((c) => c.kind === "glances").reduce((n, c) => n + c.ticks, 0);
    s.headOn = s.bonkTicks + s.glanceTicks > 0;
    s.afterReset = resets.some((r) => r.t >= s.from - 1.5 && r.t <= s.from + 0.5);
    s.props = near(s.position[0], s.position[1]);
    s.walls = walls(s.position[0], yAt(s.from), s.position[1]);
  }
  const groups = contacts.map((c) => ({ ...c, props: near(c.position[0], c.position[2]), walls: walls(c.position[0], c.position[1], c.position[2]) }));
  const minutes = Math.ceil((metrics?.playSeconds ?? 0) / 60);
  const fallsByMinute = Array.from({ length: minutes }, (_, m) => rows.filter((r) => r.type === "fall" && r.t >= m * 60 && r.t < (m + 1) * 60).length);
  const sum = (kind) => contacts.filter((c) => c.kind === kind).reduce((n, c) => n + c.ticks, 0);
  out.segments.push({
    load: seg.load,
    metrics,
    stats: seg.stats ?? null,
    bonkTicks: sum("bonks"),
    bonkGroups: contacts.filter((c) => c.kind === "bonks").length,
    glanceTicks: sum("glances"),
    glanceGroups: contacts.filter((c) => c.kind === "glances").length,
    stops: stops.length,
    headOnStops: stops.filter((s) => s.headOn).length,
    longestStop: stops.reduce((b, s) => (!b || s.seconds > b.seconds ? s : b), null),
    longestHeadOnStop: stops.filter((s) => s.headOn).reduce((b, s) => (!b || s.seconds > b.seconds ? s : b), null),
    fallsByMinute,
    stopList: stops,
    contactGroups: groups,
  });
}
const text = JSON.stringify(out, null, 1);
if (OUT) writeFileSync(OUT, text);
for (const s of out.segments) {
  const { stopList, contactGroups, ...head } = s;
  console.log(JSON.stringify(head, null, 1));
  for (const x of stopList) console.log("stop", x.from, x.seconds, x.position, x.headOn ? `HEAD-ON b${x.bonkTicks} g${x.glanceTicks}` : "", x.afterReset ? "after-reset" : "", x.props.map((p) => `${p.kind}@${p.distance}`).join(","), x.walls.join(","));
  for (const c of contactGroups) console.log(c.kind, c.t, c.to, c.ticks, `${c.speedBefore}->${c.speedAfter}`, c.position, c.props.map((p) => `${p.kind}@${p.distance}`).join(","), c.walls.join(","));
}
