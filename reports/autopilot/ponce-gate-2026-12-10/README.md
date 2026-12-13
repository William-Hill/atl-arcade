# Train 2 gate: Ponce playtests #468 and #470, 2026-12-10

Build: `main` at `18d9f553` (all 11 train 2 pull requests merged). Branch `gate/t2-ponce` adds only this folder, the page
script `reports/autopilot/ponce-gate-page.mjs`, the prompt `reports/autopilot/ponce-gate-2026-12-10-prompt.txt` and the
decision entry. After the first verdict (FIX FIRST) the branch also fixes the 2 failed specs and the phone lead of the
#474 camera. Section 4 lists these changes. One game file changed: `src/render/follow-camera.js`.

Player: Autopilot (the agent with the Jev decision model), keyboard only. No person played. The physical phone, the
15-minute session with sound and the local skater are pending human coverage.

## Verdict: PROCEED (first verdict: FIX FIRST)

The first verdict was FIX FIRST, because 2 train 2 browser specs failed on merged `main` (section 1). This branch fixes
them (section 4). With the fixes, the 7 train 2 specs pass: 12 of 12 tests. The Autopilot evidence (section 3) meets the
hypothesis on a small sample. Thus the verdict is PROCEED, when this branch merges. The open risks and the pending human
coverage stay open (section 3, "Pending human coverage").

The first verdict text follows. The game loop works for the agent: it grinded on its first GRIND press after 3.4 s to 3.8 s and banked a 3-link combo
after 5.32 s. Every GRIND press of the agent snapped (14 of 14). But 2 train 2 browser specs fail on merged `main`, because
the #518 placement (`a25180dc`) merged after #472 and #474 and moved their objects. Thus 2 acceptance cases of #468 (the curb
late jump and the camera approach with a carve) cannot run on `main`. Fix the 2 specs first, then run them again.

## 1. The train 2 browser specs on merged `main` (#468 evidence)

Command (headless Chromium, SwiftShader, 1 worker, 42.1 min):

```bash
E2E_PORT=5182 npx playwright test e2e/event-order.spec.js e2e/contacts.spec.js e2e/jump-windows.spec.js e2e/ponce-camera.spec.js e2e/landing-reads.spec.js e2e/effect-clock.spec.js e2e/skate-objects.spec.js --project=chromium
```

| Spec (ticket) | Result | Note |
|---|---|---|
| `e2e/event-order.spec.js` (#479) | Pass (1 of 1, 1.1 min) | The line and the bail branch at 60, 30, 20 and 12 frames a second and with a 400 ms stall. |
| `e2e/contacts.spec.js` (#471) | Pass (1 of 1, 3.1 min) | Fast aligned approach in both directions, crosswise pass, parallel pass, re-snap, kicker. |
| `e2e/jump-windows.spec.js` (#472) | **Fail** (1 of 1) | `TypeError: Cannot read properties of undefined (reading 'id')` at `e2e/jump-windows-ride.js:43`. |
| `e2e/ponce-camera.spec.js` (#474) | **Fail** (2 of 2: desktop, phone) | 600 s timeout at `e2e/ponce-camera.spec.js:82` (`window.__ride.stopped`). |
| `e2e/landing-reads.spec.js` (#481) | Pass (2 of 2) | |
| `e2e/effect-clock.spec.js` (#502) | Pass (4 of 4) | Includes the Autopilot bridge ride with smooth time, stepped time and no effects. |
| `e2e/skate-objects.spec.js` (#518, #14) | Pass (1 of 1, 9.6 min) | 6 grindable objects and a ramp; the scripted lap grinds 3 or more. |

Total: 9 tests pass, 3 tests fail.

### Cause of the 2 failures

- **jump-windows.** The ride needs a `walk-curb` placement on the Ponce block (`e2e/jump-windows-ride.js:42`). Before
  `a25180dc` the block had `walk-curb:w1118174884`. After `a25180dc` both walk curbs of the block are in `skipped`. The
  stored evidence `reports/jump-windows-472/timing.json` is from that curb, before `a25180dc`.
- **ponce-camera.** The rides `approach`, `carve` and `reverse` (`e2e/ponce-camera-rides.js`) now plan no picture tick
  (`shot` -1), so `window.__ride.stopped` never becomes true. In the pure simulation the skater starts 15 m before the rack
  rail, bonks 283 times and stops at (-97.58, -874.87) with 0 snaps. With the placement file of `a25180dc~1` the same
  `approach` ride snaps `rail:object:rack-rail:n10226559258:top`. The `ramp`, `slowTurn` and `turnBack` rides still plan a
  picture tick.

Both causes are a merge order fault: #541 (#518) moved the objects after #543 (#472) and #542 (#474) merged. Hosted CI
does not run these specs, so no check failed.

## 2. The line: push, grind, hop off, land, dance (#468)

Source: `e2e/event-order.spec.js` with `e2e/event-order-ride.js`. The planner reads the grind edges from the level, so on
`main` it picks a new edge after #518. The start and the input script are in the planner; the page replays the script tick
for tick through `__atl.runScript` (the simulation input, not key events).

Line on `main`: edge `ledge:object:path-ledge:w431795702:front`, start (-107.41, 14.04, -877.81), yaw -2.9497.

| Tick (60 Hz) | Event |
|---|---|
| 89 | snap |
| 111 | move `grind` "Ledge Grind" 176, exit (jump) |
| 145 | move `air` "Hop" 50, land |
| 232 | move `style` "Cross Step" 150 |
| 279 | bank 1128 (3 links: grind, air, style) |

Skater stats of the line: 1 snap, 0 falls, 0 respawns, 0 bonks. The bail branch on the same edge: jump 28, land 58, snap
105, bail and fall 123, land 134.

Pictures from this run: `line-approach.jpg`, `line-landing.jpg`, `line-banked.jpg` (the roll-out and the bank). The stored
clip `reports/event-order/line-30fps.mp4` and `reports/event-order/trace.json` are from the rack rail line before #518; the
spec does not write them without `EVIDENCE=1`, and this gate did not run that. The Autopilot clip `run1-first-combo.mp4`
shows a real-key line (approach, rail, planter ledge).

Three distinct grindables on one lap (#14): `e2e/skate-objects.spec.js` passes on `main`.

### Approach cases

| Case | Evidence on `main` | Result |
|---|---|---|
| Grind tap before range | `src/sim/skate/grind-windows-478.test.js` (pure simulation and the input layer, keyboard and touch) | Pass: a tap 0 to 9 ticks early snaps; 10 ticks early does not. Not run in a browser. |
| Fast aligned approach, both directions | `e2e/contacts.spec.js`, `fast-forward` and `fast-back` on `park-planter:w187954728:1` | Pass. |
| Crosswise pass | `e2e/contacts.spec.js`, `cross` | Pass: no event; the skater stays free. |
| Curb or ledge late jump (coyote time) | `e2e/jump-windows.spec.js` | **Fail on `main`** (no curb). Before #518: `reports/jump-windows-472/timing.json`. |
| Jump just before touchdown (jump buffer) | `e2e/jump-windows.spec.js` | **Fail on `main`** (same spec). Before #518: same file. |
| Approach with a carve (camera) | `e2e/ponce-camera.spec.js`, `carve` | **Fail on `main`**: no picture tick. |
| Real touch entry in Playwright | not run in this gate | Not verified. |

After the fixes of section 4, the curb late jump, the jump buffer and the camera carve case pass on `main`.

## 3. Autopilot as the player (#470)

Setup: the dev server (`npm run dev -- --port 5191`), the page script
`node reports/autopilot/ponce-gate-page.mjs <R> <scratch dir> 5191 [fxtime=...]` with `AP_PORT=8766`, and the fork
`~/Development/autopilot` (`feat/cost-estimate`) with `AUTOPILOT_AGENT=claude`, `AUTOPILOT_FAST=0`, `AUTOPILOT_SHARE=0`.
Port 8765 was in use by another program, so the bridge used 8766. Page flags: `run=free&look=toon&quality=low&governor=0&
weather=clear&time=14&teach=0&facts=0&cars=0&npcs=0`. The page script puts the skater at the lap start of the first Ponce
block, (-111.13, 12.64, -893.97), and a restart goes there too. It logs snaps, falls, banks with their links, each F press,
and one speed sample a second, from the first key press of the agent.

| Run | How | Game time | Cost |
|---|---|---|---|
| 1 | `autopilot play` with the prompt in `ponce-gate-2026-12-10-prompt.txt` (agent Claude Opus 5.5, Jev) | Episode 1: 60.2 s. Then 77.7 s after a page load. | $1.71 |
| 2 | `autopilot run` of the run 1 harness, 300 s, `fxtime=smooth` (Jev only) | 307 s, active play 0 s to 21 s | Jev only |
| 3 | `autopilot run` of the same harness, 120 s, `fxtime=stepped` (Jev only) | 123 s, active play 0 s to 59.3 s | Jev only |

The headless game ran at about 0.25 of real time, so run 1 played 60 s of the 10 minutes asked. During run 1 the page
loaded again at least twice (the bridge reconnected); the log of the first episode comes from the gate log that the agent
read (`run1-endlog.json`). The page script now keeps one segment for each page load.

### Numbers against the hypothesis

| Segment | Active play | First grind | First 3-link combo | Grinds / GRIND presses / missed | Rail falls | Best links |
|---|---|---|---|---|---|---|
| Run 1, episode 1 | 60.2 s | 3.78 s | **5.32 s** | 4 / 4 / 0 | 1 | 3 |
| Run 1, after the page load | 77.7 s | 3.75 s | none | 2 / 2 / 0 | 0 | 2 |
| Run 2 (smooth) | 21 s | 3.50 s | none | 3 / 3 / 0 | 0 | 2 |
| Run 3 (stepped) | 59.3 s | 3.43 s | none | 5 / 5 / 0 | 1 | 2 |
| **All** | **218 s (3.6 min)** | 3.4 s to 3.8 s | 5.32 s (1 of 4 segments) | **14 / 14 / 0** | **2** | 3 |

- Hypothesis "3-link combo within 3 minutes": met once, at 5.32 s, in the only run with the language model agent. The 3
  replays banked only 2 links (grind and hop): the harness chose no dance in the 0.8 s link window after the landing.
- Hypothesis "fewer than 1 accidental rail fall per minute": 2 falls in 3.6 min of active play, **0.55 a minute**. Run 1
  episode 1 alone gives 1.0 a minute (1 fall in 1 minute). The sample is too small for a firm result.
- Attempted grinds: 14 F presses, 14 snaps, 0 missed presses.

### Where the agent could not see the line, missed a press, or lost speed

- **Line.** Every rail and ledge of the block stands beside the trail, on raised ground, 4 m to 29 m away and 60 to 152
  degrees off the heading when the skater is near (`run1-endlog.json`, `unseen_lines`, 13 entries). The trail never leads
  into a rail; the skater must leave the trail and aim. This is a geometric test in the harness, not a check of the frames.
- **Presses.** No missed press: 0 of 14 GRIND presses. The agent's report names none.
- **Speed.** Run 1: 4 bonks and a stop of 2.1 s at the south end of `dock-ledge:w741961703`, (-60.8, -742.4). Run 1 after
  the page load: under 1 m/s from 7 s to 16 s and from 22 s to 26 s. Run 3: stops at (-98.4, -822.2) from 10.9 s to 12.5 s
  and at (-94.17, -804.64) from 17 s to 23 s.
- **Hard stop at a picnic table (run 2).** After a hop at 7.8 m/s the skater hit a picnic table of the seating area beside
  the trail, (-75.8, -747.37), and stopped within 1 s with no slide (`run2-stop-at-table.jpg`). The harness then pushed the
  same heading every 3 s for 286 s and did not move. A test in the pure simulation shows she is not pinned: push with a steer
  key moves her 2.1 m to 10.4 m in 5 s from each of 12 headings. Push with no steer toward yaw -0.52 to 0.00 moves her 0 m.
  So the long stop is a harness fault; the stop dead from 7.8 m/s is a feel item for a person to judge.
- **After the fall (run 3).** A snap on `ledge:object:park-planter:w187954728:1:back` at 7.83 m/s, then a fall 0.35 s later
  at (-112.73, 14.50, -863.97). The harness did not start again and the skater stood beside the planter for 64 s.

### Limits of this evidence

- The agent is not a new player. Its harness read the grind edges from the codex (`run1-edges.json`) and steered to them;
  the prompt asked it to find them from the screen.
- 3.6 min of active play, 2 falls, 1 three-link bank. The 10 minutes asked were not played.
- Smooth against stepped effect time (#502): run 2 and run 3 are not a controlled pair (Jev choices differ, run 2 stopped
  at 21 s). First grind 3.50 s and 3.43 s; grind to bank 1.4 s in both. The deterministic evidence is
  `e2e/effect-clock.spec.js` (the same falls, movement and event ticks), which passes on `main`.
- The cost of runs 2 and 3 (Jev decisions only) is not in their logs.

## 4. The fixes on this branch (after the first verdict)

Commits on `gate/t2-ponce` after `3b3f3486`:

| Commit | Change |
|---|---|
| `fba0a27f` | `e2e/jump-windows-ride.js` and `e2e/ponce-camera-rides.js` find their objects from the level data. |
| `56d74b6d` | Review fixes of PR #549: the page log and the harness edges file. No game change. |
| `3208b634` | Game code: the phone lead of the #474 camera (`src/render/follow-camera.js`) and a Vitest test. |
| `30193673` | `e2e/ponce-camera.spec.js` keeps only the ride events up to the tick of the script end. |

### The ride files (`fba0a27f`)

- **jump-windows.** The ride takes the first Ponce `ledge` placement (the walk-curb rule first) whose plan meets the
  spec checks: 2 parallel two-point edges of the same length, and the coyote and buffer cases in the pure simulation. On
  `main` it takes `path-ledge:w431795702` (drop 0.400 m, leave tick 57, fall 12 ticks, buffer land tick 76). On the old
  placement it takes `walk-curb:w1118174884`, the curb of the stored evidence.
- **ponce-camera.** The rail rides take the first Ponce `rail` placement and the longest run-up (15 m to 8 m) from
  either end where the approach snaps and each rail ride gets its picture with 0 bonks. On `main` this is 12 m from the
  north end of `rack-rail:n10226559258`. On the old placement it is the original 15 m line.

### The phone lead (`3208b634`, game code)

Cause. With the ride files fixed, the phone tier failed one check: the lead showed the rack rail in 0.644 of the
approach frames, under the target of 0.9. On the new line the skater rolls past `park-planter:w187954728:1` first. The
lead for the planter is about 0.31 rad to one side. The rack rail then becomes the next feature, dead ahead. The middle of
the rail gave no side (under 0.03 rad), so the camera used the side of the planter. On the tall screen that side puts the
lead on the other side of the skater. The lead then crossed behind her at the rate limit (0.7 rad/s), and her body
covered the rail from 6.5 m to 4.6 m, for about 20 frames.

Change. For a feature dead ahead, the camera now uses the side where the current lead shows the feature. The rate limit,
the smoothing, the frame-rate independent step, the reduced motion path (0 lead) and the wall and fence checks do not
change. The new Vitest test rides past a planter at each side to a rail dead ahead, on a wide and a tall screen. It
fails on the old code (0.70 of the approach clear) and passes on the new code.

Before and after, deterministic replay (`fix-lead-replay-main.txt`, `fix-lead-replay-old-placement.txt`). The replay
steps the pure simulation and the follow camera at 1/60 s with the spec rides and window rules, with no wall rays. It
compares the old and the new camera code. Share of approach-window frames with the feature clear (lead variant):

| Ride | `main` desktop old | `main` desktop new | `main` phone old | `main` phone new | old placement, all |
|---|---|---|---|---|---|
| approach | 1.000 | 1.000 | 0.683 | **1.000** | equal |
| carve | 0.854 | 0.854 | 0.813 | 0.813 | equal |
| ramp | 1.000 | 1.000 | 1.000 | 1.000 | equal |
| slowTurn | 1.000 | 1.000 | 0.954 | 0.954 | equal |
| reverse | 1.000 | 1.000 | 0.683 | **1.000** | equal |
| turnBack | 0.880 | 0.880 | 0.496 | 0.496 | equal |

The change acts only on the phone `approach` and `reverse` rides of the `main` line. On the old placement every ride of
both tiers gives the same number with the old and the new code. The base and reduced variants do not change (0 lead).

Before and after, browser spec on `main` (`fix-camera-metrics-*.json` before, `fix-lead-metrics-*.json` after). The
browser counts real frames, so the window sizes and the shares change from run to run by a few frames:

| Ride | desktop lead before | desktop lead after | phone lead before | phone lead after |
|---|---|---|---|---|
| approach | 1 | 1 | 0.644 | **1** |
| carve | 0.917 | 0.917 | 0.8 | 0.815 |
| ramp | 1 | 1 | 1 | 1 |
| slowTurn | 1 | 1 | 0.965 | 0.969 |
| reverse | 1 | 1 | 0.643 | **1** |
| turnBack | 0.929 | 0.926 | 0.512 | 0.495 |

The phone turnBack moves by under 1 frame of its window; the deterministic replay gives the same value for both codes.
The maximum lead after the fix is 0.408 rad (limit 0.42). `fix-lead-phone-approach.jpg` is the phone picture with the lead.

The old placement in the browser, one run with each code (lead variant, old code then new code). Desktop: approach 1
and 1, carve 0.647 and 0.7, ramp, slowTurn, reverse and turnBack 1 and 1. Phone: approach 0.952 and 0.984, carve 0.803
and 0.825, ramp 1 and 1, slowTurn 0.935 and 0.965, reverse 0.966 and 1, turnBack 0.654 and 0.559. The phone turnBack
drop is browser noise, not the change: the base variant, which has no lead, also moved from 0.387 to 0.291 between the 2
runs, and the deterministic replay gives 0.590 for both codes. In both runs the desktop `ramp` ride failed the event
check; `30193673` fixes that race (next part).

### The spec event race (`30193673`)

The first run of the 7 specs after the camera fix had 10 passes and 2 fails: `ponce-camera` desktop and phone, both at
the `ramp` ride, where the lead variant had a `bank@268` event and the base variant did not. `runScript` resolves at the
script end (tick 265), but the spec read `atl.events` later, after the page ran more fixed steps. The same fail came
with the old camera code. The spec now keeps only the events up to the tick of the script end.

### The spec results after the fixes

| Spec (ticket) | Result |
|---|---|
| `e2e/event-order.spec.js` (#479) | Pass (7-spec run, 33.1 min) |
| `e2e/contacts.spec.js` (#471) | Pass (7-spec run) |
| `e2e/jump-windows.spec.js` (#472) | Pass (7-spec run) |
| `e2e/ponce-camera.spec.js` (#474) | Pass, 2 of 2 (run again after `30193673`, 11.1 min). In the 7-spec run before `30193673`: fail, 2 of 2, at the `ramp` event check. |
| `e2e/landing-reads.spec.js` (#481) | Pass, 2 of 2 (7-spec run) |
| `e2e/effect-clock.spec.js` (#502) | Pass, 4 of 4 (7-spec run) |
| `e2e/skate-objects.spec.js` (#518, #14) | Pass (7-spec run, 10.3 min) |

Vitest: 3079 of 3079 pass (226 files). The 7 specs did not run again together after `30193673`; only the changed
`ponce-camera` spec ran again.

## Pending human coverage (#470)

- A touch pass on a physical phone.
- The deferred 15-minute session with sound: wheel contact, rhythm cue and on-beat feedback.
- A new human player and the local skater's feedback (push cadence, carve, landing, transition into dance).

## Files

| File | What |
|---|---|
| `run1-report.json`, `run1-findings.md` | The agent's report and its 6 findings (its own text). |
| `run1-endlog.json` | The gate metrics and the harness log of episode 1. |
| `run1-harness.py`, `run1-edges.json` | The harness that runs 2 and 3 replay, and the edges it read. |
| `run1-page-after-reload.json`, `run2-page.json`, `run3-page.json` | The page logs (`ponce-gate-page.mjs`). |
| `run2-decisions.txt`, `run3-decisions.txt` | The Jev decisions of the replays. |
| `run1-*.jpg`, `run2-*.jpg`, `run3-*.jpg`, `run1-first-combo.mp4` | Pictures and a 14 s clip (640 px, 24 fps) of run 1. |
| `line-approach.jpg`, `line-landing.jpg`, `line-banked.jpg` | The `event-order` line on `main`, from this gate's spec run. |
| `fix-camera-metrics-desktop.json`, `fix-camera-metrics-phone.json`, `fix-camera-phone-approach-base-lead.jpg` | The camera spec on `main` with the ride fix, before the lead fix. |
| `fix-lead-metrics-desktop.json`, `fix-lead-metrics-phone.json`, `fix-lead-phone-approach.jpg` | The camera spec on `main` after the lead fix. |
| `fix-lead-replay-main.txt`, `fix-lead-replay-old-placement.txt` | The deterministic replay of the 6 rides: old and new camera code, both tiers. |

Note on the page logs. The old harness wrote `run2-page.json` and `run3-page.json`. Its `metrics()` did not count a slow
span that was still open at the last sample. Thus the `slowSpans` of these files do not show the open stops: run 2 from
t=21 to t=307 and run 3 from t=60 to t=123. The page script now counts an open span of 3 s or more. The gate did not
run Autopilot again.
