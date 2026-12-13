# #431: the toon jsMB is under the cap again

`jsMB` is the MB of JS on the wire (gzip) over the whole 15 s ride of `npm run perf:check`. Cap: 1.0 MB on low, phone, and high toon (`docs/perf/budget.json`).

## Result

| Tier | Before (`main` at 2ade745) | After (this branch) | Cap |
|---|---|---|---|
| low/toon | 1.01 | 0.81 | 1.0 |
| phone/toon | 1.01 | 0.81 | 1.0 |
| high/toon | 1.01 | 0.81 | 1.0 |

Before: `runs/perf-before-low-toon.json` (`node scripts/perf.mjs --tiers low --looks toon --seconds 5`; the #413 `perf:check` run gave 1.01 on all three toon tiers). After: `runs/perf-after.json` (`npm run perf:check` on this branch, 2026-11-28).

## With #432

This branch starts from `main`, so `npm run perf:check` here still fails on the pbr `firstDownloadMB` caps, which #432 fixes. A `perf:check` run on this branch with #432 merged in locally (`runs/perf-with-432.json`, 2026-11-28) passes every cap of this branch's `docs/perf/budget.json`:

| Tier | toon `jsMB` (cap 1.0) | pbr `firstDownloadMB` (cap) | phone/pbr vsToon textureMB (cap 1.85x) |
|---|---|---|---|
| low | 0.81 | 4.61 (4.8) | |
| phone | 0.81 | 4.18 (4.3) | 1.77x |
| high | 0.81 | 4.82 (5.0) | |

In that run, the landmark view has both changes: `after` (#432) and `loadDistance` (this PR). The merge of the two PRs must keep both.

## Cause

The two landmark templates are JSON modules, so Vite ships them as JS chunks: `ponce-city-market-tower` (108 kB gzip) and `krog-street-market-front` (82 kB gzip). `createLandmarksView` loaded both in every run. The camera far plane is 320 m (low, phone) and 650 m (high), and the two models stand 941 m (Krog Street Market) and 1075 m (Ponce City Market) from the BeltLine Eastside spawn. The perf ride never shows them.

JS files of 3 kB or more, low/toon:

| File | Before kB | After kB |
|---|---|---|
| `main.js` | 353 | 344 |
| `level.js` | 153 | 153 |
| `toon.js` | 113 | 113 |
| `ponce-city-market-tower.js` | 108 | not loaded |
| `three.core.js` | 98 | 98 |
| `krog-street-market-front.js` | 82 | not loaded |
| `ground.js` | 62 | 62 |
| `canopy.js` | 28 | 28 |
| `draco_wasm_wrapper.js` | 12 | 12 |

`main.js` is 9 kB smaller because of merges to `main` after 2ade745, not because of this change.

## Change

Owner decision 2026-11-28: load by distance.

- `createLandmarksView` takes `loadDistance` and returns `update(cameraPosition)` and `settled()`. A template loads when the camera comes within `loadDistance` (ground distance) of its model.
- `src/main.js` uses the tier far plane + `LANDMARK_LOAD_MARGIN` (150 m): 470 m on low and phone, 800 m on high. At the top skate speed (16 m/s) the margin is about 9 s.
- `?landmarkload=all` loads every template at once. `e2e/beltline.spec.js`, `e2e/landmark-signs.spec.js`, and `scripts/card-art.mjs` use it, because they check both models.
- `landmarks.loaded` is true when no load in range is running.

## The vsToon textureMB cap

With this change, `phone/pbr textureMB` is 368.3 MB and `phone/toon textureMB` is 207.7 MB: a ratio of 1.77x. The cap was 1.65x. In the #413 `perf:check` run, the values were 393.6 MB and 249.6 MB (1.58x). Both looks use less texture memory now, but the toon run lost more (41.9 MB) than the pbr run (25.3 MB). The cause of the difference is not traced. The absolute `phone/pbr textureMB` cap (400 MB) passes. Owner decision 2026-11-28: the vsToon textureMB cap is now 1.85x.

## Tests

- `src/render/landmarks-view-load.test.js`: no template loads at the spawn on any tier; a camera near one model loads that model only; `ready` and `settled()`. The tests fail on the old view.
- `e2e/landmark-load.spec.js`: in the game, the spawn requests no template, a camera near Ponce City Market requests that template only, and `?landmarkload=all` requests both.
- `e2e/beltline.spec.js`, `e2e/landmark-signs.spec.js`, and the golden-hour rim tests of `e2e/claim-fx.spec.js` pass.
