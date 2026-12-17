# Reproduce the Sit Spin comparison

Use the base game at `54c915f29b6ef6f7d40c9b50ad52821dd2cb6def` with this report's scripts and [replay helper](../../../../scripts/stride/sit-spin-replay.js) available, then the revised game. Use the existing dependencies, Chromium, FFmpeg, ImageMagick and Python with NumPy. From the worktree root, start the dev server for one revision at a time.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH"
export E2E_PORT=5416
npm run dev -- --host 127.0.0.1 --port 5416 --strictPort
```

The audit, ride and film scripts adapt [pass 13](../pass-13-toe-spin/method.md). In another shell with the same exports, run the following. Use a separate output directory per revision.

```sh
report="$PWD/docs/art-loop/reports/pass-16-sit-spin"
base="$PWD/node_modules/.pass16"
out="$base/before" # then "$base/after"
run_locked() {
  python3 -c 'import fcntl,subprocess,sys
with open("/private/tmp/atl-passes-1618.lock","a") as lock:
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
# After both passes, with the revised game running
run_locked node "$report/strain.mjs" "$base/strain.json"
sh "$report/film.sh" "$base"
# Stop Vite before Playwright starts its own server
run_locked npm run e2e -- e2e/sit-spin.spec.js --project=chromium
```

## What the data measures

- [Audit](audit.mjs) uses the actual controller, mixer, desktop IK or compact contact correction and secondary motion on a flat surface at 60 Hz. Start at 10 m/s, 36 ticks of Push or Coast, then Spin with a fresh down at tick 0. Release at tick 1 for a single turn, hold for three awards or jump at 45% from Coast and 65% from Push. Log another 40 ticks after an award or 70 after a jump. `otherClips` hashes the other runtime tracks, times, values and durations.
- [Analysis](stats.py) reports degrees relative to the controller heading. Unwrap group yaw and difference adjacent award boundaries for each full turn. `cut` is the tick of the final award or the jump. `releaseFacing` samples that tick. `returnTick` identifies the first subsequent forward-facing tick, including the cut itself. `peakDeg` includes interruption and recovery.
- Coordinates are in metres in the game. Subtract the moving player position, retain the view's spin. This straight replay has yaw zero. `entry` spans the first turn or until interruption. `hold` spans the two full repeats, including the seam. `exit` starts with the release or jump step. `handSpanMm` gives the range of distances between wrists. The wrist and ankle step numbers give peak displacement per 60 Hz tick. The [replay](../../../../scripts/stride/sit-spin-replay.js) separates rigid front and rear vertices on both skates at 5 cm ahead of the bind ankle, below 6 cm from the floor. Use desktop urethane, with a separate toe-stop check, or the compact boot mesh. Nia supports on the right, Marcus on the left. Heights are measured against flat ground.
- `pivotRadiusMm` is the maximum horizontal distance from player center to the bounding-box midpoint in foot space of the lowest 2 mm of loaded wheel geometry. `pivotTravelMm` is the greatest distance between any two such points in the window. `pelvisMm` is peak horizontal pelvis-to-pivot distance. These are geometric proxies. The compact sole is irregular and the vertices in the band can change. This does not measure center of mass or friction. `supportMm` is the range of the lowest wheel or boot height while rolling. `freeMm` is the free skate’s range.
- `seatMm` is hip joint center height (Hips). `lateralMm` is the peak absolute side component of pelvis minus pivot in the turning skater’s axes. `reachMm` is forward travel of the free ankle relative to the pelvis. `freeBendDeg` measures the bend between free thigh and shin at the lowest seat. `kneeGapMm` is minimum knee center distance. `clearanceMm` is minimum and maximum lateral separation of the two low wheel bands. Overlap in projection alone cannot establish mesh intersection. `hipStepMm` is peak absolute vertical pelvis step. `riseMm` measures the height difference from the last active tick to final Coast. `minAirMm` includes the takeoff tick and uses the controller origin as its height datum.
- The [joint gate](../../../../scripts/blender/joint_gate.py) uses non-finger rotations relative to the rig's bind pose, in Blender axes as in pass 10. It includes both sides of each transition from tick −1 through the end, including the jump and the separate landing. `fails` gives each failing check's worst reading and tick. `worst.frame` is indexed from the first sample at tick −1. `spinFails` reports Hz, name, worst reading and tick through the first zero-weight sample after the blend, both at 60 Hz and decimated to 30 Hz. For Jump, `firstAnkleLimit` gives the first support ankle sample below the plantarflexion minimum, with its tick, degrees and remaining Sit Spin weight. Flip thresholds are 45° ankle and 90° wheel per sample. Heights in gate findings are metres.
- [Stretch screen](strain.mjs) samples 36 evenly spaced poses on the same rig, first with the source spin and then the runtime spin. Use [#447](../../../characters/skin-strain/README.md) edge lengths on skinned triangles longer than 3 mm at rest, collecting edges touching a vertex with at least half its weight on a region. For each available region out of 12 take the worst frame's p99 and p01. Flag fewer than 50 edges or either stretch above 2 or crush below 1/3 outside the shipped exception of 0.05. This screen is limited to skeletal deformation on the player meshes. It excludes the mixer fades, garment simulation, morphs and the separate Marcus parts audit.
- [Eastside ride](ride.mjs) uses PBR, 14:00 clear, DPR 1 and headless Chromium, 1280 × 720 high and 844 × 390 phone with touch and mobile emulation. Fixed route, free skate, capture mode, music, crowds, traffic and governor disabled. Ready is navigation to five frames with player, props and initial landmarks loaded. Cache state varies. Warm up for 390 ticks, replay for 390 animation-frame intervals. `stats` lists 1000 / mean interval, nearest-rank p95, p99, maximum in ms and count over 25 ms. `pathAndScore` hashes tick, position, heading, score and awards.
- [Film](film.sh) uses a third ride on the same clock. Save a chase screenshot and the same game pose on the #618 stage from the front quarter every two ticks from 62 through 290. Both angles use fixed crops across revisions. The original close view clipped Marcus’s boot, so the baseline stage was recaptured separately on the same stepped script at the final 720 px width. No screenshots during timing. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
