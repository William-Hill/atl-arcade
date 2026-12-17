# Pass 20 · Facade validation

[Issue #520](https://github.com/William-Hill/atl-arcade/issues/520) · [Seven review replies, local drafts](review.md) · [Measurements](measurements.json) · [Provenance](provenance.json)

## What the checks found

Seven new tests failed against the starting implementation. The source generator and game agreed on 181 of 183 matches in the test fixture. East Avenue’s w973976336 and w973976337 incorrectly selected the apartment rule offline. Both paths now match all 183, including those two rowhouses and two existing terraces. The fixture puts apartments first to catch a false positive. It compares selected footprints, style and rule reference against `loadLevel`. The source records keep the raw OSM type.

The missing digit in `w113904388` now produces an error naming that override in both paths. A split OSM relation uses an exact piece first, then its parent, then file order. Tests also cover an unknown piece, empty level and catch-all rule. Three geometry failures covered a lost porch, a missing storefront and a parapet sticking through a gable. [Review details](review.md) include the dimensions and controls. A separate pre-ship regression test caught a Victorian style rule building a roof and turret despite a mapped flat roof. The kit now respects the mapped form unless the rule explicitly overrides it.

Live and sample now use separately generated placement files. The sample selects 142 buildings. The two runs of `levelProps` returned 610 live planters and 589 sample planters. Both solves still give the same seven grindable objects and one ramp. This made a coordinate-only test insufficient. The [placement test](../../../../scripts/place-skate-objects.test.js) checks the actual buildings passed to the prop solver, regenerates the sample file byte for byte, observes the sample JSON import and loads live again. It also checks the earlier live object for mutation. The generator checks both layouts against the 26 beds and block limits. [Regeneration instructions](../../../skate-object-placement.md)

Two more regression tests failed during [PR #676](https://github.com/William-Hill/atl-arcade/pull/676) review. With no rule, two East Avenue records still said `modern-apartment`. Regeneration now changes only those two of 1,042 facade values to the game’s `shotgun-house` and keeps the raw OSM type `apartments`. On a 10 m Victorian frontage the flat porch ended at 7.2 m. Both clearance and geometry now use the full 10 m when the roof has no turret. The pitched control retains its turret.

With the empty live rule file, the source report, planting beds and live layout remain byte-identical. The [geometry check](geometry.mjs) matched SHA-256 hashes of classified buildings, body buffers, procedural kit tiles and detail tiles, including 739 roofs and 230 porches. [Pass 8](../pass-8-building-detail/README.md) / [#645](https://github.com/William-Hill/atl-arcade/pull/645) still reserves rule-tagged footprints and GLB bays at Irwin and Lake. Its sash tests passed. The four open PRs checked concerned loading, tracing and mocap. No hero entries for [#435](https://github.com/William-Hill/atl-arcade/issues/435), Guide, actor or main-loop edits.

## Four fixed cameras

[View all 16 shots](facades.jpg). Columns show live and sample before, then live and sample after. The [facade spec](../../../../e2e/facade-rules.spec.js) ran with one worker on Metal. [PR #534](https://github.com/William-Hill/atl-arcade/pull/534) refreshed the T4 references at `1db0a899`. Local runs skipped the stored comparison by design. No baseline was replaced. A repeat after the PR review fixes differed from these eight after shots by at most 42 of 921,600 pixels per image. This comparison uses the same Apple GPU on both sides, with the spec’s 0.1% live limit and 1% minimum sample effect. A pixel counts when any channel moves by more than 24 out of 255 in the original PNGs.

| Camera | Live change | Sample change | Sample effect before → after |
| --- | ---: | ---: | ---: |
| Venkman’s | 0.00423% | 0.00488% | 4.97% → 4.97% |
| Signal House | 0.00011% | 0.00043% | 18.24% → 18.24% |
| Overline | 0.00022% | 0% | 51.40% → 51.40% |
| Inman Park | 0% | 0.20681% | 15.43% → 15.58% |

The [Inman roof crop](eaves.png) shows the largest sample change, with the original above the fix. Before, a pale horizontal band crossed the gray and green slopes beside the pink house. After, both slopes meet the eaves without that strip. The live Inman view had zero changed pixels at this threshold. The three other live cameras had 39, one and two respectively. Those small differences do not establish any live building change.

The sample test passed before, after and on a quieter confirmation run. All browser jobs held the shared lock. Before the repeat, three two-second CPU samples showed 37–41% idle. The host was shared throughout. At most 46 pixels (0.005%) changed on repeat across any of the eight views, including one pixel in the Inman sample.

The first capture pass added explicit load checks before changing runtime code. High PBR shots require the active kit and successful combined landmark readiness before and after settling. A warning can fire after the kit wins its timer race. The final check ignores that specific timer message, retains checks for other timed loads and rejects missing kit state even on immediate failure. No T4, software renderer, deliberate network failure or physical phone was tested.

## Matched rides

[High before](high-pbr-before.jpg) · [High after](high-pbr-after.jpg) · [Phone before](phone-pbr-before.jpg) · [Phone after](phone-pbr-after.jpg)

The [pass 8 driver](../pass-8-building-detail/capture.mjs) ran Nia east and west across Irwin and south along the trail, PBR at 14:00 with seed 1. Headless Chromium 153.0.8010.12 used the Apple M4 Max hardware GPU via ANGLE Metal for High at 1280 × 720 and emulated touch at 844 × 390, both DPR 1. Startup times run from navigation to five frames and then to initial model, prop and landmark readiness. Later streaming can continue.

Each route gets 110 warmup steps and a reset. Skip 60 moving ticks and measure the next 420 animation frame intervals at one simulation step per frame. Pool 1,260 intervals per row, with FPS from elapsed time and nearest-rank percentiles. Still captures run separately.

| Tier | Ready / loaded ms | Average FPS | p95 ms | p99 ms | Worst ms | Over 25 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High before | 4,554 / 5,701 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| High after | 4,392 / 6,520 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Phone before | 1,937 / 2,673 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Phone after | 2,146 / 2,848 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |

Both sustained rides reached the 60 FPS target and cleared the 55 FPS floor. The timed High page reached asset readiness 819 ms later and phone 175 ms later. Startup measures load milestones only. Caches and other host work varied. One paired timing run per tier cannot establish a startup trend, thermal endurance or physical phone performance.

The [comparison](compare.mjs) matched camera, rider, tick, facade state and detail counts across all 48 moving pairs and checked the timed endpoints. Despite the three-second console warning, both High timing pages and both High still runs reported 61,356 kit instances. At tick 180, the RINK mural, divided lights and blue window return remain visible on High. Phone uses the simpler window shader and intentionally omits the kit. Crowd details in the distance can change as models stream in.

## Verification

Node 24.22.2. `npm test -- --maxWorkers=3` passed 3,379 tests in 250 files. `npm run build` passed with the existing large-chunk warning. Landmark validation found 13 claim spots and two edge markers. The production output has separate dynamic imports for the two layouts. `node scripts/building-sources.mjs levels/beltline-eastside/` regenerated the live records and report. `node scripts/place-skate-objects.mjs --check` passed. The only Playwright spec was `e2e/facade-rules.spec.js`. The visual review is the implementer’s, with separate geometry and image comparisons. The linked review notes describe the seven open threads at the time of the local review.

## Reproduce

Keep this report’s scripts and the updated facade spec for both revisions. Run from the root with the installed dependencies. Use `before` for `5e07d6ec` and `after` for this branch. Restart Vite between revisions because the E2E server disables file watching. Leave `FACADE_UPDATE` unset.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH" E2E_PORT=5420
npm run dev -- --config e2e/vite-e2e.config.js --port "$E2E_PORT" --strictPort
```

In a second terminal with the same exports, set `rev` for the revision served.

```sh
report="$PWD/docs/art-loop/reports/pass-20-facade-validation"
out="$PWD/node_modules/.pass20"
mkdir -p "$out"
run_locked() {
  python3 -c 'import fcntl,subprocess,sys
with open("/private/tmp/atl-passes-1921.lock","a") as f:
    fcntl.flock(f,fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
node "$report/geometry.mjs" > "$out/$rev-geometry.json"
FACADE_OUT="$out/$rev/facades" run_locked node_modules/.bin/playwright test \
  --config="$report/metal.config.mjs" --workers=1 --project=chromium e2e/facade-rules.spec.js
for mode in bench ride; do
  run_locked node "$report/../pass-8-building-detail/capture.mjs" "$out/$rev" "$mode" high-pbr phone-pbr
done
# Repeat once on the updated revision
FACADE_OUT="$out/repeat/facades" run_locked node_modules/.bin/playwright test \
  --config="$report/metal.config.mjs" --workers=1 --project=chromium e2e/facade-rules.spec.js
# Once both revisions are captured
node "$report/compare.mjs" "$out"
```
