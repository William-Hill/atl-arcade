# Reading the Eastside on the move · #637

[Matched chase views](index.html) · [Phone ride](ride.mp4) · [Credits](provenance.json)

Local comparison of `56427188` with `93640ede` on December 16, 2026. The remote main tip was still `79a060d3`. Keep pass 1's opening and discovery banners, pass 2's place audio, and pass 3's PBR planting, contact shade, light and seasonal inputs. Use clear 14:00 light on October 15 with summer foliage to match the earlier daylight review. The 18:30 preset remains opt-in.

## Chase audit and sources

**Ponce** · On the southbound line the Ford Factory grid, red brick and awnings run along the left. The market and its porch sit to the right, mostly outside the chase view. The broad lawn lets the existing curb and entry path read clearly. The discovery card identifies the building briefly. The generic peach and flower flags continue past the turn. Use the market's tower, arched openings and raised roof cap on a yellow field and pick up that color in black-eyed Susans. Leave the orange truss, existing entrance letters and storefront recesses alone.

[Tyler Lahti, November 11, 2020, CC BY-SA 2.0](https://commons.wikimedia.org/wiki/File:Ponce_City_Market_from_Historic_Fourth_Ward_Park.jpg) · [Marc Merlin, March 9, 2016, CC BY-SA 4.0, trail-side parking facade](https://commons.wikimedia.org/wiki/File:Construction_worker_finishing_work_on_the_Ponce_City_Market_facade_facing_the_Eastside_BeltLine_Trail.jpg) · [Porch and frontage sources, including Erin Sintos, April 6, 2024](../../../../assets/landmarks/ponce-trial/provenance.json)

**Historic Fourth Ward** · At Angier the pale intersecting walk and tactile edges stand out. Glass and dark mullions frame the path, but from the trail the recessed entry, park slate and water below do little to identify the turn. Mark the upper approach with the fountain over bands of water, deep teal and violet asters. Keep the existing glass elevator, stair and granite details on the park connection. The park access and the Thomas Taylor skatepark are separate destinations.

[Marc Merlin, July 20, 2015, CC BY-SA 4.0, Clear Creek Basin](https://commons.wikimedia.org/wiki/File:Clear_Creek_Basin_at_Historic_Fourth_Ward_Park_in_Atlanta,_July_2015.jpg) · [Jamie, June 28, 2015, CC BY-SA 2.0, fountain](https://commons.wikimedia.org/wiki/File:Atlanta_Old_Fourth_Ward_Park_Fountain_(19335873444).jpg) · [Atlanta Beltline, April 28, 2021, access across from Common Ground](https://beltline.org/blog/new-city-reopens-connection-between-eastside-trail-and-historic-fourth-ward-park/) · [Gateway and basin geometry](../../../../assets/landmarks/eastside-zone-2/provenance.json)

**Krog** · At Irwin there is an open crossing between industrial windows, brick bays and a deep porch. The market entrance is east of the line and its overhead letters aren't visible as you approach. Carry the pale sawtooth, steel canopy and five pendant lights up to the crossing on navy flags, with pink coneflowers. Retain the real access, edge markings, rail and the existing market model.

[LittleT889, May 12, 2020, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Krog_Street_Market.jpg) · [Krog District overview](https://www.thekrogdistrict.com/about) · [Irwin crossing, frontage and porch references](../../../../assets/landmarks/zone7/provenance.json)

The in-repo Ponce and Krog reference photos and [landmark breakdowns](../../../../assets/landmarks/provenance.json) informed silhouettes. For the park I checked the Commons descriptions, dates and licenses and used the [existing fountain geometry](../../../../scripts/zones/eastside-zone-2/bake.py). The basin photo preview was unavailable. These are original game illustrations and planting choices. They do not claim that Atlanta installed these banners or surveyed flower groupings. [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) and [4.0](https://creativecommons.org/licenses/by-sa/4.0/) apply to the linked photos. No source pixels or logos were imported.

The existing public art stays on its walls in all three stretches. No mural attribution or artist permission was established for a new reproduction. Leave that to [#106](https://github.com/William-Hill/atl-arcade/issues/106). [#319](https://github.com/William-Hill/atl-arcade/issues/319) owns lane, bike, median and sidewalk widths at Ponce, North and Freedom. [#435](https://github.com/William-Hill/atl-arcade/issues/435) owns building-specific windows, cornices, shop layouts, mural slots and kit scripts, excluding replaced landmarks. [#520](https://github.com/William-Hill/atl-arcade/issues/520) covers rule ID validation, source/runtime parity, sample placement and baseline maintenance. Only its baseline refresh is recorded as done. No new street measurements, building overrides, facts or map edits here.

## Two decisions on foot · #488

[Walking pool replay](branches.json) · [Runner](branches.mjs) · [Crowd and skater passes](passes.json)

| Decision in level metres (east, south) | Legal choices | Closest gap continuing / turning, phone | High |
| --- | --- | --- | --- |
| Willoughby (324.32, −125.82) | Continue north or take w1431135526 to the field walk at (231.71, −112.12) | 0.200 / 0.200 m | 0.200 / 0.200 m |
| West Freedom (338.37, −13.40) | Continue south or follow w186813134 west to (204.95, 57.14) | 0.600 / 1.050 m | 0.600 / 1.049 m |

Run `node docs/art-loop/reports/pass-5-atlanta-authenticity/branches.mjs /private/tmp/atl637/branches.json` from the root. Seed 1, 7 m/s, 60 Hz, 40 m in and 40 m out, rider focus. Each tier uses its normal walking pool radius and population plus the crowd. This isolates horizontal passing on the paths, excludes NPC skaters, and uses the #483 rider radius of 0.35 m. The log includes first and last positions within 20 m. No overlap or bump in eight passes. For example, phone walker 20 goes from (329.16, −113.30) to (325.98, −126.20) at Willoughby and walker 42 passes Freedom heading north from (339.91, −11.06) to (339.91, −28.34).

The walking pool follows trail, sidewalk and edge lines. The path crowd can use a connector on its own line. The sampled walkers continued on their assigned routes. No one tried to reach a destination across the branch and failed. A scripted transfer would need a new merge into those passing lanes. Leave route choice and passing alone. If destination goals appear later, compare an explicit link at the mapped endpoints before considering graph search.

The full suite ran the separate [#483 checks](../../../../src/sim/npc/line-check.test.js). The 309.5 m Willoughby line and 192.9 m Freedom connector ran both ways at 7 m/s with seeds 1–3, fresh and with a three-second warmup. Zero overlaps, blocked stops, forced turns or bumps across those 24 runs. In the 12 logged warm passes, NPC skaters braked 12 times and the smallest rider gap was 0.06 m. This narrower margin matters when considering a new crossing movement.

## Implementation and iteration

[Illustrations](../../../../src/render/eastside-posters.js) · [Atlas and garden batch](../../../../src/render/trail-gardens.js) · [Matched camera coordinates](pairs.json)

Place the illustrations on five lamps at Ponce, six by the upper park gateway and five near Irwin. The other 71 keep their original festival designs. The 0.82 × 1.64 m two-sided prints still start 2.12 m up and point away from the path. No new pole, billboard, obstacle, collider, wall or light. Both rows share the old draw and 1024 × 512 RGBA atlas (2 MiB before mipmaps). The tradeoff is 256 vertical pixels per print instead of 512. No new model, downloaded texture, shader or per-frame update. Combined source for the two runtime files grew by 4,222 bytes over the old single module, or 1,570 bytes gzipped together before bundling.

The selection after clearance changes 17 flower templates at each stop. Alternate mixed clumps, grass, shrubs, trees, root positions, scale and culling distances stay as in pass 3. The 0.78 × scale clearance test still covers the flowers. All 3,821 garden instances remain in the original prop batch, with 11,753 total instances.

[First Ponce](first-ponce.jpg) · [First Fourth Ward](first-ward.jpg) · [First Krog](first-krog.jpg)

On the first phone pass the tall Ponce letters felt cramped. The pale spray lost contrast against the lavender disk and the pale Krog gables merged into the pink. Shorten the Ponce type, deepen the violet and thicken the spray, and outline the gables. The place name comes first while the entire banner is in view. The left HUD can cover part of the drawing as it goes past. The short and repeated labels allow a second look on the other side. No independent critic, player or Atlanta resident reviewed this pass. Readability judgments are my own.

## Matched timing runs

[Intervals, endpoints and loading](timings.json) · [Playwright runner](capture.mjs)

Use Node 24.22.2, installed Playwright, local Vite on 5225, Chromium 153.0.8010.12 headless with hardware ANGLE Metal on Apple M4 Max, DPR 1. Desktop High at 1280 × 720 and touch emulation at 844 × 390 use the same host. No software renderer timings. All heavy commands use the exclusive shared Python flock separately.

For each revision and tier use a fresh page. After initial loading, reset at each station, step 110 frames to let local art start, reset again, follow the main trail with Nia and seed 1 at a target 10 m/s. Discard the first 60 of 480 simulation ticks. Measure actual animation frame intervals with one 60 Hz held step per frame, no screenshot work. Pool 420 intervals per stop for the 21 s sample. FPS is 1000 divided by mean interval, percentiles use nearest rank. Load runs from navigation through at least five frames, props, skater, initial landmark, walker and NPC skater readiness. Later streaming can continue. Cache state and shader warmup vary. A single load per page cannot demonstrate a loading improvement.

Run the following from the root with the corresponding revision served. Retain the runner when testing the earlier revision. Use separate output directories for each case. Repeat the first two commands with high in place of phone. The three illustrated frames use ticks 210, 330 and 240 respectively. The earlier baseline runner had the same inputs and timing loop, without the film-specific loader trace.

```sh
report=docs/art-loop/reports/pass-5-atlanta-authenticity
node "$report/capture.mjs" /private/tmp/atl637/after-phone phone bench -48 375 1950
node "$report/capture.mjs" /private/tmp/atl637/final-phone phone shots -48 375 1950
node "$report/capture.mjs" /private/tmp/atl637/film-phone phone film
```

| Tier | Revision | Ready / loaded (s) | Frames | Mean FPS | p95 ms | p99 ms | Worst ms | >25 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High | Before | 5.31 / 6.33 | 1,260 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| High | After | 3.46 / 4.25 | 1,260 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Phone emulation | Before | 2.80 / 3.58 | 1,260 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Phone emulation | After | 1.86 / 2.55 | 1,260 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |

Both tiers met the 55 FPS floor and 60 FPS target here. Every timing run reached the same start and end coordinates as its paired run. Separate screenshot rides produced identical player and camera coordinates at all 48 sample points per tier. Both High screenshot runs and both High benchmarks logged a 3 s facade kit warning. The timer in `facadeKitReady` can still log after the model loads. These runs did not record `__atl.level.facadeGlb.loaded`, so the active facade model is unverified. No page or console errors in these comparisons. No sustained device, thermal or physical touch measurements. [#597](https://github.com/William-Hill/atl-arcade/issues/597) still needs ten-minute Android Chrome and iPhone Safari rides with compact Marcus.

## Through ride and streaming

[Time lapse](ride.mp4) · [Load attempts, GLB sizes and positions](stream.json)

One southbound phone script starts at station −60, north of Ponce. There are no resets at the park, Freedom or Irwin. The held render clock advances at 12 Hz with five 60 Hz simulation ticks per frame. Capture every third rendered frame and encode at 20 fps for a silent 5× review. This recording includes the HUD and visible OpenStreetMap credit. It is separate from timing and cannot measure real-time stalls. The stream log records tick, metres relative to Ponce, x, y, z and crowd bump counter in each step. Package transitions are observed at these samples and may finish between them. The loader trace includes the initial Freedom spawn and Ponce warmup.

All 803 captures advance exactly 15 ticks and increase in station, through tick 12,045 (200.75 s), 2,073.6 m south of the Ponce origin and about 28 m past the market access. The last eight ticks of the planned 12,053 fall outside the recording interval. There were zero crowd bumps, page errors, failed HTTP responses or zone retries. The 30 requested Eastside packages each loaded once. Five off-route packages stayed idle. All 30 matched the byte lengths and SHA-256 digests of the local files and their adjacent provenance records. The 30 requested GLB response bodies total 22,950,780 bytes by local Content-Length. The largest, ponce-trail.glb, is 3,998,628 bytes. These are local location files only. They exclude the rest of the game, shared textures and network overhead and do not establish a public transfer budget.

[Transition sheet](seams.jpg) · The middle column shows the first sample across z = −670, −275, 195, 470 and 760 in order. The other columns are 0.75 s either side in game time. All show a continuous riding surface, skater and map credit.

**Existing sightline issue at Freedom** · The unchanged bridge piers pass between camera and skater. See the [first span](freedom.jpg) at samples 409–420 and [south span](freedom-south.jpg) at 423–434. Nia disappears behind the concrete around 415 and 427. The [earlier continuity audit](../../../../reports/eastside-continuity/README.md) also records the south support near z = 42. This is outside the three artwork areas. No bridge geometry, camera or movement changes here.

## Checks

- Node 24.22.2. Full `npm test -- --maxWorkers=3 --testTimeout=30000` passed all 3,289 tests in 242 files (51.27 s). Set LINE_CHECK_REPORT to the desired output path for the crowd evidence.
- `npm run build` passed including validation of 13 claim spots and two edge markers. Vite warned about chunks over 500 kB.
- `E2E_PORT=5325 npm run e2e -- e2e/eastside-posters.spec.js --project=chromium` passed 1/1 before and after the contrast changes. The test checks the labels sampled by both panel faces and the texture dimensions. Only this new spec and targeted in-game captures ran. The full Playwright suite was excluded.
