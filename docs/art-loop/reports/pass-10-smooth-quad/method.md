# Reproduce the comparison

Use Node 24.22.2 with the existing dependencies, Playwright Chromium, Python with NumPy, ImageMagick and FFmpeg. Save outputs under the worktree's ignored `node_modules/.pass10`. Run the [report scripts](.) and [replay helper](../../../../scripts/stride/smooth-quad-replay.js) against each version of the game. The before game is `9f2f1d7b00779ce6695f277208759b09a1ddfe21`, with those measurement files available. The after game has the local Smooth Quad changes. Serve the revision under test on loopback with `npm run dev -- --host 127.0.0.1 --port 5390 --strictPort`. Restart between revisions.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH"
export E2E_PORT=5390
report="$PWD/docs/art-loop/reports/pass-10-smooth-quad"
base="$PWD/node_modules/.pass10"
out="$base/before" # then "$base/after"
run_locked() {
  python3 -c 'import fcntl,subprocess,sys
with open("/private/tmp/atl-passes-1012.lock","a") as lock:
    fcntl.flock(lock,fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
run_locked node "$report/audit.mjs" "$out"
for skater in nia marcus
do
  for tier in high phone
  do
    run_locked node "$report/ride.mjs" "$out" "$tier" "$skater" film
  done
done
python3 -B "$report/stats.py" "$out"
# With both captures present
sh "$report/film.sh" "$base"
# Stop Vite before the spec starts its own server
run_locked npm run e2e -- e2e/smooth-quad.spec.js --project=chromium
```

## Measurement key

- [Replay](audit.mjs) follows #618. Step the actual controller, player view and mixer at 60 Hz on flat ground with the desktop foot solver or compact support probe. Start at 10 m/s with 36 ticks of Push or Coast. Press Spin with a fresh right at tick 0. Hold for five scoring windows. Add Push during windows two through four to stay above minimum speed. Release Spin two ticks before the fifth award and observe 40 exit ticks. `in` covers the first award window, `hold` covers the next four, `out` starts on the last award. `awards` pairs ticks with base points. The award tick rounds up to the next 60 Hz step. Playback continues through those ticks.
- In each results file, `duration` is in source beats. `keys` and `worstKey` list joint, angular separation (degrees), incoming speed, outgoing speed and magnitude of the vector difference (°/s at 75 BPM). These are shortest quaternion turns in the parent frame over 1/36 beat on either side of the wrap. Multiply velocities by BPM/75 at game tempo. `angular` pairs peak local °/s across the sampled wrap neighborhood and the entire hold at actual BPM. Foot is the ankle, UpLeg the hip and Arm the shoulder. Hips is the pelvis. `otherClips` hashes names, durations, track names, times and values of every other runtime clip.
- `wraps` records tick and then left and right boot triples of gap (m), yaw and pitch (degrees) within one tick of each wrap. The action advances once on the entry tick. `supportMm` is the range of the lower skate's minimum height. `highMm` is the highest minimum on either skate. Desktop uses rigid urethane vertices. Compact uses rigid boot vertices. The probes measure the lowest point per skate. Pitch and roll check for tip-up independently. `yaw`, `pitch` and `roll` are peak absolute angles relative to the forward bind pose. `slipRms` projects ankle velocity across the current rolling axis (m/s). This is a directional proxy, including lifted frames, with no tire physics. `ankleStepMm` removes the controller translation. `widthMm` is minimum lateral separation. `hipRangeMm` measures pelvis travel. `shoulder` measures chest bank range in degrees. Lag compares first-harmonic peak times for that bank and hip shift over the same award windows. It only describes a regular two-beat cycle.
- [Analysis](stats.py) converts the runtime rotations into left, back, up coordinates and uses the project's [joint gate](../../../../scripts/blender/joint_gate.py) and [limits](../../../../scripts/blender/skater_joint_limits.json) against each rig’s bind pose. `fails` gives name, worst value and frame within the window. The 45° ankle and 90° wheel flip thresholds are applied at 60 Hz, with the velocity numbers supplied separately. This is a runtime screen of non-finger skeleton joints and the rigid ground probe. It does not certify a Blender export, clothing clearance, fingers or physical balance.
- [Ride](ride.mjs) uses Chromium with Metal, DPR 1, 1280 × 720 desktop or 844 × 390 mobile and touch emulation. Eastside Trail, PBR, clear 14:00, free skate, fixed seed, music, governor, traffic and roaming crowds disabled. Ready is navigation to five frames with player, props and initial landmarks loaded. Caches vary. Replay 390 ticks for warmup and another 390 for timing. `dt` records animation-frame intervals in ms. `stats` lists 1000 / mean interval, nearest-rank p95, p99, worst interval and count above 25 ms. `pathAndScore` hashes ticks, position, yaw and banked score. The award check comes from the flat replay.
- [Films](film.sh) use a third ride. Take screenshots every two ticks from 62 through 390 and render the same player pose on the #618 stage from the front quarter. Center crops keep the chase camera intact and isolate the feet below. No capture work runs in the timed pass. The stills show 1.6 seconds. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
