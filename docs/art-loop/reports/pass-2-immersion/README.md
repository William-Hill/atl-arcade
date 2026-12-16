# Pass 2 · What’s under the wheels

[Baseline audio](before.m4a) · [Revised audio](after.m4a) · [Film A](A.mp4) · [Film B](B.mp4) · [Contact frame](contact.jpg)

For a blind review, play the two films before reading the event key. Both are continuous 6.5 s rides with the HUD hidden. The map credit stays visible.

## Listening guide

Both stereo files use the same inputs. The first three segments isolate the skate mix by driving the audio API directly. The last segment follows a complete recorded simulation trace and includes the existing impact sounds. No music, metronome or loudness normalization was added.

| Time | What to compare |
| --- | --- |
| 0–6 s | At 8 m/s, set the ground ID to Eastside trail, street and sidewalk at 0, 1.5 and 3 s. Unknown ground at 4.5 s. Air at 5 s. This isolates ID changes along a single trajectory. |
| 6–12 s | Practice park north sidewalk, 7 m/s east from x = −30 at z = −8. Listen for paired clicks at 2 m joints, spectators on the left and one clap response at 9 s. |
| 12–18 s | Isolate the trail source with wheels off the ground. Follow the trail from 20 m south of spawn to 28 m north. The bird calls pass on the right. Baseline is silent. |
| 18–24.5 s | Marcus at the Fourth Ward skatepark, the same ride as the films. |

The baseline is `ca379814`. Headless Chromium rendered stereo at 24 kHz using OfflineAudioContext, with the audio clock set to each simulation tick at 60 Hz. Random seed 19 restarts at each segment. The files use AAC at 96 kb/s. Measurements are from the float samples before encoding. Each quarter-second block in [before](sound-before.json) and [after](sound-after.json) records left and right RMS in dBFS (null means silence) and left-channel zero crossings. Node counts are creations over the segment, including finite one-shots.

- Average crossings per 250 ms in the trail, street and sidewalk windows went from 280 / 282 / 280 to 237 / 813 / 474. Windows were 0.75–1.50, 1.75–3.00 and 3.25–4.50 s. Revised RMS was −37.2, −35.3 and −35.2 dBFS on the left. These are texture differences at similar levels. They do not measure player recognition.
- The isolated trail pass reached −39.45 dBFS right vs −55.81 left at 3.25–3.50 s into that segment. The final 750 ms of the wheel test and the entire separate four-second muted park test were silent. Muted play allocated zero skate nodes.
- The first clap envelope used the short impact decay and buried the later claps. Hold a softer level through the last clap. The trace also showed that the next jump can start only two ticks after a bank. Reduce applause and ambience to 38% for 140 ms at a jump, rail lock, fall or landing. The continuous run peaked at −7.11 dBFS after the change, against −7.09 before. Track and landmark mixing still need listening review.

## Event key for #596

Film A uses the normal follow camera. Film B uses Chromium’s reduced motion preference. Both use the High preset at 768×432, a held 60 Hz simulation and one JPEG every two ticks. FFmpeg encoded 195 frames per film at 30 fps. The two skater and bank traces matched byte for byte. The film soundtrack replays the game’s skate and impact modules against those ticks, avoiding the variable wall time of screenshot capture. It does not measure device audio latency.

| Tick | Time | Event |
| --- | --- | --- |
| 67 / 106 / 139 | 1.12 / 1.77 / 2.32 s | Long rail lock, jump exit and recovery |
| 217 | 3.62 s | Clean hop landing |
| 297 | 4.95 s | Held-grab stumble |

Bank ticks were 186, 264 and 344. The scoring system also pays out a completed link after a stumble. The answer means points banked. A bail’s partial payout never triggers it.

To reproduce, use `?level=beltline-eastside&capture=1&quality=high&skater=marcus&npcseed=1&run=free&music=0&time=14&weather=clear&traffic=0&peds=0&skaters=0`. Hold at 60 Hz. Start `__atl.runScript` at [244.334995068193, 25.009935844132333, 6.405732938705925] with yaw 0.32681059976184845. For ticks 1–390 push through 74, hold grind 60–109, steer −1 on 110–153, jump on 106, 188 and 268, and hold style1 on 279–310. Other inputs are neutral. Record the skater and bank amount every tick and pass consecutive states to `createSfx().observe` and the current state and bank to `createSkateAudio().update` on a shared offline clock.

## Frame pacing

[Baseline run details](before.json) · [Revised run details](after.json)

Apple M4 Max, ANGLE Metal, headless Chromium 153.0.8010.12, local Vite on 5212. Both tiers used this hardware GPU. Phone is a touch-enabled mobile viewport at DPR 1. No software renderer is included in these timings. Each run used an exclusive lock on `/private/tmp/atl-passes-633-635.lock` shared with the other passes.

Use the top trail chain from the raw BeltLine level and `followLineScript` for 480 ticks from spawn. Wait for props, Marcus and 30 frames, unlock the beat with Shift, run the line once, wait 1.5 s, then bracket a second `runScript` with `__atl.fps.start/stop`. The URLs are in the run details. All four runs finished at [336.955, 23.584, −62.483] on w83291377 with the beat running and no page errors. The 481 intervals include the script completion frame. FPS is 1000 divided by mean frame time. Percentiles use nearest rank.

| Tier | Mix | First frame / ready (s) | Warm FPS | p95 / p99 / worst (ms) | Over 25 ms |
| --- | --- | --- | --- | --- | --- |
| High 1280×720 | Before | 13.56 / 14.97 | 60.00 | 16.7 / 16.8 / 16.8 | 0 |
| High 1280×720 | After | 5.02 / 5.69 | 60.00 | 16.7 / 16.8 / 16.8 | 0 |
| Phone 844×390 | Before | 6.69 / 8.35 | 60.00 | 16.7 / 16.8 / 16.8 | 0 |
| Phone 844×390 | After | 2.19 / 3.32 | 60.00 | 16.7 / 16.8 / 16.8 | 0 |

Loading is separate. Dev server cache and host load varied, so the shorter loads cannot be attributed to audio. One short warm comparison per tier clears the 55 FPS floor here. The ten-minute Android and iPhone touch runs, thermal drift and latency in #597 remain open.

## Scope and review

References were the [Freedom paving generator](../../../../scripts/freedom-spawn-geometry.mjs), [park geometry](../../../../src/render/park.js), [ground sampler](../../../../src/level/geo/geo-ground.js), [landing reads](../../../../src/render/effects/landing-read.js) and [Marcus recovery study](../../../characters/marcus-portrait.md#rail-approach-and-landing-recovery). The only scored joints are on the mapped Freedom spawn stretch and the practice boxes with visible seams. The trail source is local to the Freedom verge. The other park voices follow the two balconies and respect `npcs=0`. These are synthesized impressions. No field recordings or licensed tracks were used.

No independent critic or human listeners were available. Recognition counts are unmeasured. #596 still needs blind player responses, then muted and audio-only repeats of missed events. The original synthesis and gameplay captures are documented in [provenance](provenance.json).

## Verification

- Node 24.22.2 with the worktree dependencies. Production build succeeded with Vite’s large chunk warning. The temporary build was removed. During browser work Vite logged a facade model timeout and the game used its procedural fallback. The compared rides have matching input and endpoints, with no guarantee of identical streamed scenery.
- All 11 focused skate audio tests passed. They include seam direction and timing, context replacement during fade, 100 quick resets, and mute during the clap response. With both balconies active, 100 resets followed by a bank allocated a total of three loops, one answer source, nine gains, three filters and three stereo panners in the mock graph.
- [Live Chromium lifecycle check](lifecycle.mjs) passed. From the worktree root with Vite on port 5212, run `node docs/art-loop/reports/pass-2-immersion/lifecycle.mjs`. Before unlock and during muted play the game started no loops. Across 50 resets the peak stayed at three. Settings, a synthetic visibility event and mute each returned to zero. With both resumes there were nine starts total and zero surviving loops. Only the new standalone Playwright checks and captures ran. No existing Playwright specs ran.
- Final full run of `npm test -- --maxWorkers=3 --testTimeout=30000` passed all 3,275 tests in 240 files in 36.04 s. The first two runs timed out in the existing random event-order test, with a traffic timeout on the second run. A separate two-file diagnostic with a 120 s limit passed all 60 tests in 15.47 s before the successful full rerun. No simulation code or test limits changed in the checkout.
