# Playwright suite on main, partial run (#519)

Status: partial. The full run is in `2026-12-20-full-run.md`. The owner stopped the full run at test 183 of 485, because merges to `main` were in progress. This report sorts the 35 failures of that part. The full run stays open on #519.

## Run

- Commit: `0005766a0b95e2d8abb337a688a739966486bdad` (`main`).
- Start: 2026-12-19T15:19:26Z. Stop: 2026-12-19T19:44:22Z.
- Machine: cloud container, 4 cores, 15 GB, no GPU. Chromium draws WebGL with SwiftShader.
- Command: `npx playwright test --workers=1 --trace off`.
- Result: 183 of 485 tests ran. 141 pass, 35 fail, 7 skipped by the specs. 302 tests did not run.
- `partial-run-list.txt` has the result line of each of the 183 tests.

## Frame rate of this machine

Each number is from a machine with no GPU (SwiftShader). The probe counted the drawn frames in 20 s at 1280 x 720.

| View | Frames in 1 s (no GPU) | Time to ready (no GPU) |
| --- | --- | --- |
| Greybox, toon, low | 6.4 | 1.9 s |
| Beltline, default (pbr lite, low) | 1.2 | 9.8 s |
| Beltline, toon, low | 8.6 | 7.4 s |
| Beltline, phone tier, governor off | 1.9 | 8.0 s |
| Beltline, pbr, high, governor off | 0.33 | 21.1 s |

## Result after the triage

- 8 tests: the spec was out of date or not stable. 6 are corrected here and pass now. #737 corrected the other 2 on `main`.
- 1 test: a small defect of the game. It is corrected in `src/main.js`. The test passes now.
- 23 tests: only the time limit was too short for a machine with no GPU. The limit is longer. Each one passes now.
- 3 tests: the cause is the frame rate of a machine with no GPU. No change. They fail on this machine.
- No failure stays without a cause. No test was skipped or deleted. No GitHub issue was necessary.

Each check ran on commit `0005766` with only the changed or failed spec, on the same machine (no GPU).

## Failures: cause and result

Class 1 = the spec was wrong or out of date. Class 2 = a defect of the game. Class 3 = a cause of the cloud container only (no GPU).

| Test (line in `0005766`) | Class | Cause | Result |
| --- | --- | --- | --- |
| `city-clipping.spec.js:99` nia | 1 | #692 and #696 made the tree and the lamp glance obstacles. The spec expected a stop. | #737 corrected this spec on `main` during this work. This branch has the spec of `main`. A correction of this session passed (19.4 min, no GPU) before the merge; it is not in the PR. |
| `city-clipping.spec.js:99` marcus | 1 | Same as nia. | Same as nia. |
| `combo.spec.js:65` | 1 | #327: SPIN with no direction is a Cross Step, which keeps the yaw. The spec expected a turn. | Spec corrected: SPIN with left (Toe Spin). Pass. |
| `claim-targets.spec.js:139` toon desktop | 1 | #327: TRICK in the air is a grab. Only SPIN in the air is refused. The spec waited for a refusal of TRICK. | Spec corrected: the air script presses SPIN. Pass. |
| `claim-targets.spec.js:139` toon phone | 1 | Same. | Pass. |
| `claim-targets.spec.js:139` pbr desktop | 1 | Same. | Pass. |
| `callouts.spec.js:68` phone-portrait | 1 | #246: at a low frame rate the governor loads the page again in the toon look. The spec lost `window.__atl` during the reload. The spec did not turn the governor off, as other specs do. | Spec corrected: `governor=0`. Pass. |
| `effects.spec.js:148` | 1 | The test compared the draw calls of the full frame at two times. On the high tier that number changes when late art loads (214 against 254, 262 against 254). | Spec corrected: it reads the draw calls of the effects only (0), as the adjacent test does. Pass (2.5 min, no GPU). |
| `cars.spec.js:66` | 3 | The 30 s default limit. The test needs 33 s with no GPU. | Limit 900 s for the file. Pass (34 s, no GPU). |
| `cars.spec.js:115` | 3 | The test plays 900 ticks, one tick for each drawn frame. It needs 5.7 min with no GPU. | Limit 900 s. Pass. |
| `cars.spec.js:144` | 3 | The 30 s default limit. | Limit 900 s. Pass (43 s, no GPU). |
| `build-in.spec.js:22` | 3 | The 30 s default limit. | Limit 300 s for the file. Pass (42 s, no GPU). |
| `camera-fx.spec.js:45` | 3 | The 30 s default limit. | Limit 300 s for the file. Pass (1.3 min, no GPU). |
| `camera-fx.spec.js:82` | 3 | Same. | Pass (56 s, no GPU). |
| `camera-fx.spec.js:103` | 3 | Same. | Pass (27 s, no GPU). |
| `fullmap.spec.js:14`, `:40`, `:74`, `:87` (4 tests) | 3 | The 30 s default limit. | Limit 300 s for the file. The 6 tests of the file pass (3.6 min in total, no GPU). |
| `grind.spec.js:100` | 3 | The 30 s default limit. | Limit 300 s for the file. Pass (47 s, no GPU). |
| `goals.spec.js:147` | 3 | A 10 s wait for the results screen in the test. The run end needs more frames than 10 s gives with no GPU. | Wait 120 s, test limit 300 s. Pass. |
| `goals.spec.js:181` portrait | 3 | Same. | Pass. |
| `goals.spec.js:181` landscape | 3 | Same. | Pass. |
| `hud-text.spec.js:84` | 3 | A 10 s wait for the HUD line in the test. | Wait 120 s. Pass (2.7 min, no GPU). |
| `canopy-camera.spec.js:120` | 3 | A 240 s limit for 2 rides. | Limit 900 s. The 3 tests of the file pass (7.2 min in total, no GPU). |
| `landmark-map.spec.js:237`, `:278`, `:333` | 3 | The limits of the tests. Each click waits for drawn frames. | Limit 900 s. Pass. |
| `landmark-map.spec.js:379`, `:424` | 3 | The 30 s default limit. `:424` passed alone with no change. | Limit 300 s. Pass. The 5 tests need 13.6 min in total with no GPU. |
| `bridges.spec.js:53` | 3 | A 360 s limit. The test needed 6.0 min in the full run and 5.3 min alone, with no GPU. | Limit 900 s. Pass. |
| `facade-rules.spec.js:161` | 2 | `src/main.js` did not stop the time limit of the facade kit load after the kit loaded. A page that stayed open longer than `kitwait` printed "facade kit GLB not loaded". The spec sets `kitwait=120000` and read the warning as a fallback. With no GPU each shot needs more than 120 s. The probe showed that the kit file loads in 0.8 s and the level is ready in 15.7 s (no GPU). | Game corrected: a load in time stops the timer. Pass (22.9 min, no GPU). |
| `callouts.spec.js:127` | 3 | The count-in runs on music time. At about 1 frame in 1 s (no GPU), one frame is longer than one beat, so a count-in card is not drawn. | No change. Fails on this machine. Not verified on a machine with a GPU. |
| `fact-cards.spec.js:94` | 3 | The pop-up shows for 2 s. At about 1 frame in 1 s (no GPU) it ends in one or two frames, and the test needs more than 20 ticks in 800 ms. | No change. Fails on this machine. Not verified on a machine with a GPU. |
| `intro.spec.js:114` | 3 | The test is valid only if the first frame comes before the model load ends (the spec says this). With no GPU the first frame comes later than the load. | No change. Fails on this machine. Not verified on a machine with a GPU. |

One more failure came in the checks, not in the full run: `cars.spec.js` "the phone tier shows the cars on a street". It passed in the full run. In two later runs its screenshot did not end in 300 s and in 900 s (no GPU). Cause: the governor reload of #246 (class 1, as `callouts.spec.js:68`). A probe showed the reload 15 s after the load on the phone tier with no GPU. Spec corrected: `governor=0`. Pass (19 s, no GPU).

## Not verified

- 302 of the 485 tests did not run. The full run stays for a later session, after the `playable-now` merges.
- No test ran on a machine with a GPU. All times and frame rates in this report are from SwiftShader.
- The 3 tests with no change (`callouts:127`, `fact-cards:94`, `intro:114`) have a cause that agrees with the measured frame rate, but no run on a faster machine confirms it.
- The checks ran on commit `0005766`. After the merge of `main` at `3def62d`, only the full Vitest suite ran again (3583 pass, 1 skipped). The changed specs did not run again on the merged tree.
- The `city-clipping` spec of #737 did not run in this session.
- The first test of `facade-rules.spec.js` (line 103) skips itself on this machine, because the renderer is not the renderer of the stored pictures.
