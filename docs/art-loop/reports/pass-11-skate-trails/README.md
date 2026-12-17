# Skate ATL · Skate trails through the Freedom turn

[Compare the matched frames](index.html) · [Measurements and intervals](rides.json) · [Provenance](provenance.json)

At tick 200, look along the gold edges closest to the wheels. The pale wedges between quads have closed. The right trail now reaches farther down the slope. At tick 214, both ends stay at the takeoff point and the color fades as the skater moves away.

| View | Tight carve | Jump |
| --- | --- | --- |
| Desktop close · PBR | [Before](before-high-pbr-fixed-200.jpg) / [after](after-high-pbr-fixed-200.jpg) | [Before](before-high-pbr-fixed-214.jpg) / [after](after-high-pbr-fixed-214.jpg) |
| Desktop close · toon | [Before](before-high-toon-fixed-200.jpg) / [after](after-high-toon-fixed-200.jpg) | [Before](before-high-toon-fixed-214.jpg) / [after](after-high-toon-fixed-214.jpg) |
| Desktop chase · PBR | [Before](before-high-pbr-follow-200.jpg) / [after](after-high-pbr-follow-200.jpg) | [Before](before-high-pbr-follow-214.jpg) / [after](after-high-pbr-follow-214.jpg) |
| Desktop chase · toon | [Before](before-high-toon-follow-200.jpg) / [after](after-high-toon-follow-200.jpg) | [Before](before-high-toon-follow-214.jpg) / [after](after-high-toon-follow-214.jpg) |
| Phone chase · PBR | [Before](before-phone-pbr-follow-200.jpg) / [after](after-phone-pbr-follow-200.jpg) | [Before](before-phone-pbr-follow-214.jpg) / [after](after-phone-pbr-follow-214.jpg) |
| Phone chase · toon | [Before](before-phone-toon-follow-200.jpg) / [after](after-phone-toon-follow-200.jpg) | [Before](before-phone-toon-follow-214.jpg) / [after](after-phone-toon-follow-214.jpg) |

## What broke

- The old vertex shader expanded each segment independently. Matching center lines hid the error in the straight-line unit test. The revised instance carries two absolute endpoints and their shared tapered offsets. Each join intersects the offset lines up to 90° and narrows on sharper reversals. Exact reversals pinch to a point. The 96-slot burst mesh adds one four-float attribute (1,536 bytes), with no new mesh or draw. Skip coincident tips.
- The old PBR image suggested a short trail. In the matched Freedom ride the two center lines have different lengths because the outside skate fills its sample ring faster. There is also a visible cutoff. At tick 200, the last three right-hand quad centers lay 7.63, 6.13 and 7.22 mm **under** the raised Freedom pavement. Raising the controller-relative lift from 40 to 60 mm leaves depth testing on. This trades another 20 mm of height over flat ground for clearance on this cross-slope. [Pavement check](clearance.mjs) uses the #484 triangle grid. It samples midpoints, with no guarantee for every vertex or other surface. The historical #516 screenshot used different timing and assets.
- #502 had already corrected the comment. In this checkout the baseline lost a partial tip on stopping and stopped traversing at the first unlinked sample after a restart. Older linked samples could still narrow before restarting. The revision saves the final contact and fades each disconnected run in alpha as well as width. A new run spends slots from the same ring. Expiry at 0.45 seconds of effect time or earlier reuse bounds the fade. A reset still clears it immediately. No extrapolation across air or a position jump over 3 m.
- Keep the [district color, pale center and budgets](../../../art-direction-pbr.md), #502 simulation sampling, 12 Hz snapshots and hit stop. The [earlier camera study](../pass-4-game-feel/README.md) and [planting study](../pass-9-ground-and-vegetation/README.md) informed the paired rides. The local integration from `9f2f1d7b` includes passes 1–9. Neither the first nine passes nor the parallel skater and portrait assignments require changes to the trail clock, controller, camera, character or UI here.

## Continuity and lifecycle

[Comparison script](compare.mjs) reconstructs both side vertices from the burst buffer. Pair successive quad endpoints within 1 mm, skipping degenerate tips. The metric is the largest separation of corresponding corners before projection. All 60 paired observations match on tick, state, skater position and camera position. The 584 revised joins sampled across these views and ticks had zero measured mismatch. These repeated views are of one maneuver.

| Tick 200 · both looks | Joints | Max mismatch before → after | Left / right length, both versions |
| --- | ---: | ---: | ---: |
| High | 15 | 9.10 → 0 mm | 4.505 / 4.003 m |
| Phone | 6 | 8.55 → 0 mm | 2.243 / 1.992 m |

The raised right trail clears the three sampled pavement points by 12.37, 13.87 and 12.78 mm. Both close views still show angular bends from the 0.4 m minimum spacing. Gold on pale ground is subtle in the phone chase view, especially after liftoff. No change to the palette or sample density.

Nia reaches 11.7 m/s on the last rolling tick. The two tips stay fixed during the jump. First ribbon instance alpha goes from 0.85 at tick 200 to 0.598 at 207 and 0.378 at 214. The old value stayed at 0.85 as the tail narrowed. All ribbons have expired at 229, still airborne. New trails are present at 246. Exact contact, restarts inside a lifetime, repeated teleports, wrap, reversal, clipping and #502 holds also have pure tests.

## Chase timing

Headless Chromium 153.0.8010.12 on Apple M4 Max, hardware ANGLE Metal. Phone is touch emulation at 844 × 390, High is 1280 × 720, both DPR 1. One rehearsal with stills, then a fresh script on the same page, 60 ticks of run-up and 240 consecutive requestAnimationFrame intervals without screenshots. One game tick per frame. All timed start and end positions and final camera positions matched. FPS equals 1,000 divided by mean interval. Percentiles use nearest rank.

| Tier · look | Revision | Ready / loaded ms | FPS | p95 ms | p99 ms | Worst ms | >25 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High · PBR | Before | 3633 / 3953 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| High · PBR | After | 3678 / 4153 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| High · toon | Before | 3211 / 3231 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| High · toon | After | 4374 / 4424 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Phone · PBR | Before | 1918 / 2456 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Phone · PBR | After | 2651 / 3644 | 59.75 | 16.8 | 16.8 | 33.3 | 1 |
| Phone · toon | Before | 2170 / 2350 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Phone · toon | After | 2487 / 2726 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |

All averages cleared 55 FPS. Revised phone PBR missed the 60 FPS target by 0.25 FPS, with one late interval at sample 133. Its cause is unknown. Ready measures navigation through five frames. Loaded includes the player, props and initial landmark wait. Both High PBR runs warned about the facade timer. No capture page or console errors. Startup, streaming and cache state vary. Four seconds per timed ride cannot establish long-session performance or headroom. No software renderer, physical phone, thermal run, independent art judge or human playtest.

## Verification and reproduction

- Full `npm test -- --maxWorkers=3 --testTimeout=30000` passed 3,315 tests in 246 files. `LINE_CHECK_REPORT` pointed to a scratch file. `npm run build` passed landmark validation and bundling with the existing chunk size warning.
- Only [skate-fx.spec.js](../../../../e2e/skate-fx.spec.js) ran in Playwright. All five tests passed. The phone stress run peaked at 61 of 96 instances. The phone tier at 1280 × 720 had 0.257% isolated trail fill and 0.827% summed skate fill against 1.5%. Sampled chase frames reported at most two effect draws and no clipping. The spec used the repository config with a local Chromium channel override, the three GPU flags from [capture.mjs](capture.mjs) and the revised Vite server on 5391. Its legacy reports and screenshots are excluded here.
- Use the final report scripts with each revision. Set REPORT to this directory’s absolute path and OUT to an empty absolute scratch directory. Run from each revision’s root. Start a fresh server between revisions. Run the second block in a separate shell with the same exports. Set VERSION to before or after. The shared lock serializes browser, timing, full unit and build children.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH"
export E2E_PORT=5391
npm run dev -- --config e2e/vite-e2e.config.js --port 5391 --strictPort
```

```sh
locked_trail_run() {
  python3 -c 'import fcntl, subprocess, sys
with open("/private/tmp/atl-passes-1012.lock","a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
for look in pbr toon; do
  for tier in high phone; do
    locked_trail_run node "$REPORT/capture.mjs" "$OUT/$VERSION" "$tier" "$look"
  done
  locked_trail_run node "$REPORT/capture.mjs" "$OUT/$VERSION" high "$look" fixed
done
# Once both runs have finished
node "$REPORT/compare.mjs" "$OUT"
node "$REPORT/clearance.mjs" "$OUT"/{before,after}/high-pbr-fixed.json
```

The driver skips completed captures. Use a fresh output directory to repeat. The viewer uses the original JPEGs from ticks 200 and 214 with the revision prepended to each filename.
