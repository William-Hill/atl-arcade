# Skin stretch and crush baseline (#447)

Date: 2026-11-29. Tool: `scripts/blender/skater_rig_audit.py --check-deformation`.
Math: `scripts/blender/skin_strain.py` (pure, unit tests in `test_skin_strain.py`).
Blender: 5.2.4 LTS, official Linux x64 build (released 2026-11-10, SHA-256 checked).
No clip, weight, or GLB changed. No paid generation.

## Inputs

| Skater | File | SHA-256 | Clips |
|---|---|---|---|
| Nia | `assets/skaters/nia/skater.glb` | `f2b6a9e6…` | 32 |
| Marcus | `assets/skaters/marcus/skater.glb` | `64ffb4d4…` | 35 |

The audit reads the clip count from the file. It checks every frame of every clip.

## Method

- Regions by skin weight, each side: shoulder, upper arm, forearm, hand (with
  fingers), thigh, shin. A vertex is in a region when its weight on the region
  bones is at least 0.5. An edge is in a region when one of its vertices is.
  So the joint edges count in both regions. Edges shorter than 3 mm at rest
  are not used. Each region must have at least 50 edges.
- Edge ratio = posed length / rest length. Stretch = p99 of the ratios in a
  region. Crush = p01 of the ratios in a region.
- Limits: p99 at most 2.0, p01 at least 0.333 (MengTo/Skills
  game-dev-combat-animation rule 19, pin `93b6c196`). Marcus's five leg parts
  (`--marcus-parts`) keep p99 at most 1.25 and leg twist at most 20 degrees.
  The 105 degree arm raise limit is not used.
- The audit collects all failures, then stops once.

## Files

- `nia-baseline.json`, `marcus-baseline.json`: the full reports. Each clip has
  p99 and p01 for each region and frame (`deformation.clips.<clip>.regions.<region>.p99[]`).
- `nia-self-test.json`, `marcus-self-test.json`: the self-test results.
- `frames/`: the worst frame of each clip over a limit. Red vertices touch an
  edge over the stretch limit. Blue vertices touch an edge under the crush limit.

## Commands

```sh
python3 -m unittest scripts/blender/test_skin_strain.py
"$BLENDER" -b --factory-startup --python-exit-code 1 \
  -P scripts/blender/skater_rig_audit.py -- assets/skaters/nia/skater.glb \
  --report docs/characters/skin-strain/nia-self-test.json --self-test
"$BLENDER" -b --factory-startup --python-exit-code 1 \
  -P scripts/blender/skater_rig_audit.py -- assets/skaters/nia/skater.glb \
  --report docs/characters/skin-strain/nia-baseline.json \
  --all-clips --check-deformation --frames-out docs/characters/skin-strain/frames
# Marcus: same paths with marcus, and add --marcus-parts.
# Ratchet (the exception): compare a new GLB with the baseline.
"$BLENDER" -b --factory-startup --python-exit-code 1 \
  -P scripts/blender/skater_rig_audit.py -- assets/skaters/nia/skater.glb \
  --report /tmp/nia-strain.json --all-clips --check-deformation \
  --baseline docs/characters/skin-strain/nia-baseline.json
```

## Self-test

| Case | Nia | Marcus |
|---|---|---|
| Rest pose | pass, p99 1.00, p01 1.00 | pass, p99 1.00, p01 1.00 |
| Broken weight (half of the left forearm follows the right forearm; right arm turns 90°) | fails: `forearm_L` stretch | fails: `forearm_L` stretch |
| Crushed shoulder (left shoulder bone scale 0.25) | fails: `shoulder_L` crush | fails: `shoulder_L` crush |

## Result

All the shipped clips are over a limit except three Nia clips. The renders
show the over-limit edges at cloth creases (shorts, jacket shoulders, knee
pads, boot cuffs). They show no clear tear at the review size. The old Marcus
check also fails on the shipped runtime GLB (`coast` shorts p99 1.33, limit
1.25). It passed on `raw/forward-v2`. The runtime build after it did not run
`--check-deformation`.

Written exception (owner choice, 2026-11-29): the shipped values are the
ceiling. See `docs/decisions.md`. With `--baseline`, a clip may reach its
baseline worst value + 0.05 (p99) or − 0.05 (p01), never less strict than the
limits. A new clip or a new region gets the limits. Leg twist may reach the
baseline + 1 degree. Both shipped GLBs pass the ratchet.

### Nia: 29 of 32 clips over a limit

| Clip | Regions over a limit (kind, frames) | Worst p99 | Worst p01 | Frame image |
|---|---|---|---|---|
| `air_japan` | shin_L stretch 25, shin_R stretch 25, shoulder_L crush 3, thigh_R stretch 25 | 4.43 (shin_R) | 0.33 (shoulder_L) | [f12](frames/nia-air_japan-f012.jpg) |
| `air_liukang` | shin_L stretch 25, thigh_L crush 25, thigh_L stretch 25 | 2.68 (thigh_L) | 0.33 (thigh_L) | [f12](frames/nia-air_liukang-f012.jpg) |
| `air_mute` | shin_L stretch 25, shin_R stretch 25, thigh_R stretch 25 | 2.97 (shin_L) | 0.36 (shin_R) | [f0](frames/nia-air_mute-f000.jpg) |
| `air_rocket` | upper_arm_L stretch 25, upper_arm_R stretch 25 | 2.52 (upper_arm_R) | 0.36 (thigh_L) | [f12](frames/nia-air_rocket-f012.jpg) |
| `air_tuckknee` | shin_L stretch 25, shin_R stretch 25, thigh_L crush 11, thigh_R crush 13, thigh_R stretch 25 | 3.05 (shin_L) | 0.31 (thigh_R) | [f8](frames/nia-air_tuckknee-f008.jpg) |
| `bail` | shin_L stretch 31, shin_R stretch 25, thigh_R stretch 18 | 2.81 (shin_R) | 0.37 (shin_R) | [f18](frames/nia-bail-f018.jpg) |
| `brake` | shin_L stretch 25, thigh_L stretch 25, thigh_R stretch 14 | 2.15 (shin_L) | 0.37 (thigh_R) | [f6](frames/nia-brake-f006.jpg) |
| `carve_left` | shin_L stretch 49, shin_R stretch 12, thigh_R stretch 1 | 2.87 (shin_L) | 0.41 (upper_arm_L) | [f6](frames/nia-carve_left-f006.jpg) |
| `carve_right` | shin_L stretch 49, shin_R stretch 23, thigh_R stretch 2 | 2.56 (shin_L) | 0.38 (upper_arm_R) | [f19](frames/nia-carve_right-f019.jpg) |
| `coast` | shin_L stretch 80 | 2.10 (shin_L) | 0.37 (upper_arm_R) | [f0](frames/nia-coast-f000.jpg) |
| `dance_bankhead` | hand_L crush 49, shin_L stretch 49, upper_arm_L crush 47, upper_arm_R crush 30 | 2.25 (shin_L) | 0.30 (upper_arm_R) | [f0](frames/nia-dance_bankhead-f000.jpg) |
| `dance_crisscross` | shin_L stretch 49, upper_arm_L crush 4 | 2.28 (shin_L) | 0.33 (upper_arm_L) | [f7](frames/nia-dance_crisscross-f007.jpg) |
| `dance_prep` | shin_L stretch 49, upper_arm_L crush 6 | 3.08 (shin_L) | 0.32 (upper_arm_L) | [f29](frames/nia-dance_prep-f029.jpg) |
| `dance_sitspin` | shin_R stretch 25, thigh_L stretch 9, thigh_R stretch 25 | 2.48 (shin_R) | 0.38 (shin_R) | [f12](frames/nia-dance_sitspin-f012.jpg) |
| `dance_smoothquad` | shin_L stretch 32, thigh_L stretch 24, upper_arm_L stretch 9, upper_arm_R stretch 27 | 2.27 (shin_L) | 0.37 (upper_arm_L) | [f69](frames/nia-dance_smoothquad-f069.jpg) |
| `dance_snaplean` | shin_L stretch 39 | 2.38 (shin_L) | 0.36 (upper_arm_R) | [f8](frames/nia-dance_snaplean-f008.jpg) |
| `dance_spin` | upper_arm_L stretch 19 | 2.10 (upper_arm_L) | 0.39 (shoulder_L) | [f12](frames/nia-dance_spin-f012.jpg) |
| `dance_swagsurf` | shin_L stretch 29, shin_R stretch 7 | 2.98 (shin_L) | 0.38 (upper_arm_L) | [f14](frames/nia-dance_swagsurf-f014.jpg) |
| `dance_walkitout` | hand_L crush 49, shin_L stretch 49 | 2.67 (shin_L) | 0.31 (hand_L) | [f12](frames/nia-dance_walkitout-f012.jpg) |
| `grind_frontside` | shin_L stretch 49 | 2.41 (shin_L) | 0.53 (shin_R) | [f0](frames/nia-grind_frontside-f000.jpg) |
| `grind_makio` | thigh_R stretch 49 | 2.07 (thigh_R) | 0.42 (shin_R) | [f36](frames/nia-grind_makio-f036.jpg) |
| `grind_royale` | shin_L stretch 49, shin_R stretch 49 | 2.55 (shin_R) | 0.47 (thigh_L) | [f0](frames/nia-grind_royale-f000.jpg) |
| `grind_soul` | shin_R stretch 49 | 2.27 (shin_R) | 0.55 (shoulder_R) | [f0](frames/nia-grind_soul-f000.jpg) |
| `grind_unity` | shin_L stretch 49 | 2.92 (shin_L) | 0.60 (upper_arm_R) | [f0](frames/nia-grind_unity-f000.jpg) |
| `jump` | shin_L stretch 21, shin_R stretch 19, thigh_R stretch 11, upper_arm_L crush 14, upper_arm_L stretch 5, upper_arm_R crush 14, upper_arm_R stretch 5 | 2.86 (shin_L) | 0.27 (upper_arm_L) | [f8](frames/nia-jump-f008.jpg) |
| `land` | shin_L stretch 10, shin_R stretch 8 | 2.66 (shin_L) | 0.37 (upper_arm_R) | [f0](frames/nia-land-f000.jpg) |
| `land_stumble` | shin_L stretch 21, shin_R stretch 19, thigh_R stretch 15, upper_arm_L crush 1 | 2.85 (shin_L) | 0.32 (upper_arm_L) | [f7](frames/nia-land_stumble-f007.jpg) |
| `push` | shin_L stretch 46, shin_R stretch 9 | 2.75 (shin_L) | 0.35 (upper_arm_L) | [f50](frames/nia-push-f050.jpg) |
| `ride_back` | shin_L stretch 62 | 2.31 (shin_L) | 0.36 (upper_arm_R) | [f48](frames/nia-ride_back-f048.jpg) |

Clips under all limits: `idle`, `manual`, `manual_toe`.

### Marcus: 35 of 35 clips over a limit

| Clip | Regions over a limit (kind, frames) | Worst p99 | Worst p01 | Frame image |
|---|---|---|---|---|
| `air_japan` | shin_L crush 15, shin_L stretch 17, shin_R stretch 25, shoulder_R stretch 25, thigh_L stretch 25, thigh_R stretch 25, tripo_part_1_material stretch 25, tripo_part_4_material stretch 25, tripo_part_6_material stretch 25 | 2.36 (shin_R) | 0.14 (tripo_part_6_material) | [f8](frames/marcus-air_japan-f008.jpg) |
| `air_liukang` | shin_R stretch 25, shoulder_R stretch 25, thigh_R stretch 25, tripo_part_1_material stretch 25 | 2.43 (shin_R) | 0.43 (shoulder_R) | [f0](frames/marcus-air_liukang-f000.jpg) |
| `air_mute` | shin_L stretch 25, shin_R stretch 25, shoulder_R stretch 25, thigh_L stretch 25, thigh_R stretch 25, tripo_part_1_material stretch 25 | 2.40 (shin_R) | 0.45 (shoulder_L) | [f12](frames/marcus-air_mute-f012.jpg) |
| `air_rocket` | shin_R crush 10, shoulder_L stretch 25, shoulder_R crush 4, shoulder_R stretch 25, thigh_L stretch 12, tripo_part_1_material stretch 25, upper_arm_L stretch 25, upper_arm_R stretch 25 | 2.72 (shoulder_L) | 0.12 (tripo_part_8_material) | [f14](frames/marcus-air_rocket-f014.jpg) |
| `air_tuckknee` | shin_L stretch 25, shin_R stretch 25, shoulder_L crush 25, shoulder_L stretch 25, thigh_L stretch 25, thigh_R stretch 25, tripo_part_1_material stretch 25, tripo_part_6_material stretch 25, tripo_part_8_material stretch 25, upper_arm_L stretch 25 | 2.42 (shin_R) | 0.25 (shoulder_L) | [f12](frames/marcus-air_tuckknee-f012.jpg) |
| `bail` | shin_L stretch 21, shin_R stretch 26, shoulder_L crush 5, shoulder_L stretch 31, shoulder_R stretch 25, thigh_L stretch 19, thigh_R stretch 22, tripo_part_1_material stretch 31, tripo_part_6_material stretch 27, upper_arm_L stretch 29 | 2.41 (shoulder_L) | 0.26 (shoulder_L) | [f10](frames/marcus-bail-f010.jpg) |
| `brake` | shin_R stretch 25, shoulder_L stretch 25, shoulder_R stretch 25, thigh_R stretch 14, tripo_part_1_material stretch 25, upper_arm_L stretch 25 | 2.22 (shoulder_L) | 0.41 (shoulder_R) | [f2](frames/marcus-brake-f002.jpg) |
| `carve_left` | shin_L stretch 39, shin_R stretch 49, shoulder_L stretch 43, shoulder_R stretch 26, thigh_L stretch 20, thigh_R stretch 33, tripo_part_1_material stretch 49, tripo_part_6_material stretch 6, tripo_part_8_material stretch 11 | 2.37 (shin_R) | 0.35 (shoulder_L) | [f8](frames/marcus-carve_left-f008.jpg) |
| `carve_right` | shin_L stretch 28, shin_R stretch 43, shoulder_L crush 11, shoulder_L stretch 49, shoulder_R crush 7, shoulder_R stretch 24, thigh_L stretch 14, thigh_R stretch 41, tripo_part_1_material stretch 49, tripo_part_6_material stretch 17, tripo_part_8_material stretch 4, upper_arm_L stretch 49 | 2.37 (shin_R) | 0.29 (shoulder_L) | [f30](frames/marcus-carve_right-f030.jpg) |
| `coast` | shoulder_L crush 30, shoulder_L stretch 26, shoulder_R crush 2, shoulder_R stretch 49, tripo_part_1_material stretch 49 | 2.18 (shoulder_L) | 0.25 (shoulder_L) | [f47](frames/marcus-coast-f047.jpg) |
| `dance_bankhead` | forearm_L stretch 49, shin_R stretch 13, shoulder_L crush 41, shoulder_L stretch 49, shoulder_R crush 27, shoulder_R stretch 49, tripo_part_1_material stretch 49, upper_arm_L stretch 49, upper_arm_R stretch 49 | 2.37 (upper_arm_L) | 0.25 (shoulder_R) | [f0](frames/marcus-dance_bankhead-f000.jpg) |
| `dance_crisscross` | forearm_L stretch 49, shin_R stretch 12, shoulder_L stretch 49, shoulder_R stretch 49, tripo_part_1_material stretch 49, tripo_part_6_material stretch 21, upper_arm_L stretch 49, upper_arm_R stretch 29 | 2.60 (shoulder_L) | 0.33 (shoulder_R) | [f7](frames/marcus-dance_crisscross-f007.jpg) |
| `dance_drumline` | forearm_L stretch 33, shin_L stretch 34, shin_R stretch 39, shoulder_L crush 44, shoulder_L stretch 109, shoulder_R crush 40, shoulder_R stretch 72, thigh_L stretch 22, thigh_R stretch 23, tripo_part_1_material stretch 54, upper_arm_L stretch 97 | 2.90 (shoulder_L) | 0.19 (shoulder_R) | [f97](frames/marcus-dance_drumline-f097.jpg) |
| `dance_jamgroove` | forearm_L stretch 74, shoulder_L crush 110, shoulder_L stretch 121, shoulder_R crush 74, shoulder_R stretch 61, tripo_part_1_material stretch 78, upper_arm_L stretch 88 | 3.07 (shoulder_L) | 0.19 (shoulder_L) | [f98](frames/marcus-dance_jamgroove-f098.jpg) |
| `dance_jamstep` | shin_R stretch 19, shoulder_L crush 95, shoulder_L stretch 38, shoulder_R crush 33, shoulder_R stretch 75, thigh_R stretch 6, tripo_part_1_material stretch 120, upper_arm_L stretch 25 | 2.31 (shoulder_R) | 0.21 (shoulder_L) | [f117](frames/marcus-dance_jamstep-f117.jpg) |
| `dance_prep` | forearm_L stretch 49, shin_L stretch 11, shin_R stretch 17, shoulder_L stretch 49, shoulder_R crush 2, shoulder_R stretch 49, tripo_part_1_material stretch 47, tripo_part_8_material stretch 31, upper_arm_L stretch 49, upper_arm_R stretch 17 | 2.70 (shoulder_L) | 0.33 (shoulder_R) | [f0](frames/marcus-dance_prep-f000.jpg) |
| `dance_sitspin` | shin_L stretch 25, shin_R crush 25, shoulder_L crush 25, shoulder_L stretch 25, shoulder_R stretch 25, thigh_L stretch 25, tripo_part_1_material stretch 25, tripo_part_3_material stretch 25, tripo_part_6_material stretch 25, tripo_part_8_material stretch 25, upper_arm_L stretch 25 | 2.41 (thigh_L) | 0.10 (tripo_part_8_material) | [f0](frames/marcus-dance_sitspin-f000.jpg) |
| `dance_smoothquad` | forearm_L stretch 19, shoulder_L crush 65, shoulder_L stretch 116, shoulder_R stretch 92, tripo_part_1_material stretch 105, upper_arm_L stretch 100, upper_arm_R stretch 35 | 2.95 (shoulder_L) | 0.21 (shoulder_L) | [f79](frames/marcus-dance_smoothquad-f079.jpg) |
| `dance_snaplean` | shin_R stretch 9, shoulder_L crush 49, shoulder_L stretch 49, shoulder_R crush 5, shoulder_R stretch 49, tripo_part_1_material stretch 20 | 2.18 (shoulder_L) | 0.23 (shoulder_L) | [f14](frames/marcus-dance_snaplean-f014.jpg) |
| `dance_spin` | forearm_L stretch 25, shoulder_L stretch 25, shoulder_R stretch 25, upper_arm_L stretch 25, upper_arm_R stretch 12 | 2.53 (shoulder_L) | 0.40 (shoulder_L) | [f9](frames/marcus-dance_spin-f009.jpg) |
| `dance_swagsurf` | shin_L stretch 7, shin_R stretch 16, shoulder_L crush 6, shoulder_L stretch 23, shoulder_R crush 1, shoulder_R stretch 21, thigh_L stretch 5, thigh_R stretch 7, tripo_part_1_material stretch 35, tripo_part_6_material stretch 7, tripo_part_8_material stretch 8, upper_arm_L stretch 15, upper_arm_R stretch 4 | 2.60 (shoulder_L) | 0.26 (shoulder_L) | [f15](frames/marcus-dance_swagsurf-f015.jpg) |
| `dance_walkitout` | forearm_L stretch 49, shin_R stretch 21, shoulder_L crush 36, shoulder_L stretch 25, shoulder_R crush 14, tripo_part_1_material stretch 49, tripo_part_6_material stretch 8, tripo_part_8_material stretch 9, upper_arm_L stretch 49, upper_arm_R stretch 23 | 2.30 (upper_arm_L) | 0.27 (shoulder_R) | [f24](frames/marcus-dance_walkitout-f024.jpg) |
| `grind_frontside` | shin_R stretch 49, thigh_R stretch 49, tripo_part_1_material stretch 49 | 2.10 (shin_R) | 0.44 (shoulder_L) | [f0](frames/marcus-grind_frontside-f000.jpg) |
| `grind_makio` | thigh_L stretch 49, tripo_part_1_material stretch 49 | 2.02 (thigh_L) | 0.44 (shoulder_L) | [f33](frames/marcus-grind_makio-f033.jpg) |
| `grind_royale` | thigh_L stretch 49, tripo_part_1_material stretch 49, tripo_part_4_material stretch 49, tripo_part_6_material stretch 49 | 2.04 (thigh_L) | 0.39 (shoulder_R) | [f34](frames/marcus-grind_royale-f034.jpg) |
| `grind_soul` | tripo_part_1_material stretch 49, tripo_part_6_material stretch 49 | 1.80 (shin_R) | 0.41 (shoulder_L) | [f0](frames/marcus-grind_soul-f000.jpg) |
| `grind_unity` | tripo_part_1_material stretch 49, tripo_part_8_material stretch 49 | 1.83 (shin_R) | 0.44 (shoulder_L) | [f0](frames/marcus-grind_unity-f000.jpg) |
| `idle` | forearm_L stretch 83, shin_R stretch 20, shoulder_L stretch 97, shoulder_R stretch 97, tripo_part_1_material stretch 97, upper_arm_L stretch 89 | 2.21 (upper_arm_L) | 0.40 (shoulder_L) | [f69](frames/marcus-idle-f069.jpg) |
| `jump` | shin_L stretch 20, shin_R stretch 21, shoulder_L crush 1, shoulder_L stretch 19, shoulder_R stretch 21, thigh_L stretch 16, thigh_R stretch 20, tripo_part_1_material stretch 21, tripo_part_6_material stretch 18, upper_arm_L stretch 18, upper_arm_R stretch 17 | 2.89 (shoulder_L) | 0.25 (shoulder_L) | [f6](frames/marcus-jump-f006.jpg) |
| `land` | shin_L stretch 8, shin_R stretch 10, shoulder_L crush 3, shoulder_L stretch 2, shoulder_R stretch 2, thigh_L stretch 7, thigh_R stretch 8, tripo_part_1_material stretch 10, tripo_part_6_material stretch 8 | 2.36 (shin_R) | 0.20 (shoulder_L) | [f7](frames/marcus-land-f007.jpg) |
| `land_stumble` | shin_L stretch 18, shin_R stretch 21, shoulder_L crush 4, shoulder_L stretch 1, thigh_L stretch 16, thigh_R stretch 19, tripo_part_1_material stretch 21, tripo_part_6_material stretch 17 | 2.38 (shin_R) | 0.23 (shoulder_L) | [f10](frames/marcus-land_stumble-f010.jpg) |
| `manual` | shoulder_L stretch 31, tripo_part_1_material stretch 31 | 2.11 (shoulder_L) | 0.39 (shoulder_L) | [f0](frames/marcus-manual-f000.jpg) |
| `manual_toe` | tripo_part_1_material stretch 25 | 1.93 (shin_R) | 0.42 (shoulder_L) | [f16](frames/marcus-manual_toe-f016.jpg) |
| `push` | shin_L stretch 9, shin_R stretch 22, shoulder_L crush 11, shoulder_L stretch 27, shoulder_R crush 1, shoulder_R stretch 45, thigh_L stretch 6, thigh_R stretch 10, tripo_part_1_material stretch 45, tripo_part_8_material stretch 4, upper_arm_L stretch 12 | 2.36 (shin_R) | 0.24 (shoulder_L) | [f28](frames/marcus-push-f028.jpg) |
| `ride_back` | shin_R stretch 33, shoulder_L crush 70, shoulder_L stretch 69, shoulder_R stretch 97, tripo_part_1_material stretch 41 | 2.24 (shoulder_L) | 0.26 (shoulder_L) | [f71](frames/marcus-ride_back-f071.jpg) |

Clips under all limits: none.

Leg twist over 20 degrees (24 clips): `air_japan` 85.4, `air_liukang` 26.6, `air_mute` 20.4, `air_rocket` 125.4, `air_tuckknee` 89.8, `bail` 36.3, `carve_left` 26.0, `carve_right` 25.8, `dance_crisscross` 25.4, `dance_drumline` 56.1, `dance_jamgroove` 52.1, `dance_jamstep` 46.4, `dance_prep` 29.8, `dance_sitspin` 178.2, `dance_smoothquad` 45.6, `dance_swagsurf` 23.5, `dance_walkitout` 34.8, `grind_frontside` 86.4, `grind_makio` 57.4, `grind_royale` 26.9, `grind_soul` 59.5, `grind_unity` 80.4, `land_stumble` 42.1, `push` 29.0.

## Draft follow-up issues

The owner chooses whether to file these. They are not filed.

### Draft 1: Reduce Nia's knee, ankle, and upper arm stretch

**Problem.** The #447 skin audit (`docs/characters/skin-strain/`) finds Nia's
shins over p99 stretch 2.0 in 26 clips. The worst is `air_japan` `shin_R`
4.43. The stretch is where the shin weights blend into the foot at the boot
cuff (Leg/Foot weight 0.5 to 0.8). The upper arms are over 2.0 in `jump`,
`air_rocket`, `dance_smoothquad`, and `dance_spin`. `dance_bankhead` crushes the left
upper arm and hand (p01 under 0.333 in 49 frames).

**Scope.** Refine the weights at the boot cuff and knee, and the shoulder and
upper arm. Change no clip timing. Run the audit with `--baseline`.

**Acceptance**
- [ ] The worst shin p99 is 2.0 or less in the skate clips (`coast`, `push`, `carve_left`, `carve_right`, `ride_back`).
- [ ] No clip is worse than `nia-baseline.json` (`--baseline` passes).
- [ ] A new baseline JSON and the frame images of the fixed clips.

### Draft 2: Reduce Marcus's shoulder and shorts stretch

**Problem.** The #447 skin audit finds all 35 Marcus clips over a limit. The
shoulders are over p99 2.0 in 29 clips (worst `dance_jamgroove` `shoulder_L`
3.07) and crush to p01 0.19 in the dances. The shorts (`tripo_part_1`) are
over the old 1.25 limit in 34 of 35 clips, also in `coast` (1.33). Leg twist is
over 20 degrees in 24 clips (worst `dance_sitspin` 178 degrees).

**Scope.** Refine the jacket shoulder weights and the shorts hem weights.
Check the leg twist of `dance_sitspin`, `air_rocket`, `air_tuckknee`,
`air_japan`, and `grind_frontside`. Run the audit with `--baseline`.

**Acceptance**
- [ ] The shorts p99 is 1.25 or less in `coast` and `push` again.
- [ ] The shoulder p99 is 2.0 or less in `idle`, `coast`, and `push`.
- [ ] No clip is worse than `marcus-baseline.json` (`--baseline` passes).
- [ ] A new baseline JSON and the frame images of the fixed clips.

## Not verified

- The renders are workbench renders at 600 × 800. A person has not reviewed
  them in the game at play speed.
- The shipped GLBs are Draco-compressed. Position quantization can change a
  short edge by a few percent. It cannot make a p99 of 2.0. A run on an
  uncompressed build was not done; it is not in the repository.
- Three.js skinning was not compared with Blender skinning.
