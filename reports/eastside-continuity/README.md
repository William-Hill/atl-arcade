# Eastside Trail desktop audit · #477

At `d4d94e2b`, the 2,045.54 m Ponce City Market to Krog District line passes #18's desktop median FPS gate in both directions at **58.8 FPS**. Public cold transfer exceeds the 25 MB gate by **23,465,069 bytes** using the repo's CDP metric. The route still has local collision, camera and depth faults.

## Original loopback benchmark

Windows Chrome 156.0.8078.47, headless Playwright, ANGLE NVIDIA Tesla T4 Direct3D11, Vite production preview on loopback. High PBR, full post, 1280 × 720 at DPR 1, fixed quality, normal follow camera, free skate, muted, Nia, seed 1. The scene had 40 crowd members, 90 pedestrians, five loaded NPC skaters, 68 moving and 450 parked vehicles.

| Leg | Wall time | Scored frames | Median FPS | Mean / p95 ms | >50 / >100 ms | Worst frame, end time, station from Ponce |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| South, cold page | 233.4334 s | 12,211 | 58.8 | 19.1 / 33.1 | 49 / 12 | 416.3 ms at 02:29.8502, 1,307.32 m |
| North, same page | 229.6501 s | 11,069 | 58.8 | 20.7 / 34.0 | 20 / 1 | 134.0 ms at 00:00.150, 2,045.54 m |

The page reached `atl:first-frame` at 24,600.4 ms from navigation. Loading starts at the usual Freedom spawn. The clock for each leg starts with the scripted reset after the models settle. Each leg uses one input sequence without resets, screenshots or video. `frameStats` skips the first five samples per leg. The stall counts and worst ten per leg include them. North's worst after those five was 82.9 ms at 01:44.0495, station 1,123.46 m. Timing comes from the game's frame clock, paired with positions from the recorder. These are single traversals. The cold start and load times depend on this host.

The original local trace predates the player assertion. It records the requested Nia run without `meta.player`. It also used Playwright's page-level `networkidle`, which can resolve on an earlier idle period. The public rerun below checks the player and waits for fresh network quiet after each leg.

CDP summed `Network.loadingFinished.encodedDataLength` with cache disabled from navigation to Krog. All 171 responses succeeded. South transferred **60,757,411 bytes**. Returning on the same page added zero bytes. GLBs account for 53,537,400 bytes, including 36,086,584 bytes across 30 location files intercepted in the fallback pass. The other major groups were WASM (3,275,077), WebP (1,932,140) and JS (1,121,171). This includes spawn, player, props and the whole main route. Independently restarted side tests are excluded from this sum.

| Largest responses | Encoded bytes |
| --- | ---: |
| ponce-trail | 5,229,759 |
| skater-transfer | 4,849,259 |
| ralph-mcgill-bridge | 3,091,963 |
| rapier_wasm3d_bg | 3,082,381 |
| mariposa | 2,292,303 |
| inman-village | 2,084,183 |
| skater-npc (DHGYv-NK) | 2,067,327 |
| irwin-krog | 1,893,039 |

[Full HTTP inventory, worst frames and coordinates](benchmark.json) · [Browser geometry samples](geometry.json)

## Public production benchmark

Two fresh Chrome runs on [the public deployment](https://skate-atl.vercel.app/) loaded `/assets/main-DyvU5uhX.js` with the same 171 response paths and multiplicities as loopback. The final run verified `meta.player = nia`, the bundle, Tesla T4 D3D11, high PBR and the same population and camera settings as above. First frame took 23,012 ms. The PR preview returned HTTP 302. CI's smoke job accepted the protected preview and skipped its browser steps. The geometry spec ran locally. The public benchmark used a separate Playwright browser.

| Leg | Wall time | Scored frames | Median FPS | Mean / p95 ms | >50 / >100 ms | Worst frame, end time, station from Ponce |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| South, cold page | 233.3668 s | 11,278 | 58.8 | 20.6 / 33.9 | 66 / 10 | 366.3 ms at 02:29.7660, 1,307.32 m |
| North, same page | 229.5835 s | 10,872 | 58.8 | 21.1 / 33.9 | 22 / 0 | 99.9 ms at 00:00.1171, 2,045.53 m |

The southbound stall recurred at the same station as on loopback. North's worst after the five startup frames was 66.9 ms at 00:50.2672, 1,602.77 m. Each leg completed before its network wait. The script tracks HTTP request IDs from dispatch, including requests awaiting headers, through completion. It requires zero pending requests and a fresh second of quiet after movement or the last network change, whichever is later. This added 1,006 ms at Krog and 1,010 ms at Ponce outside the frame clock. The return added zero bytes.

| Responses | Loopback CDP bytes | Public CDP bytes | CDP reduction | Public encoded body bytes |
| --- | ---: | ---: | ---: | ---: |
| 80 GLBs | 53,537,400 | 43,308,829 | 10,228,571 | 43,269,917 |
| 2 WASM | 3,275,077 | 1,194,194 | 2,080,883 | 1,192,861 |
| 89 other | 3,944,934 | 3,962,046 | −17,112 | 3,945,885 |
| **171 total** | **60,757,411** | **48,465,069** | **12,292,342** | **48,408,663** |

CDP counts 56,406 bytes of response overhead above Navigation and Resource Timing's `encodedBodySize`. Both public runs matched the independent body inventory exactly, **23,408,663 bytes over budget** even before overhead. The first pass counted 48,465,090 CDP bytes, 21 more than the final pass. All 171 final responses returned HTTP 200 over HTTP/2. Chrome received 128 with Brotli and 43 with identity encoding. Brotli covered all GLBs and WASM. Their uncompressed local files totalled 53,515,240 and 3,274,523 bytes respectively, counting the two fetches of `ledge_planter`.

The largest public bodies were Ponce Trail (4,302,550 bytes), Ralph McGill Bridge (2,832,074), skater transfer (2,318,388), Mariposa (1,794,856) and Inman Village (1,755,179). Rapier WASM accounted for 1,132,299 bytes. The one `geo-mesh-worker-BGe_pMtl.js` response contributed 47,335 body bytes and 47,508 CDP bytes inside the JS total. The game imports that module with `?worker&inline`. Chrome started four distinct blob workers for the two mesh shards, far terrain and props. Four more workers shared another blob URL. The browser reported no level worker failure or additional HTTP worker script.

[Public inventory, worker counts and worst frames](benchmark-public.json) · [Local inventory](benchmark.json)

## Route and references

Stations follow the [baseline polyline](../eastside-baseline/replay.json) in both directions. The [seven-zone roadmap](../../docs/games/2026-12-03-skate-atl-world-roadmap.md) and [Atlanta Beltline access guide](https://beltline.org/parks-trails/eastside-trail/) set the review order. The links below point to each package's placement and real-world source records. Zones 5 and 6 share the same north–south band.

| Zone and reference | Paths checked in addition to the through ride |
| --- | --- |
| [1 · Ponce and North Avenue](../../assets/landmarks/eastside-zone-1/provenance.json) | Ponce, North Avenue approaches, bridge and underpass |
| [2 · Angier and Historic Fourth Ward Park](../../assets/landmarks/eastside-zone-2/provenance.json) | Angier Springs, park entry and return, lower loop, Ralph handoff |
| [3 · Ralph, Thomas Taylor and Freedom](../../assets/landmarks/eastside-zone3/provenance.json) | Willoughby to the [skatepark](https://beltline.org/parks-trails/thomas-taylor-memorial-skatepark/), pad, bank, trail return, field, East Avenue ramps and Freedom connector |
| [4 · Bernina to Highland](../../assets/landmarks/eastside-zone4/provenance.json) | Inman, Alaska and crossing, Bernina, Steel at grade, Freedom Park to Sampson and Montag, both ways |
| [5 · West blocks](../../assets/landmarks/eastside-zone-5/provenance.json) | Dobbs and McGruder both ways, Sampson crossing and Krog seam |
| [6 · East blocks](../../assets/landmarks/eastside-zone-6/provenance.json) | Inman Curve and house walks, east connection both ways, Lake Avenue and crossing, Ashland |
| [7 · Irwin and Krog](../../assets/landmarks/zone7/provenance.json) | Market crossing and canopy, south trail, [Studioplex](https://www.tsw-design.com/portfolio-items/studioplex-beltline-retail-townhomes/), Auburn and Euclid |

## Matched review

Each row shows Nia with streamed art, Nia with location files blocked, then Marcus with streamed art. The [station index](stations.csv) records each shot's actual distance, time and surface. Each of the 29 marks per leg falls within 0.5 m, including both endpoints.

| Direction | First ten | Next ten | Last nine |
| --- | --- | --- | --- |
| South | [0–675 m](south1.jpg) | [750–1,425 m](south2.jpg) | [1,500 m–Krog](south3.jpg) |
| North | [Krog–1,425 m](north1.jpg) | [1,350–675 m](north2.jpg) | [600–0 m](north3.jpg) |

[Seven side-path pairs](branches.jpg) · [Camera failures](visibility.jpg) · [160 replay results](routes.csv) · [Full-size evidence and uninterrupted film in the session](https://app.devin.ai/sessions/98b40a50e92f4ac798474a636b36f91a)

* Both skaters completed both legs without bonks, slides, falls, respawns or projected camera exits. On the northbound line Nia registered soft bumps at 1,120.14 m (104.367 s) and 175.52 m (210.100 s). Marcus bumped near 176.82 m (208.733 s). Check the first northbound bend after Freedom and the North Avenue bridge for space to yield. Southbound Marcus passed pedestrian 27 within 0.114 m at station 587.12 m (66.700 s).
* Both returned across z = −670, 195, 470 and 760 and completed the northbound deck turn. Both missed the downhill turn at z = −275. Marcus missed by 83.17 m with one slide tick at (281.30, −232.20), 20.250 s.
* The Nia side sweep covers 68 plans including comparison passes, repeated approaches and the alternate park entry. All 35 location GLBs were requested in the sweep, versus 30 on the main and turn runs. Each failed-load replay aborted the same package requests while retaining the base world. Every recorded skater position, camera position and ground ID matched exactly across 15,376 main and turn samples plus 20,803 side samples. Review the skyline at Ponce, rail and deck at Ralph, Freedom piers, Highland and Krog frontage. Fallback keeps the trail visible but loses these location details and leaves some blocks in deep shade.
* The southbound film contains 6,954 consecutive rendered frames, 231.800 s at 30 Hz. Capturing took 608.061 s including readbacks, disk writes and stills. The stage video shows the production follow camera, with HUD in the stills. Earlier overlapping captures lost the rendered scene or crashed. The replacement film passed a per-frame decode and full-image contrast check. The final manifests recorded zero page or console errors.
* **Check the minimap after extended fallback play** (inconclusive). In the long failed-load sweep the minimap went blank except for its arrow from `3-willoughby-to-skatepark` at 0.083 s, (320.45, −139.27), through the remaining 174 stills. The isolated fallback repeat of the original entry, alternate entry and Inman curve showed map tiles in all 13 stills. Repeat the full sequence in isolation before attributing the loss to a package. The sweep overlapped other GPU capture work.

In the route table, metres are travelled XZ distance, so cutting bends shortens the line slightly. Replay error compares the browser finish against the simulation prediction. Target XZ error uses the earlier mapped endpoint where available. For the original park entry the drift was recomputed from the captured positions against the original line after fixing a shared-array mutation in the planner. The proximity and contact tables give sample times, with up to one sample interval of uncertainty. Main-route observations use station from Ponce. Other observations use distance from that ride's start.

## Findings and proposed issue text

Use the ride names with `ONLY` below. Times start at that ride's first input. Positions are local metres (x east, z south). The [observations](observations.csv) give the surface, time, station or distance into each ride, and 3D position. Each contact counter counts simulation ticks. A sustained contact can produce many ticks.

* **Reduce cold Eastside transfer and investigate streaming stalls** (#18, #477, opening frames related to #613). Reproduce with `bench`. Inspect the local 267.1 ms and 416.3 ms frames around 1,304–1,307 m and the first push near 0 m. Trace decoding, upload and shader work before attributing stalls to a particular file. Recheck the public byte inventory against 25,000,000 bytes.
* **Keep the follow camera clear of the North Avenue approach** (zone 1). Take `1-approach` west around (−46.77, −724.68). At 60 Hz the projected skater leaves the frustum for 11 samples (12.233–12.400 s) and the camera cuts into the model. Reverse on `1-return` near (−39.72, −724.36) at 9.633–9.783 s, or use `1-comparison` at 5.217–5.400 s. Check both directions with and without the package.
* **Smooth the Ralph McGill north landing** (zone 3, [F1](../zone3-geometry/README.md), #611). Ride `south` to 675.89 m, 01:17.267. Probe the deck `w83291376` from (213.528, −316.633) to (214.169, −315.865). The height drops 0.469089 m over one metre, **46.91%**. Normal Y is 0.95783, below the 0.97 ramp threshold. Regrade and repeat the 25 cm sweep in both travel directions. The scoped test caps regression at the measured envelope.
* **Let a stopped skater turn uphill south of Ralph** (zone 3). In `turn--275`, ride south past z = −275 and brake at (253.3, −268.2). Hold brake and steer through a half turn, then push. Nia moves south again and bonks near (281.4, −232.5) at 19.733 s in the 60 Hz replay. The route ends 81.57 m from the intended return, with 17 bonk ticks. In `ralph-deck`, approach from the south and turn on the deck at (236.6, −289.3). Nia recrosses and ends within 0.26 m. Check the heading through the brake release on the grade.
* **Clear the Willoughby west entry into Thomas Taylor** (zone 3). Replay `3-original-entry` from the main trail. At 47.417 s, 273.41 m in, Nia snags on the park pad at (258.68, −1.55), registers 1,397 bonk ticks and finishes 18.44 m short. Check the pad solids against the earlier mapped entry. `3-willoughby-to-skatepark` takes the same approach via (254, −2), (259, −4), (268, −7) and finishes 0.11 m from target. Test the line separately from NPC clearance (#483).
* **Clear the Freedom Parkway support from the skate line** (zone 3). On `south` the centreline runs through a visible pier near (335.86, 42.20). The pier hides Nia at least from frames 3648–3672 (02:01.600–02:02.400, stations 1,069.03–1,076.33 m), then fills the follow camera. She keeps rolling with zero bonks. Align the visual support, collision and camera clearance. Check the video here even when the projected skater is in bounds.
* **Remove the Alaska approach snag** (zone 4). Follow `4-bridge-to-alaska` west. Sliding starts at (122.42, 369.32) at 4.750 s and the first bonk is at (115.11, 369.24) at 6.083 s. Reverse on `4-bridge-to-alaska-return` at (114.95, 369.24), 15.583 s. Both pass through with seven bonk ticks each and 25/14 slide ticks. Check the clearance between the deck and approach surfaces.
* **Check pedestrian yielding at close passes** (related #483). Replay `6-lakeAvenue` near (191.38, 661.26) at 31.417 s. Pedestrian 48 gets within 0.111 m in plan. The CSV lists the closest sample in each encounter under 0.55 m with a vertical difference under 1 m. Verify body separation directly. The crowd uses its own soft-bump counter. Reproduce bumps on `3-freedom-to-south-seam` at 17.417 s, `3-willoughby-street-to-field` at 21.167 s and `5-mcGruderWest` at 2.917 s.
* **Expose the Krog crossing paint at the sidewalk** (zone 7, #611, related #484). Follow `7-crossingMarketSouth` at 11.167–11.250 s near (−97, 807.3). Six of 134 crossing-bar triangle centres lie **7.082–7.161 mm** under `Trail_Z7_cast_sidewalk`. Fit the bars to the upper surface and repeat the world-space probe. The crossing remains readable from farther back.
* **Mask the southern map cut at the barricades** (zone 7, [open edge](../zone7/README.md)). Skate `7-auburn` to (−410.92, 969.67) at 39.833 s or `7-euclid` to (330.30, 969.66) at 30.083 s. The barrier slides the skater along the boundary for 56/55 ticks. A pale void shows beyond it. Keep the boundary legible and cover the view beyond.

Two other glancing contacts cleared without a bonk. `4-steel-at-grade-access-return` slid at 0.583 s near (303.95, 317.17) and ended 0.61 m from the simulated finish. `6-trailToEast` slid for one tick at 4.083 s near (20.12, 501.89). Recheck line clearance at these two entries when reviewing the wall slides.

## Reproduce

Use Node 24 with LF checkout. Run `npm run build` and serve `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`. Set `CHROME` to the Windows Chrome executable. Run these individually, with the benchmark on an otherwise idle GPU.

```sh
EASTSIDE_URL=https://skate-atl.vercel.app/ EXPECT_BUNDLE=main-DyvU5uhX.js \
  CONTINUITY_OUT=reports/capture/production node scripts/zones/continuity.mjs bench
node scripts/zones/continuity.mjs bench
node scripts/zones/continuity.mjs loaded
node scripts/zones/continuity.mjs fallback
node scripts/zones/continuity.mjs sides
node scripts/zones/continuity.mjs sides-fallback
node scripts/zones/continuity.mjs loaded marcus
node scripts/zones/continuity-summary.mjs
npx playwright test e2e/eastside-continuity.spec.js --project=chromium
```

The first command targets the public deployment and stops on a different main bundle. It writes `nia-bench.json` and both frame logs under `reports/capture/production`. Use the manifest as `benchmark-public.json` for the live report. The other commands default to loopback and `reports/capture/continuity`. The summary script copies its local benchmark to `benchmark.json`.

The capture manifests include screenshots, per-shot package states for zones 2–7, events, renderer, network and timings. Each ride has a sample trace. To focus on one or more names, set `ONLY` to a regular expression and `SIDE_FPS=60` for a tick-by-tick side or turn replay. These writes use a `-subset` suffix. The normal main pass renders at 30 Hz and the side sweep at 12 Hz with 60 Hz physics. The continuous film uses the stage in the render callback. The matched screenshots include the HUD. Map data © OpenStreetMap contributors.

Encode the numbered stage frames with `ffmpeg -framerate 30 -start_number 1 -i reports/capture/continuity/frames/%d.jpg -c:v libx264 -pix_fmt yuv420p -movflags +faststart Ponce-to-Krog.mp4`. Use a fresh output directory per build. The geometry spec runs against the repository's separate development server and attaches the JSON probe to the Playwright result. Physical phones and the five-person cold start remain with [#469](https://github.com/William-Hill/atl-arcade/issues/469) and [#266](https://github.com/William-Hill/atl-arcade/issues/266).
