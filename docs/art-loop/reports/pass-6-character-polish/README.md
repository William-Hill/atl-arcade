# Skate ATL · Pass 6 · Player transitions

**For a blind review, open [the films and empty scorecard](review.md) first.** Two independent scores and their spread are still outstanding. This local assessment is by the implementer. It does not establish a new #451 score, meet the #510 release bar or replace Atlanta skater review.

Compared `93640ede` with `3ec3302f` on December 16, 2026. [Scope and clip history](scope.md) · [Inventory](inventory.json) · [Pose measurements](measurements.json) · [Ride samples](rides.json)

## What changed

The clearest faults appeared when input cut one action short. The chase camera showed Nia facing the camera on tick 187 and facing away on tick 188, although her travel direction had stayed fixed. On tick 298 the dust appeared while she still hung in the grab. In both cases Marcus already eased through the same transition.

[Desktop Nia](nia-high.jpg) · [Desktop Marcus](marcus-high.jpg) · [Compact Nia](nia-phone.jpg) · [Compact Marcus](marcus-phone.jpg). In each pair of rows the original comes first. Desktop rows 1–2 show ticks 52, 98, 186, 188 and 195. Rows 3–4 show 285, 296, 298, 300 and 307. Compact rows show 98, 188 and 298. These are center crops of the game camera on the Eastside skatepark route. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

| Transition | Desktop before → after | Compact before → after |
| --- | --- | --- |
| Nia, Toe Spin into Jump, peak turn per frame | 160° → 10° | 160° → 10° |
| Nia, Toe Spin into Jump, peak wrist step | 89.6 → 12.9 cm | 64.9 → 20.7 cm |
| Nia, Sit Spin into Jump, peak ankle step | 89.2 → 9.6 cm | 95.1 → 8.7 cm |
| Nia, Rocket Grab, lowest wheel at impact | 37.5 cm → 0.5 mm | 37.8 cm → 0.5 mm |
| Nia, Tuck Knee, lowest wheel at impact | 54.4 cm → 0.5 mm | 56.0 cm → 0.5 mm |
| Nia, sustained right carve, lowest wheel | 0.5 mm → 0.5 mm | −10.3 cm → 0.5 mm |
| Marcus, Manual, peak head rotation per frame | 7.00° → 0.64° | 7.00° → 0.64° |

The wrist, ankle and wheel numbers come from the player replay on flat ground. The game trace independently shows the spin step and the landing weight. Both Nia rigs now reach 99.7% landing pose on tick 297 while the trick is still Rocket Grab. The stumble begins at tick 298. Marcus reaches 98.6% on tick 296 and stumbles on 297. All five grabs on all four rigs put the lowest wheel within 1 mm of the ground at impact in the flat replay.

### Review and iteration

- The first turn correction used Marcus’s shorter arc and left the old 60 ms pose fade. The head no longer reversed instantly but a wrist still moved 38.2 cm in a single desktop frame and 56.5 cm on compact. Let Nia fold into Jump over 220 ms. Held turns still use the scoring clock. The early interruption unwinds toward forward, so this remains a stylized recovery.
- Preparing for contact during descent gave Nia time to unfold. The first attempt swept her left hand through the raised knee on desktop. [Release close-ups](arm-release.jpg) show Mute then Side, trial above final, ticks 22, 24, 26 and 28. Opening the left shoulder during the overlap brought minimum sampled palm clearance from −11.3 to +31.1 mm for Mute and −17 to +24.4 mm for Side. The correction falls away at either endpoint. It leaves the held poses intact. The Rocket hands still miss a convincing toe-box grip.
- In the compact bank the stance sank until one boot disappeared into the grid. Counting carve weight in the existing compact support solve keeps the wheels visible. The upper body and stance are unchanged.
- Marcus’s head reached 7° at half a second and held until wrap. Mirror the first half of the head track into the second at load time, including compact’s sparse key times. The original glance remains. The wrap step at frame 59 fell from 6.999° to under 0.001° on both rigs. His other sampled motions matched the baseline throughout.

### Blind film key

The 832 × 540 films pair a rear follow view with a fixed relative close view on the replay grid. The separate chase sheets above use the real game. At 30 fps, the hop interrupts the spins at about 0.48 s and the Rocket wheels meet the floor at 0.70 s. The Manual loops once a second. In the carve watch the near boot at 1.17 s.

| Move | Before | After |
| --- | --- | --- |
| Nia Toe Spin | [K4](K4.mp4) | [M8](M8.mp4) |
| Nia Rocket Grab | [B7](B7.mp4) | [R3](R3.mp4) |
| Marcus Sit Spin control, identical film hashes | [T6](T6.mp4) | [P2](P2.mp4) |
| Nia Sit Spin | [J5](J5.mp4) | [D9](D9.mp4) |
| Marcus Manual | [V1](V1.mp4) | [H9](H9.mp4) |
| Compact Nia carve | [F5](F5.mp4) | [U8](U8.mp4) |

## Controls and remaining risks

The [replay](audit.mjs) steps the game skater and mixer at 60 Hz, 100 BPM and 10 m/s initial speed after loading each player rig. It starts 36 ticks before input. Rail and Manual holds inject the pose state into a rolling replay. The rail uses a 25 mm bar and 0.1 balance. The Eastside ride below separately includes real capture and release. Desktop uses foot IK. Compact uses the existing rigid boot probe.

Distances in [the measurements](measurements.json) are metres, angles are degrees. For each inclusive window, foot and hand are the larger per-frame ankle and wrist displacements in the moving heading frame. Drift is the peak lateral step of the lower ankle. Balance is peak lateral pelvis distance from that ankle. Both are proxies, particularly in double support. Neither measures tire slip, center of mass or the true toe-stop pivot. A wheel below a narrow rail’s top is expected when straddling the bar.

| Unchanged control | Nia high / phone | Marcus high / phone |
| --- | --- | --- |
| Held Toe Spin, peak lateral step | 1.41 / 1.27 cm | 2.64 / 2.64 cm |
| Held Toe Spin, peak lateral pelvis offset | 7.95 / 7.74 cm | 15.00 / 15.01 cm |
| Cross Step, deepest signed ankle spread | −21.15 / −14.66 cm | −19.83 / −19.81 cm |
| Cross Step, minimum 3D ankle spacing | 27.04 / 11.30 cm | 34.30 / 34.29 cm |
| Cross Step, reopened after coast recovery | 21.88 / 27.23 cm | 38.10 / 38.10 cm |
| Frontside hold, peak lateral ankle step | <0.1 / <0.1 mm | <0.1 / <0.1 mm |

Every rig repeated Toe Spin at ticks 36, 72, 108 and 144. Cross Step and Swag Surf scored at 72 and 144. The four-beat Surf cycle spans both awards. The unchanged controls include all sampled frames from approach through return to coast. The [inventory](inventory.json) compares first and last key rotations, ignoring quaternion sign. The Manual seam closes. Compact Nia’s Smooth Quad still has a 12.16° endpoint difference (#628). Its source length is 6.208 beats, as is Marcus’s Jam Groove. Drumline Count and Jam Step last 4.958 source beats. These durations do not establish where a dancer should accent the music.

The clothing screen uses a 25 mm sphere near each palm and skinned torso and leg vertices every fourth tick and every tick from 17 through 34 for grabs. Compact uses the whole body filtered by dominant joint. Negative values flag proximity for review. These are sampled proxies, with no continuous triangle or finger collision test. The same flags remain on compact Nia’s carve (5 samples) and Marcus’s Mute release (1 high, 4 compact). The limited changes leave those poses for separate review. No new GLB, Blender joint-limit, flip or stretch certification, dedicated outfit matrix or facial performance review. No independent reviewer or real skater participated. #595 and #22 remain open.

## Cost and verification

Headless Chromium on Apple M4 Max via hardware ANGLE Metal. High used 1280 × 720 and phone used mobile and touch emulation at 844 × 390, DPR 1. No software-rendered numbers are mixed in. Each case used the same 390-tick free-skate route twice, first for warmup, then for timing. A separate replay supplied screenshots. 14:00 clear light, capture mode, governor off, traffic and crowds disabled. Ready measures navigation to five frames with skater, props and initial landmarks loaded. Cache state varies. Timing is 390 successive animation-frame intervals, nearest-rank percentiles and 1000 divided by mean interval. The short runs reached the 60 Hz display cap and all cleared the 55 FPS floor.

| Ride | Ready ms | Mean FPS | p95 ms | p99 ms | Worst ms | >25 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia high before | 5459 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Nia high after | 3810 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Nia phone before | 3544 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Nia phone after | 2415 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Marcus high before | 5286 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Marcus high after | 3671 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Marcus phone before | 2593 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Marcus phone after | 2633 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |

[Ride traces](rides.json) include SHA-256 digests for all ticks of position and yaw, and separately for scores. Every revision pair matched. Nia banked 1,232 and Marcus 1,228 on both tiers. No page or console errors. These are desktop GPU samples. Sustained Android and iPhone play, thermal behavior and touch response still need #597.

The 29 JavaScript files referenced by the production index HTML totaled 2,486,835 → 2,487,371 bytes, or 730,813 → 730,984 bytes with Node gzip per file (+171). This is a static download estimate. Both builds used the installed dependencies. No model bytes changed. Nia’s transfer and compact GLBs remain 4,848,980 and 2,095,632 bytes. Marcus’s remain 5,304,796 and 2,464,888 bytes.

- Node 24.22.2, `npm test -- --maxWorkers=3 --testTimeout=30000` passed 3,290 tests in 241 files.
- `npm run build` with pass-specific output directories succeeded twice including landmark validation. Vite warned about chunks above 500 kB.
- `E2E_PORT=5326 npm run e2e -- e2e/player-transitions.spec.js --project=chromium` passed all four cases. Only that new spec ran. All renders, tests, builds and benchmarks used the shared exclusive pass lock.

### Reproduction

From the checkout under test serve `npm run dev -- --host 127.0.0.1 --port 5226 --strictPort`. Use a new output directory for each revision. Run each command below through a Python subprocess holding exclusive `fcntl.flock` on `/private/tmp/atl-passes-636-638.lock` and release between commands. Retain the report scripts outside the baseline checkout. Stop the local server between revisions.

```sh
node "$report/audit.mjs" "$out" film
node "$report/audit.mjs" "$out" film manual
node "$report/ride.mjs" "$out" high nia 52,98,159,186,188,190,195,285,293,296,298,300,307
node "$report/ride.mjs" "$out" phone nia 98,188,298
```

Repeat the two [ride commands](ride.mjs) with `marcus`. Set `PASS6_DIR` to the parent of the `before` and `after` outputs and run `node "$report/stats.mjs" before after`. For the expanded hand samples, the base modules were replayed via Playwright routing. All overlapping measurements matched the initial unmodified checkout. The supplemental compact carve film reinstated the old carve weight condition in isolation.
