# Smooth Quad · Pass 10

[Issue #628](https://github.com/William-Hill/atl-arcade/issues/628) · [Study and counts](reference.md) · [Before](before.json) · [After](after.json) · [Reproduce and read the data](method.md)

## Watch at normal speed

Left is the baseline at `9f2f1d7b`. Right is this worktree on December 16, 2026. The upper row crops the Eastside chase camera. The lower row isolates the same pose from the front quarter. Each 5.5 s film runs at 30 fps and 100 BPM. Enter from Push at 0.42 s. Look for the old upright reset near 3.5–4.1 s, then watch the new take carry the shift through the fourth award into Coast at 5.22 s.

| Player | Desktop | Compact |
| --- | --- | --- |
| Nia | [Film](nia-high.mp4) · [Still](nia-high.jpg) | [Film](nia-phone.mp4) · [Still](nia-phone.jpg) |
| Marcus | [Film](marcus-high.mp4) · [Still](marcus-high.jpg) | [Film](marcus-phone.mp4) · [Still](marcus-phone.jpg) |

## What changed

The 149-frame take ran for 6.208 beats. Both Marcus loops and desktop Nia already closed. The 12.1649° error on compact Nia belonged to the left hand. The left and right ankles also jumped 3.78° and 5.70°. A seam repair alone would still have left the long, tipped stance that [#451](../../../characters/clip-scorecard/README.md) flagged.

Sample two beats per rig once at load time. The leading boot rolls forward as the other draws back. The legs gather through center and the shoulders finish after the hip. Keep the head forward. A midpoint between the surrounding keys gives matching one-sided velocities at the join. Runtime playback uses the existing mixer. The GLBs, input and scoring are unchanged.

The [first trial](trial.json) improved the hold but increased desktop Nia's worst Coast-entry ankle step from 5.11 to 6.80 cm. The final take gives her half a beat to gather, turns the pelvis against the shoulders and brings that step down to 1.94 cm. Desktop Nia retains the support-dependent Push entry. Marcus keeps his existing entry and release.

### Repeated holds

Worst sampled values over both entries at 90, 115 and 130 BPM. Gap is the larger of the two per-skate minimum heights. Step is the larger single-tick ankle displacement relative to the controller. The last column measures right ankle angular speed within one tick of the wrap, including adjacent intervals.

| Rig | Gap mm | Pitch ° | Step mm | Right ankle °/s |
| --- | ---: | ---: | ---: | ---: |
| Nia desktop | 131.6 → 0.65 | 47.88 → <0.01 | 64.5 → 17.8 | 61.3 → 61.3 |
| Nia compact | 167.2 → 2.79 | 44.46 → <0.01 | 74.0 → 17.8 | 344.4 → 60.7 |
| Marcus desktop | 116.9 → 0.55 | 38.52 → <0.01 | 45.6 → 17.8 | 68.0 → 63.8 |
| Marcus compact | 121.2 → 0.59 | 38.52 → <0.01 | 45.3 → 17.8 | 68.0 → 63.8 |

All generated rotation tracks close within 0.001° with velocity difference under 0.001°/s at source tempo. The table below gives incoming / outgoing local angular speed at 75 BPM. Shoulder means upper arm relative to clavicle. Both sides, hip joints, pelvis and chest are in the JSON.

| Rig | Right ankle °/s | Pelvis °/s | Left shoulder °/s |
| --- | --- | --- | --- |
| Nia desktop | 33.3 / 35.4 → 33.1 / 33.1 | 25.2 / 27.4 → 0 / 0 | 19.9 / 38.8 → 32.3 / 32.3 |
| Nia compact | 7.3 / 25.1 → 33.1 / 33.1 | 3.4 / 16.7 → 0 / 0 | 5.9 / 53.1 → 38.7 / 38.7 |
| Marcus desktop | 32.4 / 39.2 → 33.1 / 33.1 | 10.7 / 17.8 → 0 / 0 | 34.7 / 43.9 → 39.3 / 39.3 |
| Marcus compact | 32.4 / 39.2 → 33.1 / 33.1 | 10.7 / 17.8 → 0 / 0 | 34.7 / 43.9 → 39.3 / 39.3 |

The pelvis reverses at the seam while the arms and skate headings keep moving. Some arm speeds increased. The important change is continuity. At 115 BPM on compact Nia the right boot used to cross from −0.33° to −3.74° yaw at ticks 193–194. Now it passes from −0.18° to +0.66° at ticks 124–125 with a 0.5 mm gap. The left boot passes from +0.11° to −0.41° with a 2.8 mm gap. The JSON includes the other wraps. Maximum held yaw across rigs fell from 36.2° to 4.6°. The worst RMS lateral speed proxy fell from 3.16 to 0.175 m/s. A fixed steering curve approximates rolling at cruising speed. It cannot eliminate slip at every speed and tempo.

### Gameplay and limits

All 24 replays entered via Spin plus fresh right, paid 150 base points five times and returned to Coast. Awards stayed 80, 63 and 56 ticks apart respectively. Every other clip’s track hash matched per rig. During holds, pelvis travel reached 34.7 cm with a 24 cm minimum lateral ankle separation. Chest bank followed by about 0.08 beat. The player kept the travel heading.

The non-finger joint, flip and support checks passed in every revised entry, hold and exit. The original Nia forearm and wrist flags cleared. The lower skate stayed about 0.5 mm above flat ground. The free skate can still lift during blends. Compact Nia at 90 BPM cleared 64 mm entering from Push and 19 mm on exit, up from 49 and 5 mm. Compact Marcus reached 96 mm on the last Push recovery. The measurements cover rigid boot or wheel contact on a flat replay, with no guarantee of all eight wheels touching uneven terrain.

## Readability and release

Using the [#451 criteria](../../../characters/clip-scorecard/rubric.md) as an implementer, I see a distinct transfer over time. At 1.0 and 1.6 s the hands and hips switch sides. Between them the stance narrows without crossing. At 4.03 s the old upper body has come upright with feet together while the new take is still moving through the next edge. The close view shows much less toe and heel rocking. Compact's lack of individual wheel shadows makes small clearances harder to judge. A still at the narrowest stance can still look like ordinary Coast. The last Push can show one foot up, and Marcus's arm line looks wider than Nia's.

The historical score was 5/10 for each. There is no new blind score. The two independent #451 judges and [Atlanta skater review under #22](https://github.com/William-Hill/atl-arcade/issues/22) remain outstanding. Include all four films before release. Check the lead, knee depth, shoulder timing, distinction from ATL Rydin and Jam Groove, and the return to Coast. No reviewers contacted.

## Cost

Paired Chromium rides on Apple M4 Max, hardware ANGLE Metal. Every 390-interval timing window reached the 60 FPS target and cleared the 55 FPS floor. Values below are before → after. The score and motion trace hashes matched each pair. No page or console errors. The Vite session logged a facade download timeout and procedural fallback on some loads, so background detail can vary.

| Rig | Ready ms | Mean FPS | p95 ms | p99 ms | Worst ms | >25 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia desktop | 3773 → 4646 | 60 → 60 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Nia compact | 2198 → 2013 | 60 → 60 | 16.8 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Marcus desktop | 3832 → 3747 | 60 → 60 | 16.8 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Marcus compact | 2186 → 1976 | 60 → 60 | 16.8 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |

Each original startup number is one sample. The 873 ms longer Nia desktop load did not recur in a follow-up on the same route. After one warmup on a single Vite server, fresh Chromium contexts intercepted the same two modules on every load, removing the Smooth Quad import, call and fade on baseline pages. In order, ready times in ms were before 3821, after 3666, after 3673, before 3856, before 3750 and after 3585. Medians were 3821 → 3666 ms. Timing the `withSmoothQuad` call directly gave 1.8–2.1 ms. Three pairs cannot establish a startup improvement or rule out slow loads. These short rides establish neither thermal performance nor physical phone behavior. No software-rendered samples enter the table.

The follow-up also inspected in-game `justStyled` events on all four rig and skater combinations at 100 BPM. Each paid 150 points at ticks 159, 231, 303 and 375. Each player had full Smooth Quad weight at tick 231 and began returning to Coast at tick 375.

## Verification

- Node 24.22.2. Full `npm test -- --maxWorkers=3 --testTimeout=30000` passed 3,314 tests in 247 files.
- `npm run build` passed including landmark validation. Vite warned about chunks over 500 kB.
- `E2E_PORT=5390 npm run e2e -- e2e/smooth-quad.spec.js --project=chromium` passed all four cases. Only the new spec ran. The four [paired films](provenance.json) each contain 165 frames at 30 fps. All browser and timing runs used the shared exclusive lock.
