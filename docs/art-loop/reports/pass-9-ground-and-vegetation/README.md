# Eastside planting and canopies · Pass 9

[Compare the three views](index.html) · [Phone ride](phone.mp4) has the original on top. [Desktop ride](high.mp4) has the original on the left. Each pair follows Nia in three two-second excerpts at normal speed. Look at the distant tree line first, then the edge beside the flowers and the handrail. [Raw intervals and matched cameras](rides.json) · [Provenance](provenance.json)

## What changed from 3f702c2e

| Southbound stop | Phone · touch emulation | Desktop · High |
| --- | --- | --- |
| Slope south of North Ave, tick 180. The straight joins down the middle of distant phone crowns no longer catch the light. | [Before](before-phone-225-180.jpg) / [After](after-phone-225-180.jpg) | [Before](before-high-225-180.jpg) / [After](after-high-225-180.jpg) |
| Approach to Willoughby, tick 90. Compare the shrub bases on the left and the flowering myrtle above the right edge. | [Before](before-phone-812-90.jpg) / [After](after-phone-812-90.jpg) | [Before](before-high-812-90.jpg) / [After](after-high-812-90.jpg) |
| Inman Lane, tick 240. The canopy opens unevenly above the handrail. The turn, banner and rail remain visible. | [Before](before-phone-1610-240.jpg) / [After](after-phone-1610-240.jpg) | [Before](before-high-1610-240.jpg) / [After](after-high-1610-240.jpg) |

The [earlier through ride](../pass-5-atlanta-authenticity/README.md), [pass 3 close views](../pass-3-atmosphere/README.md), [PBR direction](../../../art-direction-pbr.md) and [phone cost study](../../../perf/246/README.md) guided the selection. [Trees Atlanta’s Eastside prairie](https://www.treesatlanta.org/news/the-native-grass-prairie-on-the-eastside-trail/) informed the connection between grass and flowers. [NC State’s willow oak](https://plants.ces.ncsu.edu/plants/quercus-phellos/) informed the broad overall silhouette. These are stylized plantings. No new survey, art import or changes to the other passes’ people, buildings, park, lighting, camera, banners, movement or sound.

- Draw in one side of each crown and vary the heights between branch groups using a species and variant seed. Apply a gentler change to the Blender trees before baking their existing 18 impostors. Phone still uses six cards per clump. Turn buried cards outward and keep their corners above species clearance. Fit the 60-triangle intermediate tree to the near crown cores. It uses the same filtered leaf pattern. The separate layer beyond 200 m and the toon trees keep their original representations.
- Keep all three shrub kinds, heights, roots, yaw and scale. The [first trial](trial-high-812-90.jpg) had sharp tips that appeared to float, and its mean width change reached 14.7%. Sink the revised lower rim into the slope, give the shoots four unequal side lobes, then size the distant shape for the fringe. Each detailed shrub uses 143 triangles, down from 148. The 14-triangle distant version remains.
- Preserve pass 3’s tree and shrub shade. Add lighter contact under the 2,085 flower and sedge clumps on the same 993 × 1,967 RG8 ground map. Maximum blending keeps overlaps from accumulating. The existing 1,736 shrub stamps, 5,497 trees, 3,821 garden clumps, 11,753 total prop instances, 36 kinds and pass 5 flower assignments remain. Detail switches stay at 14 m for flowers and 24 m for shrubs, with the same 58 m garden cutoff. The clearance radius remains 0.78 m times scale.

## Shape and motion checks

[Geometry check](geometry.mjs) averages twelve horizontal views of each of 18 phone tree and three shrub templates. Width error is the absolute relative change in projected width at the detail switch. Area sums the absolute projected triangle areas per template, including back faces, cut-away card corners and buried faces. This estimates overlapping geometry. It does not measure shaded GPU fragments or depth rejection.

| Shape | Mean width error | Top height error | Near area m² | Distant area m² |
| --- | ---: | ---: | ---: | ---: |
| Phone tree | 7.99% → 4.49% | 5.15% → 4.05% | 125.09 → 107.22 | 119.05 → 42.03 |
| Shrub | 5.30% → 3.32% | 0 → 0 | 4.22 → 3.49 | 1.36 → 1.60 |

The broader shrub silhouette raises the distant area estimate. The largest saving comes from removing duplicated, double-sided, intersecting tree cards. Desktop continues to bake the near mesh into the same three views. The test checks that the phone tree cores share their top and bottom across the transition. Card tips can extend beyond the core.

I saw no whole crown disappear or jump in the adjacent reviewed chase frames. Distant phone canopies still simplify and some foreground clumps still look pointed. The existing pale hillside overlay at the slope has an abrupt seam. The light-map change affects PBR turf only. Park and zone artwork are unchanged.

**Temporal detail is a tradeoff.** Count a reversal when the green channel differs from both neighboring frames in the same direction by more than 35/255. Include pixels at least 15 greener than both red and blue, exclude cuts and analyze the original JPEGs. At 640 pixels wide and fixed screen coordinates, the share rose from 2.961% to 3.344% on phone and from 3.466% to 3.578% on High. Rechecking at native size with [optical flow](motion.py) to follow moving edges gave 1.769% → 1.922% on phone (peak 3.096% → 3.318%) and 0.860% → 0.871% on High (peak 1.729% → 1.693%). This flags possible fine shimmer, especially on phone. The statistic also includes wind, people, detail crossing a silhouette, matching errors and compression. It cannot isolate shader flicker. I kept the filtered leaves and flowers intact. Inspect the original stills for fine detail. The comparison films are compressed and the High pair is scaled to 1920 × 540.

## Timed rides

Node 24.22.2, Playwright, headless Chromium 153.0.8010.12 on Apple M4 Max with hardware ANGLE Metal. The 844 × 390 mobile/touch emulator and 1280 × 720 desktop used the same GPU and DPR 1. No software renderer samples. The 60 FPS target and 55 FPS mean floor apply to the ride. Ready and loaded are separate startup observations in seconds.

| Tier | Version | Ready / loaded | Mean FPS | p95 ms | p99 ms | Worst ms | >25 ms | Mean calls | Mean triangles | Mean textures |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phone | Before | 2.79 / 3.51 | 60.00 | 16.7 | 16.8 | 16.8 | 0 | 189.72 | 458,179 | 302.03 |
| Phone | After | 1.83 / 2.53 | 60.00 | 16.8 | 16.8 | 16.8 | 0 | 189.74 | 458,132 | 302.04 |
| High | Before | 3.85 / 5.08 | 59.86 | 16.7 | 16.8 | 33.4 | 3 | 384.01 | 1,166,648 | 355.70 |
| High | After | 3.64 / 4.45 | 60.00 | 16.8 | 16.8 | 16.8 | 0 | 384.01 | 1,165,920 | 353.70 |

Both revised samples reached the cap. High’s three baseline stalls came at sample numbers 10, 13 and 19 at the first stop. These 21-second pooled runs do not establish the cause or prove a stall fix. Draw counts include the whole scene. Loading, cache and streaming vary between sessions. High logged a facade timer warning on both sides, though the facade loaded flag was true in both benchmarks. No page or console errors. The vegetation uses the same atlas sizes and batches.

Ready measures navigation through five frames. Loaded also waits for props, the player, pedestrians, NPC skaters and initial landmarks. Additional zones can stream later. Daylight at 14:00 on October 15, summer foliage, Nia, NPC seed 1, PBR and fixed quality. On the main trail at 225, 812 and 1,610 metres relative to Ponce, settle for 110 frames, reset and follow the line at a 10 m/s target. Discard the first 60 ticks and measure 420 requestAnimationFrame intervals at one 60 Hz game step each. Take no screenshots during timing. Pool 1,260 samples per tier and revision. Frame rows give milliseconds, calls, triangles and textures. FPS is 1,000 divided by mean interval. Percentiles use nearest rank.

Both versions matched the start, end and final camera for every timed segment. The separate captures matched all 216 skater and camera samples per tier. The films use ticks 180 through 298 every two ticks in each segment. Wind, traffic and people remain active. No independent art judge, real skater, physical device, thermal test or hardware fragment count. A capped Mac run cannot establish GPU headroom or sustained Android and iPhone performance.

## Reproduce

Use the [capture script](capture.mjs) from this report against each version. Set `REPORT` to the finished report’s absolute directory, `OUT` to a separate absolute scratch directory and `version` to `before` or `after`. Run from the root of the version being served. Restart Vite between revisions because the test config disables watching. For concurrent passes wrap each browser or timing child in the exclusive lock below. Use FFmpeg with libx264 for comparison.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH"
export E2E_PORT=5379
npm run dev -- --config e2e/vite-e2e.config.js --port 5379 --strictPort
```

In a second shell with the same exports and paths, run the following.

```sh
locked_pass9() {
  python3 -c 'import fcntl, subprocess, sys
with open("/private/tmp/atl-passes-789.lock","a") as lock:
    fcntl.flock(lock,fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
node "$REPORT/geometry.mjs"
for tier in phone high; do
  for mode in bench motion; do
    locked_pass9 node "$REPORT/capture.mjs" "$OUT/$version-$tier" "$tier" "$mode"
  done
done
# After both versions, write the paired evidence to an existing folder.
locked_pass9 node "$REPORT/compare.mjs" "$OUT" "$OUT"
# Optional native-size motion check with NumPy and OpenCV 4.13
locked_pass9 python3 "$REPORT/motion.py" "$OUT"
```

## Verification

- Full `npm test -- --maxWorkers=3 --testTimeout=30000` passed 3,301 tests in 244 files. The crowd test wrote its output to a worktree scratch file via `LINE_CHECK_REPORT`.
- `npm run build` passed with 13 claim spots and two edge markers validated. Vite warned about chunks over 500 kB.
- With the capture server stopped, `npm run e2e -- e2e/eastside-vegetation.spec.js --project=chromium` passed 2/2. Only this added spec ran. [Spring on High](spring-high.jpg) and [fall on phone](fall-phone.jpg) are separate fixed-camera checks of the same trail view. The browser spec also sampled the scene farther back.
- The viewer decoded both images at each stop and tier, accepted keyboard slider movement and played both six-second films in headless Chromium. Browser, timing, test and build runs used the shared exclusive lock.
