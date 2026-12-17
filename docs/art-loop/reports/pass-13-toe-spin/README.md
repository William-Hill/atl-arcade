# Toe Spin · Pass 13

[Issue #629](https://github.com/William-Hill/atl-arcade/issues/629) · [Footage and counts](reference.md) · [Reproduction](method.md) · [Before](before.json) · [After](after.json)

## Watch the turn

The top row follows the Eastside chase camera. The bottom row shows the same game pose from the front quarter. Left is `3dfeb615`, right is the revision. Each film runs at normal speed at 100 BPM, 30 fps. Watch for the first transfer at 0.42 s, two repeats at 1.02 and 1.62 s, then Coast at 2.22 s. At 2.77 s a fresh turn begins from Coast. Jump cuts it short at 3.05 s.

| Player | Desktop | Compact |
| --- | --- | --- |
| Nia | [Film](nia-high.mp4) · [Still](nia-high.jpg) | [Film](nia-phone.mp4) · [Still](nia-phone.jpg) |
| Marcus | [Film](marcus-high.mp4) · [Still](marcus-high.jpg) | [Film](marcus-phone.mp4) · [Still](marcus-phone.jpg) |

## Balance in the moving frame

[Pass 6](../pass-6-character-polish/README.md) found up to 15 cm of lateral pelvis offset relative to an ankle. Tracking the left front contact through the actual game turn confirmed the wobble. The original left heel already rose. Both skates still skimmed the surface, and on desktop the toe stop cut below the front wheels.

Worst measurements in millimetres over two held repeats after the first transfer, both entries and all three tempos. Radius is measured from the player axis. Travel is the largest distance between two pivot samples. Pelvis is horizontal distance from the contact patch, including fore and aft. The last column gives the lowest and highest clearance of the right skate.

| Rig | Pivot radius | Pivot travel | Pelvis | Free skate range |
| --- | ---: | ---: | ---: | ---: |
| Nia desktop | 96.9 → 0.9 | 178.5 → 1.8 | 108.0 → 42.0 | 0.5 → 41–205 |
| Nia compact | 120.0 → 0.1 | 239.8 → 0.2 | 111.2 → 42.0 | 0.5 → 48–212 |
| Marcus desktop | 151.4 → 0.8 | 302.7 → 1.5 | 151.3 → 41.8 | 3.7–3.8 → 43–219 |
| Marcus compact | 168.0 → 0.5 | 336.0 → 0.9 | 170.9 → 42.0 | 1.5–1.6 → 44–217 |

During repeats the left front contact held at 0.5 mm and rear clearance ranged from 29 to 63 mm across rigs. Desktop toe-stop clearance went from −11.7 to +0.8 mm for Nia and −1.6 to +1.6 mm for Marcus. Compact has no separate toe-stop material. Its low vertices serve as a contact proxy. Entry starts with the existing stride, up to 38 cm from center. The 0.32-beat blend gives the leg time to come in. Only the held turn has the small radius in the table.

### Iteration

The first trial still moved the compact Nia contact patch through 44.6 mm. I recentered the boot on the lowest vertices of its asymmetric sole and reduced the forward sweep and shoulder wind-up to slow the free foot and hand at the fastest tempo. The compact jump tick could sink up to 27.6 mm as the contact solve switched off. Keeping the correction through takeoff cleared that gap. The original jump still uses the shorter arc to recover forward.

Nia's worst entry wrist step fell from 29.4 to 16.5 cm on desktop and 44.7 to 22.8 cm on compact. Marcus's rose from 17.7 to 18.9 cm on desktop and stayed at 20.5 cm on compact. His old 0.8-beat transfer left little time for a one-beat move. More motion during the turn is intentional. At 130 BPM Marcus's hands now travel up to 19.8 cm per tick while gathering and opening. His wrist separation changes from 1.31 m to 0.84 m. Nia goes from 1.00 to 0.48 m on desktop and 1.11 to 0.50 m on compact.

### Replays

For each revision the [#618](https://github.com/William-Hill/atl-arcade/pull/618) approach covers 48 flat runs. Both players, both rigs, Push and Coast at 90/115/130 BPM. A fresh left with Spin selects Toe Spin. All 24 uninterrupted runs paid 160 base points on each of three revolutions. Awards were 40/32/28 ticks apart. Each turn measured 360° and finished facing forward. All 24 interrupted runs paid zero and returned to Coast. The view steps at most 9/11.5/13° per 60 Hz tick. Jumps on opposite sides of half a turn gave the following results on every rig.

| BPM | Coast cut facing | Ticks to forward | Push cut facing | Ticks to forward |
| --- | ---: | ---: | ---: | ---: |
| 90 | 144° | 16 | 234° | 14 |
| 115 | 138° | 12 | 241.5° | 11 |
| 130 | 143° | 11 | 234° | 10 |

All uninterrupted runs passed the non-finger joint, flip and support checks, including entry and release. In jump runs, compact Marcus's left ankle still exceeds the −50° plantarflexion bound at the end of the blend. At 90 BPM from Coast, both revisions reach −59.6° at tick 31 with at most 0.2% Toe Spin weight, then −60.4° on pure Jump. The full jump and landing windows also flag Marcus's ankle on desktop, compact Nia's ankle and some desktop Nia arm rotations. The other clips' track hashes match. No changes to Jump or Land. These checks cover flat ground, without a steering or slope sweep.

### Mesh checks

The second trial's wrist reach compressed compact Nia's left upper arm to a p01 ratio of 0.314. Compact Marcus's left shoulder reached 2.18 at p99 and desktop Marcus's right thigh 2.25. I pulled the raised skate back and lowered it by 2 cm, reduced the forward reach and left more space between Marcus's hands.

[Final skin measurements](strain.json) use the [#447](../../../characters/skin-strain/README.md) method on player meshes. None of the 44 measured regions regressed past the shipped allowance. Desktop Nia's left and right upper arms still exceed the 2.0 absolute target at 2.08 and 2.17, down from 3.74 and 2.76. Neither desktop rig yielded separate eligible shoulder edges. The two compact rigs had all 12 regions each. This is a runtime comparison, with no new Blender export or certification.

## Readability and release

[Parent checklist #510](https://github.com/William-Hill/atl-arcade/issues/510) · [#451 historical results](../../../characters/clip-scorecard/README.md) · [Rubric](../../../characters/clip-scorecard/rubric.md)

| Clip | Historical lower score | What to look for on the new take |
| --- | ---: | --- |
| Marcus `dance_spin` | 1/10 | The one-arm salute gives way to a wide opening and a smaller circle at the half turn. On the phone chase crop at 1.33 s the raised knee is clear. The exact front-wheel contact is harder to see without individual wheel shadows. |
| Nia `dance_spin` | 2/10 | At 1.03 s the arms open and by 1.33 s the trailing skate is visibly clear. The two boots overlap in profile for part of the turn. The raised leg reads more clearly in motion than in that single view. |

In my comparison the leg lift distinguishes Toe Spin from the two-foot dance steps. The low stance on entry and the rise at half a turn give a visible beat. Both skaters keep a soft knee. The early jump still reverses the turn, and the trails can make two skates look planted in chase view. Use the lower view for contact and the upper one for entry and recovery.

No new independent score. Two fresh judges must score recognition, timing, mechanics, contact and transitions using #451, with a lower total of at least 5/10 for each skater. For [Atlanta review under #22](https://github.com/William-Hill/atl-arcade/issues/22), include all four paired films and check the rolling front-wheel adaptation, knee carriage, arm timing and interrupted recovery before release. No reviewer contacted.

## Cost and verification

Matched headless Chromium on Apple M4 Max, hardware ANGLE Metal. Each row gives before → after. Navigation to readiness is a single startup observation per ride. Sustained values are from 390 intervals following a separate 390-tick warmup. The target is 60 FPS and the floor is 55.

| Rig | Ready ms | Mean FPS | p95 ms | p99 ms | Worst ms | >25 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia desktop | 4149 → 3936 | 60 → 59.85 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 33.3 | 0 → 1 |
| Nia compact | 2427 → 2108 | 60 → 60 | 16.8 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Marcus desktop | 3766 → 3780 | 60 → 60 | 16.7 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Marcus compact | 1981 → 2051 | 60 → 60 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |

Nia's desktop hitch was at tick 235 during the second entry. [One repeat](recheck.json) on the same build had 4147 ms ready, 60 FPS, 16.8 ms p95, p99 and worst, zero over 25 ms. The hitch did not repeat. These samples cannot establish causality or a startup gain. The dev server warned of a 3 s facade timeout on some loads, so background details may vary. No console or page errors. Each paired path, score and award hash matched, including 160 points at ticks 123, 159 and 195. No software-rendered timings, physical devices, thermal or touch-response validation.

- Node 24.22.2, `npm test -- --maxWorkers=3 --testTimeout=30000` passed 3,333 tests in 249 files.
- `npm run build` passed. Vite warned about chunks over 500 kB.
- `E2E_PORT=5403 npm run e2e -- e2e/toe-spin.spec.js --project=chromium` passed all four cases. Only the new spec ran. [Media provenance](provenance.json).
