# Eastside ride cold transfer · #477

The cold transfer of the southbound ride from Ponce City Market to Krog (level `beltline-eastside`, Nia, High PBR) goes from **36,429,471 bytes** to **33,058,157 bytes**. The target of #18 was 25,000,000 bytes, and the ride is 8,058,157 bytes over it. By owner decision of 2026-12-20, a cap of 34,000,000 bytes for this local method replaces that target (`docs/perf/budget.json`), and **the ride is in the new budget**. The decision and the causes are in `docs/decisions.md`, 2026-12-20.

## Method

- Builds: `npm run build` of `main` at 4184b78 (before, bundle `main-2yWtDCLn.js`) and of this branch (after, bundle `main-B4FcxxzN.js`), Node 24.22.3.
- Server: `node scripts/zones/serve-dist.mjs <dist> <port>`. Node HTTP on loopback, HTTP/1.1. Brotli quality 4 for each file but the images, the audio and the fonts: 138 responses with `br` in each run, 73 (before) and 83 (after) with no content encoding. This is not the public host. The public host compresses with its own setting, so its numbers are different.
- Ride: `CONTINUITY_GPU=software CONTINUITY_LEG=south node scripts/zones/continuity.mjs bench nia`. The URL, the route, the seed and the population are those of the 2026-12-14 benchmark. HTTP cache off. The count is the sum of CDP `Network.loadingFinished` `encodedDataLength` for all requests from navigation to Krog, after zero pending requests and one second of quiet. The script also checks each request against `encodedBodySize` of Resource Timing: 36,393,166 bytes (before) and 33,020,348 bytes (after).
- Browser: headless Chromium 158.0.8127.88, SwiftShader. `CONTINUITY_GPU=software` skips the WebGL draw calls, because the software renderer draws this scene at about 0.3 frames in a second. The game asks for its files from the skater position, so the requests do not change. The control is the baseline: the 2026-12-15 entry gives 18.69 MB + 17.72 MB = 36.41 MB for the same ride.
- The finish position of each ride is equal to the planned position (the script checks 0.5 m).

## Groups

| Group | Requests before | Bytes before | Requests after | Bytes after |
| --- | ---: | ---: | ---: | ---: |
| Eastside ride packages | 30 | 17,895,334 | 30 | 15,213,665 |
| Skaters (player and NPC) | 5 | 4,991,712 | 5 | 4,991,712 |
| People | 21 | 2,523,435 | 21 | 2,523,435 |
| Vehicles | 8 | 2,001,558 | 8 | 2,001,558 |
| Props, kit and facades | 19 | 1,889,550 | 19 | 1,889,550 |
| Landmark GLBs and their maps | 17 | 1,693,503 | 29 | 1,007,612 |
| Textures (ground, murals, other) | 5 | 1,301,016 | 5 | 1,301,016 |
| WASM | 2 | 1,185,323 | 2 | 1,185,323 |
| JS, CSS and HTML | 55 | 1,155,304 | 55 | 1,154,499 |
| Trees | 7 | 1,000,643 | 7 | 1,000,643 |
| Eastside shared maps | 41 | 789,874 | 39 | 786,925 |
| Other | 1 | 2,219 | 1 | 2,219 |
| **Total** | 211 | 36,429,471 | 221 | 33,058,157 |

The ride was muted, so it has no audio request. Make the table again with `node scripts/zones/transfer-groups.mjs reports/eastside-transfer/before.json reports/eastside-transfer/after.json`. [Inventory before](before.json) · [Inventory after](after.json)

## Largest files

No one file is over the old target. These 20 files of 400,000 bytes or more are 20,133,336 bytes of the 33,058,157 bytes after the change. The two `skater-npc.glb` rows are the Nia and the Marcus NPC models.

| File | Group | Bytes before | Bytes after |
| --- | --- | ---: | ---: |
| `ponce-trail.glb` | Eastside ride packages | 3,067,076 | 3,020,628 |
| `skater-transfer.glb` | Skaters (player and NPC) | 2,301,210 | 2,301,210 |
| `ralph-mcgill-bridge.glb` | Eastside ride packages | 1,693,416 | 1,646,051 |
| `skater-npc.glb` | Skaters (player and NPC) | 1,540,155 | 1,540,155 |
| `rapier_wasm3d_bg.wasm` | WASM | 1,125,810 | 1,125,810 |
| `skater-npc.glb` | Skaters (player and NPC) | 1,069,418 | 1,069,418 |
| `freedom-south-pbr.glb` | Eastside ride packages | 1,059,693 | 1,055,432 |
| `freedom-spawn.glb` | Eastside ride packages | 1,039,018 | 1,008,251 |
| `mcgruder-pbr.glb` | Eastside ride packages | 919,150 | 911,143 |
| `irwin-krog.glb` | Eastside ride packages | 1,215,965 | 875,485 |
| `mariposa.glb` | Eastside ride packages | 1,203,662 | 750,859 |
| `vehicles_lod.glb` | Vehicles | 743,626 | 743,626 |
| `mural-atlas.webp` | Textures (ground, murals, other) | 660,021 | 660,021 |
| `painted-park-pbr.glb` | Eastside ride packages | 997,163 | 616,624 |
| `legacy-junction.glb` | Eastside ride packages | 499,215 | 497,200 |
| `legacy-angier.glb` | Eastside ride packages | 498,439 | 485,451 |
| `highland-steel-pbr.glb` | Eastside ride packages | 731,674 | 476,166 |
| `inman-village.glb` | Eastside ride packages | 857,292 | 463,056 |
| `legacy-factory.glb` | Eastside ride packages | 467,130 | 454,426 |
| `legacy-common-ground.glb` | Eastside ride packages | 442,001 | 432,324 |

## Matched screenshots

`node scripts/zones/transfer-shots.mjs <folder>` puts Nia at a station each 150 m of the trail with the clock held, and with no crowd, cars or wind (`time=14&weather=clear&npcs=0&peds=0&cars=0&skaters=0&wind=0`), High PBR, 1280 × 720. These frames have real pixels from SwiftShader (the draw calls are not skipped). `node scripts/zones/transfer-compare.mjs` puts before on the left and after on the right, and compares the full frames. All packages in range were `ready` at each station, in each build, and none failed ([stations](shots/stations.json)).

| Station (m from Ponce) | Pair | Mean difference (0 to 255) | PSNR (dB) | Pixels with a difference over 24 (%) |
| ---: | --- | ---: | ---: | ---: |
| 0 | [0000.jpg](shots/0000.jpg) | 0.089 | 54.43 | 0.002 |
| 150 | [0150.jpg](shots/0150.jpg) | 0.171 | 46.45 | 0.123 |
| 300 | [0300.jpg](shots/0300.jpg) | 0.178 | 46.92 | 0.075 |
| 450 | [0450.jpg](shots/0450.jpg) | 0.265 | 46.5 | 0.05 |
| 600 | [0600.jpg](shots/0600.jpg) | 0.33 | 39.61 | 0.308 |
| 750 | [0750.jpg](shots/0750.jpg) | 0.581 | 37.66 | 0.558 |
| 900 | [0900.jpg](shots/0900.jpg) | 0.538 | 37.73 | 0.574 |
| 1050 | [1050.jpg](shots/1050.jpg) | 0.234 | 42.18 | 0.29 |
| 1200 | [1200.jpg](shots/1200.jpg) | 0.344 | 39.15 | 0.308 |
| 1350 | [1350.jpg](shots/1350.jpg) | 0.254 | 43.84 | 0.187 |
| 1500 | [1500.jpg](shots/1500.jpg) | 0.783 | 38.72 | 0.485 |
| 1650 | [1650.jpg](shots/1650.jpg) | 0.371 | 40.91 | 0.411 |
| 1800 | [1800.jpg](shots/1800.jpg) | 0.368 | 38.78 | 0.262 |
| 1950 | [1950.jpg](shots/1950.jpg) | 0.517 | 39.35 | 0.363 |


The differences are on the edges of plants, on the edges of the skater, and on small sun spots in tree shade. No mesh, map or shadow is missing in an after frame. The number of held frames before a picture depends on the load time, so the idle pose of the skater and the shadow filter can be different between two runs of the same build. This run did not measure that noise with a second run of one build.

## Asset groups that changed

- `assets/eastside/` (35 ride packages, 39 shared maps): 20,780,126 bytes on disk, from 24.0 MB. The stations from 600 m to 1,950 m show the packages with a new position grid (zones 3 to 7).
- `assets/landmark-ride/` (8 landmark GLBs, 12 shared maps): 831,951 bytes on disk. The image bytes and the Draco streams are equal to those of `assets/landmarks/` (Vitest `landmark-models.test.js`). The station at 0 m shows the brick of Ponce City Market with its maps (PSNR 54.43 dB). No station aims at the three other buildings or at a bridge.

## NOT verified

- The public host. The numbers here are from a local server with Brotli quality 4. The budget check of #18 uses the public CDP transfer.
- A real GPU: FPS, slow frames and stream stalls with the new packages. This container has no GPU. The decode cost of the new Draco streams was not measured.
- The northbound ride and the Marcus ride. The 2026-12-14 run found zero bytes for the return on the same page.
- The five side packages (`west` of zones 2, 5 and 7, `east` of zones 6 and 7): the pack script built them again, but the main ride does not load them and no station shows them.
- The look of each package from near, and from the side paths. The stations are on the trail center only, 150 m apart, with one camera direction.
- The noise between two screenshot runs of one build.
- A picture that aims at Telephone Factory Lofts, Studioplex, New Realm Brewing or a bridge model. The bench ride loaded each of their files and shared maps with HTTP 200 and no console error.
- The phone tier, the Low tier and the toon look.
- `reports/texture-audit-491/audit.md` and `audit.json` (#491) were made again from the new packages (841 draws, from 863). Its `README.md` has the numbers of the first audit; its result (no atlas) does not change: an atlas can remove 0 draws.
- Playwright: this change adds no spec and touches no spec, so no spec ran. `e2e/approach-load.spec.js` reads a zone 3 package and did not run.
- The physical phone (#469) and the five-person cold start (#266).
