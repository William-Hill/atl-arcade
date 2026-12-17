# #561: measure the first-frame download per request and fail a run over its cap

`firstFrameDownload` is the sum of the encoded (on the wire) bytes of the requests that start before the `atl:first-frame` mark. Caps: `docs/perf/budget.json` (`firstDownloadMB`: high/pbr 5.0, low/pbr 4.8, phone/pbr 4.3).

## Cause and fix

The player's skater GLB starts with the level load (`src/main.js`, #74). The unpacked desktop exports are large: `nia/hero/skater.glb` is 8.1 MB on disk and 5.8 MB with Brotli, and `marcus/skater.glb` is 9.8 MB on disk and 6.6 MB with Brotli. Thus the high/pbr first-frame download was 8.12 MiB (Nia) and 8.85 MiB (Marcus) on production at 932b70b.

#612 fixed this. It packs both desktop exports with Meshopt (`skater-transfer.glb`, 2.3 MB and 2.5 MB with Brotli) and decodes the chosen skater during the level load, so the detailed skater is on the first frame. #610 (#605) fixed the phone Marcus file. See the #612 and #613 entries in `docs/decisions.md` for the method and the timings.

An earlier version of this PR delayed the skater download to the first frame instead (the capsule showed on the first frame). Owner decision 2026-12-17: keep the #612 load order. This PR now adds only the measurement script, the cap check and the tests.

## Tools

- `scripts/first-frame-bytes.mjs`: opens each path in a new Chromium context with an empty cache. It adds the encoded bytes of each request that started before the mark (CDP `Network.requestWillBeSent` wall time against `performance.timeOrigin`, and `Network.loadingFinished`). `--preview` serves `dist/` with `vite preview` and Brotli quality 4, as Vercel does; `--base URL` measures a deployment.
- `npm run perf:first-frame`: `--preview` on all 8 paths with `--budget docs/perf/budget.json`. Run `npm run build` first.
- `--budget` fails a path over its cap (raw bytes against `cap × 1048576`), a path with no cap, and a run that is not complete.
- A run is not complete when a request before the first frame did not end, or failed after its response. The script of a dedicated worker ends on the worker target, so the page session gets no bytes for it. The script loads each such URL again with no cache and marks the size as an estimate. Only worker script URLs get an estimate.
- When the page loads itself again (the frame governor on a phone), only the requests of the document that made the mark count.
- A bad option stops the script before the browser starts: an unknown path id, a bad `--repeat`, a value option with no value, or a budget file with no cap for a selected path.
- Pure helpers: `scripts/first-frame-lib.mjs`, with Vitest tests in `scripts/first-frame-lib.test.js`.
- `e2e/first-frame-skater.spec.js`: on high/pbr, Nia and Marcus load from the packed `skater-transfer.glb`, with their clips and face. The unpacked hero export and the phone file are not asked for.

## Result

Headless Chromium with SwiftShader, 4 CPUs, an empty cache for each path.

- "Production, 932b70b": `--base https://skate-atl.vercel.app` before #612 (`runs/before-vercel.json`).
- "Local, main 79a060d3": `npm run perf:first-frame` on this branch after the merge of `main` at 79a060d3 (`runs/main-local.json`). The local sizes are 1 to 2% below the Vercel sizes. The Vercel preview of the PR has Deployment Protection, so this session cannot open it. After the merge, the train 3 gate runs the same check on `skate-atl.vercel.app`.

| Path | Production, 932b70b (MiB) | Local, main 79a060d3 (MiB) | Requests | Cap (MiB) |
|---|---:|---:|---:|---:|
| high-nia-free | 8.12 | 4.68 | 61 | 5 |
| high-nia-intro | 8.12 | 4.68 | 62 | 5 |
| high-marcus-free | 8.85 | 4.88 | 61 | 5 |
| high-marcus-intro | 8.85 | 4.88 | 62 | 5 |
| low-nia-free | 7.96 | 4.45 | 58 | 4.8 |
| low-marcus-free | 8.69 | 4.65 | 58 | 4.8 |
| phone-nia-free | 3.93 | 3.90 | 61 | 4.3 |
| phone-marcus-free | 4.52 | 4.22 | 61 | 4.3 |

Every local run is complete, and `--budget` passes on all 8 paths. The desktop paths have no estimated rows. Each phone path has 3 `geo-mesh-worker.js` rows that are estimates, and the page loads itself again after the first frame (the frame governor), so only the first page counts.

high-nia-free: requests of 50 kB or more that started before the first frame (encoded bytes; "-" = not requested).

| File | Production, 932b70b | Local, main 79a060d3 |
|---|---:|---:|
| skater.glb (unpacked hero) | 5794944 | - |
| skater-transfer.glb (packed, #612) | - | 2301224 |
| rapier_wasm3d_bg.wasm | 1133351 | 1125824 |
| main.js | 375689 | 381729 |
| facade-kit.glb | 170788 | 168379 |
| level.js | 159012 | 156589 |

Times on SwiftShader are not a measure of the game on a GPU, so this table gives no times. `runs/main-local.json` has the first frame, the load-screen and skater times of each path.

## Regression checks

- `npm run perf:first-frame` (or `--base URL --budget docs/perf/budget.json` on a deployment) fails a path over its cap.
- `e2e/first-frame-skater.spec.js` fails when the desktop player asks for the unpacked hero export or the phone file.
- `scripts/first-frame-lib.test.js` covers the byte sums, the cap check, the option checks and the report.

## Not verified

- The byte table on a Vercel deployment of this branch (Deployment Protection). The train 3 gate measures production after the merge.
