# Draw calls of the Eastside mesh families, and one batch for the far ground (#494)

Date: 2026-12-19. Level: `beltline-eastside`, look `pbr`.

**No phone gave these numbers.** The machine is a cloud machine with 4 CPU cores and **no GPU**. Headless Chromium draws with SwiftShader, a software GPU on the CPU. Each frame time in this report is from that machine. Compare the frame times only with each other.

## Method

- Route: the trail ride of `scripts/perf.mjs` (`followLineScript` on the trail from the spawn, 900 ticks, 15 s of game time), played with `window.__atl.runScript`.
- Tool: `node scripts/draw-families.mjs`. It reads the draw split of each drawn frame (`?perf=1`, `src/perf/draw-split.js`, which reads `renderer.info` around each draw). `src/perf/draw-families.js` gives the mean and the maximum for each pass and each family.
- Tiers: the desktop tier (`quality=high`) and the tier that the ticket calls the phone tier (`quality=low`).
- A family is the name of a mesh with no tile number. `batched:` is a `BatchedMesh` and `instanced:` is an `InstancedMesh`.
- three.js counts one draw call for a `BatchedMesh` that uses `WEBGL_multi_draw`.

## Before: the families of one frame

Page 1280 x 720, pixel ratio 1. Mean for each frame of the ride. The desktop ride stopped at the wall time limit of 600 s (138 frames); the low ride finished (180 frames).

| Tier | Draw calls for each frame | Triangles for each frame | By pass |
|---|---:|---:|---|
| Desktop (`high`) | 304.0 (maximum 317) | 1,141,154 | main 202.1, shadow 83.4, bloom 13, GTAO 4, grade 1, output 1 |
| Low (`low`) | 128.7 (maximum 135) | 471,902 | main 128.5 |

The families with the most draw calls:

| Family | Pass | Desktop calls (mean / maximum) | Desktop triangles | Low calls (mean / maximum) | Low triangles |
|---|---|---:|---:|---:|---:|
| `mesh:surface-far` (the far ground tiles) | main | 31.6 / 36 | 70,828 | 19.4 / 23 | 41,196 |
| `mesh:building` (the building tiles) | main | 23.4 / 26 | 22,279 | 9.5 / 11 | 4,302 |
| The player skater (23 skinned parts) | main | 23 / 23 | 170,336 | 23 / 23 | 170,336 |
| The player skater | shadow | 23 / 23 | 170,336 | none | none |
| `mesh:surface` (the near ground tiles) | main | 12.6 / 13 | 60,811 | 6.8 / 8 | 35,212 |
| Edge fence: scrim, posts, feet (3 families) | main | 22.6 / 24 | 4,669 | 9.7 / 12 | 2,019 |
| Landmark far models (2 on desktop, 1 on low) | main | 14 / 14 | 1,630 | 6.3 / 7 | 1,089 |

The families in the area of the ticket are already one draw call each:

| Family | Desktop calls (main / shadow) | Low calls |
|---|---:|---:|
| `batched:props` (all the kit props) | 1 / 1 | 1 |
| `batched:facade-kit-glb` (the facade kit) | 1 / 0 | not on this tier |
| `batched:ped-crowd-*` (7 crowd batches) | 1 each / 1 each | not on this tier (`instanced:peds`, 1) |
| `instanced:meshy-prop-*` (8 kinds) | 1 each or less | 1 each or less |
| `instanced:npcs-*` | 1 each | 1 each |

The full tables are in `runs/ride-1280-before.json`.

## The choice

The far ground (`surface-far`) is the repeated family with the most draw calls on the two tiers. Each far tile was one mesh. All the tiles use one material (`materials.surface`), cast no shadow, and do not move. Thus one `BatchedMesh` can hold them with no change of material.

Not chosen:

- The kit, the props and the crowd: no repeated draw calls remain.
- The building tiles: the build-in animation, the overlay swaps and the shadow pass use each tile mesh.
- The player skater: it is not an Eastside mesh family. Its 23 parts have their own textures (`src/render/skin-merge.js`). The shadow pass of the desktop tier drew 23 parts also, where one stand-in is expected. That is a finding for a different ticket.
- The edge fence and the landmark far models: 3 materials for each fence section, and many materials for each landmark. A merge is texture packing (#491).

## The change

`src/render/tile-batch.js`: `createTileBatch(tiles, material)` makes one `BatchedMesh` with one geometry and one instance for each tile.

- Spatial groups: each tile is one instance. three.js culls each instance against the view. The box view test of #490 (`src/render/ground-cull.js`, `addBatch`) hides each instance by the box of its tile, as before.
- Visual variants: the far ground has one material. The batch uses the same material object. The vertices and the triangles of a tile do not change.
- The switch between the exact ground and the far ground of a tile does not change (`setShown`).
- `?farbatch=0` keeps one mesh for each tile, for a comparison.
- `quality=phone` has no far ground (`farTerrain: null` in `src/render/quality.js`). The change does nothing on that tier.

## After: the same route

### Matched rides, small page

Page 320 x 180, so that the pixel cost of the software GPU is small and each ride finishes (180 frames). One build. "Before" is `?farbatch=0`. The order was before, after, for each tier, 2 times. Command:

`node scripts/draw-families.mjs --variants "before:&farbatch=0,after:" --repeat 2 --viewport 320x180`

| Tier | Run | Variant | Draw calls (mean / maximum) | Triangles (mean) | Far ground calls (mean / maximum) | Far ground triangles | Frame mean (ms) | Frame p95 (ms) | Render call mean (ms) | Render call p95 (ms) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Desktop | 1 | before | 283.3 / 303 | 1,073,325 | 25.9 / 33 | 57,870 | 1,298.8 | 1,649.9 | 11.11 | 16.2 |
| Desktop | 1 | after | 258.2 / 271 | 1,072,586 | 1 / 1 | 57,870 | 1,313.9 | 1,699.9 | 11.36 | 14.4 |
| Desktop | 2 | before | 282.4 / 303 | 1,071,544 | 25.9 / 33 | 57,870 | 1,347.8 | 1,699.8 | 11.24 | 16.1 |
| Desktop | 2 | after | 257.2 / 271 | 1,067,422 | 1 / 1 | 57,870 | 1,350.6 | 1,766.6 | 10.80 | 15.8 |
| Low | 1 | before | 118.1 / 126 | 457,228 | 14.2 / 19 | 32,829 | 254.3 | 333.3 | 4.89 | 6.2 |
| Low | 1 | after | 104.9 / 115 | 457,231 | 1 / 1 | 32,829 | 256.1 | 333.3 | 4.74 | 6.2 |
| Low | 2 | before | 118.1 / 126 | 457,231 | 14.2 / 19 | 32,829 | 252.9 | 333.3 | 4.57 | 5.8 |
| Low | 2 | after | 104.9 / 115 | 457,231 | 1 / 1 | 32,829 | 268.3 | 333.3 | 4.69 | 6.0 |

"Render call" is the time of `renderer.render` on the CPU (`?perf=1`, `src/perf/frame-cost.js`).

The last frame of the ride (the same place in each run): desktop 284 draw calls before and 252 after, 946,413 triangles in the two; low 120 before and 102 after, 407,164 triangles in the two. The geometry count of the renderer at that frame: desktop 282 and 280 before, 243 and 245 after; low 153 before, 132 after.

The small page shows fewer far tiles than the 1280 x 720 page (25.9 against 31.6 on desktop). The cause was not examined.

### Rides at 1280 x 720

Two builds: `main` before the change, and the branch. The desktop rides stopped at the wall time limit (138 and 122 frames), so their frames are not the same frames. The low rides finished (180 frames each) and are matched.

| Tier | Variant | Frames | Draw calls (mean / maximum) | Triangles (mean) | Far ground calls (mean) | Far ground triangles | Frame mean (ms) | Frame p95 (ms) | Render call mean (ms) | Render call p95 (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Desktop | before | 138, not finished | 304.0 / 317 | 1,141,154 | 31.6 | 70,828 | 4,417.5 | 4,899.8 | 11.06 | 18.2 |
| Desktop | after | 122, not finished | 272.0 | 1,127,355 | 1 | 70,114 | 4,999.9 | 5,749.7 | 11.44 | 17.0 |
| Low | before | 180 | 128.7 / 135 | 471,902 | 19.4 | 41,196 | 1,296.4 | 1,533.3 | 4.64 | 6.2 |
| Low | after | 180 | 110.2 | 471,902 | 1 | 41,196 | 1,462.8 | 1,749.9 | 5.16 | 6.5 |

These two rides ran about 110 minutes apart, and a second program used the CPU at the start of the "after" ride. Use the matched rides above for the frame time.

## Result

- Draw calls: the far ground goes from 14 to 32 draw calls for each frame (maximum 36) to 1. The frame has 8.9% fewer draw calls on the desktop tier (283.3 to 258.2) and 11.2% fewer on the low tier (118.1 to 104.9) on the matched rides; 10.5% and 14.4% at 1280 x 720.
- Triangles: no change. The far ground triangles are the same number in each matched run. The totals of the low tier are the same to 3 triangles in 457,231.
- Frame time (p95 and mean): **no change was measured on this machine.** The matched "after" frame mean is 0.2% to 6.1% more than the "before" frame mean, and the two "before" runs of the desktop tier differ by 3.8% from each other. The render call time is 4% less to 3% more. A software GPU puts most of the frame time in the vertices and the pixels, not in the draw submission. Thus this measurement cannot show if the draw submission is a cost on a phone.

## Pictures and visibility

`e2e/far-batch-494.spec.js` (headless Chromium, software GPU) opens 2 fixed views on each tier with `?farbatch=0` and with the batch, with no people, cars, weather, wind, fact cards or sky dome. Result: 2 tests passed.

| Tier | View | Far tiles in use (before / after) | Far ground calls | Far ground triangles | Calls of the frame, no shadow pass | Triangles of the frame, no shadow pass | Pixels that differ, of 921,600 |
|---|---|---:|---:|---:|---:|---:|---:|
| Desktop | spawn | 105 / 105 | 20 to 1 | 37,365 / 37,365 | 197 to 178 | 371,811 / 371,811 | 157 |
| Desktop | trail | 108 / 108 | 43 to 1 | 82,649 / 82,649 | 212 to 170 | 440,481 / 440,481 | 530 |
| Low | spawn | 120 / 120 | 17 to 1 | 38,300 / 38,300 | 139 to 123 | 326,857 / 326,857 | 61 |
| Low | trail | 121 / 121 | 23 to 1 | 51,032 / 51,032 | 110 to 88 | 338,584 / 338,584 | 2 |

The spec also checks that each other family of the frame has the same draw calls and triangles (all the passes but the shadow pass: the far ground casts no shadow, and a landmark sign came late into the shadow pass in one run).

The screenshots are `e2e/__screenshots__/far-batch-494-<tier>-<view>-<before|after>.png`. The agent looked at each pair (the owner did not). Each pair has the same ground color, the same shadows on the ground and the same fog. The pixels that differ are on tree leaves and grass, which use a dither that changes with time. A run with the sky dome on had the same ground; the clouds of the desktop tier move, so their edges differed.

## Not verified

- The rides and the desktop test of the spec ran before the merge of 8 new commits of `main` (effect emitters, skater responses, crowd measurement, camera). They were not run again after that merge. The low tier test of the spec ran again after the merge and passed (the same draw calls and triangles; 31 and 1 pixels differ).
- No phone and no computer with a GPU ran the change. The frame time is from a machine with no GPU.
- The effect on the frame time of a real GPU is not known.
- A browser with no `WEBGL_multi_draw` was not run. three.js then draws each visible instance with its own call, as before the change.
- `quality=phone` was not run. It has no far ground, so the batch is not made there.
- The `toon` look was not run in the browser. The batch code does not depend on the look.
- The full Playwright suite was not run (rule of the ticket). `e2e/far-terrain.spec.js` reads `terrainLod`, which keeps its fields; it was not run.
- Rain (the wet ground map on the far ground) was not looked at with the batch.
- Photo mode and the full map were not looked at with the batch.
