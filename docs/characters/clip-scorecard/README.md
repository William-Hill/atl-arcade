# Blind clip scorecard, baseline (#451), 2026-11-29

[Current follow-ups for all 26 pairs](follow-ups.md) · [Pass 19 evidence](../../art-loop/reports/pass-19-clip-scorecard/README.md). The grouped drafts below record the original plan.

This is a measure only. No clip and no GLB changed. #447 finds skin faults by number; this scorecard finds what a player sees.

**AI judges do not replace the review by real skaters** (AGENTS.md). **They cannot confirm that a dance is true to Atlanta** (#22, #116). The scores below are a baseline for the owner, not a release gate.

## Method

1. Film. `scripts/skater-clip-frames.mjs` (extended for #451) renders each clip at 30 fps on a stepped clock: the clip time is set for each frame, and no wall clock moves the pose.
   - Fixed view: `skater.html`, three-quarter view, 480 x 480 px.
   - Play camera: the game (`index.html?level=greybox`), 1280 x 720 px. The new hook `__atl.skaterModel.filmClip(name, t)` draws one frame with the game camera, light and look while the render is paused. Before each kind of clip, the real sim runs a short script: grinds on the straight greybox rail, air clips at the top of a real jump, other clips at the spawn.
   - Inputs: `assets/skaters/nia/skater.glb` (32 clips) and `assets/skaters/marcus/skater.glb` (35 clips) on `main` at `e9293dc5`. The clip list comes from each GLB: every `air_*`, `grind_*`, `manual*` and `dance_*` clip. Nia has 21, Marcus has 24.
2. Images. For each clip: one contact strip (`strips/`: a fixed row and a play-camera row; each row is coast, 10 frames from t = 0 to the end, coast) and one close-up (`close/`: 4 full-size fixed frames at 1/8, 3/8, 5/8 and 7/8 of the clip). The committed files are JPEG copies at 60% (strips) and 45% (close-ups). The judges saw the full-size PNGs.
3. Sets. 7 sets: Nia airs, Marcus airs, Nia grinds and manuals, Marcus grinds and manuals, Nia dances, and Marcus dances in 2 sets. Each set also has the anchor: Nia `air_mute` from git `4082430` (2026-11-20, before the #313 clip pass), served in place of the GLB with a Playwright route. The GLB file did not change.
4. Judges. 14 fresh subagents, 2 for each set. Each saw only `judge-prompt.md`, the judge part of `rubric.md`, and the images of its set with neutral ids. No judge saw a skater name, a clip name, the history, the other judge, or that an anchor is in the set. The key and every raw score are in `scores.json`.
5. Merge. The score of a clip is the lower total of its 2 judges. The "Lowest c1-c5" column is the lower judge score for each criterion. Nothing is rounded up.
6. Check. I looked at the full-size frame of every fault before it went into this table (column "Check").

## Judge spread

| Measure | Value |
|---|---|
| Anchor totals, 14 judges in 7 sets | 3, 3, 3, 3, 3, 3, 4, 4, 3, 4, 3, 3, 4, 4 |
| Anchor range | **1 point** (3 to 4) |
| Clip pairs, mean of \|A - B\| | 0.44 points |
| Clip pairs, largest \|A - B\| | 3 points (Marcus `dance_jamgroove`: 7 and 4); 2 points for Nia `dance_walkitout` (8 and 6) |

A difference of 1 point between 2 clips is inside the spread and is not a ranking. Read the table as bands: 1 to 2, 3 to 4, 5 to 7. No clip scored 8 or more.

The anchor (the old Mute Grab) scored 3 to 4. Nia's Mute Grab on `main` scored 3. The #313 arm pass did not change what a player sees in this grab: the hand still does not hold the skate.

## Scorecard (45 clips, lowest first)

Check: **C** = the fault shows on the full-size frame. **P** = part of the fault shows; the rest cannot be seen in these frames (for example a finger snap at this size). **C\*** = the fault shows, but the judges also wrote "no spin", which is false (see the notes).

| Rank | Skater | Clip | Move | Judge A | Judge B | Score (lower) | Lowest c1-c5 | Fault | Frame | Check |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Marcus | `dance_spin` | Toe Spin | 3 | 1 | **1** | 0-0-0-0-1 | Both skates flat; the toe stop does not touch. One held pose with one arm up. ("No spin": false, see the notes.) | fixed 0.43 s | C* |
| 2 | Marcus | `air_rocket` | Rocket Grab | 2 | 3 | **2** | 1-0-0-1-0 | The body folds flat in half with the head in the knees. | close 0.10 s | C |
| 3 | Nia | `air_rocket` | Rocket Grab | 3 | 2 | **2** | 1-0-0-1-0 | The body folds face-down, nearly flat, with the legs splayed and bent, not straight out in front. | play 0.33 s | C |
| 4 | Nia | `dance_spin` | Toe Spin | 2 | 2 | **2** | 0-0-1-0-0 | Both skates flat on their wheels; the toe stop does not touch. One held pose with one arm up. (Judges also said "no spin": false, see the notes.) | close 0.50 s | C* |
| 5 | Marcus | `air_liukang` | Side Grab | 3 | 3 | **3** | 1-0-1-0-1 | The hand on the tucked side holds the knee pad, not the skate. | close 0.30 s | C |
| 6 | Marcus | `dance_sitspin` | Sit Spin | 4 | 3 | **3** | 1-0-0-1-0 | One held low crouch. The clip starts in the deep crouch: a pop from the standing coast. ("No spin": false.) | fixed 0.43 s | C* |
| 7 | Nia | `air_liukang` | Side Grab | 3 | 4 | **3** | 1-0-1-0-1 | The hand on the tucked side hangs by the skate and does not hold it. | close 0.30 s | C |
| 8 | Nia | `air_mute` | Mute Grab | 3 | 3 | **3** | 1-0-1-0-1 | The hand that should grab across the body hangs by the hip, well clear of the skates. | close 0.10 s | C |
| 9 | Nia | `dance_crisscross` | Cross Step | 3 | 4 | **3** | 0-0-1-0-1 | Hands on the hips, not out for balance; the crossed legs hardly move; it looks like The Prep. The knee pads touch (a pass-through is not confirmed). | close 0.60 s | C |
| 10 | Marcus | `air_japan` | Japan Grab | 5 | 4 | **4** | 1-0-1-1-1 | The hand behind the back only reaches toward the rear skate, with a small gap in some frames. | close 0.30 s | P |
| 11 | Marcus | `air_mute` | Mute Grab | 4 | 4 | **4** | 1-0-1-1-1 | The grab hand reaches the skate on its own side, not across the body. | close 0.50 s | P |
| 12 | Marcus | `air_tuckknee` | Tuck Knee | 4 | 4 | **4** | 1-0-1-1-1 | The knees stay at hip height, spread apart, not pulled to the chest; the hands rest on the knee pads. | close 0.30 s | C |
| 13 | Marcus | `dance_jamgroove` | Jam Groove | 7 | 4 | **4** | 0-1-1-1-1 | Looks the same as Smooth Quad (Q4). | fixed 2.73 s | P |
| 14 | Marcus | `dance_jamstep` | Jam Step | 4 | 4 | **4** | 1-1-0-1-1 | The body hunches forward with the head down; the weight is ahead of the skates. | close 1.49 s | C |
| 15 | Marcus | `grind_frontside` | (edge) Grind | 4 | 5 | **4** | 0-1-1-1-1 | The skates are not clearly across the rail; looks almost the same as G1. | close 0.20 s | C |
| 16 | Marcus | `grind_unity` | Unity Grind | 4 | 5 | **4** | 0-1-1-1-1 | No clear leg cross or outside-edge grind; looks almost the same as V2. | close 0.60 s | C |
| 17 | Nia | `air_japan` | Japan Grab | 4 | 4 | **4** | 1-0-1-1-1 | The skate behind is grabbed by the hand on the same side, not the other side, and the back barely arches. | close 0.50 s | P |
| 18 | Nia | `air_tuckknee` | Tuck Knee | 4 | 4 | **4** | 1-0-1-1-1 | The knees stay at hip height in a squat, not pulled to the chest, and the hands reach to the boot tops, not the shins. | close 0.50 s | C |
| 19 | Nia | `dance_sitspin` | Sit Spin | 4 | 4 | **4** | 1-0-1-1-1 | One held low crouch; a large change from the standing coast at 0.00 s. ("No spin": false.) | fixed 0.43 s | C* |
| 20 | Nia | `dance_swagsurf` | Swag Surf | 4 | 4 | **4** | 0-1-1-2-0 | The arms go overhead, out straight, and forward; never bent at shoulder height. | fixed 0.00 s | C |
| 21 | Nia | `grind_frontside` | (edge) Grind | 4 | 4 | **4** | 1-0-1-1-1 | The skates line up along the rail, not across it; knees half bent. | play 0.70 s | C |
| 22 | Nia | `grind_makio` | Makio Grind | 4 | 4 | **4** | 1-0-1-1-1 | Upright stance; the planted skate is not clearly across the rail. | play 0.70 s | C |
| 23 | Nia | `grind_royale` | Royale Grind | 4 | 4 | **4** | 1-0-1-1-1 | No clear T shape: the back skate floats above the front skate level. | close 0.60 s | P |
| 24 | Nia | `grind_soul` | Soul Grind | 4 | 4 | **4** | 0-1-1-1-1 | Looks the same as the Unity Grind (B5); no skate on its edge along the rail. | close 0.60 s | C |
| 25 | Nia | `manual` | Manual | 4 | 4 | **4** | 1-0-1-1-1 | Leans back stiffly with straight legs; the weight sits behind the skates. | close 0.38 s | C |
| 26 | Nia | `manual_toe` | Toe Roll | 4 | 4 | **4** | 0-0-1-1-1 | The heels do not clearly lift; reads as a crouched coast, not a toe roll. | close 0.38 s | C |
| 27 | Marcus | `dance_crisscross` | Cross Step | 5 | 5 | **5** | 1-1-1-1-1 | The hands stay on the hips; the crossed skates may clip at 0.20 s. | close 0.60 s | C |
| 28 | Marcus | `dance_drumline` | Drumline Count | 5 | 5 | **5** | 1-1-1-1-1 | A loose groove; no clear march-band count accent. | fixed 2.63 s | P |
| 29 | Marcus | `dance_prep` | The Prep | 5 | 6 | **5** | 1-1-1-1-1 | No clap; the hands stay on the hips. | close 0.60 s | C |
| 30 | Marcus | `dance_smoothquad` | Smooth Quad | 7 | 5 | **5** | 1-1-1-1-1 | The left skate rolls on its rear wheels with the front wheels up while the arms sweep. | close 1.86 s | P |
| 31 | Marcus | `grind_makio` | Makio Grind | 5 | 5 | **5** | 1-1-1-1-1 | The free leg lifts to the side and forward, not up behind the hip. | close 0.60 s | C |
| 32 | Marcus | `grind_royale` | Royale Grind | 5 | 5 | **5** | 1-1-1-1-1 | No T shape: the back skate is not across the rail; the back knee nearly touches the ground. | close 0.20 s | C |
| 33 | Marcus | `grind_soul` | Soul Grind | 5 | 5 | **5** | 1-1-1-1-1 | The back skate tilts only a little; the front skate is not clearly across. | close 1.00 s | C |
| 34 | Nia | `dance_smoothquad` | Smooth Quad | 5 | 6 | **5** | 1-1-1-1-1 | The skates tip onto toe and heel edges in a long wide stance; some wheels leave the ground. | close 1.86 s | P |
| 35 | Nia | `grind_unity` | Unity Grind | 5 | 5 | **5** | 1-1-1-1-1 | The legs cross, but upright and the skates are flat, not on the outside of the boot. | close 1.00 s | C |
| 36 | Marcus | `dance_bankhead` | Bankhead Bounce | 6 | 6 | **6** | 1-1-1-2-1 | The forearms never cross in front of the face; no shoulder bounce. | close 0.60 s | C |
| 37 | Marcus | `dance_swagsurf` | Swag Surf | 6 | 6 | **6** | 1-1-1-2-1 | The arms point forward or out, or drop low, not bent at shoulder height. | close 0.60 s | C |
| 38 | Marcus | `dance_walkitout` | Walk It Out | 6 | 6 | **6** | 1-1-1-2-1 | The twist goes to one side only, then holds. | close 1.00 s | P |
| 39 | Marcus | `manual` | Manual | 6 | 6 | **6** | 1-1-1-1-2 | The front toe lifts only a little; reads as a staggered stance. | close 0.38 s | C |
| 40 | Marcus | `manual_toe` | Toe Roll | 6 | 6 | **6** | 1-1-1-1-2 | The front skate is flat on all four wheels; only the back heel lifts. | close 0.10 s | C |
| 41 | Nia | `dance_bankhead` | Bankhead Bounce | 6 | 6 | **6** | 1-1-1-2-1 | The forearms never cross in front of the face; the shoulders do not bounce. | close 0.20 s | C |
| 42 | Nia | `dance_prep` | The Prep | 6 | 6 | **6** | 1-1-1-1-1 | No clap; the hands stay on the hips; the leg crosses in front, not behind. | close 0.20 s | C |
| 43 | Nia | `dance_snaplean` | Snap Lean | 6 | 7 | **6** | 1-1-1-2-1 | No finger snap at the peak; a plain lean side to side. | close 1.00 s | P |
| 44 | Nia | `dance_walkitout` | Walk It Out | 6 | 8 | **6** | 1-1-1-2-1 | The twist is much larger than 30 degrees; the stance is not wide and low. | close 0.20 s | C |
| 45 | Marcus | `dance_snaplean` | Snap Lean | 7 | 7 | **7** | 1-1-1-2-2 | No finger snap at the peak; the hand stays open by the hip. | close 1.00 s | P |

Bands: score 1 to 2: 4 clips. Score 3 to 4: 22 clips. Score 5 to 7: 19 clips.

## Notes on the method (read before you act on a score)

- **The spins.** For Toe Spin and Sit Spin, the game turns the whole skater one time in code (`src/render/skater-view.js:381`, `style.anim === "spin"`). The clip itself does not turn. The film shows the clip only, so "no spin" is a fault of the film, not of the game. The other faults of these clips (toe stop, held pose, pop) are in the clip.
- **The air clips are held poses.** The game plays `jump`, then holds the grab while the player holds TRICK. So a low "timing" score (criterion 2) for an air clip is partly the design: the pop is in `jump`, not in the grab clip. The contact faults (criterion 4) are not design.
- **Not in the film:** the foot IK, the secondary motion layer (#291), the blend weights, and the beat tempo of the game. The film plays each clip at its own speed (a beat is 0.8 s). The game camera moves during play; here it stops where it was when the sim paused.
- **Level:** the greybox level, not BeltLine Eastside. The skater shading is the same.
- **Judges are one model family.** Their agreement (anchor range 1) does not show that they are right. Some faults that they share can be a shared blind spot.

## The bar (owner decision, 2026-11-29)

The owner set the bar at **5 of 10** (the lower judge score). 26 clips are below it:

- Marcus `dance_spin` (1)
- Marcus `air_rocket` (2)
- Nia `air_rocket` (2)
- Nia `dance_spin` (2)
- Marcus `air_liukang` (3)
- Marcus `dance_sitspin` (3)
- Nia `air_liukang` (3)
- Nia `air_mute` (3)
- Nia `dance_crisscross` (3)
- Marcus `air_japan` (4)
- Marcus `air_mute` (4)
- Marcus `air_tuckknee` (4)
- Marcus `dance_jamgroove` (4)
- Marcus `dance_jamstep` (4)
- Marcus `grind_frontside` (4)
- Marcus `grind_unity` (4)
- Nia `air_japan` (4)
- Nia `air_tuckknee` (4)
- Nia `dance_sitspin` (4)
- Nia `dance_swagsurf` (4)
- Nia `grind_frontside` (4)
- Nia `grind_makio` (4)
- Nia `grind_royale` (4)
- Nia `grind_soul` (4)
- Nia `manual` (4)
- Nia `manual_toe` (4)

Each clip below the bar gets its own follow-up issue. The drafts below group them by fault; the issues are not created in this PR.

## Draft follow-ups (not created)

These are drafts only. Each follow-up changes clips, so it needs the clip pipeline (`scripts/blender/`) and a new film with this script.

1. **Toe Spin, both skaters (score 1 and 2).** Put the skater on the toe stop of one skate (the move name says toe), and add a wind-up and a release, so the 1 beat has phases. Check the game turn and the clip together.
2. **Rocket Grab, both skaters (score 2).** The body folds flat with the face in the knees. The spec: both hands on the toe boxes, legs almost straight, out in front; the chest stays up.
3. **Grab contact: Mute and Side Grab (both skaters), Tuck Knee, Japan (score 3 to 4).** The grab hand does not hold the skate (Mute, Side), or holds the knee pad (Marcus Side). Tuck Knee: the knees stay at hip height. One follow-up for all grabs, with a palm-to-target check in the full-size film, as in #329.
4. **Sit Spin, both skaters (score 3 and 4).** The clip starts in a deep crouch: a pop from coast. Add an entry and an exit.
5. **Cross Step and The Prep (Nia: Cross Step 3, The Prep 6; Marcus: 5 and 5).** The hands stay on the hips. Cross Step needs the arms out for balance; The Prep needs a clap. Today the two look alike.
6. **Grind stances read alike (score 4 to 5).** Marcus Unity and the edge Grind look almost the same; Nia Soul and Unity look alike. Makio: the free leg goes to the side, not up behind the hip. Royale: the T shape is weak.
7. **Manuals (score 4 to 6).** Toe Roll: the heel lift is too small to see (the #329 probe measured the rear wheels 2 cm up). Nia Manual: the front skate does not go out with the toe up.
8. **Swag Surf (Nia 4, Marcus 6).** The arms go overhead (Nia) or forward (Marcus); the spec has bent arms at shoulder height.
9. **Dance accents (score 5 to 7).** Bankhead Bounce: the forearms do not cross in front of the face. Snap Lean: no snap shows. Jam Groove looks like Smooth Quad. Jam Step: the body hunches far forward. These are for the real skater review (#22, #116) more than for a clip pass.

## What ran and what was not verified

Ran:
- The film: `node scripts/skater-clip-frames.mjs --out <dir> --skaters nia,marcus --clips @scorecard --views three-quarter,game --strip 10 --close 4` (0 console errors), and the anchor with `--skaters nia --glb nia=<old GLB> --clips air_mute`.
- 14 blind judges (subagents), 2 for each of 7 sets.
- A check of every fault on the full-size close-ups or strips.
- Vitest: the full suite (203 files, 2698 tests pass).
- Playwright: `e2e/clip-film.spec.js` (new, 1 test, passes).

Not verified:
- No person and no real skater looked at the clips or the scores.
- The film has no foot IK, no secondary motion, and no game spin turn (see the notes).
- No judge heard the music, so "hits its beats" is from the frame times only.
- The full Playwright suite did not run (AGENTS.md: it runs on `main` before the Autopilot playtest).
- No follow-up issue was created. The owner set the bar at 5 after the baseline; the issues are still to make.

## Files

- `rubric.md`: the 10-point rubric.
- `judge-prompt.md`: the judge prompt, as sent.
- `scores.json`: the id key, the anchor, each set list, and the raw scores of all 14 judges.
- `strips/<skater>-<clip>.jpg`, `close/<skater>-<clip>.jpg`: the images (the anchor: `*/anchor-nia-air_mute-4082430.jpg`).
