# Eastside Autopilot run for #692, 2026-12-19

Build: `main` at `c29548d3` (the fix of #692 is in it: PR #696 and the 2026-12-18 decision). Issue: #692. Related: #564.

Player: Autopilot (the agent with the Jev decision model), keyboard only. No person played.

## Verdict: none. This run is evidence only

This report gives no gate verdict for #564.

## Result

- Head-on stops at a street prop: **0**. Runs 1 and 2 had 11 stops of 2 s or more each.
- Head-on stops at a solid object of any kind: **1**, of 2.45 s, at a path ledge (a skate object, which stays a hard wall by
  the 2026-12-18 decision). The end of the episode cut this stop short.
- Glances: **13**, all at street props. The skater kept 0.48 to 0.67 of her speed. The lowest speed after a glance was
  2.62 m/s.
- Bonks: **1** tick (the path ledge). Run 2 had 356 bonks at one place.
- First grind 3.75 s; first 3-link combo **6.05 s** (target 180 s). Rail falls: 0 in each minute.
- The run played about 320 s (5.3 min), not 7 to 8 min. See "Limits".

## Method

The same method as `reports/autopilot/eastside-gate-2026-12-17/README.md`, with these values:

- Dev server: `npm run dev -- --port 5193 --strictPort` in the worktree of the commit under test.
- Page script: `AP_PORT=8771 node reports/autopilot/eastside-692-2026-12-19/page.mjs 1 <scratch dir> 5193`.
- Autopilot: the fork `~/Development/autopilot` (`feat/cost-estimate`, `af5ffeb`) with `AUTOPILOT_AGENT=claude`,
  `AUTOPILOT_FAST=0`, `AUTOPILOT_SHARE=0`.
- Command: `autopilot play --port 8771 --project <worktree of c29548d3> --yes --max-usd 17 "<prompt>"`.
- Prompt: `reports/autopilot/ponce-gate-2026-12-10-prompt.txt`, without change.
- Page flags and start point: the same as in the earlier runs (`look=toon&quality=low`, SwiftShader, `cars=0`, `npcs=0`).
- Keys: the owner's own Anthropic and TypeSafe keys (not Aura).

Two differences from the earlier runs:

1. **Code index.** `--project` gave Autopilot the worktree of the commit under test. After the run,
   `memory/atl-arcade/project.json` of Autopilot names this worktree. Run 2 read the index from an old worktree (`5a147bcc`).
2. **Page script.** `page.mjs` is a copy of `reports/autopilot/ponce-gate-page.mjs` with two more logs. It changes no
   other line. `contacts` has each bonk tick and each glance tick (from the counts in `skater.stats`), with the speed
   before and after. `fine` has one sample for each 0.25 s of game time.

`analyze.mjs` reads the gate log. It loads the level from the source of the commit under test and names the solid props
within 3 m of each contact. Command: `node reports/autopilot/eastside-692-2026-12-19/analyze.mjs gdump1.json`.

Definitions:

- Stop: a span of more than 1 s under 0.5 m/s on the ground (0.25 s samples).
- Head-on stop: a stop with a bonk tick or a glance tick in the 1 s before it, or in it.

| Item | Value |
|---|---|
| Agent | Claude Opus 5.5 (reading model Claude Sonnet 5.5), Jev |
| Cost | **$1.80** (`cost_usd` 1.8012 in `run1-report.json`) |
| Wall time | 1408 s; the headless game ran at about 0.4 of real time (the agent's number) |
| Game time | 320.5 s in 4 episodes (9.6, 90.5, 120.2 and 100.2 s) |
| Outcome | `achieved` (the agent's own word) |

## Numbers (`gdump1.json`, `analysis.json`)

The page loaded again 9.6 s into episode 1, so the gate log has 2 segments. Segment 0 is episode 1. Segment 1 is
episodes 2 to 4. The agent's input stopped at about 311 s of segment 1.

| Metric | This run (`c29548d3`), segment 1 | Segment 0 | Run 2 (`8f43eb86`) | Run 1 (`ee094b19`) |
|---|---|---|---|---|
| Active play | about 311 s (5.2 min) | 9.6 s | 426.3 s | 472.5 s |
| First grind | 3.75 s | 7.97 s | 140.93 s | 3.63 s |
| First 3-link combo | **6.05 s** | 10.23 s | 251.32 s | 5.22 s |
| Grinds / GRIND presses / missed | 4 / 7 / 3 | 1 / 1 / 0 | 2 / 6 / 4 | 14 / 16 / 2 |
| Banks / 3-link banks / best links | 5 / 3 / 4 | 2 / 1 / 4 | 7 / 1 / 4 | 16 / 9 / 4 |
| Rail falls, for each minute | 0, 0, 0, 0, 0, 0 | 0 | 1 in total | 0 |
| Bonk ticks | 1 | 0 | 356 at one place (agent's report) | not logged |
| Glance ticks | 13 | 0 | no glance in that build | no glance in that build |
| Wall slide ticks (`stats.slides`) | 26 | 1 | not logged | not logged |
| Stops of more than 1 s (0.25 s samples) | 1 in play, 1 after the end of play | 0 | not logged | not logged |
| Stops of 2 s or more (1 s samples) | 1 in play | 0 | 11 | 11 |
| Longest stop | 2.45 s at (-116.02, -875.77) | none | 17 s at (-76.08, -718.38) | 45 s at (-94.39, -804.44) |
| Gate slow spans (3 s or more under 1 m/s) | 0 in play | 0 | 4 | 4 |

- The row "Stops of 2 s or more (1 s samples)" uses the same calculation on the `samples` of all 3 gate logs. It is the
  only stop count that compares the 3 runs with one method. The report of run 1 gave 19 stops; that number came from the
  agent's report.
- One of the 3 missed GRIND presses (3.83 s) came when the skater was already in a grind. The other two (101.62 s and
  150.7 s) were beside the flat bar rail, heading north; the agent reports 2.44 m and 0.99 m to the side.
- All 5 grinds were on the flat bar rail `rack-rail:n10226559258`. The agent reports that each line-up with another
  ledge ended "never lined up".

### The one head-on stop

| Time | Place | Collider | Speed | Length |
|---|---|---|---|---|
| 308.47 s | (-116.02, -875.77), station 17 | the body of path ledge `skatepark:path-ledge:w431795702` | 7.5 m/s to 0 | 2.45 s |

- No street prop is within 3 m of this place. The ledge is a concrete ledge that the player can see (`gend1.jpg`).
- A skate object is a hard wall by the 2026-12-18 decision: a head-on hit is a bonk. So this stop is the designed result.
- The skater moved again at 310.75 s (2.33 m/s at 311.0 s). The episode ended at about 311 s, so the run does not show how
  long the turn away takes with the keys held.
- After the end of the input the skater rolled 2.2 m and stood at (-113.79, -876.25) until the end of the log (6.75 s).
  This span is not a stop in play. The gate lists it as its one slow span.

### The 13 glances

| Time (s) | Position (x, z) | Prop (kind, center, distance) | Speed before to after (m/s) | Kept |
|---:|---|---|---|---:|
| 12.22 | (-99.62, -824.62) | bike_dock (-99.47, -823.49), 1.14 m | 8.76 to 4.35 | 0.50 |
| 13.97 | (-100.12, -820.85) | city_bike (-98.91, -820.95), 1.21 m | 3.89 to 2.62 | 0.67 |
| 16.72 | (-92.93, -804.58) | **bench_painted (-93.64, -803.87)**, 1.00 m | 8.58 to 4.16 | 0.48 |
| 34.30 | (-73.47, -737.55) | tree_tall (-72.88, -738.53), 1.14 m | 8.30 to 4.05 | 0.49 |
| 52.02 | (-108.22, -851.90) | tree_round (-107.25, -852.49), 1.14 m | 7.45 to 3.63 | 0.49 |
| 109.00 | (-100.52, -862.36) | **bin (-100.69, -861.64)**, 0.74 m | 7.83 to 4.11 | 0.52 |
| 145.50 | (-105.53, -839.88) | **tree_round (-104.87, -840.73)**, 1.08 m | 9.07 to 4.82 | 0.53 |
| 147.35 | (-107.95, -851.62) | tree_round (-107.25, -852.49), 1.12 m | 7.16 to 3.50 | 0.49 |
| 182.63 | (-76.49, -776.51) | lamp (-77.08, -776.94), 0.73 m | 9.29 to 4.58 | 0.49 |
| 198.42 | (-111.14, -863.00) | **tree_round (-110.84, -863.99)**, 1.03 m | 5.70 to 3.15 | 0.55 |
| 208.20 | (-100.01, -861.32) | **bin (-100.69, -861.64)**, 0.75 m | 8.99 to 4.70 | 0.52 |
| 251.53 | (-110.42, -863.06) | **tree_round (-110.84, -863.99)**, 1.02 m | 8.37 to 4.09 | 0.49 |
| 303.07 | (-106.69, -851.57) | tree_round (-107.25, -852.49), 1.08 m | 7.42 to 4.30 | 0.58 |

A prop in bold is in the collider table of the 2026-12-18 decision. No stop followed a glance.

### The stop places of runs 1 and 2 in this run

| Stop place of runs 1 and 2 | This run |
|---|---|
| Stations 28 to 30, (-111, -864): tree_round (-110.84, -863.99) | 2 glances (198.42 s, 251.53 s); no stop |
| Stations 28 to 30, (-101, -865): bench, bin (-100.69, -861.64), lamp | 2 glances off the bin (109.00 s, 208.20 s); no stop |
| (-103.4, -844.8): lamp, tree_round (-104.87, -840.73) | 1 glance off the tree (145.50 s); no stop |
| Lawn next to planter 2, (-94.4, -804.4): bench_painted (-93.64, -803.87), 45 s in run 1 | 1 glance (16.72 s); no stop |
| Stations 146 to 150, about (-75, -750): food_cart, lamp, picnic_table | no contact tick; the nearest sample is 3.05 m from the food cart; the agent reports wall slides at stations 145 to 169 |
| Past the south end, (-76.08, -718.38): the curb of sidewalk `w741961718`, 17 s in run 2 | no contact tick and no stop; the nearest sample is 16.1 m from this place (the skater turned at z = -731.23) |

## Findings (no game code changed)

1. **A head-on hit of a path ledge still stops the skater dead.** Path ledge `w431795702` at station 17 stopped the skater
   from 7.5 m/s for 2.45 s. This is the designed result for a skate object, and it is not a fault of the #692 fix. The
   ledge is 8.6 m off the trail line (the agent's number).
2. **The skater loses speed on each pass.** The agent logged 52 drops of more than 3 m/s in 1 s, at stations 30 to 35,
   42 to 54, 89 to 91 and 145 to 169. The gate log has 13 glance ticks and 26 wall slide ticks for these. A glance keeps
   about half of the speed, as designed.
3. **Only the flat bar rail took a grind.** The agent reports that each line-up with path ledge `w310394974`, the dock
   ledge and the planters ended "never lined up". Runs 1 and 2 reported the same for `w310394974`.
4. **The page shows pedestrians.** `gend1.jpg` shows a pedestrian and two persons on a bench. The flag `npcs=0` of the page
   script does not remove them. `e2e/props-692.spec.js` uses `peds=0` for that.
5. **The page loaded again 9.6 s into episode 1.** The agent reports "the game is disconnected". `game1.log` has no page
   error. It has 3 error lines at its end: the page asked for the bridge after the Autopilot service stopped.

## Limits

- The run played 320 s, not the 7 to 8 min of the earlier runs. The agent reports that the slow headless game and the
  page reload used its time. The rate of stops is for 5.3 min only.
- One run. The path of the agent is different in each run. The skater did not go nearer than 16.1 m to (-76.08, -718.38) in this run.
- The stop counts of runs 1 and 2 with the 0.25 s method do not exist; the earlier page script did not log them.

## NOT verified

- A gate verdict for #564. The full Playwright suite on the cloud T4 (#519) is not a part of this run.
- The curb of sidewalk `w741961718` past the south end, and the food cart at (-75.96, -750.28), with Autopilot at the
  keys. This run has no contact there. The tests `src/sim/skate/props-692.test.js` and `e2e/props-692.spec.js` cover them.
- How long a player stands at a path ledge after a head-on bonk. The episode ended 2.45 s after the hit.
- The positions and stations in the agent's report (`run1-report.json`, kept as written). The tables above use the gate
  log and the level data only.
- The cause of the page reload at 9.6 s.
- A person at the controls, a physical phone, sound, cars, and the feel of the glance.
- The Vitest suite and the Playwright specs. This change adds no game code and no test, and none ran.

## Files

`run1-report.json` (the agent's report), `gdump1.json` (gate log, 2 segments), `analysis.json` (output of `analyze.mjs`),
`game1.log` (page console), `page.mjs`, `analyze.mjs`, `gstart1.jpg`, `gend1.jpg`, and 7 event screenshots (`g1-*.jpg`).
`g1-00` and `g1-01` are from segment 0.
