# Pass 7 · A cheer travels down the trail

December 16, 2026 · `3f702c2e` vs local `codex/pass-7-pedestrians` · [Credits](provenance.json)

| Follow camera | Before | After | Look for |
| --- | --- | --- | --- |
| Willoughby, phone | [1](before/phone-willoughby-1.jpg) · [60](before/phone-willoughby-60.jpg) | [1](after/phone-willoughby-1.jpg) · [60](after/phone-willoughby-60.jpg) | The dog walker on the left lifts her hands. The two spectators on the right stay seated. |
| Freedom, phone | [24](before/phone-freedom-24.jpg) · [40](before/phone-freedom-40.jpg) · [60](before/phone-freedom-60.jpg) | [24](after/phone-freedom-24.jpg) · [40](after/phone-freedom-40.jpg) · [60](after/phone-freedom-60.jpg) | Watch the stroller on the left and the pair behind it. The stroller stays put as the adult turns. |
| Willoughby, High | [60](before/high-willoughby-60.jpg) | [60](after/high-willoughby-60.jpg) | The bench occupants used to stand through the seat. The seated clip still intersects the backrest. |
| Freedom, High | [40](before/high-freedom-40.jpg) | [40](after/high-freedom-40.jpg) | One standing responder in range. Keep the immediate cheer here. |

Numbers are 60 Hz ticks since the last frame before the bank. At Freedom, phone walkers 34 and 35 are a leader and member, side by side 10.6 m ahead. Both entered the cheer on sample 1 before. The first positive samples are now 16 and 24. By sample 210 both are walking along their original heading. See [before](before/rides.json) and [after](after/rides.json). The logs record simulation pose and yaw. The hands take additional time to rise.

## What changed

The existing #133 walkers pause to talk, face a partner and release a trail conversation for a moving skater. Friends use shoulder slots and yield before following. The separate #483 trail crowd, including its High rigs and distant figures, has no bank pose. The synchronous turn was in `stepPeds`, and the nearest rigs restarted their clips on promotion. This is why the change includes pedestrian integration in `peds.js` and `ped-models.js`. No changes to the trail crowd, scoring, rider, settings, camera or sound. The bank threshold stays at 1,000 points within 22 m and the seeded hold stays at 2.2–3.4 s.

[Audience applause](https://pmc.ncbi.nlm.nih.gov/articles/PMC4043176/) suggested varying the onset across spectators. [Pejsa’s gaze work](https://graphics.cs.wisc.edu/Papers/2016/Pej16/) suggested directing the turn toward a moving target. The timing below is a game design choice. The rigs turn at the root, without new gaze or foot animation.

- One person responds immediately. Distance and an existing seeded appearance value spread the remaining onsets. A friend follows a leader or partner’s planned cue by 140 ms per slot. No new random draw. The last 680 ms allow a return to the prior orientation. A repeat bank keeps the current gesture clock until the arms settle. A bank during the remaining turn back can start a fresh lift while retaining the original heading. A recycled walker loses the reaction.
- The first pass fixed the snap but left two bank-related overlaps at the Willoughby turn. Keep a moving rider’s path open by skipping new stops on the shoulder within 0.90 m of a path centerline and 4 m of its endpoint. This keeps the existing give-way code active. No destination search or route changes.
- The first visual review also found that one fixed fraction of each clip missed the arm lift. At 0.7 s the short clips are near full reach. The dog walker’s nine-second clip still has low hands there. Start that clip at 4.1 s, blend rigs over 180 ms and sample the same lift for the single baked cheer. Gate the baked silhouette to the raised part of each clip. Distant arms still change in one step. A leash or stroller handle can separate from a hand during a turn.
- A trial that omitted the timing ride changed the walker scatter on reset. Exclude that visual comparison. The retained pairs match the initial nearby IDs, positions to 1 cm, roles, pose and facing samples. The review is my own, with [independent numerical checks](compare.mjs). No outside critic or player reviewed the motion.

[Pass 2](../pass-2-immersion/README.md) owns the existing bank sound. [Pass 5](../pass-5-atlanta-authenticity/README.md) found no #488 route failure. The other passes provide the opening, daylight, camera and player recovery used here. No overlapping pedestrian work appeared in the open PR check. [#462](https://github.com/William-Hill/atl-arcade/issues/462) still needs physical profiling for 16 poses. Both tiers kept eight walk poses and 1,222,088 baked vertices. [#496](https://github.com/William-Hill/atl-arcade/issues/496) remains conditional on device CPU evidence. Distant decision cadence stays unchanged.

## Clearance and continuity

[Runner](passes.mjs) · [Before](before/passes.json) · [After](after/passes.json) · [No-bank controls before](before/control.json) and [after](after/control.json)

Use pass 5’s horizontal replay, 40 m in and 40 m out at 7 m/s, continuing or turning on both routes, seeds 1–3, both tiers. Inject 5,000 points 14 m before each junction. Include the walking pool and trail crowd, with the #483 rider radius of 0.35 m. Separate #483 tests cover NPC skaters. Counts include repeated approaches shared by the two exits.

| Across 24 bank passes | Before | After |
| --- | ---: | ---: |
| Different onset ticks in the same pass | 0/24 | 24/24 |
| Last onset from bank | 0 ms | 550 ms |
| Largest heading change during reaction | 179.89° | 10.31° |
| Seated poses lost on first tick | 16/16 | 0/16 |
| Minimum rider gap | −0.495 m | 0.200 m |
| Overlapping samples / crowd bumps | 14 / 0 | 0 / 0 |
| Abrupt stops near rider, bank / other | 108 / 20 | 104 / 20 |

An abrupt stop means speed above 0.5 m/s then zero within 15 m. No pass added a stop or increased its largest position step. The turn cap is 5.16° per 60 Hz step, doubled on a distant two-tick update. The two previously blocked Willoughby turns were Phone seed 1 (−0.063 to +0.200 m) and High seed 3 (−0.495 to +1.050 m).

The 24 no-bank controls matched byte for byte, including near-player position and speed digests. Phone seed 3 still has seven overlapping samples on the Willoughby turn (walker 34, minimum −0.160 m). High seed 3 at Freedom still has a 0.55 m single-tick step by walker 4 at tick 434, with or without a bank. These are pre-existing limitations of the replay. No claim of perfect clearance or continuity.

## Browser measurements

Playwright Chromium 153.0.8010.12 headless, Apple M4 Max hardware ANGLE Metal, desktop High 1280 × 720 and mobile touch emulation 844 × 390, DPR 1. Normal PBR, clear 14:00, seed 1, Nia, 90/45 walkers, free ride, governor and opening sequence off. No software renderer measurements. Use `__atl.peds.cheer(5000)` at tick 120 on a 10 m/s target ride. The hook bypasses scoring. The run is muted and does not verify speaker playback.

Navigation to five frames and to asset readiness are separate observations. Wait for props, skater, NPC skaters, walkers and initial landmarks. Cache and streaming state can vary. Both High pages logged the 3 s facade warning. Active facade selection is unverified. Warm each approach for 120 ticks, reset and exclude 60 ticks. Measure 360 successive animation-frame intervals per route, one held step per frame. Pool both routes for 12 seconds per row. FPS uses the reciprocal mean interval and percentiles use nearest rank. Separate screenshot rides sample 15 positions per route. Every paired camera and player digest matched, including all 1,440 timed frames. No browser errors or bumps. The [reduced-motion check](reduced.json) verified the active setting on both tiers and four clean rides, separately from timing.

| Tier | Revision | Ready / loaded ms | FPS | p95 ms | p99 ms | Worst ms | >25 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phone | Before | 2075 / 2780 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Phone | After | 2712 / 3566 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| High | Before | 3480 / 4294 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| High | After | 4157 / 5171 | 59.75 | 16.8 | 16.8 | 33.3 | 3 |
| High repeat | Before | 3803 / 4544 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| High repeat | After | 3787 / 4620 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |

Every average cleared the 55 FPS floor. High initially missed the 60 FPS target. Three long frames occurred at Freedom ticks 105, 116 and 315. Two precede the cue. The [revised](after/repeat.json) then [baseline](before/repeat.json) repeat omitted screenshot replays and matched within the pair. It showed no long frame. These short samples cannot determine the cause, sustained thermal performance, real touch latency or physical phone performance.

## Reproduction

Use the assigned worktree root, Node 24.22.2 and the installed dependencies. [rides.mjs](rides.mjs) starts and closes local Vite. For the first comparison run `measure` and both [passes.mjs](passes.mjs) commands with each revision present, preserving the scripts. Use separate absolute output directories named `before` and `after`. The repeat can run entirely on the revised tree. Vite serves the three original runtime modules directly from Git for `repeat-before`. The runner asserts that it served all three.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH"
export E2E_PORT=5377
report="$PWD/docs/art-loop/reports/pass-7-pedestrians"
locked_run() {
  python3 -c 'import fcntl,subprocess,sys
with open("/private/tmp/atl-passes-789.lock","a") as lock:
    fcntl.flock(lock,fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
out="$PWD/.cache/pass7/replay"
# Use before for the first revision, after for the second.
revision=after
locked_run node "$report/rides.mjs" "$out/$revision" measure 1
node "$report/passes.mjs" "$out/$revision/passes.json"
node "$report/passes.mjs" "$out/$revision/control.json" --no-bank

# On the revised tree
locked_run node "$report/rides.mjs" "$out/after" repeat-after 1
locked_run node "$report/rides.mjs" "$out/before" repeat-before 1
locked_run node "$report/rides.mjs" "$out/reduced" reduce 1
cp "$report/compare.mjs" "$out/compare.mjs"
node "$out/compare.mjs"
```

The report keeps selected full frames. Rerunning generates the full list named in each JSON log. `node "$report/compare.mjs"` checks the recorded results directly.

## Checks

- Full `npm test -- --maxWorkers=3 --testTimeout=30000` passed 3,304 tests in 244 files, including #483’s independent bidirectional crowd and NPC skater passes.
- `npm run build` passed. Vite warned about chunks over 500 kB.
- Only the added `npm run e2e -- e2e/ped-reaction.spec.js --project=chromium` ran. It passed 1/1 after correcting the test to stop stepping expired reactions as the game loop does. The test compares the actual hand heights on two copies of the shipped elder rig, including a mid-cheer entry, a second lift during recovery and the return to idle.
- `node docs/art-loop/reports/pass-7-pedestrians/compare.mjs` and `git diff --check` passed.
