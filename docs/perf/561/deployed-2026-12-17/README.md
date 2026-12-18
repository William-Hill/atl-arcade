# #561: deployed first-frame transfer, 2026-12-17

Build: `https://skate-atl.vercel.app` at `main` `ee094b19bacb07616e00dafd152f706db40a0b1a`. The live `index.html` (SHA-256 `2ec26972…8dadc`) and `main-D0WTI9Ma.js` (SHA-256 `dee4fdda…a113`) are byte-identical to `npm run build` at that commit. The hash of `index.html` was the same before and after each group of runs.

This is not the pinned train 3 revision `79a060d3`. The production deploy of `133877b6` replaced the `79a060d3` deploy at 15:11:35 UTC, before the first probe, and the old deploy URL has Deployment Protection. Owner decision 2026-12-17: measure the live build and leave the pinned row empty.

## Method

- Headless Chromium 158 with SwiftShader, 4 CPUs, Linux cloud container. One new browser process and an empty cache for each path, one run for each path, in series.
- `measure.mjs` in this folder. It adds the encoded bytes (body and response headers) of each request that started at or before the `atl:first-frame` mark. It reads `__atl.skaterModel.loaded` inside the call that makes the mark.
- Desktop: 1280 × 720. Phone: Pixel 7 emulation and `&lookdown=0`, so the page does not load itself again with the toon look on the software GPU.
- Cross-check: `node scripts/first-frame-bytes.mjs --base https://skate-atl.vercel.app --budget docs/perf/budget.json` on its 8 paths (`runs/repo-tool-desktop.json`, `runs/repo-tool-phone.json`). It passed, and the totals agree to 0.01 MiB.

```bash
node docs/perf/561/deployed-2026-12-17/measure.mjs --base https://skate-atl.vercel.app --quality high --skater marcus --mode free --out out
node docs/perf/561/deployed-2026-12-17/measure.mjs --base https://skate-atl.vercel.app --quality phone --skater nia --mode intro --extra "&lookdown=0" --out out
```

## Result

Every path is under its cap. Times are relative only (software GPU).

| Path | Requests | Encoded bytes | MiB | Repo tool MiB | Cap | Margin KiB | Detailed skater loaded at the mark | First frame ms | Load screen hidden ms | Load screen removed ms |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| high-nia-free | 61 | 4971628 | 4.741 | 4.74 | 5.0 | 265 | yes | 12884 | 12885 | 19992 |
| high-nia-intro | 62 | 4973381 | 4.743 | 4.74 | 5.0 | 263 | yes | 14198 | 14198 | 21998 |
| high-marcus-free | 61 | 5183445 | 4.943 | 4.94 | 5.0 | 58 | yes | 11077 | 11077 | 17514 |
| high-marcus-intro | 62 | 5185185 | 4.945 | 4.94 | 5.0 | 56 | yes | 11732 | 11733 | 18390 |
| low-nia-free | 58 | 4727262 | 4.508 | 4.51 | 4.8 | 299 | yes | 8532 | 8532 | 11748 |
| low-nia-intro | 59 | 4729008 | 4.510 | not in the tool | 4.8 | 297 | yes | 8897 | 8897 | 12266 |
| low-marcus-free | 58 | 4939080 | 4.710 | 4.71 | 4.8 | 92 | yes | 8542 | 8542 | 11041 |
| low-marcus-intro | 59 | 4940834 | 4.712 | not in the tool | 4.8 | 90 | yes | 8346 | 8346 | 11223 |
| phone-nia-free | 61 | 4141962 | 3.950 | 3.95 | 4.3 | 358 | compact model, after the mark | 7627 | 7627 | 8619 |
| phone-nia-intro | 62 | 4143714 | 3.952 | not in the tool | 4.3 | 357 | compact model, after the mark | 7604 | 12944 | 14618 |
| phone-marcus-free | 61 | 4480728 | 4.273 | 4.27 | 4.3 | 28 | compact model, after the mark | 6297 | 6298 | 7229 |
| phone-marcus-intro | 62 | 4482473 | 4.275 | not in the tool | 4.3 | 26 | compact model, after the mark | 6669 | 10538 | 11805 |
| any path at `79a060d3` | not measured | | | | | | | | | |

Phone bytes are corrected. Playwright gave 594, 0 and 0 bytes for the three worker loads of `geo-mesh-worker.js`; the table uses 3 × 47,393 bytes, the size from the repo tool. The JSON files in `runs/` keep the raw numbers.

## Files before the first frame (encoded bytes)

| File | Before, production at 932b70b (`../runs/before-vercel.json`, not measured again) | After, high-nia-free | After, high-marcus-free |
|---|---:|---:|---:|
| Desktop skater model | 5794944 (Nia), 6561615 (Marcus) | 2319895 | 2531714 |
| rapier_wasm3d_bg.wasm | 1133351 | 1133352 | 1133352 |
| main.js | 375689 | 384800 | 384800 |
| geo-mesh-worker.js | 142179 (estimate, 3 loads) | 47957 (1 load) | 47958 (1 load) |

Worker traffic: on desktop the page loads `geo-mesh-worker.js` once, and the workers start from blob URLs with no network request of their own. On phone each of the 3 workers loads the script (about 142 kB in total).

## The detailed skater on the first frame

In all 8 desktop runs `__atl.skaterModel.loaded` was `true` inside the call that made `atl:first-frame`, with `small: false`. The #564 pre-check entry in `docs/decisions.md` (2026-12-17) says the skater became ready 3.7 s to 20.3 s after the first frame. That time is from a poll (`page.waitForFunction`) that returns late while the main thread is busy after the first frame. In these runs the same kind of poll returned 17 s to 87 s after the mark (long tasks of 1 s to 2.3 s follow the first frame), though the flag was already `true` at the mark.

## Clips, faces and captures

- Desktop: `idle`, `push` and `jump` played on the detailed model. Three held face states (`open/smile`, `closed/smile`, `open/open`) read back as asked for Nia and Marcus. No page error.
- Phone: `idle`, `push`, `jump` and `land` played. The held face states read back as asked for Nia, not for Marcus. The cause is not known.
- `shots/desktop-first-frame.jpg`: the canvas with the load screen hidden, taken after the first-frame poll returned. The poll returned 17 s to 87 s after the `atl:first-frame` mark, so each capture shows a later frame, not the frame of the mark (free skate rows show the skater; the intro rows are the wide intro view). `shots/desktop-in-play.jpg`, `shots/phone-in-play.jpg`: in play. The 4 phone captures at the first frame are not in `shots/`.

## Not verified

- No deployed measurement at the pinned `79a060d3`. An earlier run of the 8 desktop paths on `133877b6` (4 in parallel) gave the same totals to 0.001 MiB; it is not in this folder.
- No real GPU, no T4, no real phone. One run for each path, so no spread.
- No capture shows the frame of the `atl:first-frame` mark. The proof that the detailed skater is on that frame is the `loaded` flag read inside the mark, not a picture.
- No capture shows a face from the front; the face states are read from the game state.
- The 4 intro paths of low and phone are not in the repo tool; they rest on `measure.mjs` only.
- No person looked at the game.
