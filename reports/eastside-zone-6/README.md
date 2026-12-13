# Eastside zone 6 · Inman Village and Lake Avenue east blocks

Issue #509. Area: `z` from 470 m to 760 m, east of `x = -50 m`. Built on `origin/main` at `6e236b5c` on December 8, 2026. The normal PBR BeltLine level loads the four packages on approach. In development, `?level=beltline&zone6=before` shows the level without them.

- [Matched 75 m cut](matched-inman-curve.mp4) · 1600 × 450, 30 fps · the level without Zone 6 is on the left
- Matched stills: [frame 120](matched-inman-curve-0060.jpg) · [frame 300](matched-inman-curve-0150.jpg) · [frame 460](matched-inman-curve-0230.jpg)
- Overhead: [Inman Village Curve](overhead-curve.jpg) · [Inman Village](overhead-village.jpg) · [Ladybird Grove](overhead-ladybird.jpg) · [Lake Avenue](overhead-lake-avenue.jpg) · [east blocks](overhead-east.jpg)
- Skate height: [Inman Way](skate-inman-way.jpg) · [curve townhomes](skate-curve-townhomes.jpg) · [Ladybird Grove](skate-ladybird.jpg) · [Zone 4 seam](skate-zone4-seam.jpg) · [Zone 5 seam](skate-zone5-seam.jpg)
- Data: [production rides and probes](production-browser.json) · [matched replay](matched-replay.json) · [feature IDs and handoff coordinates](handoff.json)

## Packages

| Package | Draco GLB | Size | Content |
| --- | --- | ---: | --- |
| `village` | [inman-village.glb](../../assets/landmarks/eastside-zone-6/inman-village.glb) | 2.08 MB | 131.6 m of scored trail with shoulders and verge grass. Inman Way townhomes. Inman Village Curve townhomes, courtyard walk and trail fence. Streets, sidewalks and curb ramps from `x = -50 m` to `x = 130 m`. |
| `ladybird` | [ladybird-grove.glb](../../assets/landmarks/eastside-zone-6/ladybird-grove.glb) | 0.66 MB | Ladybird Grove building, deck, gravel patio, umbrellas and patio fence. |
| `mid` | [lake-avenue-mid.glb](../../assets/landmarks/eastside-zone-6/lake-avenue-mid.glb) | 0.33 MB | Streets, sidewalks and curb ramps from `x = 130 m` to `x = 310 m`. |
| `east` | [lake-avenue-east.glb](../../assets/landmarks/eastside-zone-6/lake-avenue-east.glb) | 0.34 MB | Streets, sidewalks and curb ramps from `x = 310 m` to the east map edge. |

The total is 3,416,432 bytes. [Photo and material credits](../../assets/landmarks/eastside-zone-6/provenance.json)

The Blender source is the script. Rebuild the four packages with:

```bash
"/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup --python-exit-code 22 --python scripts/zones/eastside-zone-6/bake.py
```

`scripts/zones/eastside-zone-6/geometry.mjs` supplies the surface geometry from the runtime level. The townhome and Ladybird Grove builders are the builders of the earlier trail passes in `scripts/blender/`.

## Compiled build, Chromium

Chromium 153 with ANGLE Metal, 1280 × 720, high tier, default PBR look, Nia. The page ran the compiled build at 60 fixed game ticks for each second. The population was on: 90 walkers, 68 moving cars, 450 parked cars.

| Ride | Distance | Largest drift | Falls | Respawns | Peak triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| `trailSouth`, Zone 4 line to Zone 5 line | 128.86 m | 0.21 m | 0 | 0 | 819,895 |
| `trailNorth`, the reverse | 128.97 m | 0.21 m | 0 | 0 | 875,867 |
| `curveWalk`, the curve sidewalk end to end | 94.45 m | 0.43 m | 0 | 0 | 890,643 |
| `curveWalkBack`, the reverse | 94.47 m | 0.45 m | 0 | 0 | 891,714 |
| `houseWalk`, the townhome sidewalk end to end | 75.00 m | 0.64 m | 0 | 0 | 875,348 |
| `eastToTrail`, Montag Circle east block to the trail | 190.73 m | 0.86 m | 0 | 0 | 948,856 |
| `trailToEast`, the trail to the east block | 170.56 m | 1.16 m | 0 | 0 | 809,573 |
| `lakeAvenue`, the Lake Avenue sidewalk | 346.20 m | 0.05 m | 0 | 0 | 876,918 |
| `lakeCross`, Hale Street across Lake Avenue | 100.31 m | 0.83 m | 0 | 0 | 838,329 |
| `ashlandWest`, West Ashland Avenue to the Zone 5 line | 142.14 m | 0.13 m | 0 | 0 | 935,881 |

- **Sidewalk continuity in the curve.** The two sidewalks of the Inman Village Curve carried the skater end to end in each direction. The ground samples are in `production-browser.json`.
- **Access from the east blocks.** `eastToTrail` uses the Montag sidewalk, the Inman Way crossing with its curb ramps, the townhome walk and the north trail landing. `trailToEast` uses the south landing, the curve walk and the mapped footpath `w334597491`.
- **Streaming.** At the normal spawn `(337.07, -1.30)` each package was `idle` and the page requested no Zone 6 file. With the `village` file held back, the base level stayed in view ([loading](fallback-loading.jpg)). After the release the package replaced the two townhome buildings ([replaced](fallback-replaced.jpg)). All four files arrived with status 200.
- **Triangles.** The highest sample in the rides was 948,856 triangles for each frame. The high PBR cap in `docs/perf/budget.json` is 1,300,000.
- **Spawn budget of PR #499.** `node scripts/perf.mjs --gpu --populated --tiers high --looks pbr --no-build --budget docs/perf/budget.json` on this build: 738,536 triangles (cap 1,300,000), 20.62 MB transferred (cap 21.5 MB), 4.98 MB before the first frame (cap 5 MB). The transfer is the same as in PR #499, because no Zone 6 file loads at the spawn. The run was over the geometry cap (324, cap 245) and the heap cap (116.2 MB, cap 100 MB). PR #499 recorded these two caps as exceeded before this change. This change was not measured against them separately.
- **Curb ramps.** 42 of the 46 curb ramps in the zone go down in three samples from the sidewalk to the street. The other four are in `rampSummary.other`. At three of them, the ramps of two sidewalks share one corner at Hale Street, and a sample reads the other ramp. At the fourth, on Lake Avenue near West Ashland Avenue, the low sample is on a street sign pole that stands at the foot of the ramp. That pole is not moved here. No ride used that ramp.
- **Crossings.** The roadway is under the middle of each of the 12 mapped crossings. Eight crossings have a grass verge sample between the curb ramp and the roadway. The skater rolls across the verge. This is the same in the other zones and is not changed here.

## Level correction

A parked car stood on the mapped Lake Avenue crossing at Hale Street, `w1384831587`, and stopped the first `lakeCross` plan there. `withEastsideZone6` now marks the 12 mapped crossings of the zone `keepClear`, and `src/sim/traffic/parking.js` keeps a parked car 1.5 m clear of a marked crossing. Four parked cars are gone: `(353.58, 521.57)`, `(361.36, 523.92)`, `(71.64, 751.64)` and `(199.59, 763.75)`. Each of the other 450 keeps its place, kind and color.

## Matched 75 m cut

The cut starts at the Inman Village Curve replay pose `(27.55, 29.11, 482.63)` and covers 75.03 m in 533 game frames: 275 push frames and 258 coast frames. The two takes ran on the Vite development server with the same script, the closer camera and complete push strokes. The skater pose, the camera, the look target and the clip weights were equal on all 533 frames. Peak triangles: 640,949 before and 735,461 after.

## Ownership and handoff

`handoff.json` has each way that crosses a zone line, with its width and its sampled height at the line.

- **Zone 4 line, `z = 470 m`.** The trail crosses at `(43.15, 28.86, 470)`. Zone 6 uses the Zone 5 slab recipe. The Zone 4 slabs have a warmer tone, so a tone step is visible at the line. 18 ways cross the line.
- **Zone 5 line, `x = -50 m`.** The trail crosses at `(-50, 30.80, 562.48)`. The material recipe and the slab heights are the same on the two sides. Eight ways cross the line.
- **Zone 7 line, `z = 760 m`.** Seven ways cross the line. Zone 6 paves Lake Avenue, Virgil Street, Hale Street and Ashland Avenue up to the line.
- **Zone 6 owns** the Inman Way townhomes `w211062132`, the curve townhomes `w334597487`, Ladybird Grove `w211061638` and the east part of the parking court `inman-trail-parking`. Ladybird Grove is west of `x = -50 m`. Zone 5 did not replace it, and the building stays whole.
- **A neighbor owns** the Krog Street sidewalk `w742982447`. The McGruder package has its art.

## Not done and not verified

- No new photograph was collected for this zone. The landmark art uses the photo references of the earlier Inman Way, Inman Village Curve and Ladybird Grove passes. The ordinary east blocks, Brickworks Circle and the Lake Avenue houses included, keep the shared PBR facade kit.
- The Highland connector boardwalk and stairs of the Inman Way pass are north of `z = 470 m`. They are not in a production package.
- The trail furniture and trees of the earlier passes are not in the packages. The level canopy and props stay. Roof props of the base buildings stay on the new roofs.
- The packages are Draco with JPEG textures. They did not go through `scripts/assets/compress-glb.mjs` (WebP), because `sharp` is not installed.
- No phone tier run, no physical phone run, and no full Playwright suite. No Autopilot playtest.
- The verge between a curb ramp and the roadway at eight crossings stays grass.

## Reproduce

```bash
npm run build
```

```bash
node scripts/zones/eastside-zone-6/verify.mjs compiled
```

Start the Vite development server on port 5174. Then run:

```bash
node scripts/zones/eastside-zone-6/verify.mjs comparison
```
