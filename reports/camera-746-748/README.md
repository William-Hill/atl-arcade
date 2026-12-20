# The follow camera at the east fence and at the grove pine (#746, #748)

Date: 2026-12-20. Base: `main` at `14c03d5`. Renderer of each browser run in this report: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`, headless Chromium, in a cloud container with no GPU. No hardware GPU ran.

## #746: the ride that starts 0.4 m from the east fence

The ride of `e2e/camera-pushin.spec.js`, with the held clock of the page (`__atl.capture.hold(fps)`), so each drawn frame is 1/fps s. Camera distance from the pivot (1 m over the feet).

| Frame rate | Before: first frame | Before: frames nearer than 3 m | Before: least after 5 frames | After: first frame | After: least of all frames |
|---|---|---|---|---|---|
| 15 FPS | 1.28 m | 2 (0.13 s) | 3.46 m | 5.89 m | 3.46 m |
| 30 FPS | 0.95 m | 6 (0.20 s) | 2.88 m | 5.88 m | 3.49 m |
| 60 FPS | 0.80 m | 13 (0.22 s) | 1.13 m | 5.88 m | 3.48 m |
| 120 FPS | 0.75 m | 27 (0.23 s) | 0.78 m | 5.88 m | 3.48 m |

The 60 FPS value before the correction, 1.13 m, is the value of the Metal run (1.128 m and 1.133 m).

Cause: a skater reset is a camera cut. The camera started at its goal, outside the fence. The clip put it at her back in the first frame, and the swing went to the clear side at `swingRate` (5 rad/s): about 0.22 s of wall time at each frame rate. The test skipped 5 drawn frames. That is 0.5 s with SwiftShader in real time (14 samples for 90 ticks) and 0.08 s at 60 FPS.

Correction: in the first frame after a start or a reset, the swing goes to its target at once (`src/render/follow-camera.js`, `cut`). The test skips no frame now.

## #748: the grove pine at (349.54, -67.75)

The skater stops 1.37 m from the trunk. The trunk is on the line to the camera behind her, so the camera swings.

| Code | Sightline to the trunk axis | Need |
|---|---|---|
| `e9ff6fd` (before PR #722) | 1.2043 m | more than 1.054 m |
| `ec6ce0e` (PR #722) | 0.9557 m | |
| `755abca` (PR #735) | 0.9557 m | |
| `main` at `14c03d5` | 0.9557 m | |
| This change | 1.2043 m | |

The first bad commit is `ec6ce0e` (PR #722). Its `near` exception makes a tree volume nearer than 1.2 m stop the camera ray only at the bark. The swing probes used the same ray, so the swing ended at the first offset where the bark is off the ray. The trunk clearance of #550 (the skater's body radius) was lost for a tree at the skater.

Correction: the swing probes keep the trunk clearance of a near tree (`canopyDistance(..., clearance)` in `src/sim/camera.js`, `swingRoom()` in `src/render/follow-camera.js`). The clip does not change: it stops only at the bark of a near tree, so the camera is not on the skater (#474).

Pictures (high tier, pbr look, 1280 x 720, 2 s after the stop):

- `grove-before.jpg`: `main`. The trunk is against her right arm.
- `grove-after.jpg`: this change. Ground shows between the trunk and her.

## Tests

- Vitest: 3,600 pass, 1 skipped (263 files). New: `src/render/follow-camera-blockers.test.js` (the two places with the level, the Rapier walls, the trees and the fence of the page; the fence ride at 30, 60 and 120 Hz) and 2 tests in `src/sim/camera.test.js`. The 4 replay tests fail on `main` with the values above (0.80 m at 60 Hz, 0.9557 m).
- `e2e/camera-pushin.spec.js`: pass. Fence ride 19 samples, least 3.49 m; wall slide 25 samples, least 5.90 m.
- `e2e/nia.spec.js:7`: the grove assertion (line 28) passes. The test then stopped at its 180 s limit in this container. With a local limit of 1,500 s (not in this change) the full test passed in 5.7 min. On `main` in this container the test also stopped at 180 s, after the line 28 failure.

## NOT verified

- A hardware GPU: no Metal run and no T4 run. `e2e/camera-pushin.spec.js:29` and `e2e/nia.spec.js:7` did not run with `playwright.metal.config.js` after the change.
- A person did not look at the two places on a screen.
- The other specs that use the follow camera, for example `e2e/ponce-camera.spec.js` (27 min) and `e2e/ponce-krog-continuity.spec.js`. Their Vitest replays (`src/render/follow-camera-ponce.test.js`) pass with no change of a limit.
- The other 3 tests of `e2e/nia.spec.js`.
- A tall screen at the two places.
