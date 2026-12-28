# Rolling dance study, December 28

## Plan before posing

The controls and time windows are fixed. Compare the shipping mixer to one optional clip correction at a time from the same input, camera and rig. Keep the 130 BPM cases for verification after tuning. Use the lower score from two fresh [#451 reviews](../characters/clip-scorecard/rubric.md) for [#510](https://github.com/William-Hill/atl-arcade/issues/510). The December 27 combined desktop trial ratings describe different assets. They cannot grade this revision.

- **Marcus, Jam Groove and Jam Step (#621, #623).** [Skatie, weight transfer at 0:32–0:50](https://www.youtube.com/watch?v=bBPm5A0_t2I&t=32s), [adding the shuffle at 2:15 and isolating the step at 3:35](https://www.youtube.com/watch?v=Dew36hzGKPk&t=135s) and [Howcast's hip transfer and bounce](https://howcast.com/videos/514110-how-to-shuffle-roller-skate/) are movement prompts. These times come from the instructor's chapters. The video frames and relative hand timing have yet to be verified. Keep a forward roll instead of the moonwalk slide or a toe stop. Use the game's two beats. Settle right on 1 and left on 2, rising between them. In Groove both boots roll, with the wrists following each hip turn. In Step clear the free skate and gather it under a lifted chest. Test a tighter stance against the existing wider travel. Prefer visible transfers, lower hands and continuous wrists over extra reach. The current source durations are 4.967 and 3.967 seconds against a 1.6 second scoring interval at source tempo. Marcus's one-button taps are 11 and 5 respectively.
- **Cross Step (#627).** [USA Roller Sports](https://www.usarollersports.org/culture-roll) identifies the move. It gives no lead order. Keep the order in each player's existing two-beat clip, including the entry from Push. At 100 BPM compare the crossed starts near 0 and 0.60 s and the openings around 0.30 and 0.90 s. Test more longitudinal separation and lift against the risk of a high knee. Require greater truck spacing at the tightest pass and a rolling recovery. The [written proposal](../characters/atl-dance-references.md#3-cross-step-rink) and [Skate Towne footage](https://www.youtube.com/watch?v=oAk30CzZ1TE) do not establish a verified timed Atlanta example. Defer any choice of a different crossing order.
- **Swag Surf (#626) and ATL Rydin (#586, #631).** Keep [the approved free-arm timing](../characters/atl-dance-references.md#6-swag-surf-dance) including the 1.4–3.4 s stage sweep, 3.9–5.2 s group dip and four-beat mirror. Check the runtime elbows separately from the raw export. Compare the original rig clip with #632. For the stride use [the existing count sheet](marcus-atl-rydin.md#game-playback) at 0.60 s intervals through 4.80 s. Odd pushes go out and back, even counts recover. Preserve Nia's left and Marcus's right opening support and the delayed opposite shoulder. Test less lateral scrub at the cost of a smaller boot turn. No change to the choreography based on unconfirmed rink timing.

These are game counts. No outside recording, audio, motion data or likeness is imported. [#595](https://github.com/William-Hill/atl-arcade/issues/595) remains open. Obtain permission and credit before recording. Include both sizes and both players where supported in [the Atlanta review](skater-review.md) before release.

## Repeat the comparison

The player URL accepts `?dancetrial=1` for the combined preview, or one of `jamgroove`, `jamstep`, `crisscross`, `atlrydin` and `swagsurf` for a single move. Omit the flag for the current game. `surf-source` plays the older embedded Swag Surf for comparison. No files are exported or promoted by these flags.

Run `npm run dev -- --host 127.0.0.1 --port 5912 --strictPort` in one terminal. From the same checkout in another terminal, use a fresh output directory. The checks use Playwright Chromium, NumPy and FFmpeg with libx264.

```sh
out="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
node scripts/stride/dance-study.mjs "$out/measure"
node scripts/stride/dance-strain.mjs "$out/strain.json"
node scripts/stride/dance-film.mjs "$out/film"
```

The study compares default and trial on each supported rig, with an extra source row for Swag Surf. The selector and mixer run at 60 Hz on flat ground at 100, 90, 115 and 130 BPM. Approach 0 starts with 36 Coast ticks. Approaches 32 and 58 give that many Push ticks. The inferred load uses the Marcus entry rule. Groove uses the original rotating selector for the held repeat. The stride keeps forward input during the long repeat. Slots 9 and 10 are also checked as one-button releases and as SPIN up and down. The joint and flip checks use the project gate on every other tick, from dance entry through the Coast blend. Inspect anatomy warnings even when no hard limits fail.

Positions are metres. Beat zero in the measurements is the first award. For the four-beat wave, include both sweeps of the next cycle. Hip offsets measure distance to the respective skate at each lateral extreme. Wrist speed and acceleration use player-relative positions. Slip is the sideways component of the truck midpoint's world velocity, sampled on the counts. A negative sphere margin means wheel separation needs closer inspection. It cannot prove intersection. Compact models use the lowest 20 mm of rigid skate geometry as a wheel proxy. The strain screen compares 36 evenly spaced poses per clip using the #447 limits from the earlier Sit Spin study. It cannot establish garment clearance during transitions.

The films show normal speed then half speed, with the same Eastside chase and a front-quarter view of the live player group. Each row starts with a fresh player. The upper row uses the shipping clip, including #632 for Surf. The lower row uses the trial. Pass `--surf-source` to compare the older embedded wave against the trial in a separate output directory. For Jam Groove the scripted comparison repeats the eleventh one-button release to exercise the seam. Normal consecutive taps advance the selector. Use a key such as `623-marcus-high` after the film directory to capture just that pair. Keep outputs local. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Desktop shoulder coverage

Run the original strain command first and retain its exit status. In a separate run, use `node scripts/stride/dance-strain.mjs "$out/strain-preview.json" --skin-preview` to compare both dance versions on the repaired #458 and #459 desktop skins. The desktop report keys end in `-high-skin-preview`. Both runs use the original compact models. The equivalent game flags are `skinpreview=1&dancetrial=1`.

On the original models, 176 measured regions passed the regression screen. Sixteen shoulder measurements had too few qualifying edges, so the screen failed. With the desktop preview, all 192 regions could be measured and passed the baseline-relative screen. A pass can include existing stretch. This comparison does not approve changes to the default skins or replace fresh independent clip reviews.
