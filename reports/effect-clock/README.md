# Effect clock (#502)

Evidence from `e2e/effect-clock.spec.js` (headless Chromium, SwiftShader, high tier, toon look, 960 x 540).

| File | Content |
|---|---|
| `stepped.json` | With `?fxtime=stepped`: the skater and the effect clock for each tick around a grind start (50 ms hold) and a hard landing (80 ms hold). |
| `bridge-ride.json` | A ride with held keys through the Autopilot bridge, with smooth time, stepped time and `?fx=0`. |
| `e2e/__screenshots__/effect-clock-grind-start.jpg`, `effect-clock-hard-landing.jpg` | A frame in each hold. A still picture cannot show a hold; the rows in `stepped.json` are the evidence. |

The spec also loads the page with the saved setting `fxTime: "stepped"` in `localStorage` (key `atl.settings.v1`): the effect clock is in the stepped mode. With `?fxtime=smooth` added, the clock is smooth. This test writes no file.

## Bridge ride

W for 50 ticks, F (grind, no balance input) for 120 ticks, then two hops. In each of the 3 runs: 325 ticks, snaps at ticks 56 and 129, 1 fall at tick 184, landings at ticks 113, 191, 236 and 291, moves at ticks 104, 129, 236 and 291. The position and the speed of each frame are equal.

The points are not equal from run to run (82, 131, 82). A key press starts the beat clock, and the beat bonus of a move comes from the audio clock. The test does not compare the points. `?hitstop=0` turns the PERFECT hit stop of the sim off for this ride, because it also comes from the audio clock.

## Not verified

- The Autopilot agent service did not run. The ride used the bridge ops in the page (`window.__autopilot.handle("key", ...)`).
- No person looked at the stepped time or the hit stop in motion. No physical phone.
- The hold of the skate trails ran in Vitest only (`effects-view.test.js`, `skate-fx.test.js`). The rides of this spec do not get to the trail speed of 8.5 m/s.
- The pbr look and the phone tier did not run in this spec.
