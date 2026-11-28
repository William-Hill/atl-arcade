# #413: the pbr first download is under the caps again

Owner decision 2026-11-27: find the cause and cut the first download. Do not raise the caps.

## Result

`firstDownloadMB` is the MB that the page asks for before the first frame. Caps: `docs/perf/budget.json`.

| Tier | #190 run (2026-11-09) | Before (`main` at 2ade745) | After (this branch) | Cap |
|---|---|---|---|---|
| low/pbr | 4.33 | 4.96 | 4.62 | 4.8 |
| phone/pbr | 3.90 | 4.53 | 4.19 | 4.3 |
| high/pbr | 4.54 | 5.17 | 4.83 | 5.0 |

"Before" and "After" come from `node scripts/perf.mjs --looks pbr --seconds 5` (`runs/perf-before.json`, `runs/perf-after.json`). `npm run perf:check` on this branch (15 s rides, both looks) gives the same three "After" values. The per-file lists are in `pbr-downloads.md`.

`npm run perf:check` still fails on 1 other cap: `jsMB` on the toon look is 1.01 MB (cap 1.0) on all three tiers. `main` at 2ade745 gives the same 1.01 MB (low/toon), so this change does not cause it. A separate issue tracks it.

## Cause

Two files grew before the first frame since the #190 run (low/pbr, files of 3 kB or more):

| File | #190 run kB | `main` kB | Change kB | Merge |
|---|---|---|---|---|
| `skater.glb` (Nia) | 2204 | 2713 | +509 | #313 (5b1d241, +452 kB), #329 (07bbbf0, +57 kB) |
| `main.js` | 252 | 353 | +101 | 16 merges into `src/main.js` since 2026-11-09; no single large one |
| other JS, CSS | | | +27 | |

The skater GLB grew in its JSON chunk, not in its key data. The #313 clip pass exports a translation, a rotation, and a scale channel for each joint. Each channel has its own key-time (input) accessor and value (output) accessor, so Nia's GLB has 4110 accessors and a JSON chunk of 681 kB (236 kB at the #190 run). The 2136 input accessors hold only 170 different arrays. The GLB JSON chunk is not compressed on the wire.

## Changes

1. `scripts/assets/glb-anim-dedup.js` (+ `.mjs` command, + Vitest test): the samplers with the same key times or the same key values share one accessor, and the unused accessors are removed. Only the JSON chunk changes. The binary chunk stays the same bytes, so the mesh is not decoded or encoded again with Draco.

   | GLB | Accessors | Before kB | After kB |
   |---|---|---|---|
   | `nia/skater.glb` | 4110 -> 1722 | 2713 | 2448 |
   | `nia/skater-1024.glb` | 4110 -> 1722 | 2274 | 2008 |
   | `marcus/skater.glb` | 4837 -> 1856 | 3874 | 3541 |
   | `marcus/skater-1024.glb` | 4837 -> 1856 | 3022 | 2688 |

   A comparison with `@gltf-transform/core` 4.5.1 finds every clip track (key times, key values, interpolation, int16 normalization), every mesh attribute and index, and every texture the same as before. `scripts/assets/graft-clips.mjs` now runs the pass after each graft, so the next clip pass keeps the cut.

2. `createLandmarksView` (`src/render/landmarks-view.js`) takes an `after` promise, as `createLandmarkModels` does (#190). `src/main.js` passes `firstFrame`. The Krog Street Market front template (82 kB of JS) and the landmark reflection map now load after the first frame. The two landmark models stand about 940 m (Krog Street Market) and 1050 m (Ponce City Market) from the spawn, so the first frame does not show them. The brick and trim scan textures still load before the first frame, because the building facade shader in the first frame uses them.

## The first frame looks the same

`spawn/` has the spawn view on the pbr look for each tier, from the `main` build (`before-*`) and this branch (`after-*`): at the first frame (`*-first.jpg`) and 10 s later (`*-settled.jpg`). The method: `?level=beltline-eastside&look=pbr&time=14&weather=clear&mute=1&seed=1`, 1280 x 720, headless Chromium (SwiftShader).

The share of pixels that differ by more than 30 (sum of R, G, B), before against after, and `main` against a second `main` run (the noise: the trees sway, and the walkers move):

| Shot | before vs after | before vs before (2nd run) |
|---|---|---|
| low first | 1.78% | 1.77% |
| low settled | 1.17% | 2.65% |
| phone first | 1.17% | 0.18% |
| phone settled | 0.67% | 0.46% |
| high first | 1.27% | 5.68% |
| high settled | 2.87% | 2.20% |

The phone first-frame pair is above its noise run. A visual check of the two images finds the same scene; only the tree crowns look different. In both builds the first frame shows the stand-in capsule for the skater, and the settled view shows Nia. No landmark model is in view.
