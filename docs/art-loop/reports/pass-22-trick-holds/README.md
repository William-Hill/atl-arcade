# Pass 22: generated air, grind and manual holds (#510)

Base: `codex/eastside-integration` at `8bf87b250fd1e3aa7a99c63008d5476ba1a64e51`. Date: 2026-12-17.

This pass works through the 26 clips of #510. It replaces 16 of them at load with poses generated on the rig (`src/render/trick-holds.js`). No GLB changed. Real skater review (#22) is still required. This work does not replace it.

## What changed

- `src/render/trick-holds.js` builds each hold with the method of the Toe Spin and Sit Spin passes (`generatedDance`). A two-bone solver bends the knee and elbow about the hinge only. The spine bend is shared by three joints. The wrist stays at rest.
- Air grabs (Mute, Japan, Side, Tuck Knee, both skaters): the hand reaches the skate or shin. Measured gap: 0 to 4 mm on all four rigs. The clip has a catch and a release: the hand is 10 cm off the skate at the loop ends.
- Grinds and manuals (Nia: edge grind, Makio, Royale, Soul, Manual, Toe Roll; Marcus: edge grind, Unity): the stance follows the glossary of the scorecard, and the lowest wheel is within 6 mm of the ground on all four rigs.
- `scripts/skater-clip-frames.mjs --sparse` films only the frames that a strip shows. Same frame times and images, about 5 times faster. No scoring rule changed.

## Scores

Method: `docs/characters/clip-scorecard/README.md`, unchanged rubric, bar and judge prompt (with the two "next run" lines that `follow-ups.md` asks for). Two fresh blind judges per set, neutral ids, the same anchor. Score = the lower total.

- Run 1 (`scores/run-1-base.json`): the base commit, all 7 sets.
- Run 2 (`scores/run-2-first-rework.json`): the first rework, all 7 sets. Defect: the anchor in this run was filmed through the new layer, so it is not the true anchor. Use this run for the grinds, manuals and unchanged dances only.
- Run 3 (`scores/run-3-air-rework.json`): the final air clips with the true anchor, sets S1 and S2. The anchor scored 4 and 4, as in run 1.

| Clip | Baseline 2026-11-29 | Base today (run 1) | After | Change |
| --- | --- | --- | --- | --- |
| Marcus `air_japan` | 4 | 6 | 7 (run 3) | generated hold |
| Marcus `air_liukang` | 3 | 4 | 6 (run 3) | generated hold |
| Marcus `air_mute` | 4 | 6 | 7 (run 3) | generated hold |
| Marcus `air_tuckknee` | 4 | 4 | 6 (run 3) | generated hold |
| Marcus `air_rocket` | 2 | 7 | 7, unchanged | generated hold scored 6 and 5: rejected, source clip kept |
| Marcus `grind_frontside` | 4 | 7 | 7 (run 2) | generated hold |
| Marcus `grind_unity` | 4 | 4 | 6 (run 2) | generated hold |
| Marcus `dance_spin` | 1 | 5 | unchanged (5 in run 2) | none: #653 already replaced it |
| Marcus `dance_sitspin` | 3 | 6 | unchanged (7 in run 2) | none: #654 already replaced it |
| Marcus `dance_jamgroove` | 4 | 6 | unchanged (6 in run 2) | none: #621 needs reference footage |
| Marcus `dance_jamstep` | 4 | 5 | unchanged (5 in run 2) | none: #623 needs reference footage |
| Nia `air_japan` | 4 | 5 | 7 (run 3) | generated hold |
| Nia `air_liukang` | 3 | 6 | 7 (run 3) | generated hold |
| Nia `air_mute` | 3 | 6 | 7 (run 3) | generated hold |
| Nia `air_tuckknee` | 4 | 5 | 6 (run 3) | generated hold |
| Nia `air_rocket` | 2 | 6 | 6, unchanged | generated hold scored 5 and 5: rejected, source clip kept |
| Nia `grind_frontside` | 4 | 5 | 7 (run 2) | generated hold |
| Nia `grind_makio` | 4 | 6 | 6 (run 2) | generated hold |
| Nia `grind_royale` | 4 | 5 | 6 (run 2) | generated hold |
| Nia `grind_soul` | 4 | 5 | 5 (run 2) | generated hold, no gain |
| Nia `manual` | 4 | 5 | 7 (run 2) | generated hold |
| Nia `manual_toe` | 4 | 6 | 7 (run 2) | generated hold |
| Nia `dance_spin` | 2 | 6 | unchanged (5 in run 2) | none: #653 already replaced it |
| Nia `dance_sitspin` | 4 | 7 | unchanged (7 in run 2) | none: #654 already replaced it |
| Nia `dance_swagsurf` | 4 | 6 | unchanged (7 in run 2) | none: #632 already replaced it |
| Nia `dance_crisscross` | 3 | 7 | unchanged (7 in run 2) | none: #627 needs reference footage |

## How to read these scores

- The same unchanged clip moves by 1 or 2 points between runs (Marcus `grind_makio` 5 then 7, Marcus `grind_royale` 5 then 4). A score of 5 is not a safe pass.
- Run 1 scores the base well above the 2026-11-29 baseline. Only 3 of the 26 were below 5 in run 1. The baseline file is not changed and not regenerated.
- Clips that are not in #510 and scored below 5 in these runs: Nia `dance_prep` (4 and 4), Marcus `manual` (4 then 5), Marcus `grind_royale` (5 then 4).
- All judges are one model family. The film shows the bare clip: no foot IK, no rail layer, no secondary motion.
- The judges still fault the open fingers of the grabbing hand and the small change inside each hold. Finger curl needs per-rig finger work and is not in this pass.

## Checks

- Joint gate (`scripts/blender/joint_gate.py`, limits unchanged): `joint-gate-base.txt` and `joint-gate-after.txt`, all four rigs. The 16 generated clips pass on all four rigs. The 5 remaining failures are source clips on compact rigs that this pass does not touch. The base had 15 failures.
- `e2e/trick-holds.spec.js`: hand gap under 12 mm, lowest wheel within 6 mm, no page error, all four rigs.
- Not checked: skin strain (#447 method), a phone device, play at speed by a person.

## Finger curl (2026-12-18, after the scores above)

The four fingers of each grabbing hand now close about the line of the knuckles (index 0.55, 0.85 and 0.5 rad at full hold). They open again at the catch and the release. The thumb and the free hand keep the source clip. All four rigs have skinned finger joints. `e2e/trick-holds.spec.js` checks that each grabbing hand closes. Captures: `after/finger-curl-desktop.jpg` (Nia Mute Grab at the hold and at the open catch, Marcus Tuck Knee) and `after/finger-curl-compact-and-marcus.jpg`. The clips were not judged again after this change.

## Files

- `before/`, `after/`: contact strips and close-ups of the 16 replaced clips, and the Rocket Grab close-ups (source and rejected). JPEG at 60% of the film size.
- `scores/`: every judge reply with its key.
