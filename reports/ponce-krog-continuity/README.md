# Ponce City Market to Krog Street continuity, desktop part (#477)

Run on 2026-12-19. The numbers and the pictures of this report are from one run of the full spec on commit `82403bc1` of the branch: `main` at `b184a7a` merged in, plus the changes of this PR (no game code). The work started on `main` at `2e244e7f`; `main` moved 2 times during the work (camera, effects, crowd, replay and renderer changes; no change to the skate controller). The `run` field of each ride in `results.json` has the revision of its run. This report is for the headless desktop part of #477 only. The phone part (#469) and the human review are not done.

## Update, 2026-12-19: #726 is closed

The planter of the skatepark pad is now at the northwest corner of the pad, off the west entry line (`docs/decisions.md`, 2026-12-19, #726). The 12 side rides of zone 3 ran again on commit `1fefccc7` (`CONTINUITY_ONLY='^3-'`): each one is CLEAN. `3-original-entry` goes 292.0 m in 50.6 s of game time with 0 bonk ticks and an end error of 0.01 m. `results.json`, `rides.md` and the zone 3 pictures in `shots/` are from that run; the other rides and the text below are from the first run. Report of the change: `reports/skatepark-entry-726/README.md`.

## Result

The skater rides the full Eastside route from Ponce City Market to Krog Street, and back, with no break: no stop, no fall through the ground, no wall, and no art package that fails to load. Each of the 5 package boundaries can be crossed and crossed back. 67 of the 68 side path rides are clean.

Four faults were found. Each one has an issue.

| Fault | Where (local meters: x east, y up, z south) | Heading | Picture | Issue |
| --- | --- | --- | --- | --- |
| A pier of the Freedom Parkway bridge model stands in the middle of the trail. It has no collider on the trail, so the skater rides through it. It hides the skater and fills the camera. | (335.87, 25.38, 42.33), 1,068 m from Ponce City Market | Each direction on the trail (yaw -1.57 rad southbound) | [pier-south-1068](probe/pier-south-1068.jpg) · [1070](probe/pier-south-1070.jpg) · [1072](probe/pier-south-1072.jpg) · [1074](probe/pier-south-1074.jpg) | #724 |
| BRAKE and steer on the grade south of the Ralph McGill bridge does not turn the skater round. The ride `turn--275` ends 82.1 m from its planned end. The route is open: the carve turn-back at the same place is clean. | Stop at (253.28, 22.68, -268.16); end at (278.93, 22.07, -229.87) | yaw -0.894 rad (-51 degrees) at the stop | [start](shots/turn--275-start.jpg) · [turn](shots/turn--275-turn.jpg) · [end](shots/turn--275-end.jpg) | #725 |
| The mapped west entry of the Thomas Taylor Memorial Skatepark pad runs into a planter. The ride `3-original-entry` stops for 29.8 s and ends 18.44 m from the mapped end. A way round exists: `3-willoughby-to-skatepark` is clean. | (258.66, 24.31, -1.55) | yaw 0.186 rad (11 degrees) | [end](shots/3-original-entry-end.jpg) | #726 |
| On the side path `1-comparison` the follow camera goes into the leaves of a tree, and the leaves fill the view. The ride is clean. The fault came with the camera change of #722: on `2e244e7f` the same picture shows the skater. | Skater at (-48.14, 14.26, -724.73) | yaw 3.127 rad (to the west) | [1-comparison-middle](shots/1-comparison-middle.jpg) | #731 |

Update (#731): the camera fault of `1-comparison` has a fix. The line of #731 is removed from `KNOWN_VIEWS`. The picture and the tables of this report are those of the run before the fix. The pictures before and after the fix are in `reports/camera-crown-731/`.

The first fault is not a break by the rule of the ride check (the skater does not stop). The pictures showed it, and a ray sweep of the trail line confirmed it.

## What ran

All times and rates in this report are from headless Chromium with the SwiftShader software renderer. This cloud machine has no real GPU. No frame rate was measured.

| Part | Count | Result |
| --- | ---: | --- |
| Full route, Ponce City Market to Krog Street (`south`) | 1 ride, 2,043.7 m, 231.8 s of game time | CLEAN: 0 bonk ticks, 0 slide ticks, end error 0.00 m, 29 pictures |
| Full route, Krog Street to Ponce City Market (`north`) | 1 ride, 2,043.8 m, 229.6 s of game time | CLEAN: 0 bonk ticks, 0 slide ticks, end error 0.00 m, 29 pictures |
| Turn back with BRAKE and steer at z = -670, -275, 195, 470, 760, and on the Ralph McGill deck | 6 rides | 5 CLEAN, 1 BREAK (`turn--275`, #725) |
| Turn back with a carve at z = -670, -275, 195, 470, 760 | 5 rides | 5 CLEAN |
| Side paths of zones 1 to 7 | 68 rides | 67 CLEAN, 1 BREAK (`3-original-entry`, #726; its alternate `3-willoughby-to-skatepark` is CLEAN) |
| Full route with the location package files stopped (the loading fallback) | 2 rides | CLEAN. 30 files stopped. The largest difference from the loaded ride at the same tick is 0.0000 m |
| Ray sweep of the trail line, 0 m to 2,045 m | About 4,100 rays | 1 world object on the line (#724), 1 fact card (a collectible) |

The 81 rides with the packages on cover 15,072 m and 145,462 sim ticks (40.4 minutes of game time). In those rides no package was in the `failed` state, and each package that started to load was `ready` at the end of its ride. 32 packages were ready at some time.

[The table of each ride, each location and each picture](rides.md) · [results.json](results.json) · [the ray sweep](line-probe.json)

## Method

- Spec: `e2e/ponce-krog-continuity.spec.js`. Each ride is one `window.__atl.runScript(script, start)` with no reset. A side path leaves the main trail, so the side rides are the free-skate part.
- Plans: `scripts/zones/ponce-krog-plans.mjs`. The side paths and the BRAKE turn-backs are the plans of the earlier audit (`scripts/zones/continuity-routes.mjs`, PR #615). The carve turn-backs are new.
- Break rule: `src/playtest/continuity-check.js`. A stop is 2 s with no brake input and less than 1 m of movement. A fall through the ground is a position more than 1 m under the ground, no ground, or a respawn. A short ride ends more than 2 m from the mapped end. A package break is a package in the `failed` state.
- Pure check: `src/playtest/ponce-krog-routes.test.js` replays each plan in the pure controller. It finds the same 2 breaks as the browser.
- Clock: the stepped capture clock at 12 frames for each second of game time (5 sim ticks for each frame). The result does not change with the speed of the renderer.
- Settings: `?level=beltline&run=free&quality=phone&look=pbr&skater=nia&mute=1&governor=0&npcseed=1&skaters=1`. Crowd 40, pedestrians 45, moving cars 68, parked cars 450, NPC skaters 5. The ride view is 320 x 180. At 1280 x 720 the software renderer needs 2.5 s for one frame at quality `high` and 0.6 s at quality `phone`, so the rides use quality `phone` and a small view.
- Pictures: the game canvas (no HUD) at 640 x 360. The main legs have a picture at each 75 m and at the end. The other rides have a picture at the start, the middle (or the turn) and the end. All 353 pictures were looked at on contact sheets.
- Pictures: a picture that one object fills (less than 8 kB as a JPEG) fails the test, unless `KNOWN_VIEWS` in the spec names an issue for it. This rule found #731.
- Known breaks: `KNOWN_BREAKS` in the spec and in the Vitest file names each break and its issue. A new break fails the test. A known break that is gone also fails the test, so the line is removed with the fix.

## Other observations (no issue opened)

These are not breaks by the rule above. They are recorded for the owner of each area.

| Observation | Ride and place |
| --- | --- |
| On `2e244e7f` the projected skater was out of the view for 2 to 4 frames in 3 rides of zone 1. On the merged `main` no ride has such a frame. | The first run on `2e244e7f` |
| A snag with no stop on the Alaska approach. | `4-bridge-to-alaska`: 1 bonk tick and 15 slide ticks, first bonk at (115.07, 32.90, 369.24). `4-bridge-to-alaska-return`: 27 bonk ticks and 3 slide ticks, first bonk at (114.93, 32.90, 369.24) |
| The skater slides along the edge fence of the level at the end of the ride. The fence is the planned end of the map. | `7-auburn` (56 slide ticks), `7-euclid` (55 slide ticks); [picture](shots/7-auburn-end.jpg) |
| One slide tick. | `turn--275`, `turn--275-carve`, `4-steel-at-grade-access-return` (end error 0.70 m), `6-trailToEast` |
| The ride starts beside a parked car and the camera is against the car body. | `4-steel-at-grade-access-return`; [picture](shots/4-steel-at-grade-access-return-start.jpg) |
| Some crowd members show as figures with box bodies at quality `phone`. This report does not judge it. | For example [north-0675](shots/north-0675.jpg) |
| With the package files stopped, all 27 packages go to `failed`. The trail stays in view and the ride is the same. | `fallback-south`, `fallback-north` |

## Not verified

- The phone part of #477 (#469) and the human review. No person played. The five-person cold start (#266) is not done.
- The frame rate. This cloud machine has no real GPU, so the median desktop frame rate of #18 (more than 55) was not measured.
- The transfer size of the full route (less than 25 MB in #18). The dev server sends modules that are not bundled, so a measure here is not comparable. PR #615 measured 48,465,069 bytes on production at `d4d94e2b`, which is over the budget.
- Quality `high`. The rides and the pictures are at quality `phone`.
- The second skater (Marcus). Only Nia rode.
- A deployed revision. The rides ran on the local dev server.
- Other seeds. All rides use `npcseed=1`. The seed 3 overlap at Willoughby and the Freedom step of #647 were not checked again.
- Crowd yielding. The crowd bump counter was 0 in each ride. The distance between bodies was not measured.
- The shader and depth faults of PR #615 (the 46.91% grade at the Ralph McGill north landing, the Krog crossing paint). `e2e/eastside-continuity.spec.js` covers them and was not run.
- Visible objects on the side paths. The ray sweep covers the main trail line only, with people and cars off. Between two pictures of a side ride, an object with no collider can be missed.
- Video. No film of the uninterrupted ride was made; the evidence is the pictures and the samples.
- The full Playwright suite was not run. Only the new spec ran.

## Run it again

```sh
CONTINUITY_OUT=reports/ponce-krog-continuity npx playwright test e2e/ponce-krog-continuity.spec.js --project chromium --trace off
node scripts/zones/ponce-krog-report.mjs
npx vitest run src/playtest/continuity-check.test.js src/playtest/ponce-krog-routes.test.js
```

`CONTINUITY_ONLY='^3-'` rides a part of the plans. The full spec takes about 1.3 hours on the software renderer. For the ray sweep, start `npx vite --config e2e/vite-e2e.config.js --port 5199 --strictPort`, then run `node scripts/zones/ponce-krog-line-probe.mjs out.json`.
