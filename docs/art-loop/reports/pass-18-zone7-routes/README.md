# Pass 18 · Irwin and Krog route checks

[Issue #532](https://github.com/William-Hill/atl-arcade/issues/532) · [Route tests](../../../../scripts/zones/routes.test.js) · [Chromium replay](../../../../reports/zone7/replay.json) · [Provenance](provenance.json)

## What failed

[PR #523](https://github.com/William-Hill/atl-arcade/pull/523) moved the last Krog sidewalk point in from the map cut. The old replay still ended at z 971.772 m. On `54c915f2`, the generic planner reached z 968.054 m. The issue’s 968.07 m came from an earlier run. The [push cadence](https://github.com/William-Hill/atl-arcade/pull/548) and skater constants affect the final tick. We kept the mapped Krog line and measured the finish again.

The original verifier waited for two landmark templates. PBR now uses a Ponce GLB and loads the Krog template by proximity. Preloading Krog got the page ready, with one template, eight GLBs and zero failures. The verifier then stopped at the first approach because its clock froze the animation callbacks used by [the streaming queue](../../../../src/render/stream-budget.js). Holding the game's own 60 Hz capture clock leaves the loader running.

With Krog preloaded, a diagnostic replay of the original plans sampled frame 1, every tenth frame thereafter and the finish. It continued past failures to measure both approaches. The original generic inputs produced a 2.380 m seamToKrog endpoint error on Nia. Auburn first crossed 1.65 m at frame 1,641 and Euclid at frame 2,011. Replaying those inputs separately with Nia’s constants in Node reproduced all three browser endpoints and peak errors from the line.

As in [Zone 6](../../../../scripts/zones/eastside-zone-6/routes.mjs), the planner now uses Nia’s turn, push and collision constants. Zone 7 keeps cars off for parity with its verifier. With just the body corrected, Auburn and Euclid still drifted 3.36 and 3.20 m in the planner. Sliding sideways on the fence made progress along each diagonal. The new stops at 261 and 188 m preserve the original sidewalks and steering. The requested finish must lie inside the actual fence. Several trail plans intentionally stop before the end of a longer polyline.

## Regression check

Before the route fix, including the final tick gave 3.466 m on Auburn and 3.226 m on Euclid in Vitest. The negative fixture also found the old crossing stalled at 243.366 of 245.489 m. With the fix, the suite covers all eight plans and the historical endpoint. A separate Vite transform replaced `[-95.54, 969.2]` with `[-95.16, 972.96]` in memory. The ordinary `crossingMarketSouth` case failed on its own at target z 971.766 m, past the south fence at 969.96 m. No stored replay is involved in this test.

## Browser results

| Route | Browser peak before → after, m | Finish z, m | Inside fence, m |
| --- | ---: | ---: | ---: |
| [Krog crossing](crossingMarketSouth.jpg) | unmeasured → 0.666 | 968.100 | 1.860 |
| [Auburn before](before-auburn.jpg) / [after](after-auburn.jpg) | 11.463 → 1.495 | 968.363 | 1.597 |
| [Euclid before](before-euclid.jpg) / [after](after-euclid.jpg) | 6.091 → 0.018 | 968.854 | 1.106 |

The two approaches now finish on pavement. Their follow cameras moved with the corrected paths. Auburn has the least margin, peaking near the turn at frame 1,811. Checking every simulation tick in Vitest catches its slightly higher peak of 1.525 m. The Krog crossing covers 241.806 m over 2,625 frames, including 11 samples on `w742982445` and 177 on `w742982435`.

The [audit](audit.mjs) matched all eight sets of inputs, frame counts and distances to the current plans. All endpoint errors were zero. The seven main rides recorded zero falls, respawns, bonks and slides. The comparison covered 75.125 m in 532 frames with 264 push and 268 coast frames. The verifier found zero camera difference across the two Irwin art variants. Vite warned that the facade kit missed its 3 s load window and used procedural facades. The Zone 7 packages loaded. Facade quality was outside this check.

The replay diff includes new steering and push sequences, current camera samples, McGruder load state and the new contact counters. The spawn x, z and heading stayed fixed. Auburn and Euclid started 0.352 and 0.086 m higher on the current ground. The eight ramp probe locations and IDs stayed fixed. Four sets of heights changed, and all eight drops matched the local sampler and stayed within the original 0.035–0.16 m bounds. The west landing still resolves to `zone7-krog-west-landing`. Startup tick offsets can vary between captures.

## Matched Irwin ride

[Desktop before](before-high.jpg) · [Desktop after](after-high.jpg) · [Phone before](before-phone.jpg) · [Phone after](after-phone.jpg) · [Before data](before-rides.json) · [After data](after-rides.json)

Following [Pass 9](../pass-9-ground-and-vegetation/capture.mjs) and [Pass 15](../pass-15-car-detail/README.md), the [driver](capture.mjs) replays the same Nia inputs on both production builds. It generates the 75 m comparison separately so the old planner’s drift cannot change the workload. Camera and rider coordinates match exactly between runs at ticks 60, 220, 360 and 480 on each tier. At tick 220 Nia stays centered over the Irwin stripes and the touch controls leave her visible. The stills come from a separate ride. The builds have the same asset names and sizes, including `main-N-AyeLah.js`. No game code or art changed.

Headless Chromium 153 used ANGLE Metal on Apple M4 Max. No software rendering. The phone tier uses an emulated touch viewport at DPR 1. The first observed game frame arrived at 3,410 → 3,198 ms on desktop and 1,497 → 1,346 ms on phone. Startup covers the next 120 real animation frame intervals. After 120 draws at the spawn and 60 moving frames, the driver times 420 intervals with the game stepping at 60 Hz. Rates use elapsed time and percentiles use nearest rank.

| Tier and phase | Average FPS | p95 ms | p99 ms | Worst ms | Over 25 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| High 1280 × 720 startup | 58.07 → 57.60 | 16.8 → 16.8 | 33.4 → 33.3 | 33.4 → 33.4 | 4 → 5 |
| High ride | 60 → 60 | 16.7 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Phone 844 × 390 startup | 45.00 → 47.68 | 66.6 → 33.4 | 100 → 83.4 | 166.7 → 166.6 | 12 → 12 |
| Phone ride | 60 → 60 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |

Both sustained rides reached the 60 FPS target. Phone startup missed the 55 FPS floor both times. One short run per build on a shared Mac cannot establish a performance improvement or physical phone behavior. No real device, human playtest, live traffic, full browser suite or [#477 continuity signoff](https://github.com/William-Hill/atl-arcade/issues/477).

## Reproduction

Use the assigned worktree with installed dependencies and Playwright Chromium. For the baseline build, use the same driver with the game at `54c915f2` and label `before`. The following commands exercise the updated plans. The verifier uses Vite development mode for the art toggle. Run the server only after the production preview exits.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH" E2E_PORT=5418
export ZONE7_GAME_URL="http://127.0.0.1:$E2E_PORT/"
evidence="$PWD/docs/art-loop/reports/pass-18-zone7-routes"
work="$PWD/node_modules/.pass18"
run_locked() {
  python3 -c 'import fcntl, subprocess, sys
with open("/private/tmp/atl-passes-1618.lock", "a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
run_locked npm test -- --maxWorkers=3
npm run build -- --outDir "$work/dist"
run_locked node "$evidence/capture.mjs" after "$work/dist"
# In another terminal, serve the same worktree with Node 24 on this port
# npm run dev -- --host 127.0.0.1 --port 5418 --strictPort
run_locked node scripts/zone7/verify.mjs "$work/verify"
git diff --no-index -- reports/zone7/replay.json "$work/verify/replay.json"
node "$evidence/audit.mjs"
```

The full Vitest run passed 3,361 tests in 249 files, including 27 in the zone route file. Both builds passed with the existing Vite large-chunk warning. No Playwright specs changed. The verifier and the matched driver use Playwright directly.
