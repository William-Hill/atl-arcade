# #561: the first-frame download is under the caps again

`firstFrameDownload` is the sum of the encoded (on the wire) bytes of the requests that start before the `atl:first-frame` mark. Caps: `docs/perf/budget.json` (`firstDownloadMB`: high/pbr 5.0, low/pbr 4.8, phone/pbr 4.3).

## Cause

The player's skater GLB started with the level load (`src/main.js`, #74). The reviewed desktop models are large: `nia/hero/skater.glb` is 7.8 MB on disk and 5.6 MB with Brotli. `marcus/skater.glb` is 9.8 MB on disk and 6.6 MB with Brotli. Most of these bytes are Draco geometry and WebP textures, which do not compress more. The other requests before the first frame are about 2.2 to 2.4 MiB. Thus no detailed skater fits before the first frame without a quality loss.

## Change

The first frame does not wait for the skater. Until the model is in the scene, the game shows the capsule (`src/ui/loader.js`). This was also true before the change: the screenshots below show the capsule at the first frame in both orders. Now the detailed desktop download starts at the first frame (`src/render/skater-load-order.js`). It is the first `firstFrame.then()` user, so its request goes out before the other late loads, with `fetch(..., { priority: "high" })`. The model, the clips and the face are the same files. The phone model (`skater-1024.glb`) still starts at once. `?skaterfetch=now` gives the old order.

## Result

Method: `node scripts/first-frame-bytes.mjs` (headless Chromium, SwiftShader, 4 CPUs, an empty cache for each path).

- "Production, old order": `--base https://skate-atl.vercel.app`, `main` at 7ce0333 (`runs/before-vercel.json`).
- "Local, old order" and "Local, new order": `--preview` on the build of this branch at a733f00 (merge of `main` at 7ce0333), with `--extra "&skaterfetch=now"` for the old order (`runs/control-local.json`, `runs/after-local.json`). `--preview` sends each file but the images and the audio with Brotli (quality 4), as Vercel does. The local sizes are 1 to 2% below the Vercel sizes.
- The Vercel preview of the PR has Deployment Protection, so this session cannot open it. Owner decision 2026-12-14: use the local table now; the train 3 gate measures `skate-atl.vercel.app` after the merge with `--budget docs/perf/budget.json`.

| Path | Production, old order (MiB) | Local, old order (MiB) | Local, new order (MiB) | Cap (MiB) | Load screen clear, old / new (ms) | Skater in scene, old / new (ms) |
|---|---:|---:|---:|---:|---:|---:|
| high-nia-free | 7.82 | 7.68 | 2.41 | 5 | 13865 / 12227 | 47259 / 66625 |
| high-nia-intro | 7.82 | 7.68 | 2.41 | 5 | 17138 / 15629 | 50385 / 71732 |
| high-marcus-free | 8.71 | 8.62 | 2.41 | 5 | 14907 / 13377 | 42315 / 61289 |
| high-marcus-intro | 8.71 | 8.62 | 2.41 | 5 | 17621 / 15324 | 41832 / 80296 |
| low-nia-free | 7.66 | 7.51 | 2.18 | 4.8 | 9434 / 8155 | 17765 / 20628 |
| low-marcus-free | 8.55 | 8.46 | 2.18 | 4.8 | 8299 / 7414 | 16545 / 22136 |
| phone-nia-free | 3.77 | 3.73 | 3.73 | 4.3 | 8385 / 7983 | 14219 / 13366 |
| phone-marcus-free | 4.36 | 4.31 | 4.31 | 4.3 | 7350 / 8305 | 11558 / 13193 |

high-nia-free: requests of 50 kB or more that started before the first frame (encoded bytes; "-" = not before the first frame).

| File | Production, old order | Local, old order | Local, new order |
|---|---:|---:|---:|
| skater.glb | 5632170 | 5522043 | - |
| rapier_wasm3d_bg.wasm | 1133353 | 1125824 | 1125824 |
| main.js | 375378 | 373041 | 373041 |
| facade-kit.glb | 170776 | 168379 | 168379 |
| level.js | 159014 | 156589 | 156589 |
| normal.jpg | 119183 | 118717 | 118717 |
| three.core.js | 103082 | 99903 | 99903 |
| toon.js | 97101 | 94039 | 94039 |
| draco_decoder.wasm | 61173 | 59527 | 59527 |
| rough.jpg | 54742 | 54278 | 54278 |
| color.jpg | 54098 | 53866 | 53866 |
| other requests | 243142 | 222027 | 222027 |

high-marcus-free: requests of 50 kB or more that started before the first frame (encoded bytes; "-" = not before the first frame).

| File | Production, old order | Local, old order | Local, new order |
|---|---:|---:|---:|
| skater.glb | 6562491 | 6513343 | - |
| rapier_wasm3d_bg.wasm | 1133353 | 1125824 | 1125824 |
| main.js | 375378 | 373041 | 373041 |
| facade-kit.glb | 170777 | 168379 | 168379 |
| level.js | 159014 | 156589 | 156589 |
| normal.jpg | 119183 | 118717 | 118717 |
| three.core.js | 103082 | 99903 | 99903 |
| toon.js | 97101 | 94039 | 94039 |
| draco_decoder.wasm | 61173 | 59527 | 59527 |
| rough.jpg | 54742 | 54278 | 54278 |
| color.jpg | 54098 | 53866 | 53866 |
| other requests | 243142 | 222027 | 222027 |

low-nia-free: requests of 50 kB or more that started before the first frame (encoded bytes; "-" = not before the first frame).

| File | Production, old order | Local, old order | Local, new order |
|---|---:|---:|---:|
| skater.glb | 5632153 | 5522043 | - |
| rapier_wasm3d_bg.wasm | 1133351 | 1125824 | 1125824 |
| main.js | 375378 | 373041 | 373041 |
| level.js | 159012 | 156589 | 156589 |
| normal.jpg | 119179 | 118717 | 118717 |
| three.core.js | 103080 | 99903 | 99903 |
| toon.js | 97099 | 94039 | 94039 |
| draco_decoder.wasm | 61171 | 59527 | - |
| rough.jpg | 54738 | 54278 | 54278 |
| color.jpg | 54096 | 53866 | 53866 |
| other requests | 243474 | 222027 | 210143 |

The times are from SwiftShader on a 4-CPU container, so they are relative only. The load screen clears 0.8 to 2.3 s earlier on desktop. The skater is in the scene later: +3 to +6 s on low and +19 to +38 s on high. The download itself is short on a local link. The cause is the main thread: after the first frame, the late loads (trees, props, murals, ground) and the skater parse use the same software GPU and CPU. On the intro paths the front screen waits at most 6 s for the skater (`frontHeld`), so on this machine the intro started with the capsule in both orders.

The phone paths do not change. `phone-marcus-free` is over its 4.3 MiB cap: 4.36 MiB on production (old order only), and 4.31 MiB on the local build in both orders. The phone tier is out of the scope of #561. #605 tracks it.

## Screenshots

`shots/`: high/pbr, 1280 x 720, `time=14&weather=clear`. For each skater and order: the first frame (`*-first-frame.jpg`) and the skater in play after the model loaded (`*-in-play.jpg`). Both orders show the capsule at the first frame, and the same skater in play. In each run the skater loaded with the `idle` clip and the face state `{ eyes: "open", mouth: "smile" }`, with 0 page errors.

## Regression checks

- `scripts/first-frame-bytes.mjs --budget docs/perf/budget.json`: fails a path over its `firstDownloadMB` cap.
- `e2e/first-frame-skater.spec.js`: on high/pbr, no skater GLB starts before the first frame for Nia and Marcus, and the model, a clip and the face load after it. `?skaterfetch=now` is the control.
- `src/render/skater-load-order.test.js`, `scripts/first-frame-lib.test.js` (Vitest).

## Not verified

- No measurement on the Vercel preview (Deployment Protection) or on a real GPU. The time until the skater is in the scene on a real GPU and link is not known.
- No person looked at the game.
