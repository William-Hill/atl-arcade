# Sit Spin · Pass 16

[Issue #630](https://github.com/William-Hill/atl-arcade/issues/630) · [References and counts](reference.md) · [Method and reproduction](method.md) · [Baseline](before.json) · [Revision](after.json) · [#510 handoff](scorecard.md)

## See the transfer

The films show `54c915f2` on the left and the revision on the right. The top row follows the Eastside chase camera. The bottom row shows the same movement from the front quarter. All four run at normal speed, 30 fps and 100 BPM. Look for the transfer out of Push at 0.42 s, repeats at 1.02 and 1.62 s and the return to Coast at 2.22 s. At 2.77 s the skater starts again from Coast. Jump interrupts the turn at 3.05 s.

| Player | Desktop | Compact |
| --- | --- | --- |
| Nia | [Film](nia-high.mp4) · [Still](nia-high.jpg) | [Film](nia-phone.mp4) · [Still](nia-phone.jpg) |
| Marcus | [Film](marcus-high.mp4) · [Still](marcus-high.jpg) | [Film](marcus-phone.mp4) · [Still](marcus-phone.jpg) |

## Balance on the roll

Nia keeps her right skate down and Marcus keeps his left down. Both settle onto the front wheels, reach the free leg forward at half a turn and rise 19 cm into the next count. The seat stays behind the rolling contact to allow knee travel. The upper body leans forward to counter it. Both skaters sit a little higher than the old take at the lowest point, especially Marcus, whose supporting boot had tipped nearly onto its end.

Millimetres across both repeats after the first transfer, both entries and all three tempos. Each cell shows before → after. Radius is the maximum distance of the pivot from the moving player axis. Lateral offset measures the pelvis relative to the pivot across the skater. Horizontal offset includes fore and aft.

| Rig | Pelvis height range | Pivot radius | Lateral offset | Horizontal offset | Free wheel height range |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nia desktop | 541–579 → 589–779 | 102.0 → 0.4 | 66.5 → 29.7 | 158.1 → 132.1 | 155–158 → 127–246 |
| Nia compact | 590–632 → 630–820 | 106.3 → 0.4 | 106.5 → 30.0 | 106.7 → 132.1 | 122 → 90–207 |
| Marcus desktop | 542–594 → 685–875 | 334.2 → 0.6 | 112.8 → 42.5 | 272.3 → 135.9 | 157–196 → 48–176 |
| Marcus compact | 563–617 → 685–875 | 369.4 → 0.3 | 207.2 → 43.3 | 316.4 → 136.1 | 123–164 → 45–143 |

Compact Nia gains about 25 mm of total horizontal offset as the seat moves back. The lateral error falls by 77 mm. The gap between her free and support wheel bands increases from 43 to 69 mm. Desktop Nia goes from a 2.7 mm overlap in projection to 12.9 mm clear. Her landing still shows up to 5.8 mm of projected overlap after the spin weight reaches zero, unchanged from baseline. Her free knee changes from 88–92° of bend at the low point to 25–29°. Marcus goes from 22° to 27° with at least 113 mm between wheel bands. All four have at least 24 cm between knee centers in the repeats. The probes measure rigid geometry and joint centers, without a full mesh collision or center-of-mass solve.

## Entry, release and interruption

The [#618 replay](https://github.com/William-Hill/atl-arcade/pull/618) covers 72 runs per revision. Each rig enters from Push and Coast at 90, 115 and 130 BPM. Spin plus fresh Down starts the same one-beat move. All 24 one-tick taps finish one turn, all 24 holds finish three. Every completed turn measures 360° and pays 160 base points at intervals of 40, 32 and 28 simulation ticks respectively. All 24 interrupted turns pay zero. All 72 runs finish in Coast facing forward.

The [pass 6 recovery](../pass-6-character-polish/README.md) still takes the shorter arc. Early jumps unwind and late jumps complete the turn. The pose stays on the same clock as the body through repeats, then fades from the last active pose as in [pass 13](../pass-13-toe-spin/README.md). The [pass 10](../pass-10-smooth-quad/README.md) rig sampler builds the clip once at load.

| BPM | Early jump from Coast | Ticks to forward | Late jump from Push | Ticks to forward | Peak turn per tick |
| --- | ---: | ---: | ---: | ---: | ---: |
| 90 | 144° | 16 | 234° | 14 | 9° |
| 115 | 138° | 12 | 241.5° | 11 | 11.5° |
| 130 | 143° | 11 | 234° | 10 | 13° |

Peak vertical hip movement in one simulation tick on entry falls from 156 to 38 mm on desktop Nia and 161 to 44 mm on compact. Marcus goes from 55 to 41 mm and 68 to 57 mm. Across all taps the largest step on exit drops from 44 to 13 mm. There is more movement during holds. At 130 BPM the free ankle can travel 156 mm per tick on compact Nia, up from 115 mm. Marcus’s wrist travels up to 216 mm per tick, up from 127 mm. On jump exit, desktop Nia’s largest ankle step increases from 134 to 177 mm as the longer leg folds in. The body turn remains bounded.

## Contact and limits

- In every rolling sample the lowest wheel or compact sole is 0.49–0.52 mm above flat ground. The supported front wheels stay at 0.5 mm through repeats. Marcus’s rear wheels come down from 170–175 mm to 33–37 mm. His desktop toe stop goes from 33 mm below the floor to 7.4 mm above. Nia’s stays 2 mm clear through repeats. There is no separate rubber material on compact.
- The compact rigs used to dip below the controller floor on takeoff by up to 25.6 mm for Nia and 15.6 mm for Marcus. Keeping the ground correction through the jump tick prevents that dip. Both rigs clear the controller floor throughout the cut and recovery.
- All 48 completed runs clear the non-finger joint, wheel, flip and support checks, including entry and release. Compact Nia’s old support ankle fault is gone. There are no flip failures. The complete jump runs still flag some desktop Nia arm rotations and ankle limits in Jump or Land on the other rigs. The [data](after.json) separates faults through the first zero-weight sample from the full jump and landing.
- Compact Marcus’s left ankle still exceeds the −50° bound near the end of the jump fade. The first revision reached the limit with up to 22% of the seated pose remaining. Easing the ankle toward neutral during the fade puts the first excess back at the baseline tick, with at most 7.4% remaining. At 90 BPM from Coast, the ankle first exceeds the bound at tick 29 (−53.2° → −52.6°). Pure Jump still reaches −60.4° at tick 32. No Jump, Land or other clip tracks changed.

## Iteration and skin

The first trial still let compact Nia’s contact point travel 112 mm across the turn. Locating the lowest part of her asymmetric boot brought that below 1 mm. On desktop, either trailing toe stop could dig into the surface during Push entry. Leveling the boot during that transfer keeps the rubber clear. I also widened the lower camera after Marcus’s outstretched boot left the original crop.

In the first candidate’s [#447](../../../characters/skin-strain/README.md) stretch check, desktop Nia’s right upper arm reached 3.04 and Marcus’s supporting thigh 3.27 at p99. I shortened the reach, changed the elbow axis to account for arm lag and let Marcus roll his pelvis under the seat. The [final check](strain.json) passes the shipped allowance for all 44 measurable regions. Ten remain above the absolute 2.0 target, including Nia’s right upper arm at 2.57 and Marcus’s supporting thigh at 2.86. Neither desktop mesh yielded enough separate shoulder edges. This is a runtime comparison, without Blender export certification.


## Readability

I compared both angles using the [#451 rubric](../../../characters/clip-scorecard/rubric.md). These are observations from labeled takes.

- **Recognition and mechanics.** At 1.40 s the lower view shows Nia’s free boot beyond her hands, where the old bent leg tucked under them. Marcus’s supporting foot is now under his shorts. The old heel pointed almost straight up behind him. His shallower squat makes the horizontal free-leg line less pronounced than before.
- **Timing.** Compare the open arms at 1.00 s with the forward reach at 1.40 s. The torso now rises and sinks once per turn. At 1.30 s the chase view looks straight down the free shin, shortening the silhouette. The side view shows the extension more clearly.
- **Contact.** The front wheels stay low while the heel lifts slightly. At 1.53 s the compact Nia boots briefly line up in the lower camera. The chase view and geometry checks help distinguish the two. Compact shadows alone give a weak depth cue.
- **Transitions.** At 2.30 s the arms are open and the free leg is already folding back into Coast. The jump at 3.05 s starts low and draws that leg in quickly. At 3.27 s the footwork frame crops the top of Marcus’s head in the air. Use the chase view for the whole jump.

The [local #510 handoff](scorecard.md) links both historical rows, matched takes and the Atlanta skater review plan. The two fresh judges and human review under [#22](https://github.com/William-Hill/atl-arcade/issues/22) remain outstanding before release.

## Eastside frame times

One matched 100 BPM ride per rig and revision. Each column shows before → after. Startup is time to ready. The frame statistics cover 390 animation-frame intervals after 390 warmup ticks, without screenshot capture.

| Rig | Ready ms | Mean FPS | p95 ms | p99 ms | Worst ms | Frames over 25 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia desktop | 4020 → 4091 | 60.00 → 60.00 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Nia compact | 2413 → 1995 | 60.00 → 60.00 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Marcus desktop | 3749 → 3878 | 60.00 → 60.00 | 16.7 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Marcus compact | 2289 → 2142 | 60.00 → 60.00 | 16.7 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |

All rides met the 60 FPS target and 55 FPS average floor on Apple M4 Max hardware via ANGLE Metal. The hashes of route, score and awards match for every pair. No browser errors were recorded. One startup sample with variable caches cannot establish a load-time trend. These short runs use headless Chromium, phone emulation and the [capture settings](method.md). Software rendering, physical phones, sustained thermal load, touch handling, turns on slopes and full crowds remain untested.

## Verification

Node 24.22.2. All 3,355 Vitest tests in 250 files passed with three workers. The production build succeeded with a warning about chunks over 500 kB. All four cases in the [Sit Spin Chromium spec](../../../../e2e/sit-spin.spec.js) passed. The [clock test](../../../../src/render/sit-spin.test.js) also covers a jump after three full turns and a partial fourth at a 30 Hz view cadence.
