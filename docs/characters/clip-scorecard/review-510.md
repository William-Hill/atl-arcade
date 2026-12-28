# Replaying the 26 clips in [#510](https://github.com/William-Hill/atl-arcade/issues/510)

The [original scorecard](README.md) remains the historical record. This run
checks the player files at [14eead21](https://github.com/William-Hill/atl-arcade/commit/14eead21f0db9bac5cf390956e04eb12192c9648).
Every command below uses the checked-in game, its dependencies and Playwright
Chromium. The historical control also needs commit
[4082430](https://github.com/William-Hill/atl-arcade/commit/4082430663b029c8421a90458936c0e06ebfea0d).
The [recorded results](review-510.json) include source and trace SHA-256
digests. Use a fresh output folder for each run.

## Correct the grind strips before judging

The [recorder](../../../scripts/skater-clip-frames.mjs) used to stop as soon as
the controller reported a grind past x = −14 m. The visible skater could
still be approaching the rail. The [approach](../../../src/render/skater-view.js)
includes [stance timing](../../../src/render/rail-motion.js) and extra time for
Marcus to cover a longer distance. Now the recorder steps at 60 Hz and waits
at least 0.35 s on the rail before sampling the pose. It checks the actual
response bytes on every camera against the requested desktop file.

For a new scorecard, discard **all six** early grind captures regardless of
their ratings. Refilm Nia's Frontside, Makio, Royale and Soul and Marcus's
Frontside and Unity on the same assets. Keep superseded ratings separate.
Using the earlier condition with the same stepped clock
and player files stopped Frontside at tick 141 for both players, with
zero time on the rail. The corrected rerun reached tick 162 and 0.35 s on the rail. Air
staging reached the apex at tick 47 for Nia and 46 for Marcus. Ground
staging used tick 60. These are pose setup ticks. The continuous replays
below use a directional input and a different approach.

Start a local server from the project root.

```sh
node_modules/.bin/vite --config e2e/vite-e2e.config.js --host 127.0.0.1 --port 5873 --strictPort
```

In a second terminal, capture the 15 Nia and 11 Marcus baseline rows plus
the old Mute Grab. On other platforms omit `--metal` and use the default
software renderer. The full baseline run recorded zero console errors.

```sh
out=$(mktemp -d)
git show 4082430:assets/skaters/nia/skater.glb > "$out/anchor.glb"
recordSkaterPoses() {
  node scripts/skater-clip-frames.mjs --base http://127.0.0.1:5873 \
    --views three-quarter,game --strip 10 --strip-only --close 4 --fps 30 --metal "$@"
}
recordSkaterPoses --out "$out/nia" --skaters nia --clips grind_frontside,grind_makio,grind_royale,grind_soul,air_rocket,air_liukang,air_mute,air_japan,air_tuckknee,manual,manual_toe,dance_spin,dance_crisscross,dance_sitspin,dance_swagsurf
recordSkaterPoses --out "$out/marcus" --skaters marcus --clips grind_frontside,grind_unity,air_rocket,air_liukang,air_japan,air_mute,air_tuckknee,dance_spin,dance_sitspin,dance_jamgroove,dance_jamstep
recordSkaterPoses --out "$out/anchor" --skaters nia --clips air_mute --glb "nia=$out/anchor.glb"
```

Each `frames.json` records the file digest, staging state and sample times.
`--strip-only` saves just the ten selected 30 Hz frames per angle, the coast
bookends and requested close-ups. Remove it for every frame. A posed game
camera uses [filmClip](../../../src/main.js), which bypasses foot IK and
secondary motion. Score only what the submitted images show.

## Follow the movement through recovery

Stop the pose server before running these commands. Each starts its own
local server. The test run used Metal for gameplay and SwiftShader for
the dance probes. Omit `METAL=1` to use software rendering for gameplay.

```sh
out=$(mktemp -d)
E2E_PORT=5873 METAL=1 FILM=1 node scripts/stride/review-matrix.mjs "$out/high"
E2E_PORT=5873 METAL=1 FILM=1 PHONE=1 node scripts/stride/review-matrix.mjs "$out/phone"
cmp "$out/high/nia-traces.json" "$out/phone/nia-traces.json"
cmp "$out/high/marcus-traces.json" "$out/phone/marcus-traces.json"
E2E_PORT=5873 node scripts/stride/review-dances.mjs "$out/dances.json"
```

The [replay](../../../scripts/stride/review-matrix.mjs) exercises 12 moves
per player. That covers all 18 air, grind and manual rows plus six controls.
Every case returned to coast. The 960 × 640 desktop and 390 × 844 emulated
phone runs matched on all 4,276 ticks. Traces record position, yaw, speed,
controller state, trick, manual exit, active clip and combo values. They
cover pending points through recovery and end before banking. Compare
`checks.json` and `provenance.json` to confirm the sampled ticks and files.

| Movement | First tick | Exit tick | Capture tick |
| --- | ---: | ---: | ---: |
| Grind into jump, both skaters | 61 | 104 | 89 |
| Air into landing, Nia | 80 | 103 | 88 |
| Air into landing, Marcus | 80 | 102 | 88 |
| Manual and Toe Roll, both skaters | 82 | 217 | 116 |

To compare two desktop exports, append Nia's file and Marcus's file to
the command. Playwright substitutes only those two responses and requires
each trial to differ from its shipped file. A clean-checkout control uses
the original authoring GLBs. All 24 comparisons matched through recovery.
Verify each complete trace digest against the recorded results with
`shasum -a 256 "$out/control/"*-traces.json`.

```sh
E2E_PORT=5873 METAL=1 node scripts/stride/review-matrix.mjs "$out/control" \
  assets/skaters/nia/hero/skater.glb assets/skaters/marcus/skater.glb
```

`FILM=1` records every second tick of Nia's Manual and Marcus's Tuck Knee.
Review the same frames at normal and one-third speed. With FFmpeg installed,
use the corresponding `marcus-air_tuckknee` stem for Marcus.

```sh
for fps in 30 10; do
  ffmpeg -framerate "$fps" -start_number 1 -i "$out/high/nia-manual-current-%d.jpg" \
    -an -c:v libx264 -pix_fmt yuv420p "$out/nia-$fps.mp4"
done
```

The [dance probe](../../../scripts/stride/review-dances.js) uses both rigs,
a push or a coast before the move, and 90, 100, 115 and 130 BPM. It records
joint height peaks and the lowest rigid skate geometry on flat ground.
Each case binds a fresh skeleton. The recorder repeats the matrix in reverse
order and requires identical rows before saving. This catches motion leaking
through joints without animation tracks, such as the hips in compact Toe Spin.
Treat the compact model's lowest vertices as an estimate. The selector
uses Jam Groove's original rotating slot. All 128 cases awarded two cycles
and returned to coast. Each spin awarded 160 points per cycle and the
other moves awarded 150.

## Review and release

Follow the [Swag Surf](https://app.devin.ai/sessions/f42a7662fd154fc7a8511fadd9724689)
and [Marcus](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab)
review sequence and [landing work](https://github.com/William-Hill/atl-arcade/pull/606).
Use a [credited dance reference](../atl-dance-references.md). Check which
skate takes the load, then hips, chest, shoulders, hands, neck and face.
Keep each skater's lead. Inspect entry, repeat or impact, and recovery.

Prepare anonymous sets with the same historical control and two fresh judges
per set. Include the spin reminder from the [judge brief](judge-prompt.md).
Apply the [rubric](rubric.md), retain the lower total, and check each fault
on the full-size frame. A ticket needs at least 5/10, the [joint and flip
checks](../joint-gate/README.md) and [strain comparison](../skin-strain/README.md)
on the same export. Do not carry over scores from a different file. The
[Atlanta skater review](https://github.com/William-Hill/atl-arcade/issues/22)
remains open.
