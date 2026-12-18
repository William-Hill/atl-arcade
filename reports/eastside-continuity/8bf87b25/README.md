# Eastside Trail desktop recheck at `8bf87b25` · #477 (provisional)

Branch `codex/eastside-integration` at `8bf87b250fd1e3aa7a99c63008d5476ba1a64e51`. Run 2026-12-17 to 2026-12-18 UTC. Baseline: [the `d4d94e2b` audit of PR #615](../README.md) and [Pass 18](../../../docs/art-loop/reports/pass-18-zone7-routes/README.md) (#655).

**Status: PARTIAL and PROVISIONAL.** No deployment of this revision was reachable, so every ride ran on a local production build with a software renderer. The route, fallback and fault results hold for this build. The 25 MB transfer result is a local measurement with a Brotli estimate. The 55 FPS gate was **not measured**. No release verdict.

## Environment

| Item | Value |
| --- | --- |
| Deployment | None matched. Production `skate-atl.vercel.app` serves `main-D5tvedCo.js` (`main`, 22 commits behind). The Vercel preview of PR #676 (built 2026-12-17 14:21 UTC, after #677 merged) answers HTTP 302 to Vercel sign-in. It was not used. |
| Host | `vite preview` of `npm run build` on loopback, `http://127.0.0.1:4173`, bundle `main-BsQJfhCL.js`, Node 24.24.0 |
| Encoding | HTTP/1.1, identity for all assets (gzip for the HTML only). Vercel sends Brotli; see the estimate below. |
| Browser | Chromium 158.0.8127.88 headless, Playwright 1.63.0, cloud container, 4 CPU, no GPU |
| Renderer | `ANGLE (Mesa, Vulkan 1.4.335 (llvmpipe (LLVM 20.1.2 256 bits)))`, software |
| Game | High PBR, full post, DPR 1, governor off, free skate, muted, `npcseed=1`: 40 crowd, 90 walkers, 5 NPC skaters, 68 moving and 450 parked cars |
| Capture | Held game clock at 12 Hz render and 60 Hz physics (the #615 run used 30 Hz on the main route). Viewport **640 × 360**, not 1280 × 720: one frame took 1.0 s at 720p. |

## Results against the gates

| Gate | Result | Standing |
| --- | --- | --- |
| Full route under 25 MB (#18) | **48,474,253 bytes** Nia and **48,930,069 bytes** Marcus, CDP `encodedDataLength`, cache off, 221 responses, identity. Return leg added 0 bytes. Brotli quality 9 of the same GLB, WASM and text files gives **35.84 MB** and **36.06 MB**. | Over budget on both counts. Provisional: not a deployed measurement. |
| Median desktop FPS over 55 (#18) | Not measured. A software renderer cannot prove this gate. | Open |

GLB files are 40.41 MB of the Nia total (80 responses, 30.15 MB with Brotli), WASM 3.28 MB (1.05 MB), WebP 2.73 MB, JS 1.17 MB. Largest files: `skater-transfer` 4.85 MB (Marcus 5.31 MB), `ponce-trail` 4.00 MB, Rapier WASM 3.08 MB, `skater-npc` 2.07 MB and 1.54 MB, `ralph-mcgill-bridge` 1.96 MB. With the 30 location packages blocked the route transferred 24.72 MB, so the packages cost 23.75 MB of identity bytes. The full inventory is in [`rides.json`](rides.json).

## Rides

All rides start from a cold page with the cache disabled. Times are ride time from the first input. Station is metres from Ponce.

| Ride | Samples | Finish error | Bonks / slides / falls / respawns | Crowd bumps | Off-screen samples | Closest person |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| Nia south, streamed (cold, filmed) | 2,782 | 0.00 m | 0 / 0 / 0 / 0 | 0 | 0 | walker 74, 1.077 m at 01:36.333, 845.4 m |
| Nia north, same page | 2,755 | 0.00 m | 0 / 0 / 0 / 0 | 0 | 0 | NPC skater, 0.984 m at 01:55.667, 1,019.3 m |
| Marcus south, streamed (cold) | 2,772 | 0.00 m | 0 / 0 / 0 / 0 | 0 | 0 | walker 49, 0.813 m at 00:53.250, 467.7 m |
| Marcus north, same page | 2,742 | 0.00 m | 0 / 0 / 0 / 0 | 0 | 0 | walker 87, 0.951 m at 02:07.417, 909.2 m |
| Nia south, 30 packages blocked | 2,782 | 0.00 m | 0 / 0 / 0 / 0 | 0 | 0 | same as streamed |
| Nia north, 30 packages blocked (separate cold page) | 2,755 | 0.00 m | 0 / 0 / 0 / 0 | 0 | 0 | same as streamed |

- Each leg has 29 station screenshots, every 75 m plus both ends, each within 0.8 m of its mark: [Nia south, no HUD](nia-south-stations-clean.jpg) · [Nia north](nia-north-stations.jpg) · [Marcus south](marcus-south-stations.jpg) · [Marcus north](marcus-north-stations.jpg) · [fallback south](nia-fallback-south-stations.jpg) · [fallback north](nia-fallback-north-stations.jpg).
- [Uninterrupted ride](nia-south-uninterrupted.mp4): Nia south, 2,782 consecutive stage frames, 231.8 s at 12 Hz.
- Fallback: every skater position, ground ID and camera position matched the streamed ride exactly, 2,782 of 2,782 south and 2,755 of 2,755 north. The trail stays visible and the minimap kept its tiles in all 58 station shots. The #615 minimap loss did not recur here; the long fallback side sweep where it appeared was not repeated.
- Zero page errors and zero console errors on every page.
- The two northbound soft bumps of #615 (1,120 m and 176 m) and Marcus's 0.114 m pass did not recur with this revision's crowd.

### Turnbacks at package lines

| Line | Nia finish error | Marcus finish error |
| --- | ---: | ---: |
| z = −670 | 0.11 m | 0.07 m |
| z = −275, downhill | **81.57 m, 17 bonk ticks** from 00:19.750 at (281.45, −232.47) | **83.17 m, 1 slide tick** |
| z = 195 | 0.21 m | 0.06 m |
| z = 470 | 0.24 m | 0.05 m |
| z = 760 | 0.14 m | 0.08 m |
| Ralph deck, northbound | 0.25 m | 0.26 m |

### Side paths and free skate off the main trail (Nia, 13 of the 68 plans)

Only the plans named in the #615 fault list and the Zone 7 plans of #655 ran. The other 55 plans did not run.

| Plan | Metres | Finish error | Bonks / slides | Off-screen | Note |
| --- | ---: | ---: | --- | ---: | --- |
| `1-approach` | 127.1 | 0.00 | 0 / 0 | 4 | camera fault, below |
| `1-return` | 114.8 | 0.00 | 0 / 0 | 2 | camera fault, below |
| `3-original-entry` | 273.5 | 0.00 | 1,397 / 0 | 0 | pad snag, below |
| `3-willoughby-to-skatepark` | 292.1 | 0.00 | 0 / 0 | 0 | alternate entry works |
| `3-freedom-to-south-seam` | 186.5 | 0.00 | 0 / 0 | 0 | no bump |
| `3-willoughby-street-to-field` | 138.8 | 0.00 | 0 / 0 | 0 | no bump |
| `4-bridge-to-alaska` | 123.5 | 0.00 | 7 / 25 | 0 | snag, below |
| `4-bridge-to-alaska-return` | 123.6 | 0.00 | 7 / 14 | 0 | snag, below |
| `5-mcGruderWest` | 310.5 | 0.00 | 0 / 0 | 0 | no bump |
| `6-lakeAvenue` | 346.2 | 0.00 | 0 / 0 | 0 | close pass, below |
| `7-crossingMarketSouth` | 241.0 | 0.00 | 0 / 0 | 0 | |
| `7-auburn` | 261.7 | 0.00 | 0 / 0 | 0 | #655 stop holds, no fence slide |
| `7-euclid` | 188.5 | 0.00 | 0 / 0 | 0 | #655 stop holds, no fence slide |

## Fault list of #615, rechecked

Positions are local metres (x east, z south). [Fault screenshots](side-faults.jpg).

| Fault | At `8bf87b25` | Where and when | Owner |
| --- | --- | --- | --- |
| Cold transfer over 25 MB | **Still present** | 48.47 MB local, 35.84 MB Brotli estimate | #18 |
| Streaming stalls near 1,304–1,307 m | Not measured (needs a GPU) | — | #18, #489 (closed) |
| Follow camera cuts into the skater on the North Avenue approach | **Still present** | `1-approach` 00:12.250–00:12.500 at (−46.86, −724.68); `1-return` 00:09.667–00:09.750 at (−39.56, −724.35) | No issue found. Zone 1 camera. |
| Ralph McGill north landing grade | **Still present, unchanged** | 0.469089 m over 1 m, 46.91%, normal Y 0.95783, deck `w83291376`, (213.528, −316.633) to (214.169, −315.865) | #611 and #484 are closed. No open issue. |
| Stopped skater cannot turn uphill south of Ralph | **Still present** | `turn--275`, both skaters, above | No issue found. Skate controller. |
| Willoughby west entry snags on the park pad | **Still present** | `3-original-entry` from 00:47.417 at (258.68, −1.55), 1,397 bonk ticks | No issue found. Zone 3 pad solids. #483 is closed. |
| Freedom Parkway pier on the skate line | **Still present** | Nia south, film frames 1459–1468, 02:01.6–02:02.3, 1,069–1,076 m: [the pier hides her and fills the camera](freedom-pier-south.jpg) | No issue found. Zone 3 art and camera. |
| Alaska approach snag | **Still present** | Slide from 00:04.750 at (122.42, 369.32), first bonk 00:06.083 at (115.11, 369.24); return 00:15.583 at (114.95, 369.24) | No issue found. Zone 4 deck. |
| Close pedestrian passes | **Still present** | `6-lakeAvenue` walker 48 at 0.111 m, 00:31.417, (191.38, 661.26). New on this revision: `7-euclid` walker 46 at 0.140 m, 00:14.917, (406.85, 912.37); `1-approach` walker 69 at 0.205 m, 00:03.000, (8.52, −720.09); `4-bridge-to-alaska` walker 20 at 0.223 m, 00:04.667. No crowd bump counted on any ride. | #483 is closed. No open issue. |
| Krog crossing paint under the sidewalk | **Still present, unchanged** | 6 of 134 triangles 7.082–7.161 mm under `Trail_Z7_cast_sidewalk` near (−97, 807) | #611 and #484 are closed. No open issue. |
| Southern map cut at the barricades | **Changed** | Auburn and Euclid stop before the fence (#655): 0 slide ticks. The Auburn end shows a branded fence and the "Edge of the map" line. Euclid's end was not reviewed by eye. | #532 (closed) |
| Minimap blank in long fallback play | Not reproduced on the main route. Long sweep not repeated. | — | Open question |

## #647 recheck

`node docs/art-loop/reports/pass-7-pedestrians/passes.mjs` with and without `--no-bank`, pure simulation, 24 passes each. Both outputs are **byte-identical** to the recorded `after/passes.json` and `after/control.json`.

- **Seed 3 Willoughby overlap: still present.** Phone tier, turn, no bank: 7 overlapping samples, minimum −0.1604 m, walker 34 at tick 357, (322.79, −124.91). With a bank the same pass has 0 overlaps and a 1.049 m gap.
- **Freedom step: still present.** High tier, seed 3: walker 4 moves 0.55 m in one tick at tick 434, with or without a bank.
- All 24 banked passes: 0 overlaps, 0 bumps, 0 seat pops.

The browser rides of that pass (`rides.mjs`, Metal GPU) did not run here.

## Checks

- `npm test -- --maxWorkers=2 --testTimeout=120000`: 3,385 of 3,385 tests passed in 252 files.
- `npm run build`: passed with the known chunk-size warning.
- `npx playwright test e2e/eastside-continuity.spec.js --project=chromium`: 1 of 1 passed (SwiftShader, development server; the facade kit missed its 3 s window there).
- The full Playwright suite did not run (#519 owns it).

## Not done

- No deployed measurement: host, Brotli transfer and the cold load time on Vercel are unverified for this revision.
- No FPS, slow-frame or stall measurement.
- 640 × 360 and 12 Hz instead of 1280 × 720 and 30 Hz. The HUD covers much of each station screenshot at this size; only Nia south has HUD-free frames.
- 55 of 68 side plans, the fallback side sweep, and Marcus on side paths (the harness plans them for Nia only).
- No person rode it. Physical phones (#469, #476) and the five-person cold start (#266) are separate.

## Reproduce

```sh
git fetch origin codex/eastside-integration && git checkout 8bf87b250fd1e3aa7a99c63008d5476ba1a64e51
# The measured revision predates the harness settings and the analyzer. Take those two files
# from the branch that holds this report (the pull request branch until it merges).
git checkout origin/codex/eastside-integration -- scripts/zones/continuity.mjs reports/eastside-continuity/8bf87b25/analyze.mjs
npm ci && npm test -- --maxWorkers=2 --testTimeout=120000 && npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort &
export CHROME=/opt/pw-browsers/chromium CHROMIUM_WEBGL_RENDERER=lavapipe CHROMIUM_LAVAPIPE_THREADS=auto \
  CHROME_ARGS=--ignore-gpu-blocklist EXPECT_RENDERER=. CONTINUITY_LOAD_MS=1500000 \
  CONTINUITY_VIEWPORT=640x360 MAIN_FPS=12 SIDE_FPS=12
CONTINUITY_OUT=out/nia-main      ONLY='^(south|north)$' node scripts/zones/continuity.mjs loaded nia
CONTINUITY_OUT=out/marcus-main   ONLY='^(south|north)$' node scripts/zones/continuity.mjs loaded marcus
CONTINUITY_OUT=out/nia-fallback  ONLY='^south$'         node scripts/zones/continuity.mjs fallback nia
CONTINUITY_OUT=out/nia-fallbackN ONLY='^north$'         node scripts/zones/continuity.mjs fallback nia
CONTINUITY_OUT=out/nia-turns     ONLY='^(turn-|ralph-deck)' node scripts/zones/continuity.mjs loaded nia
CONTINUITY_OUT=out/marcus-turns  ONLY='^(turn-|ralph-deck)' node scripts/zones/continuity.mjs loaded marcus
CONTINUITY_OUT=out/nia-sides ONLY='^(1-approach|1-return|3-original-entry|3-willoughby-to-skatepark|3-freedom-to-south-seam|3-willoughby-street-to-field|4-bridge-to-alaska|4-bridge-to-alaska-return|5-mcGruderWest|6-lakeAvenue|7-crossingMarketSouth|7-auburn|7-euclid)$' \
  node scripts/zones/continuity.mjs sides nia
BYTES=1 node reports/eastside-continuity/8bf87b25/analyze.mjs out/nia-main out/marcus-main out/nia-fallback out/nia-sides out/nia-turns
node docs/art-loop/reports/pass-7-pedestrians/passes.mjs /tmp/passes.json
node docs/art-loop/reports/pass-7-pedestrians/passes.mjs /tmp/control.json --no-bank
npx playwright test e2e/eastside-continuity.spec.js --project=chromium
```

On a GPU host leave out the `CHROMIUM_*`, `CHROME_ARGS`, `EXPECT_RENDERER`, `CONTINUITY_VIEWPORT` and `MAIN_FPS` settings, and run `node scripts/zones/continuity.mjs bench` for the FPS gate. A main leg takes about 45 minutes here with two rides in parallel. Map data © OpenStreetMap contributors.
