# Eastside tree line · Pass 14 · #288

[Compare the views](index.html) · [High pan](high.mp4) · [Phone pan](phone.mp4) · [Provenance](provenance.json)

On High, look southwest across the grass between the office buildings. The old fade removed a row of crowns in front of the skyline. The revised row recedes into the haze. At trail level the nearer trees conceal most of the difference. The [November report](../../../../reports/autopilot/lod-high-2026-11-14-report.json), [Pass 9](../pass-9-ground-and-vegetation/README.md) and [PBR direction](../../../art-direction-pbr.md) guided the checks.

| Camera | Before | After | Cards off | Cards selected before → after |
| --- | --- | --- | --- | ---: |
| Trail · High | [450 m](before-high-slope.jpg) | [650 m](after-high-slope.jpg) | [Off](after-off-slope.jpg) | 1,037 → 2,401 |
| Above the park · High | [450 m](before-high-overview.jpg) | [650 m](after-high-overview.jpg) | [Off](after-off-overview.jpg) | 1,514 → 2,989 |
| Ridge · High | [450 m](before-high-ridge-225.jpg) | [650 m](after-high-ridge-225.jpg) | [Off](after-off-ridge-225.jpg) | 1,064 → 2,253 |
| Above the park · Phone | [320 m](before-phone-overview.jpg) | [320 m](after-phone-overview.jpg) | — | 523 → 523 |

High uses a 650 m camera and 260–650 m fog. Its radial fade moves from 390–450 to 590–650 m. Phone and Low use a 320 m camera and 150–320 m fog. Both keep the 319–320 m fade. High and Phone enable cards by default. Low needs `?farTrees=1`. The iso bake, `?trees=kit` and `?farTrees=0` omit the layer. The debug `?fog=0` camera still reaches 4 km while cards stay within the tier budget. No change to cameras, fog, placement, the 180–200 m transition, the 18 High impostors, Phone hulls or other props. All 5,497 tree placements remain.

The [one-metre High trial](after-trial-ridge-225.jpg) reduced stipple against the sky. It would also cut a tree in about six ticks at 10 m/s. Fog uses view depth while the cards use horizontal radius, so trees near the sides can still have contrast at the limit. I retained the gradual transition. Some fine stipple remains at the skyline.

The pans turn 360° at (420, 63, −170), above the reported ridge to clear the roof. Both versions use the same 180 headings. Before is above after. The picks stayed constant during rotation. I saw no row switch off in the reviewed adjacent southwest frames. The eastern edge of the mapped level still shows open space beyond the fence. A longer draw range cannot add missing terrain or planting. [Camera, fade, palette and pan data](views.json) include per-frame counts of pixels differing by more than 20 grey levels in the horizon strip. From 200° to 250°, all 26 High frames changed by 4,126–6,756 pixels out of 184,320. Phone changed by 0–8 out of 65,832. Moving traffic and JPEG differences can affect those counts.

## Pale crowns

Compare [summer](after-high-overview.jpg), [summer without card fog](after-default-clear-overview.jpg), [spring](after-spring-overview.jpg) and [cards off](after-off-overview.jpg). At pixel (779, 609) the pale tree behind the pink one is a crape myrtle at (175.95, −1.76), about 274 m away. Its linear leaf RGB changes from (0.684, 0.573, 0.611) to (0.043, 0.199, 0.009) in spring. At the skyline, many silver crowns recover their green when only the cards lose fog. The material uses seasonal foliage colors. No recoloring was needed.

The original run at `01ca2416` predates the GLB atlas and the white-vertex fix in `007b5b53`. I ran its procedural `treeTemplates({season, cards:true})` and `cardColors` on all summer LOD1 variants. The white myrtle (variant 2 in that version) was nearly neutral at (0.593, 0.610, 0.568), green in spring at (0.217, 0.486, 0.103). The report lacks the exact camera poses for those frames, so individual historical trees cannot be identified with certainty.

## Cost

[Unmodified production benchmark](prop-perf.json) · High, 1280 × 720, three alternating four-second samples per camera and build. Medians below. The GPU flag requests Metal. A separate probe with identical launch arguments reported Apple M4 Max via ANGLE Metal.

| Camera | Calls | Triangles | Median FPS |
| --- | ---: | ---: | ---: |
| Spawn | 309 → 309 | 1,142,799 → 1,145,523 (+2,724) | 59.9 → 59.9 |
| Overview | 298 → 298 | 722,289 → 725,239 (+2,950) | 59.9 → 59.9 |

The single instanced draw submits two triangles per selected card, including the 10 m margin and trees outside the view. Spawn gained 1,362 cards. The overview gained 1,475. The second revised spawn sample also had one extra scene draw and 15,570 more triangles than the other two revised samples. Its source was not isolated. The benchmark’s overview is lower than the still at the same XZ position.

[Seeded rides and raw intervals](rides.json) · Headless Chromium 153.0.8010.12, M4 Max Metal, DPR 1. High at 1280 × 720 and Phone touch emulation at 844 × 390. The target is 60 FPS and the mean floor is 55. Startup shows navigation to five frames and to loaded assets in seconds, separately from the moving samples.

| Tier | Ready / loaded | Mean FPS | p95 / p99 ms | Worst ms | >25 ms | Mean calls | Mean triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High before | 4.42 / 5.29 | 60.00 | 16.7 / 16.8 | 16.8 | 0 | 384.01 | 1,165,919 |
| High after | 3.88 / 4.67 | 59.58 | 16.8 / 16.8 | 33.4 | 9 | 384.04 | 1,168,159 |
| Phone before | 1.97 / 2.75 | 60.00 | 16.7 / 16.8 | 16.8 | 0 | 189.71 | 458,045 |
| Phone after | 1.86 / 2.40 | 60.00 | 16.7 / 16.8 | 16.8 | 0 | 189.73 | 458,131 |

The [Pass 9 harness](../pass-9-ground-and-vegetation/capture.mjs) follows Nia from 225, 812 and 1,610 m at a 10 m/s target. At each stop it settles for 110 frames, resets, skips the first 60 ticks and measures 420 animation frame intervals without screenshots. All three start and end positions and final cameras matched. The mean is 1,000 divided by mean interval, with nearest-rank percentiles. The nine slow intervals fell 24–129 frames into the first measured station. A [reverse-order repeat](repeat.mjs) of that stop produced nine intervals over 25 ms on **each** build. Both averaged 58.74 FPS with 16.8 ms p95, 33.3 ms p99 and 33.4 ms worst. Both stayed above the floor. The repeat does not isolate the cause of the stalls.

The High facade timeout warning appeared on both versions, with the loaded flag true during the rides. No browser errors. The Mac cap limits conclusions about headroom. No physical phone, thermal test, software FPS comparison, independent art judge or human playtest.

## Reproduce

Use Node 24.22.2 with the installed dependencies. Set `REPORT` to this report’s absolute directory, `OUT` to a scratch directory and `BASE` to the baseline build directory. Serve the baseline at `3dfeb615` and then the revised source, restarting Vite between versions. Keep the scratch directory and the report script paths the same across runs. Keep the report scripts in a checkout with the project dependencies.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH"
export E2E_PORT=5404
locked_pass14() {
  python3 -c 'import fcntl, subprocess, sys
with open("/private/tmp/atl-passes-1315.lock","a") as lock:
    fcntl.flock(lock,fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
# In each version, serve in a separate terminal
npm run dev -- --config e2e/vite-e2e.config.js --port 5404 --strictPort
```

With `version` set to `before` or `after`, run the following from that version's root.

```sh
for tier in high phone; do
  locked_pass14 node docs/art-loop/reports/pass-9-ground-and-vegetation/capture.mjs "$OUT/$version-$tier" "$tier" bench
done
for mode in default phone; do
  locked_pass14 node "$REPORT/capture.mjs" "$OUT/$version-$mode" "$mode" pan
done
# On the revised tree only
for mode in off spring trial; do
  locked_pass14 node "$REPORT/capture.mjs" "$OUT/after-$mode" "$mode"
done
```

Build the original with `npm run build -- --outDir "$BASE"` and the revision with `npm run build`. Stop the dev server before repeating or testing. Run the remaining commands on the revision. The repeat serves the original three rendering modules directly from Git for the baseline.

```sh
locked_pass14 node scripts/prop-perf.mjs --gpu --port 5770 --quality high \
  --dist before="$BASE" --dist after=dist --cams spawn,overview --repeat 3 --seconds 4 \
  --extra '&look=pbr&time=14&weather=clear&season=summer&date=10-15&governor=0&buildin=0&intro=0&run=free' \
  --out "$REPORT/prop-perf.json"
locked_pass14 node "$REPORT/repeat.mjs" "$OUT"
locked_pass14 node "$REPORT/compare.mjs" "$OUT"
export LINE_CHECK_REPORT="$OUT/line-check.json"
locked_pass14 npm test -- --maxWorkers=3 --testTimeout=30000
locked_pass14 npm run e2e -- e2e/far-trees.spec.js --project=chromium
```

Vitest passed 3,336 tests in 248 files. The five new Chromium checks passed. No other Playwright specs ran. Chromium decoded all eleven viewer selections and played both six-second films. The production build passed with the Vite chunk-size warning.
