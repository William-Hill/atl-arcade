# #561: the first-frame download is under the caps again

`firstFrameDownload` is the sum of the encoded (on the wire) bytes of the requests that start before the `atl:first-frame` mark. Caps: `docs/perf/budget.json` (`firstDownloadMB`: high/pbr 5.0, low/pbr 4.8, phone/pbr 4.3).

## Cause

The player's skater GLB started with the level load (`src/main.js`, #74). The reviewed desktop models are large: `nia/hero/skater.glb` is 8.1 MB on disk and 5.8 MB with Brotli. `marcus/skater.glb` is 9.8 MB on disk and 6.6 MB with Brotli (production at 932b70b). Most of these bytes are Draco geometry and WebP textures, which do not compress more. The other requests before the first frame are about 2.3 to 2.6 MiB. Thus no detailed skater fits before the first frame without a quality loss.

## Change

The first frame does not wait for the skater. Until the model is in the scene, the game shows the capsule (`src/ui/loader.js`). This was also true before the change: the screenshots below show the capsule at the first frame in both orders. Now the detailed desktop download starts at the first frame (`src/render/skater-load-order.js`). It is the first `firstFrame.then()` user, so its request goes out before the other late loads, with `fetch(..., { priority: "high" })`. The model, the clips and the face are the same files. The phone model (`skater-1024.glb`) still starts at once. `?skaterfetch=now` gives the old order.

## Result

Method: `node scripts/first-frame-bytes.mjs` (headless Chromium, SwiftShader, 4 CPUs, an empty cache for each path).

- "Production, old order": `--base https://skate-atl.vercel.app`, `main` at 932b70b (`runs/before-vercel.json`).
- "Local, old order" and "Local, new order": `--preview` on the build of this branch at 11f8591 (merge of `main` at 932b70b), with `--extra "&skaterfetch=now"` for the old order (`runs/control-local.json`, `runs/after-local.json`). `--preview` sends each file but the images and the audio with Brotli (quality 4), as Vercel does. The local sizes are 1 to 2% below the Vercel sizes.
- The Vercel preview of the PR has Deployment Protection, so this session cannot open it. Owner decision 2026-12-14: use the local table now; the train 3 gate measures `skate-atl.vercel.app` after the merge with `--budget docs/perf/budget.json`.

| Path | Production, old order (MiB) | Local, old order (MiB) | Local, new order (MiB) | Cap (MiB) | Load screen clear, old / new (ms) | Skater in scene, old / new (ms) |
|---|---:|---:|---:|---:|---:|---:|
| high-nia-free | 8.12 | 7.96 | 2.55 | 5 | 14074 / 12371 | 47866 / 63828 |
| high-nia-intro | 8.12 | 7.96 | 2.55 | 5 | 20075 / 17219 | 53177 / 79057 |
| high-marcus-free | 8.85 | 8.75 | 2.55 | 5 | 12770 / 15847 | 43075 / 75285 |
| high-marcus-intro | 8.85 | 8.75 | 2.55 | 5 | 18971 / 19375 | 49825 / 93052 |
| low-nia-free | 7.96 | 7.80 | 2.32 | 4.8 | 10536 / 9221 | 19672 / 24007 |
| low-marcus-free | 8.69 | 8.59 | 2.32 | 4.8 | 8562 / 8632 | 16589 / 21869 |
| phone-nia-free | 3.93 | 3.88 | 3.88 | 4.3 | 8242 / 8507 | 14059 / 14751 |
| phone-marcus-free | 4.52 | 4.47 | 4.47 | 4.3 | 8000 / 7658 | 12495 / 11217 |

high-nia-free: requests of 50 kB or more that started before the first frame (encoded bytes; "-" = not before the first frame; "estimate" = a worker script, sized by a second load).

| File | Production, old order | Local, old order | Local, new order |
|---|---:|---:|---:|
| skater.glb | 5794944 | 5678173 | - |
| rapier_wasm3d_bg.wasm | 1133351 | 1125824 | 1125824 |
| main.js | 375689 | 372914 | 372914 |
| facade-kit.glb | 170788 | 168379 | 168379 |
| level.js | 159012 | 156589 | 156589 |
| geo-mesh-worker.js (estimate) | 142179 | 139863 | 139863 |
| normal.jpg | 119179 | 118717 | 118717 |
| three.core.js | 103080 | 99903 | 99903 |
| toon.js | 97099 | 94039 | 94039 |
| draco_decoder.wasm | 61171 | 59527 | 59527 |
| rough.jpg | 54738 | 54278 | 54278 |
| color.jpg | 54096 | 53866 | 53866 |
| other requests | 248266 | 227276 | 227276 |

high-marcus-free: requests of 50 kB or more that started before the first frame (encoded bytes; "-" = not before the first frame; "estimate" = a worker script, sized by a second load).

| File | Production, old order | Local, old order | Local, new order |
|---|---:|---:|---:|
| skater.glb | 6561615 | 6503453 | - |
| rapier_wasm3d_bg.wasm | 1133352 | 1125824 | 1125824 |
| main.js | 375698 | 372914 | 372914 |
| facade-kit.glb | 170784 | 168379 | 168379 |
| level.js | 159013 | 156589 | 156589 |
| geo-mesh-worker.js (estimate) | 142179 | 139863 | 139863 |
| normal.jpg | 119181 | 118717 | 118717 |
| three.core.js | 103081 | 99903 | 99903 |
| toon.js | 97100 | 94039 | 94039 |
| draco_decoder.wasm | 61172 | 59527 | 59527 |
| rough.jpg | 54740 | 54278 | 54278 |
| color.jpg | 54097 | 53866 | 53866 |
| other requests | 248312 | 227276 | 227276 |

low-nia-free: requests of 50 kB or more that started before the first frame (encoded bytes; "-" = not before the first frame; "estimate" = a worker script, sized by a second load).

| File | Production, old order | Local, old order | Local, new order |
|---|---:|---:|---:|
| skater.glb | 5794944 | 5678173 | - |
| rapier_wasm3d_bg.wasm | 1133351 | 1125824 | 1125824 |
| main.js | 375697 | 372914 | 372914 |
| level.js | 159012 | 156589 | 156589 |
| geo-mesh-worker.js (estimate) | 142179 | 139863 | 139863 |
| normal.jpg | 119179 | 118717 | 118717 |
| three.core.js | 103080 | 99903 | 99903 |
| toon.js | 97099 | 94039 | 94039 |
| draco_decoder.wasm | 61171 | 59527 | - |
| rough.jpg | 54738 | 54278 | 54278 |
| color.jpg | 54096 | 53866 | 53866 |
| other requests | 248806 | 227276 | 215392 |

The bytes count only the page that made the first-frame mark: on the phone paths the frame governor steps pbr lite down to toon with a reload after the first frame, and the requests of the second page are out. The 3 `geo-mesh-worker.js` requests end on the worker target, so the script loads that URL again and records its encoded size ("estimate"). A request before the first frame with no size makes the run "not complete", and `--budget` fails it.

The times are from SwiftShader on a 4-CPU container, so they are relative only, and they change from run to run. The load screen clears between 2.9 s earlier and 3.1 s later on desktop: no clear change. The skater is in the scene later: +4 to +5 s on low and +16 to +43 s on high. The download itself is short on a local link. The cause is the main thread: after the first frame, the late loads (trees, props, murals, ground) and the skater parse use the same software GPU and CPU. On the intro paths the front screen waits at most 6 s for the skater (`frontHeld`), so on this machine the intro started with the capsule in both orders.

The phone paths do not change. `phone-marcus-free` is over its 4.3 MiB cap: 4.52 MiB on production (old order only), and 4.47 MiB on the local build in both orders. The phone tier is out of the scope of #561. #605 tracks it.

## Screenshots

`shots/`: high/pbr, 1280 x 720, `time=14&weather=clear`. For each skater and order: the first frame (`*-first-frame.jpg`) and the skater in play after the model loaded (`*-in-play.jpg`). Both orders show the capsule at the first frame, and the same skater in play. In each run the skater loaded with the `idle` clip and the face state `{ eyes: "open", mouth: "smile" }`, with 0 page errors.

## Regression checks

- `scripts/first-frame-bytes.mjs --budget docs/perf/budget.json`: fails a path over its `firstDownloadMB` cap.
- `e2e/first-frame-skater.spec.js`: on high/pbr, no skater GLB starts before the first frame for Nia and Marcus, and the model, a clip and the face load after it. `?skaterfetch=now` is the control.
- `src/render/skater-load-order.test.js`, `scripts/first-frame-lib.test.js` (Vitest).

## Not verified

- No measurement on the Vercel preview (Deployment Protection) or on a real GPU. The time until the skater is in the scene on a real GPU and link is not known.
- No person looked at the game.
