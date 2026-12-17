# Portrait intro · Pass 12 · [#464](https://github.com/William-Hill/atl-arcade/issues/464)

At 0.75 seconds the baseline wordmark crosses Nia’s face. At the capture script’s default scale, the logo also extends about 54 output pixels into the right button column. Neither scale crossed the top or bottom bands in this ride.

[Before at 0.75 s](before-native-45.jpg) · [After at 0.75 s](after-native-45.jpg) · [Before at 1 s, default scale](before-double-60.jpg) · [After at 1 s, default scale](after-double-60.jpg)

## Frame and review

Use the upper part of the frame so the logo stays still while the camera pulls away. [Layout](../../../../src/ui/intro-layout.js) and the [opt-in guide](../../../../scripts/capture-safe-zone.mjs) share CSS pixel coordinates. The issue supplies the 14% upper band and 20–35% lower range. Use 35% to allow for long captions and reserve 16% on the right as a design allowance for buttons. The dashed line marks this common working area. It is an estimate for editing, without a guarantee for any player, app version or caption length.

[Pass 1](../pass-1-first-impressions/README.md) established the title and practice controls and measured a central torso rectangle. Here the screen probe is at 0.8 m above the wheels. Estimate Nia’s head by moving up 60% of the projected 1.7 m height, slightly beyond her [1.78 m standing height on skates](../../../../src/sim/skate/body.js). Gap measures the distance down from the logo box to that head estimate. Negative values indicate vertical overlap. Projection is approximate and does not trace animated hair or the drop shadow. The [browser test](../../../../e2e/intro.spec.js) and [comparison](compare.mjs) also check clearance using 75% for a taller rider. The first frame checks geometry while the logo is transparent. Fade starts at 0.4 s and ends at 1.6 s.

| Seconds | Native gap, px | Double gap, px | Portrait phone gap, px | Native images |
| --- | ---: | ---: | ---: | --- |
| 0.0167 | -298 → 199 | -318 → 199 | -129 → 103 |  |
| 0.5 | -154 → 343 | -175 → 343 | -66 → 166 |  |
| 0.75 | -92 → 405 | -112 → 405 | -38 → 194 | [Before](before-native-45.jpg) · [After](after-native-45.jpg) |
| 1 | -10 → 487 | -31 → 487 | -2 → 229 | [Before](before-native-60.jpg) · [After](after-native-60.jpg) |
| 1.25 | 72 → 569 | 52 → 569 | 34 → 266 |  |
| 1.5 | 145 → 643 | 125 → 643 | 66 → 298 | [Before](before-native-90.jpg) · [After](after-native-90.jpg) |
| 1.75 | 204 → 701 | 183 → 701 | 92 → 324 |  |
| 2 | 235 → 733 | 215 → 733 | 106 → 337 | [Before](before-native-120.jpg) · [After](after-native-120.jpg) |

The two capture sizes both produce 1080 × 1920 images. Native uses 1080 × 1920 CSS pixels at 1×. Double uses 540 × 960 at 2×. The ordinary phone view uses 390 × 844 at 1× with touch emulation.

Centering the mark vertically in the safe rectangle would put its lower edge around y=856 at native size, below the initial head estimate at y=741. Instead the new logo box spans x=205–875 and y=346–541. This leaves 32 px before the right guide and 77 px below the upper guide. At 0.75 s the tree still shows through ATL during the fade. By 2 s the lettering sits against open sky above the bridge. The skater descends into the lower caption band by then, so a cut that needs her entire silhouette clear of captions should use the earlier view.

The comparison confirms matching camera and skater projections, opacity, landscape logo boxes, title logo boxes and ride endpoints. The original landscape logo still crosses the rider during the fade. Crowd poses and pulse animations differ between some stills. The title retains Practice park, Settings, both skaters and the facts link.

| Control view | Intro at 1 s | Title after skip | After six seconds of push |
| --- | --- | --- | --- |
| portrait | [Before](before-portrait-60.jpg) · [After](after-portrait-60.jpg) | [Before](before-portrait-title.jpg) · [After](after-portrait-title.jpg) | [Before](before-portrait-ride.jpg) · [After](after-portrait-ride.jpg) |
| landscape | [Before](before-landscape-60.jpg) · [After](after-landscape-60.jpg) | [Before](before-landscape-title.jpg) · [After](after-landscape-title.jpg) | [Before](before-landscape-ride.jpg) · [After](after-landscape-ride.jpg) |
| desktop | [Before](before-desktop-60.jpg) · [After](after-desktop-60.jpg) | [Before](before-desktop-title.jpg) · [After](after-desktop-title.jpg) | [Before](before-desktop-ride.jpg) · [After](after-desktop-ride.jpg) |

## Matched camera rides

[Baseline log](before-measurements.json) · [After log](after-measurements.json) · [Capture driver](capture.mjs) · [Provenance](provenance.json)

Headless Chromium on Apple M4 Max via ANGLE Metal, DPR 1 for the timed cases, governor off, clear weather at 14:00. Readiness counts from navigation to the loaded skater, released intro and more than ten drawn frames. Late models settle before timing. Restart the intro and measure 120 draws. Replay to take stills outside timing. Skip to the title, start the game, allow 240 draws to settle, then reset and hold push for 360 ticks. The capture clock steps by 1/60 s. The reported intervals use real requestAnimationFrame timestamps and nearest-rank percentiles. The target is 60 FPS and the average floor is 55.

| Tier and phase | FPS | p95 ms | p99 ms | Worst ms | Over 25 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Phone 390 × 844 intro | 58.54 → 56.25 | 16.7 → 16.8 | 16.8 → 16.8 | 66.8 → 150.0 | 1 → 1 |
| Phone 390 × 844 ride | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Phone 844 × 390 intro | 58.07 → 58.54 | 16.7 → 16.7 | 16.8 → 16.8 | 83.3 → 66.6 | 1 → 1 |
| Phone 844 × 390 ride | 60.00 → 60.00 | 16.7 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| High 1280 × 720 intro | 59.02 → 59.02 | 16.8 → 16.8 | 16.8 → 16.8 | 49.9 → 50.0 | 1 → 1 |
| High 1280 × 720 ride | 60.00 → 60.00 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |

Readiness in milliseconds was 2250 → 2431 portrait, 2226 → 2220 landscape and 3382 → 3521 desktop. All three settled rides reached the target in the final run. An earlier run before the skip fix had one 33.3 ms desktop ride interval and averaged 59.84 FPS. Each intro had one long interval, up to 150 ms after the change. The portrait intro averaged 56.25 FPS, above the 55 FPS floor. No layout work runs per frame. The logo gets its box at creation, restart, resize or a phase change.

In a [second portrait pair](portrait-repeat.json) the intro outlier landed on frame 2 in both runs, before the fade. It was 150.0 ms before and 133.3 ms after, with 56.25 → 56.70 FPS and 16.8 ms at both p95 and p99. The repeat ride measured 60.00 → 59.34 FPS, p95 16.8 → 16.7 ms and p99 16.8 → 16.8 ms. Worst time increased from 16.8 to 83.4 ms, one interval over 25 ms at frame 303 after the change. The front screen was already removed. The measurements cannot attribute these spikes to a particular cause.

These short samples with uncontrolled cache state cannot establish a performance trend. All measurements used Metal. No software render timings, physical phone or sustained thermal checks.

## Reproduction and limits

Use Node 24.22.2 and E2E_PORT=5392. The comparison uses the assigned integration commit `9f2f1d7b` as the before game. For local reproduction, pass a Vite root with those sources as the second argument to the capture driver. The before root used a local archive of src, tools, package.json, Vite config and entry HTML, with unchanged assets, dependencies and data linked from this worktree. In a concurrent run, serialize each command with Python fcntl.flock(LOCK_EX) on /private/tmp/atl-passes-1012.lock until its child exits.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH" E2E_PORT=5392
report=docs/art-loop/reports/pass-12-portrait-intro
node "$report/capture.mjs" before "$BASE_ROOT"
node "$report/capture.mjs" after
node "$report/compare.mjs"
npm run capture -- --port "$E2E_PORT" --shot intro --safe-zone --gpu --lead 1.66 --fps 12 --seconds 0.09 --query "quality=phone&time=14&weather=clear"
```

The full Vitest suite passed all 3,321 tests in 247 files with `npm test -- --maxWorkers=3`. `npm run build` passed with 13 claim spots and two edge markers validated. Vite warned about chunks larger than 500 kB. The capture CLI wrote a one-frame PNG and MP4 review at the default 2× scale, with settled assets and zero reported errors. For Playwright, use the project Chromium configuration with `channel: "chromium"`, `--enable-gpu`, `--ignore-gpu-blocklist`, `--use-angle=metal` and `--autoplay-policy=no-user-gesture-required`. Set `E2E_SHOTS` to a scratch directory to leave the checked-in screenshots untouched. Run only `e2e/intro.spec.js` and `e2e/phone-layout.spec.js`, one worker.

Before the HUD repair, Chromium passed **8/8 intro** and **18/25 phone layout**, including both new regressions. The seven failing HUD checks below matched the integration baseline by name and reported collision or visibility failure. The timed comparisons above isolate the intro change and precede the phone HUD repair.

### Skip gesture

A first rotation check tapped the viewport center before the held frame was ready. Moving to the visible skip prompt exposed a second problem. On the integration baseline, a 390 × 844 touch at (195, 792) sent pointer down, capture, pointer up and release to `.front-skip`, then a click to `.front-facts`. The browser opened `facts.html`. The facts link occupies the same area of the title as the intro’s skip line.

The revised test waits for the model, steps the intro to 1.6 s, rotates both ways and taps the skip text. The intro now consumes the extra portrait touch click in the capture phase. The next pointer down clears the guard and keyboard clicks still work. Two consecutive runs confirmed that the title stayed open, the original title logo returned, restarting restored the portrait intro, and a separate tap on Facts still opened the text page.

### Baseline checks

The 24 existing phone-layout cases all passed against `origin/main` at `79a060d3`, the common ancestor. Local `main` was 432 commits behind that reference. On the assigned integration commit `9f2f1d7b`, seven of those cases failed before the logo change. The WebDriver path for those cases skips the front screen entirely.

| Existing check | View | Failure on integration |
| --- | --- | --- |
| Full HUD | 390 × 844 | Balance overlaps the met-goal text |
| Full HUD | 667 × 375 | Balance overlaps the stick |
| Start hint | 360 × 640 | Hint hidden |
| Banner | 390 × 844 | Met-goal text overlaps balance |
| Banner | 844 × 390 and 667 × 375 | Goals overlap met-goal text |
| Banner | 360 × 640 | Met-goal text overlaps turn hint |

Two original intro cases also failed in the first integration run. The fast model download sometimes beat the first sampled frame. The test now holds the GLB request until it observes that first unloaded frame and retains every loader assertion. The desktop keyboard case navigated on Space in one run and missed reopening Settings in a repeat. The test now explicitly checks that focus has left the closed dialog after Escape before continuing. The new projection test failed on the original logo at 1/30 s, before the fade, with its lower edge at 1,039 px against a 675 px conservative head estimate.

### Phone HUD follow-up

The phone spec pauses rendering and forces the widest goal labels, the longest combo, a move tag and both meters. Production normally queues announcements. The test also forces the banner and confirmation together, then dismisses the banner and turn prompt. The existing allowance for the portrait banner to cover part of the HUD column remains in place.

| View | Change and measured clearance in CSS pixels |
| --- | --- |
| [390 × 844](hud-390-after.jpg) | With the banner gone, the confirmation follows the balance meter in flow. The gap moved from −18 to +6. |
| [667 × 375](hud-667-after.jpg) | The ordinary combo used to push balance 1 px into the stick. The longest combo reached 19 px into it. Reducing the row gaps and tightening the 14 px combo leaves 18 and 3 px respectively. This moved the label 5 px into the banner in the first rerun. The active banner now starts at x=252 beside the move tag. After the banner, the confirmation ends at x=397 and chips start at x=420, previously 33 px of overlap. |
| [844 × 390](hud-844-after.jpg) | The confirmation ends at x=574, 10 px before the chips. It previously reached x=601, 17 px into them. |
| [360 × 640](hud-360-start.jpg) | The beat hint is visible and the style meter ends 8 px above the push lesson. The short portrait chips wrap under the score when they return. With a banner the confirmation fits between its bottom at y=293 and the turn prompt at y=380, leaving 5 px above and 7 px below. It previously overlapped the prompt by 31 px. |

**Final Chromium run passed 33/33 in 2.6 minutes**, with 8 intro and 25 phone-layout cases. The browser logged a procedural facade fallback on some loads. The regression checks now also require a visible hint, clearance above the short portrait push lesson and clearance between both meters and the stick during and after the longest combo. No assertions were removed and no reference snapshots were updated.

No full browser suite, human playtest or independent reviewer. The practice controls are visible in the paired titles. This pass did not replay the separate practice lesson spec.
