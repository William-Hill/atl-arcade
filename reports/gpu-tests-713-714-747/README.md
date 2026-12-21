# The e2e tests that fail on a hardware GPU (#713, #714, #747)

Date: 2026-12-20. Base: `main` at `b3e5c1d`. Source of the failures: the Metal run of 2026-12-20 (`reports/playwright-519/2026-12-20-full-run.md`) and the issues #713, #714 and #747.

Renderer of each run in this report: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`, headless Chromium of Playwright, in a cloud container with 4 cores and no GPU. No hardware GPU ran. Each "reproduced" below is a reproduction of the hardware behavior with the software renderer, not a hardware run.

## The 3 methods

1. **A renderer name.** `e2e/renderer-name.js` changes the answer of `gl.getParameter(UNMASKED_RENDERER_WEBGL)` in the page. With the name of the Metal run, `src/render/quality.js` gives the auto tier `high`, as on the Mac. SwiftShader still draws each frame.
2. **A read with no drawn frame between.** With a hardware GPU the page is idle between 2 frames, so a read of the test comes before the next frame. With SwiftShader the page is always in a frame, and each read waits for it. The reproduction does the change and the read in one page task, or holds the page clock (`__atl.capture.hold(60)`) and steps 0 frames.
3. **A forced tier.** `quality=high` on SwiftShader gives the high tier scene: the frames are slow (about 1 in 1 s), but the pixels and the meshes are those of the tier.

## Results

| Test | Method | Before | After |
|---|---|---|---|
| `settings.spec.js:23` | 1 | The auto tier is `high`; the test expects `low` | The test sets a software renderer name: `low` on each computer |
| `settings.spec.js:90` | 1 | "High" is the tier that runs, the status is "Saved. Applied.", `#settings-reload` stays hidden, and the click waits for the 180 s limit | Same correction. A new test covers the hardware name |
| `landmarks.spec.js:163` (ring before the zone) | 2 | In one task after the reset: `rings: 1, visible: true` | The test waits for 1 drawn frame |
| `landmarks.spec.js:163` (`meshes`) | 1, 3 | The high tier has 2 meshes (the rings and their fade cones) | `quality=low` |
| `landmarks.spec.js:324` | 3 | See the table of the gold share below | `quality=low`, and a new test for the high tier |
| `landmarks.spec.js:358` | 2 | Held clock at 60 FPS, 0 frames between the reset and the cost: `rings: 1`, 27 and 28 draw calls. With 1, 2 or 3 frames: `rings: 0`, 35 and 35 | The test waits for 1 drawn frame |
| `claim-targets.spec.js:139` (desktop) | 3 | High tier, toon: 3 red pixels with the cone, 0 with the band alone | `quality=low` for the desktop |
| `landmark-map.spec.js:105` | reasoned | The pulse of a claimed icon lasts 0.7 s of real time (`ICON_PULSE`) | The test waits for `state.pulsing === 0` |
| `story-cards.spec.js:299` | 2 | In the task of the tap: `claimed`. One task later: `unknown`, and the status "Progress reset." | The test waits for the status text |
| `style-pass.spec.js:84` (high), `a11y.spec.js:178` | 2 | A render hold in the task that first sees `goals.shown`: the teach card stays under the results screen, and axe-core gives `color-contrast (serious): .teach-icon.teach-icon-key:nth-child(2)`, the error text of the Metal run. With 2 drawn frames before the hold: no violation | `settle()` before each hold and each scan |
| `style-pass.spec.js:84` (phone) | reasoned | The load screen fades for 0.35 s and leaves the page after 0.4 s (`src/ui/loader.js`, `index.html`) | The test waits until `#loader` is out of the page |
| `skater-blend.spec.js:20` (Nia) | see below | The mean of 300 frames | The median of 300 frames, limit 1 ms |
| `phone-tier.spec.js:53` | measured | The page loads again 7.9 s after the ready state with SwiftShader; `window.__atl` is not defined for about 5 s | `look=toon`: no look rung, no reload |

## The gold share of a ring on the high tier (`landmarks.spec.js:324`)

Toon look, the camera of the test, SwiftShader. A "ring pixel" is a pixel that a draw with the rings changes by 24 or more. The limit of the test is a gold share of more than 0.3.

| Spot | Low tier | High tier, band and cone | High tier, band alone | High tier, cone alone |
|---|---|---|---|---|
| `ponce-de-leon-bridge` | 0.62 | 0.093 | 0.643 | 0.014 |
| `ralph-mcgill-bridge` | 0.47 | 0.101 | 0.476 | 0.059 |
| `telephone-factory-lofts` | 0.54 | 0.239 | 0.579 | 0.095 |
| `historic-fourth-ward-skatepark` | 0.56 | 0.520 | 0.572 | 0.386 |

The Metal run gave 0.093 (toon) and 0.130 (pbr) for `ponce-de-leon-bridge`. The high tier value with SwiftShader, 0.093, is the same value.

The band of the ring has the same gold share on the two tiers. The fade cone of the high tier (`RINGS.cone`, an additive light of 3 m with an alpha of 0.2) changes 7 times more pixels than the band, and most of them are not the gold of the band. No pixel was red in the 4 pictures.

An agent examined the high tier picture (`e2e/__screenshots__/landmarks-toon-high-ring-gap.jpg`): the ring is a thin gold line on the ground, and the cone is a soft gold light over it. The ring reads as gold. No person examined the picture.

## The red pixels at the skatepark pad (`claim-targets.spec.js:139`, desktop)

High tier, toon look, the follow camera of the test, SwiftShader:

| Draw | Changed pixels | Gold share | Red pixels |
|---|---|---|---|
| Band alone | 28,096 | 0.598 | 0 |
| Band and cone | 175,808 | 0.435 | 3 |

The 3 red pixels are at (640, 317), (621, 331) and (617, 346), on the skater in the middle of the screen. Their colors without the rings are (191, 111, 82), (113, 57, 62) and (159, 91, 74): the skin of the skater. 2 of the 3 are red by `isRed()` without the rings also. The cone lights the skater who stands in the pad outline. The ring is not red.

## The governor of pbr lite with a 1 ms budget (`phone-tier.spec.js:53`)

`nextRung()` in `src/render/governor.js` with `jump: true` goes to the first lower rung that can reach the budget. No pixel ratio rung reaches 1 ms, so the first step is the last rung: the toon look, which is a reload (#246). This occurs on each renderer.

| Renderer | Time from the page start of the governor to the reload |
|---|---|
| 60 FPS (a pure replay, `src/render/governor.test.js`) | 4.5 s: 3 s warmup, then 90 frames |
| SwiftShader (measured in the page) | The reload came 7.9 s after the ready state |

After the reload, the toon page went to rung 1 (pixel ratio 1.25) 10.5 s after its ready state. So the test passed with SwiftShader only when no read came during the reload.

## The IK cost (`skater-blend.spec.js:20`, Nia)

`__lab.ikCost()` gave the mean of 300 frames. The Metal failure (1.07 ms, limit 1 ms) came in 1 of 3 runs at a load average near 18. The lab now gives `{ count, mean, median, max }` (`src/viewer/cost-stats.js`, pure), and the test uses the median with the same 1 ms limit.

Measured in this cloud container (4 cores, a slower CPU than the Mac), Nia, 5 calls of `ikCost()` for each row. The first call of a page is slower (2.6 ms) and is not in the ranges.

| Load | Mean of 300 frames | Median of 300 frames | Longest frame |
|---|---|---|---|
| None (load average 1.1) | 1.56 to 1.86 ms | 1.5 to 1.6 ms | 2.0 to 3.4 ms |
| 16 busy processes | 1.62 to 1.95 ms | 1.4 to 1.8 ms | 7.5 to 14.5 ms |

- The load makes long frames (7.5 ms to 14.5 ms). They move the mean. They do not move the median.
- The load also makes each frame slower, and the median follows that part. The median is more stable than the mean, but it is not independent of the load.
- In this container the cost is 1.5 ms with no load, so `skater-blend.spec.js:20` (Nia) fails here before and after the change: 1.73 ms (mean) on `main` at `b3e5c1d`, 1.5 ms (median) on the branch. The Metal run of 2026-12-20 passed this test with the mean. No Metal value of the median is known.

## Tests that fail in this container before and after the change

| Test | `main` at `b3e5c1d` | Branch | Cause |
|---|---|---|---|
| `skater-blend.spec.js:20` (Nia) | Fail, 1.73 ms | Fail, 1.5 ms | The CPU of the container: the IK cost is over 1 ms with no load |
| `skater-blend.spec.js:20` (Marcus) | Fail, 0.007 | Fail, 0.007 | #700 (not in this work) |
| `settings.spec.js` "phone width" | Fail, the 180 s limit | Pass, 36 s | The default look (pbr lite) draws about 1 frame in 1 s with no GPU. The test now gives `look=toon`; its menu is DOM |
