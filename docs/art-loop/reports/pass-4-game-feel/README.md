# Skate ATL · Pass 4 · Ponce game feel

Compare [Nia before](before/phone-nia-normal-turnBack-205.jpg) and [after](after/phone-nia-normal-turnBack-205.jpg) at tick 205. On the portrait U-turn, the rail now appears to the right of the skater with about 5.6 metres left to travel. For an unlabeled review of landing cues, play the continuous films [A](../pass-2-immersion/A.mp4) and [B](../pass-2-immersion/B.mp4) with sound before reading the key below.

## Follow camera · #474

Base `93640ede` includes passes [1](../pass-1-first-impressions/README.md), [2](../pass-2-immersion/README.md) and [3](../pass-3-atmosphere/README.md) and the current main at review, `79a060d3`. The practice cue already asks for a dance on touchdown. The audio mix already gives priority to impacts. The [earlier Ponce study](../../../../reports/ponce-camera-474/README.md) used a different run-up and fewer camera samples. Both sides here use the [current six input scripts](../../../../e2e/ponce-camera-rides.js) including the clear run-up search, the tree check from #566, the same level, and one rendered frame per 60 Hz tick.

Nia finishes turning before the camera. The nearest end of the rail is almost straight ahead while its middle lies across the new heading. The old lead initially chose the side seen by the trailing camera, then reversed as the camera caught up. Targeting the midpoint on every rail still left 47 missed ticks on the portrait U-turn in the camera model. A broader change based on heading alone increased Nia's portrait carve misses from 10 to 15. The revision uses the midpoint only during the crossing on an angled rail inside the framing margin. It keeps the original wall, fence and canopy probes, the 0.42 rad limit and the 0.7 rad/s cap.

| Matched frame | Before | After |
| --- | --- | --- |
| Phone · U-turn at 170 | [before](before/phone-nia-normal-turnBack-170.jpg) | [after](after/phone-nia-normal-turnBack-170.jpg) |
| Phone · U-turn at 205 | [before](before/phone-nia-normal-turnBack-205.jpg) | [after](after/phone-nia-normal-turnBack-205.jpg) |
| Desktop · U-turn at 205 | [before](before/high-nia-normal-turnBack-205.jpg) | [after](after/high-nia-normal-turnBack-205.jpg) |
| Phone · carve at 144 | [before](before/phone-nia-normal-carve-144.jpg) | [after](after/phone-nia-normal-carve-144.jpg) |
| Desktop · carve at 144 | [before](before/high-nia-normal-carve-144.jpg) | [after](after/high-nia-normal-carve-144.jpg) |
| Phone · Marcus carve at 125 | [before](before/phone-marcus-normal-carve-125.jpg) | [after](after/phone-marcus-normal-carve-125.jpg) |

**Missed ticks** below count frames where fewer than six of eleven points on the target are in frame and clear of the 0.7 × 1.7 m body proxy. The window is rolling with the object selected, distance ≥2.5 m and absolute bearing <0.6 rad. The same inputs produce different trajectories on the two bodies. Compare each skater against their own baseline. The phone is portrait, 393 × 852. Desktop is 1280 × 720. Each cell shows before → after, then the total window size.

| Ride | Desktop Nia | Phone Nia | Desktop Marcus | Phone Marcus |
| --- | ---: | ---: | ---: | ---: |
| Approach | 5 → 5 / 63 | 0 → 0 / 63 | 3 → 3 / 65 | 0 → 0 / 65 |
| Carve | 7 → 5 / 48 | 10 → 6 / 48 | 15 → 15 / 46 | 17 → 17 / 46 |
| Ramp | 0 → 0 / 162 | 0 → 0 / 162 | 0 → 0 / 169 | 0 → 0 / 169 |
| Slow turn | 0 → 0 / 196 | 16 → 16 / 196 | 0 → 0 / 218 | 21 → 21 / 218 |
| Reverse | 5 → 5 / 63 | 0 → 0 / 63 | 3 → 3 / 65 | 0 → 0 / 65 |
| U-turn | 15 → 0 / 125 | 71 → 27 / 125 | 0 → 0 / 69 | 15 → 15 / 69 |

Nia's phone U-turn improved from 43.2% to 78.4% clear. Entry still takes 15 ticks (126–140) to come into frame. The following body obstruction shrank from 56 ticks (158–213, 933 ms) to 12 (157–168, 200 ms). Nia's phone carve gap fell from 167 to 100 ms. Marcus still has two short carve gaps, at most nine consecutive ticks (150 ms). His wider U-turn misses the rail line and has a shorter approach window. His 15 missed phone ticks are all outside the frame.

Reduced motion kept zero lead. On phone, the straight approach and reverse remained in frame but behind the body proxy throughout the measured window. The U-turn missed 86/125 ticks for Nia and 69/69 for Marcus. See [reduced approach](after/phone-nia-reduced-approach-115.jpg), [reverse](after/phone-marcus-reduced-reverse-115.jpg) and [U-turn](after/phone-marcus-reduced-turnBack-205.jpg). Exact lead samples, window counts, gap ticks, camera blockers, events and endpoints are in [before](before/) and [after](after/). At tick 205 the phone lead changed from −0.0082 to +0.2779 rad.

### What the projection misses

No skater center left the screen and no recorded camera exceeded the first modeled blocker by more than the #474 tolerance of 15 cm. This test uses the ray from one metre above the feet to the camera. It cannot certify every visible triangle. In particular, [Marcus at tick 125](after/high-marcus-normal-carve-125.jpg) is heavily obscured. Ponce's replacement tree mesh and the camera canopy disagree. Within 4 m of the oak at (−110.84, −863.99), the [baked model](../../../../assets/eastside/ponce-trial/ponce-trail.glb) has bark vertices below 10 m and leaf vertices from 13 to 18 m elevation. The level places the trunk at 14 m and the camera's fitted crown starts at 16.99 m. The skater and the foliage occupy the same height range. Changing the orbit alone cannot clear leaves around the body. The overlay and planting are unchanged.

## Movement and linking · #482 and #266

[Simulation script](timing.mjs) · [Measurements and every tap](timing.json) · [Regression tests](../../../../src/sim/skate/landing-links.test.js)

Flat control from rest, push 90 ticks, steer 0.7 for 30, then brake to rest. The speed after the first second is also the mean acceleration over that second in m/s². The Ponce recovery pair uses the same grab from tick 178, released one tick before contact or held through it. Push resumes on the next tick. Both revisions give these values.

| Skater | Speed at 1 s | First 6 m/s | Carve over 0.5 s | Brake from | Stop time and distance | Clean / stumble speed | Ticks back to 6 m/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia | 6.38 m/s | 0.967 s | 0.877 rad | 7.78 m/s | 0.783 s · 2.86 m | 5.88 / 4.11 m/s | 1 / 12 |
| Marcus | 6.09 m/s | 1.000 s | 0.794 rad | 7.62 m/s | 0.817 s · 2.98 m | 5.77 / 4.04 m/s | 4 / 14 |

For the three-link run, use the approach script and delay GRIND to tick 148 to avoid a manual. Nia snaps at 151 and Marcus at 155. Jump off at 165, land at 198, tap TRICK at 214 and resolve neutral at 218. With a fixed 100 BPM judge both earn link three at **tick 290 (4.833 s)** and bank at 337. Both dances finish 33.33 ms late for GOOD. The 225-point dance yields 1,269 banked for Nia and 1,227 for Marcus with their different grinds. Holding a valid grab through contact instead gave 73 air points versus 146 on release and retained 70% of landing speed.

The six browser rides total 1,575 ticks per skater. Counting each line once across the two bodies gives **0 falls in 52.5 s, or 0.00 scripted falls/min**. There are only two planned grinds in this sample. Repeated tiers, camera modes and revisions add no independent player exposure. The #266 learning goal and accidental-fall rate for new players remain unmeasured.

### Press timing at the Ponce rail exit

152 isolated taps, two skaters × TRICK and SPIN × neutral and left flick × offsets −12 through +6 ticks. The [input rules](../../../gdd/trick-input.md) assign TRICK to grabs in air and SPIN to the ground. The direction window is 60 ms. The grab must be at least 100 ms old on landing.

- Of 96 airborne taps, 20 gave valid grabs, 20 gave void late grabs, eight neutral presses still awaited direction when the air ended and 48 were air SPIN refusals. A left TRICK at −6 ticks is a valid Japan Grab. Neutral TRICK needs −10 ticks because direction resolution takes four ticks.
- All 56 taps at or after contact started one dance. Flicks resolved immediately and neutral presses took four ticks. These are simulation input edges. They exclude touch recognition and device latency.
- No grounded miss or evidence of repeated unintended early presses in player input. No buffer trial. Expiration, cancellation, duplicate prevention and reset tests for a new queue therefore do not apply. The pure regressions cover released and held grabs, the void boundary, a contact-tick dance, its end beat and a deterministic rerun.

## HUD-hidden comparison · #596

[Matched event and pose traces](recovery.json) for Marcus on the continuous 6.5 s Fourth Ward ride. The two linked pass 2 films keep game sound rendered from simulation ticks. This pass replayed those inputs in Chromium with the same 768 × 432 High camera and HUD hidden, sampled the game's sound cue selections with output muted and took stills 100 ms after contact. These samples do not measure speaker latency.

| Event | Normal | Reduced | Observation |
| --- | --- | --- | --- |
| Lock at 67, jump at 106 | [100](A-100.jpg) | [100](B-100.jpg) | The sideways stance and rail carry the approach. Sparks disappear under reduced motion. |
| Rail recovery at 139 | [145](A-145.jpg) | [145](B-145.jpg) | The rail trails behind the skater. The recovery uses the clean landing pose and sound. Context distinguishes this from a hop. |
| Clean hop at 217 | [223](A-223.jpg) | [223](B-223.jpg) | Both arms extend. A dust puff and paired clacks accompany the normal landing. |
| Held-grab stumble at 297 | [303](A-303.jpg) | [303](B-303.jpg) | Lower stance, bent arms, a speed cut and the low hard impact cue. The ring is absent with reduced motion. |

A first check expected only the three review touchdowns. The trace also showed an edge drop at tick 62 before the rail, with no bank. The corrected check includes that contact, the source of each landing, the selected clip and cue, and equality of the sampled events across motion preferences. The banks occurred at 186, 264 and 344. The reduced-motion hop and stumble are similar in silhouette. No independent responses were collected for any outcome. Muted and audio-only follow-ups to actual misses remain open. No feedback tuning on this evidence.

## Frame pacing · #597

Headless Chromium 153.0.8010.12 via Playwright 1.63.0, Apple M4 Max ANGLE Metal, 1× DPR. High and emulated phone both used hardware rendering. No SwiftShader sample is included. Compact Marcus loaded on phone. PBR, clear 14:00, HUD hidden, sound muted and governor off. Each run loaded a new page, waited for the skater, props and skate feature meshes, ran the whole U-turn once, then sampled a second identical U-turn over 327 real animation intervals while the simulation advanced one tick per frame. No screenshots during timing. Ready is navigation through five game frames. Loaded includes the model and mesh wait. Streaming and local Vite cache state vary.

| Tier · skater | Revision | Ready / loaded ms | Mean FPS | p95 / p99 ms | Worst ms | >25 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| High · Nia | Base | 4720 / 5859 | 60.00 | 16.8 / 16.8 | 16.8 | 0 |
| High · Nia | Revised | 4840 / 5813 | 59.82 | 16.8 / 16.8 | 33.3 | 1 |
| High · Marcus | Base | 4809 / 5908 | 60.00 | 16.7 / 16.8 | 16.8 | 0 |
| High · Marcus | Revised | 4849 / 5656 | 55.90 | 16.8 / 50.0 | 233.3 | 5 |
| Phone · Nia | Base | 3005 / 3925 | 60.00 | 16.7 / 16.8 | 16.8 | 0 |
| Phone · Nia | Revised | 5101 / 6041 | 60.00 | 16.7 / 16.8 | 16.8 | 0 |
| Phone · Marcus | Base | 3822 / 4808 | 60.00 | 16.7 / 16.8 | 16.8 | 0 |
| Phone · Marcus | Revised | 2424 / 3458 | 60.00 | 16.7 / 16.8 | 16.8 | 0 |

FPS is 1,000 divided by mean interval in milliseconds. Percentiles use nearest rank. All averages cleared 55 FPS. Nia's long frame was interval 4. Marcus had five at intervals 2, 5, 7, 8 and 9. These are in the table. Looking separately at intervals 11–327 after seeing the startup cluster, every ride averaged 60.00 FPS with p95 ≤16.8 ms, p99 and worst 16.8 ms and zero over 25 ms. The Marcus lead samples were identical on both revisions.

[High Marcus repeat](repeat.json) used the same script after at least two warm-up rides and the `atl:eastside-zone-1-art` ready mark. The [driver](repeat.mjs) serves the committed follow-camera function from each revision through Vite, revised first. Both versions recorded three runs of 327 intervals at 60.00 FPS. For each version p95 was 16.8, 16.7 and 16.7 ms. Every run had p99 and worst 16.8 ms and zero intervals over 25 ms. The transient did not recur. Its cause is unresolved. A short capped run cannot establish GPU headroom or sustained phone performance.

## Verification and reproduction

From the worktree root use Node 24.22.2 and the installed packages. For the coordinated run each heavy subprocess held an exclusive Python `fcntl.flock` on `/private/tmp/atl-passes-636-638.lock`, released between commands. Keep output paths separate. Vite uses 5224 for standalone captures and the Playwright web server uses 5324.

- `node docs/art-loop/reports/pass-4-game-feel/timing.mjs` prints the per-body measurements. The digest includes every simulated position, velocity, state, speed, move with its beat result, bank and score.
- `E2E_PORT=5324 PASS4_OUT=/private/tmp/atl636-pass4/after npm run e2e -- e2e/game-feel.spec.js --project=chromium` runs the [focused spec](../../../../e2e/game-feel.spec.js) with all six rides. Without PASS4_OUT it runs the approach, carve and U-turn regressions. Baseline collection used the same driver before adding the improved visibility assertions. The report retains selected screenshots and all metric files.
- Start Vite with `npm run dev -- --config e2e/vite-e2e.config.js --port 5224 --strictPort`. Run [recovery.mjs](recovery.mjs) and [repeat.mjs](repeat.mjs) with Node, passing an existing output directory. The repeat needs the baseline in the Git history. Stop Vite after capture.

The timing sweep produced identical JSON with the base camera module loaded from Git and with the revised file. The only changed runtime module was the follow camera. All 48 browser pairs matched on position, stats, final score and recorded event types and ticks. All reduced-motion camera records matched too.

All 3,293 Vitest tests in 242 files passed with `npm test -- --maxWorkers=3 --testTimeout=30000`. The production build (`npm run build`) passed landmark validation and completed with Vite’s warning for chunks over 500 kB. The corrected HUD-hidden replay and the high-tier repeat both passed. The four new Playwright cases passed, and the baseline collection passed separately. The full Playwright suite and unchanged specs were outside scope. During desktop runs Vite reported the existing facade kit timeout and procedural fallback warning. Matched input and endpoints do not guarantee identical scenery or NPC poses.

No independent reviewer, human players, physical Android or iPhone, thermal run or end-to-end touch timing was available. No human recognition or learning verdict. #597 still requires the sustained ten-minute device tests. See [capture provenance](provenance.json).
