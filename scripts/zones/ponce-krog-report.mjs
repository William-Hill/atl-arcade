// Makes the tables of the Ponce City Market to Krog Street continuity report
// (#477) from the results of e2e/ponce-krog-continuity.spec.js.
//
//   node scripts/zones/ponce-krog-report.mjs [directory]
//
// Reads <directory>/results.json and writes <directory>/rides.md. The
// default directory is reports/ponce-krog-continuity.
import { readFileSync, writeFileSync } from "node:fs";

const dir = process.argv[2] ?? "reports/ponce-krog-continuity";
const { meta, query, clockFps, rideView, shotView, known, rides } = JSON.parse(readFileSync(`${dir}/results.json`, "utf8"));
const list = Object.values(rides);
const deg = (yaw) => `${Math.round((yaw * 180) / Math.PI)}`;
const xyz = (p) => (p ? `(${p.map((v) => v.toFixed(1)).join(", ")})` : "none");
const shotLinks = (r) => r.shots.map((s) => `[${s.label}](${s.file})`).join(" · ");
const issueOf = (name) => (known[name]?.issue ? `#${known[name].issue}` : "");
const verdict = (r) => (r.breaks.length ? `**BREAK** (${[...new Set(r.breaks.map((b) => b.kind))].join(", ")}) ${issueOf(r.name)}`.trim() : "CLEAN");
const rate = (r) => (r.wallMs ? ((r.ticks / 60 / (r.wallMs / 1000)) * 100).toFixed(0) : "?");

const out = [];
const p = (...lines) => out.push(...lines, "");

p("<!-- Made by scripts/zones/ponce-krog-report.mjs from results.json. Do not edit. -->");
p("# Rides and locations");
p(`Commit \`${meta.commit}\`, run on ${meta.date.slice(0, 10)}. Renderer: \`${meta.gpu}\` (a software renderer: this cloud machine has no real GPU). Query: \`?${query}\`. Player: ${meta.player}. Population: crowd ${meta.crowd}, pedestrians ${meta.peds}, moving cars ${meta.carsMoving}, parked cars ${meta.carsParked}, NPC skaters ${meta.npcSkaters}.`,
  "",
  `The clock is stepped at ${clockFps} frames for each second of game time (5 sim ticks for each frame). The ride runs in a ${rideView.width} x ${rideView.height} viewport. Each picture is the game canvas (no HUD) at ${shotView.width} x ${shotView.height}. Positions are local meters (x east, y up, z south). The heading is the yaw in degrees.`);

p("## Rides");
p("| Ride | Group | Game time (s) | Distance (m) | Bonk ticks | Slide ticks | Falls | Respawns | Crowd bumps | End error (m) | Frames with the skater out of view | Game time for each wall second (%) | Result | Pictures |",
  "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |",
  ...list.map((r) => `| \`${r.name}\` | ${r.group}${r.zone ? ` ${r.zone}` : ""} | ${r.seconds.toFixed(1)} | ${r.meters.toFixed(1)} | ${r.bonks} | ${r.slides} | ${r.falls} | ${r.respawns} | ${r.bumps} | ${r.finishError.toFixed(2)} | ${r.outOfView} | ${rate(r)} | ${r.group === "fallback" ? (r.breaks.some((b) => b.kind !== "package") ? "**BREAK**" : "CLEAN") : verdict(r)} | ${r.group === "main" || r.group === "fallback" ? `${r.shots.length} (see below)` : shotLinks(r)} |`));

const broken = list.filter((r) => r.group !== "fallback" && r.breaks.length);
p("## Breaks");
if (broken.length === 0) p("None.");
else {
  p("| Ride | Kind | Game time (s) | Position | Heading (deg) | Detail | Issue |", "| --- | --- | ---: | --- | ---: | --- | --- |",
    ...broken.flatMap((r) => r.breaks.map((b) => `| \`${r.name}\` | ${b.kind} | ${b.seconds ?? ""} | ${xyz(b.position)} | ${b.yaw === null ? "" : deg(b.yaw)} | ${b.detail} | ${issueOf(r.name)} |`)));
}

const touched = list.filter((r) => r.group !== "fallback" && !r.breaks.length && (r.bonks || r.slides || r.falls || r.bumps || r.outOfView));
p("## Contacts with no break");
if (touched.length === 0) p("None.");
else {
  p("These rides reached the end with no stop. The table gives the contact counters.", "",
    "| Ride | Bonk ticks | First bonk at | Slide ticks | Falls | Crowd bumps | Frames with the skater out of view |", "| --- | ---: | --- | ---: | ---: | ---: | ---: |",
    ...touched.map((r) => `| \`${r.name}\` | ${r.bonks} | ${r.firstBonk ? `${xyz(r.firstBonk.position)} at ${(r.firstBonk.tick / 60).toFixed(2)} s` : ""} | ${r.slides} | ${r.falls} | ${r.bumps} | ${r.outOfView} |`));
}

p("## Packages");
const pkg = (r) => `| \`${r.name}\` | ${r.packages.ready.join(", ") || "none"} | ${r.packages.failed.join(", ") || "none"} | ${r.packages.loadingAtEnd.filter((n) => !r.packages.failed.includes(n)).join(", ") || "none"} |`;
p("The state of the art packages that started to load in each main ride.", "",
  "| Ride | Ready at the end | Failed at some time | Not ready at the end |", "| --- | --- | --- | --- |",
  ...list.filter((r) => r.group === "main" || r.group === "fallback").map(pkg));
const everFailed = [...new Set(list.filter((r) => r.group !== "fallback").flatMap((r) => r.packages.failed))];
p(`Packages that failed in a ride with the packages on: ${everFailed.join(", ") || "none"}.`);

for (const r of list.filter((x) => x.group === "main" || x.group === "fallback")) {
  p(`## Locations of \`${r.name}\``);
  if (r.group === "fallback") p(`${r.stopped.length} package files were stopped. The largest difference from the loaded ride at the same tick: ${r.differenceFromLoaded === null ? "not measured" : `${r.differenceFromLoaded.toFixed(4)} m`}.`);
  p("| Station from Ponce City Market (m) | Game time (s) | Position | Heading (deg) | Ground | Picture |", "| ---: | ---: | --- | ---: | --- | --- |",
    ...r.shots.map((s) => `| ${Math.round(s.station)} | ${s.seconds.toFixed(1)} | ${xyz(s.position)} | ${deg(s.yaw)} | ${s.groundId ?? ""} | [${s.file.split("/").pop()}](${s.file}) |`));
}

p("## Locations of the turn-backs and the side paths");
p("| Ride | Location | Game time (s) | Position | Heading (deg) | Ground | Picture |", "| --- | --- | ---: | --- | ---: | --- | --- |",
  ...list.filter((r) => r.group === "turn" || r.group === "side").flatMap((r) => r.shots.map((s) => `| \`${r.name}\` | ${s.label} | ${s.seconds.toFixed(1)} | ${xyz(s.position)} | ${deg(s.yaw)} | ${s.groundId ?? ""} | [${s.file.split("/").pop()}](${s.file}) |`)));

writeFileSync(`${dir}/rides.md`, out.join("\n"));
console.log(`${dir}/rides.md: ${list.length} rides, ${broken.length} with a break, ${list.reduce((n, r) => n + r.shots.length, 0)} pictures`);
