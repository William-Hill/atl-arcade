# Decisions

## 2026-10-30 — Engine and starting point

Phaser 4.2.1 with Vite 8.3.5. Godot 4 web export rejected (heavier build, single-threaded on iOS Safari). PixiJS rejected (renderer only). True 3D rejected on art cost. The pseudo-3D road pattern comes from the RenderATL Rush `sim/road3d.js` approach (own code, rewritten here). No code copied from `yonifra/outrun2026` (no license).

## 2026-10-30 — Repo shape

One repo, one Phaser shell, many game modes: Skate ATL first, Atlanta Tycoon second. Production code lives under `src/` when it exists. `prototypes/` is throwaway.

## 2026-10-30 — Pivot to free skate in 3D, Three.js

The beat-lock prototype answered the wrong question. The vision is free skating in 3D (Tony Hawk's Pro Skater meets Jet Set Radio) with dance and style on the move. Phaser cannot do this. Three.js chosen over Godot 4 because: the game must live in the browser on the site; the neighborhood pipeline (geodata to geometry) is JavaScript end to end; the Rush `codex/196-3d-spike` already proves AutoSprite/Meshy GLB to Three.js with animation; and agents, not humans, build the levels, so the Godot editor advantage does not apply. The Phaser scaffold at the repo root stays until the Three.js shell replaces it.

## 2026-10-30 — Three.js shell versions (M0-01)

The Phaser scaffold is replaced by a Three.js + Vite shell at the repo root. Versions, all published at least 7 days before today:

| Package | Version | Published |
|---|---|---|
| three | 0.186.1 | 2026-09-24 |
| vite | 8.3.5 | 2026-10-21 |
| vitest | 5.0.5 | 2026-10-15 |
| @playwright/test | 1.63.0 | 2026-09-04 |

`three` 0.187.0 was published 2026-10-30 and is too new under the 7-day rule. `@playwright/test` is pinned to 1.63.0 because that is the version whose browser build is preinstalled in the agent container, so headless runs need no browser download.

Phaser is removed from `package.json`. The beat-lock prototype files stay on disk untouched as history, but they are no longer a Vite build input, because they import Phaser and nothing may depend on Phaser now. The prototype is not runnable from this repo any more; its findings live in `prototypes/beat-lock-concept/PIVOT-NOTE.md`.

Layout: pure simulation under `src/sim/` with no Three.js imports, rendering under `src/render/`. Vitest covers `src/**/*.test.js`. Playwright tests live in `e2e/` and write evidence to `e2e/__screenshots__/`.

## 2026-10-30 — Greybox level as data, Rapier for static collision (M0-02)

The greybox block is a plain data module, `src/level/greybox.js`: every object has a `kind`, a center `position`, a `size` for boxes, and a grind `spline` on rails and ledges. Splines are a polyline (`points`) or a quadratic Bezier (`start`, `control`, `end`); `src/level/splines.js` samples both into polylines and does the nearest-point and arc-length math the grind system needs. The quarter pipe is a circular profile in `src/level/ramp.js`, which builds one triangle list that both the renderer and physics use.

Collision: `@dimforge/rapier3d-compat` 0.21.0 (published 2026-09-25). Boxes are cuboids, rails are one capsule per polyline segment, the ramp is a trimesh. Colliders carry collision groups (`ground`, `wall`, `rail`, `ledge`) so the character controller and camera rays can filter. A debug overlay draws `world.debugRender()`; toggle with `?debug=1` or the H key.

Ground height for the skate controller comes from a pure sampler, `src/level/ground.js`, not from Rapier. It returns the highest surface under (x, z) and its normal, so the controller stays testable in Vitest with no WASM. Rapier handles walls, the camera raycast, and the overlay. If the sampler and Rapier disagree, the sampler wins for the skater's feet.

The Rapier WASM is inlined into the main bundle by Vite (about 4.9 MB raw, 1.8 MB gzip). Acceptable for the greybox; split it before M1.

## 2026-10-30 — Skate controller model (M0-03)

The controller in `src/sim/skate/controller.js` is pure and runs at a fixed 60 Hz step. While rolling it keeps a scalar `speed` and a heading `yaw`; the 3D velocity is derived from the surface tangent under the heading. While airborne it keeps a free 3D velocity under arcade gravity. Ground comes from the pure sampler (`env.sampleGround`), so Vitest runs the whole model with no WASM. Every number lives in `src/sim/skate/constants.js` with min / typical / max comments.

Surface rules: a rise above `maxStep` (0.25 m) is a wall and stops the skater; a drop beyond `dropThreshold` (0.3 m) is an edge and the skater falls; gravity acts along the surface tangent so ramps slow the climb and speed the descent; a near-vertical lip (`launchNormalY`) launches the skater straight up, so a quarter pipe behaves like a THPS vert ramp. Landing projects the air velocity onto the surface. Rails are not solid to the rolling skater yet; the grind system (M0-05) owns rails.

Scripted input (`src/input/scripted.js`) plays `{ frames, input }` entries one per fixed tick. The same script runs through the pure module in node and through the game loop in the browser, and the Playwright test asserts the end positions agree within 1 cm.

## 2026-10-30 — Follow camera (M0-04)

The camera math is pure (`src/sim/camera.js`) and its knobs live in `CAMERA` in `src/sim/skate/constants.js`. The camera orbit yaw chases the skater yaw with exponential smoothing by the shortest turn, so a U-turn or the rollback flip on the quarter pipe swings the camera around in about half a second instead of snapping. The position and the look-at point chase their goals with their own rates. Distance grows with speed up to a cap, and the look-at point leads the skater by up to 3 m at full speed.

Wall clipping: each frame the renderer casts one Rapier ray from the look-at point toward the smoothed camera position, filtered to the `wall`, `ground`, and `ledge` groups (rails are ignored). On a hit the camera moves to the hit point minus a margin, never closer than `minDistance`. Rapier ray casts return nothing until the query pipeline is built, so the physics world runs `updateSceneQueries()` (or one `step()`) right after creation.

The default view is the follow camera. `?view=orbit` keeps the orbit camera for inspection, and `?view=fixed` is the screenshot reference pose.

## 2026-10-30 — Grind system (M0-05)

`src/sim/skate/grind.js` is pure. Rails and ledges are sampled into polylines once (`prepareGrindables`). A snap needs the grind button, a horizontal distance to the spline under `snapRadius` (1.2 m), the spline between 0.35 m below and 0.9 m above the feet, and a heading within 60 degrees of the tangent (`minAlongDot` 0.5). The snap picks the nearest candidate and rides in the direction of the heading. Both rolling and airborne approaches snap; a THPS-style jump-on is not required for the greybox.

Balance is a deterministic meter: a constant lean push (`balanceDrift`) plus growth proportional to the lean (`balanceGravity`), minus the steer input times `balanceCorrect`. The lean side comes from the steer at the snap, else it alternates per snap. Past `balanceLimit` the skater falls off the side it leans toward at half speed. A fall ends the combo, never the run. After any exit a short `resnapCooldown` stops an instant re-snap.

Exits: a jump adds the jump speed to the tangent velocity; the spline end launches with the tangent velocity plus a small upward pop. `src/sim/skate/skater.js` orchestrates rolling, air, and grind, and counts snaps, exits, falls, and grind time in `stats` for the playtest metrics. The Playwright free-skate loop writes `reports/m0-05-falls.json`.

## 2026-10-30 — Combo, scoring, and style moves (M0-06)

`src/sim/skate/combo.js` is a pure, immutable combo state machine. Each move adds a link and the multiplier equals the link count. The combo stays open while a move is in progress (grind, air, style move) and for `linkWindow` (0.8 s) after; then pending points times the multiplier bank into the score. A bail (a rail fall) throws the pending points away and drops the style meter by half. Dance moves fill the style meter by 0.25 each; a full meter sets `signatureReady` (the signature move itself is out of M0 scope). An on-beat flag on a move multiplies its points by `beatBonus` (M0-07 supplies the judgment).

Moves in M0: Rail Grind or Ledge Grind (base 100 plus 60 per second, "Long" past 1.5 s), Hop (a jump or grind exit that lands after 0.2 s in the air, 50), Vert Air (a quarter-pipe launch that lands, 200), and two style moves on the roll-out, Shuffle (0.5 s, 120) and Spin (0.7 s, 160). A manual move type is supported by the module but has no input in M0. The controller tags each airborne state with `airFrom` so the run layer knows what to score.

`src/sim/skate/run.js` composes the skater and the combo and is what the game loop steps. The HUD (`src/ui/hud.js`) is plain DOM: banked score, combo string, pending points and multiplier, the last move tag, the style meter, and the balance meter while grinding. Style animations are placeholders on the capsule: Shuffle rocks around z, Spin turns once around y.

## 2026-10-30 — Beat clock and on-beat bonus (M0-07)

The beat clock is a rewrite, not an import, of the beat-lock prototype idea. The math is pure in `src/audio/beat-math.js`: `judge(t)` finds the nearest beat and the signed offset in ms, tags it PERFECT (20 ms) or GOOD (60 ms), and `inputTime` maps a DOM event `timeStamp` onto the audio clock through an anchor pair the scheduler refreshes every 25 ms. `src/audio/beat-clock.js` owns the Web Audio context, schedules a synthesized 4/4 click at 100 BPM 150 ms ahead, and corrects for output latency. The clock starts on the first key or pointer press because browsers block audio before a gesture. `?mute=1` keeps the clock silent for tests.

The beat never gates input. When a move lands (grind exit, hop landing, style move end) the run layer asks the clock for the judgment at that tick; an on-beat move earns `beatBonus` (1.5x) and the HUD shows the PERFECT or GOOD tag. A pulse dot in the HUD fades through each beat.

Alignment check: the Playwright test dispatches 32 real keydown events timed to the next 32 beats through the same anchor mapping and judges their timestamps. With rendering paused the result is mean -0.08 ms, sd 1.65 ms, 32 of 32 within 60 ms. With the software renderer running in headless Chromium every timer lands about a frame late (mean 12 ms, sd 9 ms), which is a test artifact: real input carries the OS event time. Both numbers are in `reports/m0-07-beat-alignment.json`.

## 2026-10-30 — Input module (M0-08)

`src/input/` has three layers. `bindings.js` holds one rebindable map: keyboard codes per action and standard gamepad button indexes per action, with `rebind()` returning a new map. `mapping.js` is pure: `mapKeyboard(downSet, bindings)` and `mapGamepad(snapshot, bindings)` produce the controller input shape, and `mergeInputs` ORs the buttons and keeps the stronger steer. `input.js` samples the keyboard and the first connected gamepad once per fixed tick, merges them, and reports which device was active last. The stick left (negative axis) steers left (positive), with a 0.15 deadzone rescaled to the full range. `scripted.js` is the adapter Playwright and Vitest use to drive the controller without devices.

Headless Chromium has no gamepad, so the Playwright test injects a fake standard pad through `navigator.getGamepads` and checks the skater pushes, turns, and jumps from it.

## 2026-10-30 — Playtest harness and metrics (M0-09)

`npm run playtest` runs `scripts/playtest.mjs`: it starts Vite in process, launches headless Chromium with the same flags as the e2e suite, and plays the three scripted sessions in `src/playtest/sessions.js` (a free-skate lap, three rail approaches, a combo line with a vert air). The sessions are pure data and a Vitest test replays them through the run layer in node first, so the browser never runs a script that cannot produce the expected moves. The harness writes `reports/playtest-<date>.json`, two screenshots per session, and one video per session. Videos are not committed (`reports/*.webm` is ignored); the JSON and screenshots are.

The gate is the median FPS over all sessions, at least 55, plus zero console errors. Headless Chromium renders through SwiftShader and is capped at 60 FPS by its frame scheduler; this Mac holds 59.9. Frame times come from the page's own `requestAnimationFrame` loop. Metric definitions live in `docs/playtest-metrics.md`.

A second automated session opened PR #27 for M0-02 in parallel with PR #26. The M0-03 to M0-09 stack builds on #26. Only one of #26 and #27 can merge; the stack needs #26.

## 2026-10-31 — Follow camera on the quarter pipe (M0-04 fix)

William's first play found camera faults on the quarter pipe. A node probe of the run showed four causes:

1. The look-at point led 2 m along the heading, which put it inside the ramp and deck while the skater climbed. The wall ray started there, hit at distance 0, and pulled the camera 12 m forward onto the ramp face in one frame.
2. When the ray cleared, the camera jumped 8 m back in one frame. The clip had no smoothing.
3. At the top the landing flips the skater yaw by 180 degrees, and the camera orbited through the side of the deck to follow it.
4. Back on flat ground the camera swung 180 degrees in about half a second, up to 0.93 m per frame.

Fixes: the look-ahead now leads only by the horizontal velocity along the camera heading, so it never points into a wall or back at the camera. The wall ray starts from a pivot one `lookHeight` off the surface along the ground normal. A new blocker snaps the camera in at once, and a cleared blocker lets it ease back out at `clipRelease`. While the ground normal y is under `vertNormalY` (0.9), on the transition or in the air above it, the camera holds its yaw and stays on the street side. The swing is capped at `maxYawRate` (3 rad/s). On the scripted quarter-pipe run the worst camera move is now 0.35 m per frame and the camera never comes closer than 7 m. The Playwright test fails on the old code with 218 off-screen samples.

## 2026-10-31 — Grind key and review fixes (M0-05)

Grind moves from Control to F. On Windows and Linux, Control plus W closes the tab, and Control plus S or D opens browser dialogs, so a held grind key could end the session. The keyboard now prevents the browser default for every bound key. The grind lean now tilts toward the side the skater falls off, and a grind tick clears the jump, landing, and wall flags that the snap tick set.

## 2026-10-31 — M0-10 verdict: PROCEED

William played the greybox and marked it PROCEED. Free skating on the greybox block already felt good. The worst parts were the quarter-pipe camera (fixed in PR #29 after the session) and the capsule standing in for the skater. The M0 hypothesis was not tested: the session did not cover combos or rails, so the 3-minute combo and the accidental-fall numbers stay open for the first M1 playtest. Issue #10 asks for a 15-minute session with sound; William waived that requirement for this verdict, and the sound session moves to the first M1 playtest with the hypothesis numbers. M1 (the GLB skater and one real Atlanta block) may start. Report: `prototypes/greybox-skate/REPORT.md`.

## 2026-11-02 — Autopilot bridge behind ?autopilot=1 (fork, experimental)

The user chose "fork first" for Autopilot (PR #53). A fork of `ramenvr/autopilot`, branch `threejs-engine`, adds engine `threejs`: a browser bridge module and a Python adapter. Skate ATL connects through `src/autopilot/`. `main.js` imports `src/autopilot/connect.js` dynamically, only in a dev build (`import.meta.env.DEV`) and only when the page has `?autopilot=1`. A production build has no bridge code, so a link cannot connect a player's page to a local port. The hooks map the bridge to `window.__atl`: the skater state, `resetSkater`, the bindings, the fixed tick clock, and a render call for frames.

`src/autopilot/autopilot-bridge.js` is a vendored copy of the fork file. It is our own code, not an npm dependency, so it adds nothing to `package.json`. Autopilot itself is less than 7 days old: do not install it as a dependency before 2026-11-05, and pin a version at least 7 days old then. The hello frame always says `share: false`, and every run sets `AUTOPILOT_SHARE=0`. Report: `docs/research/2026-11-02-autopilot-threejs-fork.md`.

## 2026-11-02 — Autopilot evaluation: do not adopt now

Aura Autopilot (https://github.com/ramenvr/autopilot, Apache-2.0, commit `31cb1e5`) is an automated playtest agent. It plays only Unreal 5, Unity 6, and Godot 4 projects, so it cannot connect to Skate ATL in the browser. It does not measure FPS. Every release is less than 7 days old, and a run needs an Aura account or a TypeSafe key. The offline evaluation installed it in a scratchpad virtual environment only; its offline tests passed (492 passed, 5 skipped). The plugin files are vendored, not enabled, in `.claude/vendor/autopilot/`. Two ideas need no Autopilot: verification claims with `CONFIRMED`/`DENIED`/`INCONCLUSIVE` in `npm run playtest`, and a blind describer subagent for screenshots. Report: `docs/research/2026-11-02-autopilot-evaluation.md`.

## 2026-10-31 — The first skater: Nia "Sway" Ellis

The first skater is Nia "Sway" Ellis, an original adult character from the West End. The dossier is `docs/characters/nia-sway-ellis.md`. Autosprite made the concept art (6 credits), because the Higgsfield account had only 7 credits. The user makes the 3D model in the Tripo web UI, because that account has more credits. Cascadeur animates the model through its MCP. If Cascadeur does not work, the Blender MCP animates it. Raw model files stay out of git in `assets/skaters/*/raw/`.

## 2026-10-31 — The Nia skater GLB (M1-01)

`assets/skaters/nia/skater.glb` is the shipped model: 2,123,152 bytes, 17,896 triangles, one skinned mesh, 65 `mixamorig:` joints, 1.700 m tall, the wheels at y = 0, no animations. The Blender MCP did the cleanup. The steps are in `assets/skaters/nia/provenance.json`.

- Facing: the GLB faces +z, the glTF convention. The controller faces +x at yaw 0. `src/render/skater-model.js` wraps the model and turns it by +90 degrees about y. Mixamo and Cascadeur clips keep the glTF convention.
- Textures: base color 2048, normal 1024, metallic-roughness 1024, all JPEG. The normal map stays, because it is only 314 KB and it carries the knit and the braids.
- Draco decoder: Vite serves `draco_wasm_wrapper.js` and `draco_decoder.wasm` from `node_modules/three` through `?url` imports. No CDN, and no copy in the repo. Three.js 0.186.1 accepts the explicit URLs in `setDecoderPath({ js, wasm })`.
- Test page: `skater.html?skater=nia&view=front`. The gameplay keeps the capsule until M1-02 (#12) binds the animations.
- Blender: the MCP add-on was installed only for Blender 5.1. The add-on file is now also in the Blender 5.2 add-ons folder and is on in the 5.2 preferences.

### Cascadeur check for M1-02

The Cascadeur MCP (`csc.glb.process_import`) cannot read the Draco GLB. It logs `GLB/GLTF: vector` and imports nothing. The same export without Draco (`assets/skaters/nia/raw/nia-nodraco.glb`, not in git) imports with success: 67 objects, the 65 `mixamorig:` joints, the `NiaRig` transform, and the `Nia` mesh. The check did not test the Cascadeur Quick Rigging Tool or an animation export.

Decision for M1-02: animate in Cascadeur from the GLB without Draco. Export the clips from Cascadeur without Draco, then compress the final GLB with Draco in Blender. To make the input again, import `skater.glb` into Blender and export it without Draco. If the Cascadeur rig setup fails, animate with the Blender MCP.

## 2026-10-31 — Nia animation set and state binding (M1-02)

The user chose to key every clip in Blender (0 credits) over Meshy dances or Meshy text-to-motion. The Meshy library has dances, but no clip for a push, a coast, a carve, a grind, or a manual. `scripts/blender/nia_clips.py` keys 15 clips on the Mixamo rig through the Blender MCP: idle, push, coast, carve_left, carve_right, jump, air_trick_1, air_trick_2, grind, manual, bail, and dance_1 to dance_4. Leg IK holds the wheels on the ground, and each clip is baked to plain bone keys. The clips are greybox quality. Real skaters must review them before release (AGENTS.md).

All clips are in `assets/skaters/nia/skater.glb` (2,290,112 bytes). The export removes the curves that stay at the rest pose. Without this step every clip wrote all 195 channels, and the glTF JSON was 659 KB. Now it is 75 KB. Three.js blends a bone with no track back to the rest pose.

`src/render/skater-anim.js` is the state to clip table. It is pure and has Vitest tests for the transitions:

| Controller state | Clip |
|---|---|
| style move "shuffle" | dance_1, then dance_3 on the next shuffle |
| style move "spin" | dance_2, then dance_4 (the renderer also turns the body) |
| grind | grind |
| air from a grind fall | bail (it holds for 0.9 s, also after the landing) |
| air off a ramp for 0.25 s or more | air_trick_1, then air_trick_2 on the next trick |
| other air | jump |
| `state.manual` | manual (M0 has no manual input, so this clip is not reachable yet) |
| speed under 0.3 m/s | idle |
| up to 0.4 s after a push | push |
| yaw rate over 0.6 rad/s | carve_left or carve_right |
| other rolling | coast |

The crossfade is 0.15 s, and 0.06 s into a bail, a push, a jump, or a dance. The game now shows Nia by default; `?skater=capsule` keeps the capsule.

The T-pose check renders the skater alone, from a camera in front of it, into a 96 x 96 mask. Then it compares the mask with the bind-pose mask (IoU). The gate is IoU under 0.8. Over the three scripted sessions the worst sample was 0.587. A second bind-pose mask gives over 0.95, so a T-pose frame fails the gate. The first run found a fault in the check itself: Three.js updates a skeleton once per frame, so a silhouette drawn after the main render used the bones of the previous render. The silhouette now calls `skeleton.update()` first.

## 2026-10-31 — ATL free skate, X Games rails and air, backward riding, wall probe (M1-02)

The user played the first clip set. The forward skate looked like a skateboard kick push, not a roller skate glide with rhythm and Atlanta swag. The user asked for Atlanta rink style in free skate and X Games style on rails and in the air. The research and the sources are in `docs/characters/skate-style-references.md`.

The clip set is now 20 clips, all keyed by `scripts/blender/nia_clips.py` (0 credits):

| Group | Clips | Style |
|---|---|---|
| Free skate | idle (claps on beats 2 and 4), push (ATL stride: side strokes, left and right), coast (glide, bounce on the beat, weight shift), ride_back (backward swizzle, looks over the shoulders), carve_left and carve_right (Cross Step) | Atlanta rink |
| Air | jump, land, air_mute, air_japan, air_liukang | X Games |
| Rails | grind_frontside, grind_soul, grind_unity, manual | X Games |
| Fail | bail | |
| Style moves | dance_prep and dance_crisscross (shuffle), dance_spin and dance_sitspin (spin) | Atlanta rink |

Changes in the state to clip table (`src/render/skater-anim.js`):

- The game cycles the air tricks (mute, japan, Liu Kang) and the grind stances (frontside, soul, unity). Each new air or rail takes the next one.
- A landing from a jump or an air trick plays `land` and holds it for 0.3 s.
- Groove clips play in phase with the game beat clock. The clips are keyed at 75 BPM, and the renderer scales them to `BEAT.bpm` (100 now).
- The switch button (R, gamepad LB) sets `state.backward`. On the ground the skater then rides backward: the model turns 180 degrees in 0.35 s and plays `ride_back`. The travel direction and the physics do not change. Air, rails, and dances face forward. A fall or a respawn resets the switch.

The skater went half into walls, because the wall test used only the center point. The controller now probes one body radius (`SKATE.bodyRadius`, 0.3 m) ahead and 35 degrees to each side. A probe point on a flat surface higher than `maxStep` is a wall, and the skater stops. On a ramp (a steep ground normal) the probe is off, so the quarter pipe still launches. A test shows the stop point at the building: 0.05 m from the wall before, 0.34 m now.

Not verified: no person played the new clips; real skaters did not review the moves; the stop 0.3 m short of a wall can also stop a skater who rides along a wall at less than 0.17 m.

## 2026-10-31: Player camera control in the follow camera (M1-02)

- Decision: a mouse drag on the canvas (left or right button) and the gamepad right stick turn the follow camera about the skater. The control turns the camera in yaw and in pitch (−0.3 to +0.75 rad from the rest angle).
- After 1.0 s with no look input, the camera goes back behind the skater (`CAMERA.lookHold`, `CAMERA.lookReturn`).
- The look input is separate from the skate input. The camera does not change the simulation, so the scripted tests stay deterministic.
- The wall ray still keeps the camera in front of walls when the player turns it.
- Why: the player asked for camera control in play. `?view=orbit` is a debug view and does not follow the skater.

## 2026-10-31: Diagonal push stroke and arm swing for the stride (M1-02)

- Decision: the push stroke goes diagonally out and back (the foot ends 0.38 m to the side and 0.36 m behind its rest point). The second pass pushed almost only to the side (0.07 m back).
- The arms swing in a sine wave against the legs: the front arm 62 degrees forward with a bent elbow, the back arm 42 degrees back. The shoulders turn 18 degrees with the arms, and the torso leans forward 16 to 21 degrees through the stroke.
- Why: the player saw that the feet went out to the side with no drive, and that the upper body was stiff. Real skaters push at about 45 degrees to the line of travel and swing the arms in opposition to the legs.

## 2026-10-31: Stroke thrust and a shorter coast (M1-02)

- Decision: a held push button gives a thrust over each 0.4 s stroke (a half sine wave, mean `SKATE.pushAccel` 8 m/s²). The old model added 2.4 m/s at once at each stroke start. A release stops the thrust at once.
- The roll friction is stronger: `coastDecel` 0.5 → 1.2 m/s², `coastDrag` 0.012 → 0.025 1/m. From 12 m/s, the coast to a stop takes about 6 s and 26 m. Before, it took 13.7 s and 61 m.
- On a ramp (ground normal y < 0.97), the friction is 20 % of the flat value (`rampFriction`), so the quarter pipe still gives vert air.
- Why: the player wants her to speed up while the button is held and lose momentum after a release.
- Tests: two ramp tests changed their input. The quarter pipe test now pushes on the run-in. The deck edge test starts at 6 m/s.

## 2026-10-31: ATL dances on the style buttons, and a new idle (M1-02)

- Decision: each style button has a list of dances. A press starts the next dance in the list. A held button repeats the dance.
  - Q: Bankhead Bounce, Walk It Out, the Prep, Swag Surf, Snap Lean, crisscross. Each dance lasts 2 beats (1.2 s at 100 BPM).
  - E: toe-stop spin, sit spin. Each spin lasts 1 beat.
- The sim picks the dance (`state.style.clip`), and the dance name goes into the combo string. The renderer plays a dance from its first frame at the game tempo.
- The idle is a relaxed lean with a hand on the hip, a toe tap on beat 4, and a head nod. The old idle raised the hands to clap, which read as a shoulder shrug.
- Not in the game: Whoop Rico (no source describes the moves), and moves with a content flag (see `docs/characters/atl-dance-references.md`). "Snap Lean" is the name for the lean-and-snap move, because the song "Lean wit It, Rock wit It" has no lyric check.
- Why: the player asked for classic Atlanta dances and a cooler idle. The old style moves lasted 0.5 s, which is too short to show a dance.

## 2026-10-31: The ATL ride glide for the coast (M1-02)

- Decision: the coast clip is one bar (4 beats). The stance is low and staggered, and the front skate switches every two beats. The body dips on each beat, the shoulders roll forward and down, and the arms hang loose.
- Why: the player saw that the glide after a push was upright and stiff. The ATL references describe a low, bouncy ride with swag and shoulder rolls (`docs/characters/atl-dance-references.md`, ATL Rydin).

## 2026-11-01: Coyote time for a roll off an edge (M1-02)

- Decision: a jump press up to 0.12 s (`SKATE.coyoteTime`) after the skater rolls off an edge still jumps. The jump sets the vertical speed to `jumpSpeed` (plus any upward speed).
- The window applies only when `airFrom` is "edge". A ramp launch, a grind exit, a fall, and a normal jump do not get it, so the player cannot jump twice.
- Why: the gamedev cheat sheet audit (`docs/gamedev-cheatsheet-audit.md`) found that a late jump press at a ledge was lost.

## 2026-11-01: Jump and grind input buffers (M1-02)

- Decision: a jump press stays live for 0.1 s (`SKATE.jumpBuffer`). A press just before a landing jumps on the first frame on the ground. One press gives one jump.
- A grind tap stays live for 0.15 s (`GRIND.buffer`). A tap just before a rail comes in range still snaps. A held grind button works as before.
- A snap onto a rail clears both buffers, so an old press does not fire after the grind.
- Why: the gamedev cheat sheet audit found that an early press was lost.

## 2026-11-01: Dance cleanup from references (M1-02)

- Swag Surf: the arms are now near shoulder height with the forearms hanging down, as over the shoulders of friends. The knees bend deep, and the body leans side to side. The first version raised the arms in a V, which a video check showed to be wrong.
- Walk It Out: a stronger twist (about 25 degrees) and a deeper double bounce, from the STEEZY steps.
- Snap Lean: the arms hang low and the snap is beside the hips, with a shoulder dip. No video was found, so the clip follows the text sources only.
- The Prep and crisscross: the clap is now low, in front of the chest, with the elbows near the ribs. The old clap raised the arms to shoulder height, which read as a shrug.
- Bankhead Bounce: no change. The player likes it.

## 2026-11-01: Walk It Out and Swag Surf rekeyed from video lessons (M1-02)

- Walk It Out: a wide, low stance. Both knees turn to one side, then to the other, on a double bounce. The fists stay at the chest. The source is the Howcast lesson by Randy Connor.
- Swag Surf: one side per beat. She stands up with the arms up, sweeps to the side, then drops and bends forward with the hands near the knees. The source is the HAS Dance University lesson.
- Why: the player said that the first versions were completely wrong. They came from text only.

## 2026-11-01: The coast is the ATL Ryde from a skate lesson (M1-02)

- Decision: the coast clip is the ATL Ryde step from the Dun Beezy lesson. The skates press out on the downbeat and drag in on the half beat, and one skate ends behind the other. The arms throw down on the downbeat and come up to the chest on the half beat.
- Why: the player asked for better references for the skate moves. The first ATL ride clip came from text only.
- Not done: the corner step (out with the right skate, two drags of the left skate). It needs a carve clip that plays on the corners.

## 2026-11-01: The ATL Ryde corner step for the carves (M1-02)

- Decision: the carve clips are the ATL Ryde corner step from the Dun Beezy lesson, 2 beats. In a left turn, the right skate steps out wide, the left skate drags twice behind on its toe, and the right skate comes back in. The body leans into the turn. `carve_right` is the mirror.
- This replaces the Cross Step clip, which came from a name only, with no source for the mechanics.

## 2026-11-01: The first real block from geodata (M1-03)

- Block: the Atlanta BeltLine Eastside Trail from Ponce City Market south to Krog Street Market. William picked it. The bbox is `33.7560,-84.3685,33.7735,-84.3580`, about 970 m by 1950 m. The first bbox was 600 m wide and cut out the bend of the trail around Historic Fourth Ward Park, so the bbox goes farther east.
- Source: OpenStreetMap through the Overpass API. Overture needs a GeoParquet reader that is not on this machine. See `docs/sources.md`.
- Pipeline: `scripts/build-block.mjs --bbox ... --out levels/beltline-eastside/` fetches once and caches the raw answer in `levels/beltline-eastside/raw/`. Later runs read the cache. `--offline` fails when there is no cache, and `--refresh` fetches again. A Vitest test rebuilds the committed `level.json` from the cache, byte for byte.
- Projection: a local equirectangular projection about the bbox center, in meters (+x east, +z south). Over the block the error is under 0.1 % of the great-circle distance (Vitest).
- Level format `geo-level/1`: `buildings` (footprint rings and a height), `strips` (street, sidewalk, path, and trail center lines with a width), and `areas` (parks). The file keeps center lines, not polygons. The runtime builds the meshes from them. `objects` is empty. Rails, ledges, and ramps on real features are M1-04.
- Flat world: there is no terrain height. Bridges and the trail bridges are on the ground. A digital elevation model is a later task.
- Surface heights: ground 0, park 0.02 m, street 0.03 m, path 0.05 m, trail 0.07 m, sidewalk 0.15 m. The small steps stop z-fighting. The sidewalk is a 0.15 m curb with side walls. Every step is under `SKATE.maxStep` (0.25 m), so she rolls over the curbs.
- Widths: from the `width` tag, else from the road class (trunk 14 m, secondary 12 m, tertiary 10 m, residential 8 m, service 4 m, driveway 3 m), else the lane count times 3.3 m. The trail is 4.3 m (14 ft). Sidewalks are 2 m. Crossings, steps, tunnels, and proposed roads are not in the level.
- Building heights: the `height` tag, else `building:levels` times 3.2 m plus 1 m, else a default by building type (house 7 m, apartments 15 m, office 18 m, garage 3 m, other 8 m). 1024 of the 1045 buildings use the default. Each building records its `heightSource`. Overture heights can replace the defaults later.
- Ground sampler: a pure polygon and strip sampler (`src/level/geo/geo-ground.js`) with a 16 m grid. It keeps the controller contract (`sampleGround(x, z)`), so the sim did not change. A sample takes about 0.5 microseconds in node.
- Draw calls: all flat surfaces share one toon material with vertex colors, and all buildings share a second one. The meshes merge per 250 m tile, so the block is 66 meshes (54,279 triangles) in place of 2063 features. The tiles let Three.js cull the meshes out of view.
- Colliders: one static Rapier trimesh per merged mesh, from the same triangles as the render. Buildings are in the wall group, so the follow camera ray stops at them. Surfaces are in the ground group.
- Light: the sun shadow box (90 m) follows the skater, because one shadow map cannot cover 2 km.
- Draw distance: 320 m, with fog from 150 m to 320 m. With an 800 m far plane the trail playtest ran at a median of 30 FPS in headless SwiftShader with video capture on. Each of these changes alone gave 59.9 FPS: no shadows, a 250 m far plane, or a pixel ratio of 0.5. The far plane costs the least in look. The 90th percentile frame is still 33 ms, so the margin is small. The 30 FPS run is `reports/playtest-beltline-eastside-2026-11-01-21-22-45.json`.
- Known issue: shadow acne (a dot pattern) shows on some building walls that face away from the sun. A `normalBias` of 0.04 did not remove it, so the change is not in.
- Shell: `?level=beltline-eastside` (alias `beltline`) loads the block. The greybox stays the default. The level JSON is a separate chunk, so the greybox page does not download it. `?cam=x,y,z,lookX,lookY,lookZ` sets the fixed camera and `?fog=0` removes the fog, for screenshots.
- Playtest: `npm run playtest` still runs the three greybox sessions, so the M0 numbers stay comparable. `npm run playtest:beltline` runs a 40 s ride on the trail, planned with the pure controller and a trail follower (`src/playtest/trail-script.js`).
- Political rules: the level has no traffic. Streets are skate surfaces only. **Replaced** on 2026-11-23 by "Calm traffic with no collision (#261)": the main streets have calm traffic.

## 2026-11-01: Level detail from a kit (M1-08, #40)

- Method: "plan the streets first, then fill them from a kit" (the walled-city workflow by rewind02 on X). The street plan is the OSM data from M1-03.
- Scope: William asked for level detail, NPCs, and more playable skaters from six posts on X. He picked level detail first, and new M1 issues for the rest: #40 level detail, #41 NPCs, #42 a second skater. #42 changes the concept scope (version 1 had one skater).
- Building kit: 12 styles in `src/level/geo/styles.js` (brick loft, brick warehouse, stucco apartment, modern apartment, glass office, storefront, shotgun house, craftsman house, industrial shed, parking deck, church, garage). A building gets a style from its name (Ponce City Market and Krog Street Market are brick warehouses), then its OSM type, then its size and height, with a seeded hash. 11 of the 12 styles are in use on this block; no building maps to "church".
- Windows cost no geometry: the walls carry a facade attribute (style, bay, floor, face kind), and a toon shader draws windows, storefronts on the ground floor, and frames. Instanced windows would add more than 1 million triangles.
- Each style adds a parapet in its trim color. Storefront styles get awnings over the street-facing ground floor.
- Murals: 40 walls that face the trail within 35 m get a mural from a 16-design atlas drawn in code (`src/render/murals.js`). The designs are original: peaches, dogwood, a sun over a skyline, chevrons, and lettering such as ATL and O4W. Murals, not graffiti.
- Street props: the Blender MCP builds a kit of 9 low-poly props from primitives (`scripts/blender/street_kit.py`, `assets/kit/street-kit.glb`, 48 KB). The placement rules are in `src/level/geo/props.js`: trees each 12 m on both sides of the trail and each 16 m on sidewalks; lamps each 24 m and 36 m; benches each 60 m with a bin; roof units and water towers by roof area and style. Props go only on open ground or parks, at least 2.5 m apart. The block has 3317 props.
- Draw calls: the props merge into one mesh per 125 m tile. Tiles farther than about 260 m from the camera are hidden.
- Street props are solid: the ground sampler treats each one as a circle with a height over `SKATE.maxStep`. Roof props are not solid.
- Shadows: the shadow map is off on the geodata level. With it on, the trail playtest ran at a median of 20 to 30 FPS in headless SwiftShader with video capture. With it off, the ride ran at 59.9 FPS. The trees carry a dark disc and the skater a blob, so the look keeps a stylized shadow. The greybox keeps its shadow map.
- Not done: the image paint-over step (a Blender render painted over with image generation as the target look), pitched roofs on houses, and an outline pass (M1-06).

## 2026-11-01: More detail on the props and the windows (M1-08, #40)

- Why: William said the props looked "way too blocky and pixelated".
- Props: the Blender kit now has two levels of detail per prop. LOD0 is smooth shaded: a round tree with a trunk, 3 branches, and 6 canopy blobs (932 triangles); a 4-tier pine; a bench with slats and armrests; a lamp with a curved arm and a lantern; U-shaped bike racks; a bin with a lid; a water tower with braces. LOD1 is the first, simple kit.
- Trees get a seeded scale from 0.85 to 1.2.
- The props use a soft toon ramp, so the round canopies do not show each face.
- LOD: props merge into 50 m tiles, at two levels. A tile within 60 m of the camera shows LOD0, a tile within 200 m shows LOD1, and a tile past 200 m is hidden. `?lod0=<m>` and `?propdist=<m>` change the distances, and `npm run playtest -- --query "..."` passes a query to the page.
- Why the tiles are small: with 125 m tiles and LOD0 within 75 m or 110 m, the trail playtest ran at a median of 30 FPS, because one near tile put up to 60 detailed trees on screen. With 50 m tiles it ran at 59.5 and 59.9 FPS in two runs.
- Windows: the facade shader blends each window edge over one pixel (anti-aliasing with `fwidth`). Far windows fade to the mean wall color, so the grid does not shimmer. Each window has a sill, and a wide window has a center mullion.

## 2026-11-01: Landmark models with img2threejs (M2-01, #18)

- Why: William asked whether img2threejs can be used, and picked "landmarks first".
- Install: `npx img2threejs@0.1.1 install --host claude`. It links release v2.0.0 (published 2026-09-06, commit a669e9a) into `~/.claude/skills/img2threejs`. Both versions are older than 7 days. The skill is a tool, not a project dependency.
- Scope of the model: the OSM footprint and the facade shader already give the building mass and the windows. img2threejs models only what a box cannot show: the Ponce City Market tower top. The rooftop sign is game code (`src/render/landmark-signs.js`), because it is a flat card on a different roof.
- Reference: one Wikimedia Commons photo (Tyler Lahti, CC BY-SA 2.0). A close crop corrected the first analysis: the tower top is a square brick belvedere under a truncated hipped copper roof, not an octagonal lantern with a dome.
- Pipeline: the spec is written by `landmarks/ponce-city-market/build_spec.py`. `post_generate.py` gives the roof cone 4 segments, because the generator builds every cone with 8 and reads no per-part count. `run_pass.sh` runs the mechanical gates of one pass.
- Gate fixes that the reference needed: a polygon mask of the tower (the aerial crop has the city behind it), a render at the crop's aspect ratio, and a transparent background for the turntable gate.
- Result: blockout (0.72), structural (0.72), and form (0.74) passed. The material pass stopped at `request-input`: Tier 1 groups the render into at most 5 colors (k-means k=5), and the tower has 6 part colors, so the small gold finial never forms a group (delta-E 45.81). Changing the gold or enlarging the finial to pass would bend the model to the tool, so the model stays at the form-pass level.
- Game: `scripts/bake-landmark.mjs` bakes the factory into one vertex-colored template (`assets/landmarks/ponce-city-market-tower.json`, 1704 triangles, 110 KB). The game does not bundle the 470 KB factory. `src/level/geo/landmarks.js` places the tower near the north edge of the real roof and the sign on the east edge, facing the trail. Both positions are approximate.
- The tower is at its real size (8 m wide, 21 m above the roof), so it reads small on the 238 m by 188 m OSM footprint.
- Not done: the lighting, interaction, and optimization passes.

## 2026-11-02: Krog Street Market front with img2threejs (M2-01, #18)

- Reference: one Wikimedia Commons photo (LittleT889, CC BY-SA 4.0), a street-level view of the entrance. Scale from the brick wall: about 30 px per meter.
- Scope: the parts above and on the brick box. A sawtooth metal roof profile (extruded 50 m back), the black canopy with its truss, 2 posts, 5 brass pendants, and 2 letter cards ("KROG STREET" on a transparent card, "MARKET" on the fascia). The OSM box and a new "brick-market-hall" style (no parapet) give the brick walls.
- A close crop corrected the first analysis: the roof is a sawtooth (a rise to a vertical step, a fall, and a tall rise), not 2 gables.
- The letter cards keep their text through the bake (`cards` in the template), and the game draws them with `createSignTexture`. "KROG STREET" uses a condensed font (DIN Condensed, then Arial Narrow, then Impact).
- Placement: the front faces east, to the parking drive. On the west side, the OSM data has a sidewalk and Krog Street within 6 m, so a canopy there would hang over the street. Approximate.
- Review camera: the photo's own camera (about 1.6 m high, 36 m out, a 10.6 degree lens), so the render frames the crop.
- Tier 1 masks: neither the Ponce City Market nor the first Krog Tier 1 runs isolated the subject. Both masks fell back to almost the whole frame, so the silhouette IoU read 1.0. Those silhouette passes were not real evidence. With a transparent reference mask and a transparent render, the Krog front measured IoU 0.534, which led to the canopy truss (IoU 0.788). The Ponce City Market tower was not measured again this way.
- Result: blockout (0.72), structural (0.72), and form (0.73) passed. The material pass stopped at `request-input` on the same Tier 1 color limit: the 5 brass pendants are too small to form one of the 5 color groups (delta-E 55.78).
- Size in the game: 472 triangles, 3.6 KB gzip.

## 2026-11-02: Landmarks v2, the full img2threejs pipeline (M2-01, #18)

- Why: William said the landmarks did not reach the quality that img2threejs gives elsewhere. He picked "Full pipeline, real materials".
- Cause of the gap in v1: a flat vertex-color bake, a 3000-triangle budget, shallow specs, and only 3 of 8 passes.
- Specs: each spec is deeper now. The Ponce City Market tower has 152 parts (arched window frames with holes, stone panels, 22 dentils a face, a frieze, a cornice, a hip roof, a cap, and a finial). The Krog Street Market front has 58 parts (a canopy truss with 16 diagonals a side, 5 pendants with cords and bulbs). The budget is 20000 triangles.
- Passes: both models ran all 8 passes, each with gates and a review. Ponce City Market fidelity went from 0.78 (blockout) to 0.80 (optimization). Krog Street Market stayed at 0.78. Both state files are `complete`, with part coverage, action-ready, and emission evidence. The plugin gates are skipped, because no domain plugin applies.
- Tier 1 masks: the v1 silhouette IoU of 1.0 was not valid evidence (both masks fell back to the full frame). v2 uses a transparent polygon mask of the reference and a transparent render. Ponce City Market measures IoU 0.865, and Krog Street Market 0.9035.
- Review cameras: the cameras are fitted to the crop (Ponce City Market: 70 m out, a 9.5 degree lens; Krog Street Market: a 5.6 degree lens). They are fits, not solved physical cameras.
- Gate patch: Tier 1 groups the whole render into 5 colors, so a small part with its own color (the gold finial, the brass pendants) always failed. William picked "Patch the gate locally". The local patch (`tools/img2threejs-footprint-color.patch`, applied to `forge/stage4_review/diagnose_render.py` in `~/.img2threejs`) adds `--footprint-dir`. Each part is compared on its own visible footprint (a render with the part and a render without it, both unlit). Parts with fewer than 12 visible pixels are reported as unmeasured. Text cards are reported as `textured-card` and judged in the review. Ponce City Market measures 27 parts (max delta-E 10.38), and Krog Street Market 10 parts (max 7.88). An upstream issue draft is in `tools/img2threejs-footprint-gate-issue.md`. It is not sent.
- Materials in the game: the near level now uses physical materials (`src/render/landmark-materials.js`): canvas color, bump, and roughness maps for brick, stone, copper patina, and corrugated metal, with world-meter UVs. A RoomEnvironment reflection map, and a small shader term darkens the walls under an overhang (cornice, canopy). The game lights, no tone mapping, and no shadow map stay as before.
- LOD: each landmark is a `THREE.LOD`. Within 250 m it shows the physical-material groups. Past 250 m it shows the flat vertex-color toon mesh.
- Triangles: the generator subdivides every box and uses 32 by 20 sphere segments. `post_generate.py` sets each box to 1 segment, the Ponce City Market hip roof to 4 segments, and the Krog Street Market bulbs to 12 by 8 segments. A decimate ratio of 0.0625 collapsed the boxes, so it is not used. The tower is 4732 triangles (from 27232), and the front 3584 (from 8824). The bulb patch came after the Krog Street Market optimization review; the in-game render was checked after it.
- Size: `ponce-city-market-tower.json` is 1.33 MB (111 KB gzip). `krog-street-market-front.json` is 1.06 MB (84 KB gzip).
- Known limits: the Krog Street Market roof profile extrudes 50 m back as a plain metal slab, so an oblique view shows a long flat roof. The canopy posts are not solid in the game.

## 2026-11-02: Scanned textures on the landmarks (M2-01, #18)

- Why: the research on the X links (`docs/research/2026-11-02-x-links-level-and-assets.md`) found that procedural noise reads as fake next to a real scan. William said "Yes, do the textures".
- Source: 3 CC0 scan sets from Poly Haven: `red_brick` (brick, 1.4 m tile), `beige_wall_001` (stone trim, 3.0 m tile), and `corrugated_iron` (the Krog Street Market roof metal, 1.12 m tile). Each set has a color map, an OpenGL normal map, and a roughness map.
- Build: `scripts/landmark-textures.py` downloads the 1k maps and writes 512 px maps to `assets/landmarks/textures/`. The script multiplies the color map by the AO map, so the material needs no AO map. It also tints the color map in linear space, so its mean color is the spec base color. The img2threejs color gate reads the spec base colors, so this tint keeps the models inside the gate. No pixel clipped.
- Copper patina: Poly Haven has no CC0 patina scan. The copper keeps its canvas texture.
- Tiles: the maps tile at the real scan size, through the world-meter box UVs (`applyBoxUVs`). The normal maps use the per-pixel tangent frame of three.js, because the box UVs have no tangents.
- Load: `landmarkTexturesReady()` resolves when the maps load. The landmarks count in `info.towers` only after that, and the preview pages draw only after that, so the screenshots show the final look.
- Size: 9 maps, 418 KB in the build. `npm run playtest:beltline` median 59.9 FPS, gate 55 PASS.
- Not done: the img2threejs passes were not run again; the unlit color gate does not read the maps.

## 2026-11-02: Brick scan on the OSM building facades (M1-08 follow-up)

- Why: after the landmark scans, the tower brick was more detailed than the brick of the buildings around it. William said "Yes, do facades".
- What: the facade shader (`createFacadeMaterial` in `src/render/geo-view.js`) samples the same CC0 brick scan as the landmarks (`assets/landmarks/textures/brick/color.jpg`). It divides the scan by its mean color and multiplies the wall color by the result. Each building keeps its own wall color and gets brick courses, mortar, and brick-to-brick variation.
- Where: only on the styles with `brick: true` (`brick-loft`, `brick-warehouse`, `brick-market-hall`). The church style has a white wall color too, so it has no flag.
- Size: the shader turns the bay and floor coordinates into meters (style `bay` and `floorHeight`). It tiles the scan at its real size (1.4 m). A wall with a bay count rounded from its length gets up to about 25% stretch along the wall.
- Far: the detail fades out with the same factor that fades the windows, so far walls do not shimmer.
- No new file: the map is the one the landmarks load. `npm run playtest:beltline` median 59.9 FPS, gate 55 PASS.

## 2026-11-02: Quality tiers, real heights, signs, and ground detail (BeltLine level)

- Why: William asked for "PS4 level" quality on the BeltLine level, and for real heights, street signs, and props. William picked "Stylized high-end" (the Jet Set Radio concept at a higher quality, not photo realism) and "Quality tiers".
- Tiers: `src/render/quality.js`. A software GPU (SwiftShader, llvmpipe) gets the low tier, and every other GPU gets the high tier. `?quality=low|high` sets it. The headless playtest runs on SwiftShader, so the 55 FPS gate measures the low tier, as before.
- High tier: a 4096 px sun shadow map over 140 m around the skater (soft PCF), GTAO ambient occlusion, ink outlines from the GTAO depth and normal buffers (no extra scene pass), a soft bloom, MSAA x4, neutral tone mapping, cel clouds, a 650 m draw distance (fog from 260 m), and the ground scans. The skater blob shadow is off, because the skater casts a real shadow.
- Sky: the high tier has a gradient sky dome with a sun disc and cel clouds. The low tier keeps a flat horizon color. On both tiers the fog color is the horizon color.
- Heights: Overture Maps (release 2026-10-21.0) gives a height for 912 of the 1045 buildings, which had no OSM tag. The order is the OSM height tag, the OSM levels tag, the Overture height, the Overture floor count, and the type default. 112 buildings still use a default. Overture heights under 2.5 m are raised to 2.5 m (sheds and carports). The heights are estimates from Overture; this task did not check them against a survey.
- Street signs: 95 posts, one at each intersection of two named, non-service streets (`src/level/geo/signs.js`). The names use the US short forms ("Ponce de Leon Ave NE"). The posts are solid props (radius 0.12 m). A sign may stand on a sidewalk; every other prop stays off the pavement.
- Road markings (high tier only): a double yellow center line on trunk, primary, secondary, and tertiary streets 9 m or wider, and zebra crosswalks on each arm of the signed intersections (`src/level/geo/markings.js`). A center line goes on past a driveway or an alley. The markings are a visual only; the ground sampler and the physics do not see them.
- Ground: the surface shader multiplies the art color of each surface kind by a CC0 scan over its mean color, in world meters, with a second rotated sample against tile repeat. The scans are clean (no cracks or patches), for the "every neighborhood at its best" rule. The detail fades out from 90 m to 280 m. The surface kind comes from the vertex color, because each kind has its own art color.
- Low tier budget: the low tier gets the heights and the street signs. The sky dome and the road markings each cost 1 to 3 ms a frame in SwiftShader, which is enough to push the vsync-locked median from 60 to 30 FPS, so they are high tier only. Each markings tile joins the render copy of its surface tile, so it adds no draw call. `?sky=0`, `?signs=0`, and `?markings=0` turn the parts off for a check.
- Gate result: on 2026-11-02 the machine load average was 16.8 (other apps). Under that load, `npm run playtest:beltline` gave a median of 30 FPS for this branch and also for the base commit 41413e6 (average 37.8 FPS and 39.1 FPS). Earlier the same base gave 59.5 FPS twice. The gate must be run again on a quiet machine before merge.
- High tier speed: headless Chromium on the Apple M4 Max (ANGLE Metal), 1280 x 720, no frame cap: 311 FPS at the spawn, 338 FPS at Ponce City Market, 345 FPS at North Ave (`reports/beltline-quality/`).
- Not done: building facades are still extruded footprints with shader windows; roof shapes (Overture has a roof shape for 2 of 1077 buildings) and the trail-side props from the asset research are follow-ups. See `docs/research/2026-11-02-beltline-quality-roadmap.md`.

## 2026-11-02: Facade kit: interior mapping, ledges, and house roofs (BeltLine level)

- Why: the roadmap (`docs/research/2026-11-02-beltline-quality-roadmap.md`) puts the flat building boxes first among the gaps. William picked "Facade kit next".
- Interiors (high tier): the facade shader has an `INTERIOR` define (`createFacadeMaterial(..., { interiors })`). Each window cell is a box room. The view ray goes through a 0.22 m window reveal (the sill is the bottom of the reveal), then hits a side wall, the floor, the ceiling, or the back wall (4 m deep, 6 m for a ground-floor shop). The rooms get a color, a lit or dark state, furniture, and blinds from a hash of the cell. Shops get shelves of goods. The glass adds a sky reflection that grows at a low angle. The lit rooms add a little emissive light, so a shaded wall still shows its rooms. No new geometry and no new texture.
- Kit geometry (high tier): `src/level/geo/facade-kit.js`, pure, with Vitest tests. It adds a cornice under the parapet (0.35 m out), a coping on the parapet (0.1 m out), a belt course over the ground floor of a storefront style with 2 floors or more, and a gable roof (32 degrees, 0.45 m overhang) on a house style 12 m high or lower, with a near-rectangular footprint (72% of its smallest rectangle or more) and a span of 16 m or less. BeltLine level: 210 cornices, 351 copings, 139 belt courses, 664 roofs, about 34,000 triangles.
- Render only: each kit tile joins the render copy of its building tile, so it adds no draw call. The physics keeps the plain boxes, so a house roof has a flat collider at the wall top under the gable.
- The gable sits on the wall top, so a house is now taller than its OSM or Overture height by the roof rise (up to about 5 m for a 16 m span). The walls are not lowered, because the physics shares the wall mesh.
- Low tier: no change. The kit and the interiors are high tier only, because the low tier gate is near its limit in SwiftShader. `?kit=0` and `?interiors=0` turn them off for a check.
- High tier speed: headless Chromium on the Apple M4 Max (ANGLE Metal), 1280 x 720: 353 FPS at the spawn, 390 FPS at Ponce City Market, 394 FPS at North Ave (`reports/facade-kit/`).
- Low tier gate, 2026-11-02 18:04: run back to back on this machine, the base commit 41413e6 and this branch each gave a median of 30.1 FPS (average 39.1 FPS), gate 55: FAIL. The load average was 12 to 15 during both runs, and SwiftShader itself adds to that load. So this branch does not make the low tier slower, but the gate failure on this machine is not explained. The same base passed at 59.5 FPS earlier on 2026-11-02.

## 2026-11-02: Terrain and bridges from USGS 3DEP (BeltLine level)

- Why: step 2 of the quality roadmap. William picked "Terrain and bridges". The level was flat, and the real Eastside Trail runs on a rail grade over Ponce de Leon Ave, North Ave, and Ralph McGill Blvd.
- Data: `scripts/terrain-dem.py` gets the 3DEP bare-earth DEM for the level box at 2 m per pixel. It writes an 8 m grid in level coordinates, in cm over the lowest node (int16, base64), to `raw/terrain.json`. The BeltLine box has 50.4 m of relief over 270.1 m.
- Extent: the 3DEP service changes the extent that it is asked for, to keep square pixels in degrees. The first grid was stretched by about 20% from north to south. The script now reads the real extent from the GeoTIFF tags.
- Grid size: a 4 m grid gave 897,661 surface triangles and an 8 m grid 374,978 (the flat level has 36,419), so the level uses 8 m. A 16 m grid has a 95th-percentile error of 0.55 m against the 8 m grid, which is too much. The mesh tiles are now 125 m (were 250 m), so the camera culls more of the draped terrain: 269 meshes.
- Exact drape: the terrain is piecewise linear on two triangles per cell. `drapeMesh()` (`src/level/geo/terrain.js`) cuts each flat surface triangle on the terrain triangles and moves each vertex up by the terrain. A street 3 cm over the ground stays 3 cm over it everywhere, with no gap. The vertices weld within faces of one direction, so the ground has smooth normals and a curb keeps its hard edge.
- Buildings do not tilt: the walls go from 0.5 m under the lowest footprint corner to the data height over the mean ground of the corners (`buildingSpan`). The facade kit, the roof props, the murals, and the landmarks use the same span.
- Bridges: `build-block.mjs` keeps the OSM `bridge` and `layer` tags (26 strips). A deck runs straight from the ground at its first point to the ground at its last point, with a slab, two parapets, and a sine arch where a way under it has less than 4.5 m of clearance (at most a 12% mean grade).
- Embankments: an 8 m grid smooths a 30 m railroad embankment, so the DEM alone gave the trail bridges about 2 m of clearance. The raw 2 m DEM shows the trail at about 12 m and Ponce de Leon Ave at about 6 m. `raiseEmbankments()` raises the grid at each bridge end to 5 m over the lowest way under the deck, and falls back to the terrain over 40 m. Trail bridges now: Ponce de Leon Ave 6.1 m, North Ave 4.5 m, Ralph McGill Blvd 6.3 m at mid span. These are not survey clearances.
- Trail grade: the DEM under the trail has the cuts and fills next to it (a 47% ramp near the North Ave bridge). `gradeTrail()` sets the trail corridor to the mean ground of the at-grade trail within 60 m. The trail grade is now 1.2% at the median and 8.1% at the 95th percentile. The steepest point is 26.5%, at a bridge approach. The OSM footprint of 725 Ponce (`w741961703`) overlaps the trail line by about 1 m, so the sampler gives a 52 m wall there; that was true on the flat level too.
- Skater: the sampler adds the terrain and its normal, so the existing slope code accelerates her downhill. `sampleGround(x, z, y)` leaves out a bridge more than 2.5 m over the skater, so she rolls under a bridge and onto it from its approach.
- Cameras: a `?cam=` height is now over the terrain at that point, so the old screenshot cameras still see the same place.
- Speed, high tier (M4 Max, ANGLE Metal, 1280 x 720): 290 FPS at the spawn, 321 FPS at Ponce City Market, 302 FPS at North Ave (were 353, 390, 394).
- Speed, low tier: **slower**. Back to back on this machine (load average 11 to 17), `npm run playtest:beltline` gave the base 30 FPS median over about 1,550 frames, and the terrain 20 FPS median over 690 to 796 frames. SwiftShader draws 145,707 triangles a frame at the spawn (39.8 ms). The gate was at FAIL before this change too.
- Not done: a terrain LOD for the low tier; the bridge piers; the 725 Ponce footprint overlap.
- Low tier terrain LOD (William picked "Terrain LOD"): a surface tile more than 60 m from the camera shows a drape on a 16 m terrain (`coarseTerrainOf`, `?farterrain=0` turns it off). The physics keeps the exact tiles. SwiftShader at the spawn: 90,103 triangles and 29.6 ms a frame (145,707 and 40.2 ms without it). Gate: median 30 FPS (average 25.8 FPS, 1,090 frames); base median 30 FPS (average about 39 FPS, about 1,550 frames). FAIL, as before this change.

## 2026-11-02: Building height fixes (BeltLine level)

- Why: the stage accuracy research (PR #48) found 51 houses over 20 m from Overture, and towers next to Ponce City Market that were too short. William picked "Height fixes".
- Cap: an Overture height over `OVERTURE_CAP` for its OSM type is capped (house 12 m, bungalow 10 m, terrace 14 m, garage 6 m, shed 5 m). An OSM height or levels tag is not capped. 98 buildings are capped; no house is now over 20 m.
- Overrides: `levels/beltline-eastside/heights.json` has a height and a source URL for 4 buildings: Signal House (21 stories, 68.2 m), Overline Residences (18 stories, 58.6 m), the Kroger store under 725 Ponce (7 m), and 619 Ponce (4 stories, 17.8 m). The story counts come from the PR #48 research; I did not check the sources again.

## 2026-11-02: Procedural trees with wind (BeltLine level)

- Why: the roadmap (`docs/research/2026-11-02-beltline-quality-roadmap.md`, item 3) and the stage accuracy report (`docs/research/2026-11-02-stage-accuracy-and-characters.md`) rank the tree canopy high. William picked this work on 2026-11-02.
- What: `src/level/geo/trees.js`, pure and seeded, with Vitest tests. It builds 4 Atlanta species in 3 variants each: willow oak, loblolly pine, southern magnolia, and crape myrtle (most in bloom: pink, magenta, or white). Each tree has a LOD0 and a LOD1 template, in the street kit template shape.
- Crown: a set of jittered icosphere "puffs". Each puff normal points mostly away from the crown center, so the toon ramp shades the crown as one soft shape. The vertex colors are darker low and inside the crown (a baked occlusion). The colors are given in sRGB and stored linear, as the street kit GLB stores them.
- Size: 6 to 16 m tall, in place of 5.4 to 6 m for the kit trees. The oak and crape myrtle crowns on the trail clear a 1.8 m skater at the smallest scale (0.85); a test checks it.
- Placement and physics: no change. `src/level/geo/props.js` still places `tree_round` and `tree_tall`, and the colliders keep those kinds. The render swaps each placement for a species by a hash of its position (`treeKindFor`): `tree_tall` gets a pine (70%) or a magnolia, and `tree_round` gets an oak (60%), a crape myrtle (25%), or a magnolia.
- Wind: each vertex has a `sway` weight (0 at the trunk base). The prop material moves it in the vertex shader, with a phase from the world position. Kit props have a weight of 0. The shadow map does not get the wind (the move is under 0.3 m).
- Triangles, BeltLine level (1886 trees): LOD0 about 1.01 M in place of 1.34 M, and LOD1 about 119 k in place of 211 k. Per tree: oak 604/68, pine 436/48, magnolia 588/68, crape myrtle 436/64 (LOD0/LOD1).
- Both tiers get the trees. `?trees=kit` brings back the kit trees, and `?wind=0` turns the wind off, for an A/B check.
- Low tier gate, 2026-11-02 19:33, back to back, load average 23 to 36: this branch gave a median of 29.9 FPS (average 25.4, p5 15), and `?trees=kit` gave a median of 29.9 FPS (average 22.4, p5 12). Gate 55: FAIL for both. The trees do not make the low tier slower, but the gate must be run again on a quiet machine before merge.
- Not done: leaf cards with alpha, impostors past 200 m, and a canopy from real tree data (OSM has no trees in the box).

## 2026-11-02: KTX2 texture compression is deferred

- Why not now: the game has 13 JPG textures (4 at 1024 px, 9 at 512 px, 1.9 MB in all) and two small GLBs. KTX2 would save about 30 MB of GPU memory on a real GPU and nothing on SwiftShader, which transcodes KTX2 to plain RGBA. It also needs a native encoder (KTX-Software `toktx`), which the build does not have.
- When to do it: when the textures and models pass a size budget, for example more ground scans or more landmarks. Use gltf-transform with ETC1S for color maps and UASTC for normal maps, and `KTX2Loader` with the basis transcoder in `three/examples/jsm/libs/basis/`.
- Decided by William on 2026-11-02.

## 2026-11-02: Facade depth: window sills and storefront piers (BeltLine level)

- Why: the building walls are flat boxes, and the windows are only paint in the facade shader. Real ledges catch the light and give the wall depth. William picked "facade depth" on 2026-11-02.
- What: `src/level/geo/facade-kit.js` (`wallDepth`, `wallBox`), pure, with Vitest tests.
  - A sill under each upper-floor window: 0.12 m out, 0.1 m tall, in the trim color. It uses the same bays and floors as `extrudeFootprint()`, so each sill is under a window that the shader paints. The ground floor of a storefront style, the glass office, and the parking deck get no sills. A wall shorter than 1.5 m gets no sills.
  - A pier at each bay line of the ground floor of a storefront style with 2 floors or more: 0.36 m wide, 0.16 m out, from the ground to the belt course.
  - BeltLine level, on the PR #50 terrain and heights: 76,841 sills and 10,749 piers, about 854,000 triangles in all. Each part stands on the building span (`buildingSpan()` in `src/level/geo/terrain.js`), the same as the walls.
- Draw distance: the sills and the piers go in 412 depth tiles of 50 m (`DEPTH_TILE`), not in the building tiles. The view shows a depth tile only when the camera is under 120 m from its center (`DEPTH_DISTANCE`). At 120 m a sill is about one pixel tall. The near depth triangles: 9,264 to 21,318 at the three test views (`reports/facade-depth/`, measured before the rebase onto the terrain). After the rebase, the worst point of a 25 m grid over the level has 67,142; a test keeps it under 150,000.
- Ink: a sill is under 2 px tall at 30 m. With flat normals, the ink pass drew a crease on both of its edges, and the sill showed as a dashed black line. The sills now have soft shading normals: the top tilts 40 degrees up from the wall normal and the ends tilt 32 degrees. That is under the ink crease angle (about 49 degrees), so a sill gets no ink. The piers keep flat normals and get ink.
- High tier only, as the rest of the kit. `?depth=0` turns it off for an A/B check. The low tier does not build the kit, so the low tier gate cannot change, and it was not run again for this change.
- Render only: the physics keeps the plain boxes.
- Not done: recessed storefront glass (the wall boxes cannot have holes), and parapet changes (the parapet and the coping exist already).

## 2026-11-02: Toon pass, part 1: the skater and a halftone (BeltLine level)

- Why: item 4 of the stage report (`docs/research/2026-11-02-stage-accuracy-and-characters.md`) is the toon pass for the Jet Set Radio look. William picked it on 2026-11-02.
- Skater, both tiers (`src/render/toon.js`, with Vitest tests):
  - The GLB materials become `MeshToonMaterial` with a 3-step ramp (96, 180, 255). The map and the color stay.
  - A rim light on the edges that face away from the camera (strength 0.38). It does not show clearly in the test views, so its effect is not verified.
  - An ink outline from an inverted hull: a second `SkinnedMesh` on the same skeleton and geometry, with back faces, moved out along the view-space normal. Its width is the larger of 0.008 m and 0.0024 m per meter of distance, about 2 px from 5 m to 60 m. It is the only outline on the low tier, which has no ink pass.
- Halftone, high tier (`src/render/post.js`): the ink pass darkens a dark pixel with a 45 degree grid of dots (5 px cells). A dot grows as the linear luminance falls under 0.16. It fades out with the ink. No extra pass.
- `?toon=0` keeps the GLB materials and no hull. `?halftone=0` turns the halftone off.
- Not done in this part: a ramp for each city material and a rim light on the city. These need `src/render/geo-view.js`, which PR #50 also changes. Do them after PR #50 merges.
- Low tier gate, 2026-11-02 21:16 to 21:19, load average 15 to 18, in the order toon off, toon on, toon off, toon on: each run gave a median of 30 FPS, with averages of 34.0, 33.5, 34.2, and 34.2 FPS. Gate 55: FAIL for all four. The toon pass does not make the low tier slower. An earlier single pair gave 59.9 FPS for toon off and 30 FPS for toon on, but the repeat runs show that pair was noise. Evidence: `reports/toon/`.

## 2026-11-02: A second playable skater, and the pipelines compared (M1-10, #42)

- Scope change: version 1 had one skater in the concept. William asked for more playable characters, so M1 now has two: Nia "Sway" Ellis (West End) and Marcus "Tempo" Reid (Old Fourth Ward). Each new skater adds art cost and a skater review, so a third skater needs a new issue.
- Marcus: an original character, a middle-school band teacher and jam skater. The dossier is `docs/characters/marcus-tempo-reid.md`. Teal and navy are a contrast to the peach and forest of Nia.
- Pipeline: A (Tripo Studio, then `scripts/blender/skater_build.py`). Pipeline B (img2character) cannot retarget to the M1-02 Mixamo clips and does not write a GLB, so it was read from source and not installed. The comparison is `docs/characters/pipeline-comparison-m1-10.md`.
- Tripo Agentic Canvas was not available on the account (beta for Max and Team users first). The 3D Workspace made Marcus with the Nia settings, for 115 Tripo credits.
- Shared clips: both skaters use the same 24 clips and the same clip table. `nia_clips.py` takes `SKATER_CFG` (armature, mesh, rest feet), so one script keys every Mixamo skater. A move set for each skater is out of scope.
- Skater select: a row of buttons at the top right of the shell (`src/ui/skater-select.js`). A click loads the page again with `?skater=<id>` and keeps the other query values. An unknown value gives Nia. The buttons take no keyboard focus, so Space and the arrows stay with the game.
- Tests: the GLB tests, the five views, the contact sheets, and the T-pose gate run for each skater.
- Political rule: real Atlanta skaters must review both skaters and the move set before release.

## 2026-11-02: NPCs on the BeltLine (M1-09, #41)

- Module: `src/sim/npc/crowd.js` is pure and seeded (mulberry32). `createCrowd(level, { seed })` spawns the crowd and `stepCrowd(crowd, dt, niaPosition)` steps it at the fixed 60 Hz step. `src/sim/npc/path.js` gives fast arc-length lookups (binary search). A Vitest test shows that its points are the same as `pointAt` in `src/playtest/trail-script.js`. The lines come from `chainStrips`, and the spawn uses `projectOnLine`.
- Crowd: 28 NPCs on the trail (7 roller skaters, 6 joggers, 5 cyclists, 5 dog walkers, 5 families) and 12 walkers and joggers on 4 walk lines. Half of the trail NPCs start within 200 m of the spawn, so the player sees them; the other half spread over the full 2254 m trail.
- Walk lines: no sidewalk longer than 80 m is within 172 m of the spawn, but park paths in Historic Fourth Ward Park are within 12 m. The walk lines are the 4 sidewalk or park path chains nearest to the spawn (longer than 80 m, within 200 m).
- Steering: each NPC has an arc length and a side offset on its line. NPCs keep right (1.1 m from the trail center line), slow down behind a slower NPC, and pass in the middle when no NPC comes the other way. An NPC that cannot move for 2 s turns around. The NPCs move in order, and a move that would overlap another NPC does not happen. Thus no two NPC circles overlap. The test runs 60 s with 3 seeds, and 60 s with Nia on the trail.
- Nia: an NPC within 9 m of Nia steps to the side away from her and slows to 60 % of its speed. When she touches an NPC, it slides aside (if there is room) and wobbles for 0.8 s with a lean of 0.25 rad or less. NPCs have no fallen state, so nobody falls.
- The crowd does not change Nia's motion in this version. Why: the Playwright and playtest runs replay scripts from the pure controller and compare the end state to 0.01 m. If the crowd slowed Nia, the planner would also have to run the crowd. A soft slowdown for Nia is a follow-up.
- Render: `src/render/npc-view.js` builds low-poly figures from Three.js primitives with vertex colors (one figure per type: a skater with skates and a helmet, a jogger with a cap, a cyclist on a bike, a person with a dog on a leash, an adult with a child, a walker). One instanced mesh per type: 6 draw calls for 40 NPCs. A `tint` attribute picks the vertex color, the instance shirt color (10 colors), or the instance skin tone (6 tones). The figures bob and sway by speed. Each figure has a flat shadow disc, as the trees do.
- Draw cost: with all 40 NPCs drawn, the crowd added 6 draw calls and 11,152 triangles (47,212 to 58,364) at the spawn. Now `sync()` draws only the NPCs within 150 m of the camera (the fog starts at 150 m), and the heads are icosahedrons with 20 faces.
- FPS: `npm run playtest:beltline` ran at a median of 59.9 FPS in two runs with the crowd on (`reports/playtest-beltline-eastside-2026-11-03-03-38-34.json`). The gate is 55. Earlier runs failed at 20 to 30 FPS while another session ran headless Chromium at up to 848 % CPU (load average 26 to 36). In those runs the greybox, which has no NPCs, also failed at 30 FPS. An A/B in one page under that load gave the same median frame time with and without the crowd (33 to 67 ms).
- No Blender kit for the NPCs: the figures are code, so the kit GLB and its provenance do not change. Rigged models are a later task.
- Shell: the crowd is on for a geodata level. `?npcs=0` leaves it out, and `?npcseed=<n>` picks another crowd. `resetSkater` resets the crowd to its seed, so a scripted run sees the same crowd each time. `window.__atl.npcs` gives the count, the minimum gap, the bumps, and the NPCs in view. `window.__atl.setFixedCamera()` aims the fixed camera, for a screenshot of the moving crowd.
- Political rules: the crowd is friendly people on the trail. There is no crime, police, or traffic. A bump is soft and nobody falls.

## 2026-11-01: Face expressions for Nia are decals, not a face rig (M1-02)

- Decision: Nia's face changes with two small decal atlases: eyes (open, half, closed, happy) and mouth (neutral, smile, open). A shader projects them onto the front of the head in bind-pose space, so they follow the skin. Under the eye decal the normal map and the roughness map become flat skin, because they also carry the painted eyes.
- The mood comes from the body clip: a smile while she stands, coasts, or carves; an open mouth in the air; happy eyes in a dance; closed eyes on a bail. She blinks every 2.2 to 5 s, and she cheers for 1.2 s when a combo banks. The logic is pure (`src/render/face-anim.js`) with Vitest tests.
- Why: the Tripo mesh is one surface with the eyes and the lips painted on, so bones or shape keys have no lids or lips to move. A UV texture swap does not work, because the UV atlas cuts the face into many small islands.
- Limits: the decals are painted by a script, not by an artist. A light oval shows on the closed lids in a close-up. The follow camera keeps the face small, so the effect is mostly visible in close-ups and menus.

## 2026-11-03: Review fixes before the M1-02 merge

- Playwright evidence goes to `e2e/__screenshots__/`. One exception: `e2e/skater-anim.spec.js` writes the clip contact sheet to `assets/skaters/<name>/clips/`, which holds committed review evidence next to the asset. The five model views moved to `e2e/__screenshots__/nia-<view>.png`; the committed `assets/skaters/nia/views/` change only on purpose.
- The animation layer measures the yaw rate per simulation tick (`measureYawRate`), so a display above 60 Hz no longer flips the clip between coast and a carve on frames with no tick.
- The Q dance list names the Cross Step (clip `dance_crisscross`), which has a spec in `atl-dance-references.md`.

## 2026-11-03: The beat timing test runs last, with one retry (#63)

- Problem: the test "32 taps aligned to the audio clock..." in `e2e/beat.spec.js` measures timer jitter in ms. At a load average of 14 to 30 (other apps), it failed in about half of the full-suite runs, on `main` too (for example mean 6.15 ms, sd 4.15 ms). Every tap was within 60 ms in every run. A red suite that is normal hides real failures.
- Decision: the test has the tag `@beat-timing`. The `beat-timing` Playwright project runs only this test, with `retries: 1`. With 1 worker, Playwright runs the projects in config order, so it runs after the `chromium` project. Playwright does not document this order. The config does not use `dependencies`, because a failure in `chromium` then skips the beat test. The `chromium` project skips it. The 5 ms gates for the mean and the sd do not change.
- Why not a loose gate: the 60 ms game window can hide a clock drift of 20 to 50 ms, which a player feels. A gate that applies only at low load passes with no check on a busy computer, and the test then proves nothing.
- Why this does not hide real drift: a real drift fails both attempts. A pass on the retry shows as "flaky" in the Playwright output, so the noise stays visible.
- Evidence: the report `reports/m0-07-beat-alignment.json` records the attempt number and the 1, 5, and 15 minute load averages (`os.loadavg()`) before and after the taps. The retry writes over the report, so each attempt is also attached to the Playwright test result.
- Run only this test: `npx playwright test --project=beat-timing`.

## 2026-11-03: No building walls on the trail (#57)

- Problem: `scripts/build-block.mjs` extruded every OSM footprint as a solid from the ground. Roofs, raised sheds, and the "725 Ponce" edge made walls on the trail and on paths.
- Rule 1: the build skips a footprint with no walls down to the ground: `building=roof`, a `min_height` over 0, or a `building:min_level` over 0. On the BeltLine level this removes the canopies `w1365544414` and `w270468871` (one is on the Stone Mountain Trail).
- Rule 2: the build skips a footprint with `layer` over 0 when a trail or path center line goes into it. This removes the "Beltline Shed" (`w223977988`) over the paths `w431443667` and `w431795703`. A raised footprint beside the ways stays, for example New Realm Brewing (`w961282227`, `layer=1`).
- Rule 3: the build cuts a corridor (the trail half width plus 0.5 m) out of each footprint that the trail touches. The "725 Ponce" edge (`w741961703`) follows the trail and has no layer tag, so rules 1 and 2 do not apply to it. On this level, the cut changes only that footprint.
- Library: `polygon-clipping` 0.15.7 (2023-12-18) does the polygon difference. Only the build script uses it, so it is a dev dependency.
- Test: a Vitest test samples the full trail center line every 0.5 m with `createGeoGroundSampler` and finds no building.
- Not fixed: five paths still go into Ponce City Market (`w184803195`) and one footway goes into `w211747264`. These are raised walkways and building passages (`level=2`, `bridge=yes`, `tunnel=building_passage`). They are out of the scope of #57.

## 2026-11-03: Protect the ground under bridges with more than two points (#59)

- Problem: in `src/level/geo/terrain.js`, `gradeTrail` protected the middle half of each bridge segment. Near an inner joint of a bridge with more than two points, the grid had no protection, so the trail grade could move the ground under the deck.
- Fix: the new `bridgeMiddle` finds the nearest point on the full bridge polyline and its length along the line. The protected part is the middle half of the full length (0.25 to 0.75), within width / 2 + 2 m of the center line.
- Bridges with more than two points on the BeltLine level: `w741961708` (trail), `w182470306`, `w431443668`, and `w44851092` (paths), `w638312736` (sidewalk), and `w156324725`, `w29094065`, and `w29094070` (streets).
- Level data: the rebuild changes 61 terrain cells. The largest change is 2.35 m at about (-45, -717). The spawn height changes by 0.02 m.

## 2026-11-03: The toon material keeps the GLB material properties (#60)

- `toonMaterial()` now copies each property in `KEPT` when the source material has it: `map`, `opacity`, `transparent`, `alphaTest`, `side`, `vertexColors`, `emissive`, `emissiveIntensity`, `emissiveMap`, `normalMap`, `normalMapType`, and `normalScale`. Colors and vectors are copies.
- `toonSkater()` builds one outline hull for each skinned mesh and returns the list of hulls. A skater with separate skates or hair gets an outline on each part.
- Nia and Marcus each have one skinned mesh with a normal map. The toon material dropped the normal map before; now it keeps it. The change in the screenshots is small: on the BeltLine, 91 pixels (Nia) and 29 pixels (Marcus) of 42,000 in the skater area changed by more than 16 levels. Two runs of the same code differ by 5 to 16 pixels there.
- Known problem, not fixed here: `toonSkater()` replaces the face decal material of Nia (`attachFace()` in `loadSkaterModel()`), so the decal eyes and mouth do not show with `?toon=1`. This was true before this change.

## 2026-11-03: No absolute local paths in the landmark files (#62)

- Problem: the img2threejs tools write absolute paths (`/Users/<name>/Development/atl-arcade/.claude/worktrees/<w>/...` and `/Users/<name>/.img2threejs/releases/<sha>/img2threejs/...`). 60 tracked files in `landmarks/krog-street-market/` and `landmarks/ponce-city-market/` had them: the specs, `material-analysis.json`, `di.json`, the pass checks and reviews, the material evidence, and the generated factories in `src/`.
- Fix: `scripts/landmark-paths.mjs` writes a repository path relative to the landmark folder, an img2threejs skill path as `<img2threejs>/...`, and any other home folder path as `~/...`. A second run changes nothing.
- The writer is the img2threejs skill, outside the repository, so it does not change. `run_pass.sh` and `review.sh` of each landmark run `landmark-paths.mjs` on exit, also when a gate fails.
- Guard: `scripts/landmark-paths.test.js` fails when a text file in a landmark folder has an absolute home folder path. A manual img2threejs step that adds one must run `node scripts/landmark-paths.mjs landmarks/<name>`.
- The tools run in the landmark folder, so the relative paths resolve. `validate_sculpt_spec.py` and `orchestrate_passes.py check` give the same result before and after the change.

## 2026-11-03: Mobile playability is a top priority (#65)

- Decision: William made mobile playability the top priority for Skate ATL. The game must be playable on a phone browser (iOS Safari and Android Chrome) before Version 1 ships.
- This replaces the concept risk-table line "Desktop first, phones in version 2" (`docs/games/2026-10-30-skate-atl-concept.md`). The concept scope table also lists touch controls under "Full vision"; that line is replaced too.
- Effect on the milestones: the touch input and a phone quality tier move from M2-07 (#24) into M1 as their own issues. The rest of #24 (store and device polish) stays in M2.
- Effect on reviews: every audit and playtest from now on weighs a finding by its effect on a phone player first.
- Why: the goal is the official game of the City of Atlanta. Most residents reach a city link from a phone.
- Evidence and findings: `production/audits/2026-11-playability/REPORT.md`.

## 2026-11-03: Photo mode with a depth tilt-shift blur (#90)

- P or the PHOTO button (bottom right) opens and closes photo mode. Escape also closes it. While it is open, the fixed-step simulation and the skater animation stop, and the HUD hides. The map attribution stays on the screen.
- A free camera moves in photo mode: WASD or the arrows fly, E and Q go up and down, Shift goes fast, and a drag or the right stick turns it. It stays within 150 m of the place where photo mode opened and 0.4 m over the ground. On close, the follow camera places itself again; a fixed or an orbit camera gets its old pose back.
- The blur is a `ShaderPass` (`src/render/tilt-shift.js`) after the ink pass and before bloom. It reads the GTAO depth texture that the ink pass reads, so it adds no scene pass. A band (half height 0.08 in UV) stays sharp. Past the band the blur grows over 0.3 in UV, and 60% of it scales with the depth step from the focus depth (the depth at the band center). The blur is a 32-tap golden-angle disc with a radius of up to 14 px times the pixel ratio. A sample adds only as far as its own blur reaches, so the sharp band does not bleed out.
- The pass is disabled in normal play, and EffectComposer skips a disabled pass, so play has no cost and no blur. `src/render/post.js` does not change: `addTiltShift()` inserts the pass into the composer.
- The player moves the band with a slider, `[` and `]`, or the mouse wheel, and sets the strength with a slider or `-` and `=`.
- Save PNG draws one frame and reads the canvas in the same task, so the WebGL buffer still holds the frame (no `preserveDrawingBuffer`). The PNG holds the canvas only, with no HUD. The file name is `skate-atl-YYYYMMDD-HHMMSS.png`: no skater, score, position, or other player data.
- Low and phone tiers: photo mode, the free camera, and the PNG work; the sliders are disabled and a note says that the blur needs the high tier. The blur goes only on the full post chain (`post.kind === "full"`).
- The frame-time governor (#72) pauses while photo mode is open: the blur is slow and the game is stopped. If the governor drops the post chain, the blur goes with it.
- On a touch screen (#71) the PHOTO button moves to the top center, under the map attribution, and the touch controls hide while photo mode is open.
- The pure parts (band math, state, free camera, file name) are in `src/render/tilt-shift.js` and `src/ui/photo-mode.js` with Vitest tests. The DOM is in `src/ui/photo-panel.js`, with its CSS inside, so `src/shell.css` and `src/ui/hud.js` do not change.

## 2026-11-03: Phone render tier and the frame-time governor (#72)

- Tier: a new `phone` tier for a touch device whose short screen side is 900 CSS px or less (`isPhone()` in `src/render/quality.js`). A software renderer still gets `low`. `?quality=phone` forces it.
- Look: the low-tier scene (no shadow map, no sky dome, no facade kit, no interiors, no ground scans, no road markings) plus a lite post pass. The skater keeps the blob shadow. The toon ramp is on every tier already.
- Lite post (`createLitePost()` in `src/render/post.js`): one scene pass into a target with a depth texture, then one fullscreen pass for the ink and the halftone. Silhouettes come from the depth step. Creases come from the second difference of the inverse depth, which is near zero on a flat surface. No GTAO, no bloom, no MSAA, no normal buffer.
- Pixel ratio: each tier has a cap. Phone 1.5, low 2, high 2.
- Far terrain: the phone tier does not draw the coarse far-terrain drape. On the low tier the drape covers the skater near the spawn (#87).
- Governor (`src/render/governor.js`, pure, with Vitest tests): after a 3 s warmup it takes the median of 90 frame times. Over 25 ms (under 40 FPS) it steps down one rung: pixel ratio 1.5, then 1.25, then 1, then the post pass off. It waits 2 s after a step. It never steps up, so the frame rate cannot swing between two rungs. It runs on the phone and high tiers. The low tier is the floor of the playtest gate, so it has no governor. `?governor=0` turns it off, and `?govbudget=<ms>` sets the budget.
- Draw counts: `renderer.info` now counts the whole frame. Before, the post passes reset it, and `__atl.rendererInfo` showed only the last pass.
- Measurements (`reports/phone-tier/`), BeltLine spawn, governor off:
  - ANGLE Metal on an Apple M4 Max: phone 40–42 draw calls and 137k–139k triangles; high 151–157 calls and 424k–427k triangles. Both hold 60 FPS, so this GPU does not show the cost.
  - SwiftShader, Pixel 7 profile, no CPU throttle, load average 12–14: low 27.5 FPS (pixel ratio 2), phone 50.3 FPS (pixel ratio 1.5), high 1.9 FPS.
- Not verified: FPS on a real phone GPU. The acceptance target (median over 40 FPS on a mid-range phone) needs a real device.

## 2026-11-03: Touch controls for phones (#71)

- Scheme: a floating stick under the left thumb and four buttons under the right thumb. The stick steers left and right, pushes when up, and brakes when down. The buttons are JUMP (tap), GRIND (hold), GROOVE (style1), and SPIN (style2). A drag on the open part of the screen turns the camera.
- Why: the scheme maps onto the current controller input shape, so the simulation does not change. Auto-push was the other choice. It changes the push feel and needs a playtest first, so it waits for a human playtest on a phone.
- Code: `src/input/touch-map.js` is pure, with Vitest tests. `src/input/touch.js` is the overlay. It keeps the held state per pointer, so two thumbs work at the same time. `createInput({ touch })` merges the touch input with the keyboard and the gamepad, and `input.source` says "touch" while a thumb is down.
- When: the overlay shows on a touch screen (`maxTouchPoints > 0` or `(pointer: coarse)`). `?touch=1` forces it on, and `?touch=0` turns it off. On a touch screen the keyboard help is hidden, because the stick sits there.
- Sizes: JUMP is 88 px, GRIND 76 px, and the dance buttons 64 px. The stick base is 128 px. All stay inside the safe area (`viewport-fit=cover` and `env(safe-area-inset-*)`).
- Switch (R on the keyboard) has no touch button yet.
- Tests: `e2e/touch.spec.js` drives real touch events through CDP on the iPhone 15 and Pixel 7 profiles in Chromium. Touch only, the skater pushes, steers, grinds the straight rail, and jumps. `E2E_PORT` sets the e2e port, so two checkouts can run the suite at the same time.
- Not verified: a real phone, iOS Safari (WebKit is not installed), and the feel. A human playtest on a phone must tune `TOUCH` in `src/input/touch-map.js`.

## 2026-11-03: The skater slides along a wall (#58)

- Decision (the project owner, 2026-11-03): on a wall hit, the skater slides along the wall. A head-on hit still stops the skater (a bonk). This applies on the ground and in the air.
- Contact: a ring of 16 probes around the next position finds the side of a wall. The ring radius is `SKATE.bodyRadius / cos(π/16)` (0.306 m), so the polygon of probes contains the full body circle (0.30 m). The old probe looked only ahead (0 and ±35°), so on a shallow approach the body went up to 0.10 m into the radius before the probe saw the wall. On a ramp the ring is off, as the old probe was.
- Normal: 16 rays from the current position find the wall edge by bisection (10 steps). The rays reach 1.3 body radii plus the step, so the rays next to the nearest one also hit at a crawl. With a reach of 1 body radius, the heading after a slide was up to 0.19 rad off the wall line. The nearest edge point gives the side of the wall. When the two rays next to it also hit, the line through their edge points gives the horizontal normal, which is exact for a straight wall. At a corner the nearest point gives the normal.
- Response: the approach angle is the angle between the travel direction and the wall face. Above `wallBonkAngle` the skater bonks. Under it, the velocity goes onto the wall plane: the skater keeps the along-wall part, and the heading turns parallel to the wall. The scrub takes a share of that speed that grows with the approach angle, up to `1 - wallSlideKeep` just under `wallBonkAngle`. A graze keeps all of it.
- Clearance: after a slide the skater is pushed out to the ring radius + 1 mm from the wall edge line. If the slide position is not clear (a second wall or a step up), the skater bonks. A slide off an edge goes into the air, as a roll off an edge does.
- Slope: the slide moves the skater horizontally. The speed keeps its ratio to the horizontal velocity, so a slide on a slope does not lose the slope part of the speed. Thus the body never goes into a wall. A head-on approach still stops one body radius short.
- New constants in `src/sim/skate/constants.js`:

| Constant | Typical | Min | Max | Meaning |
|---|---|---|---|---|
| `wallBonkAngle` | 1.05 rad (60°) | 0.7 | 1.4 | approach angle above which a hit is head-on (a bonk) |
| `wallSlideKeep` | 0.8 | 0.5 | 1 | fraction of the along-wall speed kept just under `wallBonkAngle` |

- Measured on the greybox at 8 m/s: a 0.1 rad approach keeps 6.09 of 6.31 m/s, and the minimum clearance is 0.316 m. A 0.6 rad approach keeps 4.97 of 6.96 m/s. A 1.0 rad approach keeps 3.17 of 7.33 m/s. A 1.1 rad approach bonks.
- Cost: on the BeltLine level the ring and the slide take about 16 ground samples per tick (25 ms for 1200 ticks in Node).
- State: `wallSlide` is true on a tick where the skater slid. The controller stays pure and deterministic.
- Not done: real skaters have not reviewed the feel of the slide (AGENTS.md). The two constants are first guesses.

## 2026-11-03: The building source file (#88)

- Decision: each building in a level has one record in `data/buildings/<level>.json`. The record has the name, the address, the height, the floors, and the facade. Each fact has a `value`, a `source`, a `confidence` (`high`, `medium`, `low`, or `none`), and a `ref`. `scripts/building-sources.mjs` writes the file and `data/buildings/<level>.report.md`. `scripts/build-block.mjs` takes each height from the file, and stops with an error when a building has no record.
- Addresses: the open-data-atl catalog has a City of Atlanta address layer, "Official Address Points" (`dpcd-0a5785b3466a46c7a256f7fa9d628afd-0`, `https://gis.atlantaga.gov/dpcd/rest/services/AdministrativeArea/AddressPoint/MapServer/0`). `scripts/city-addresses.mjs` caches the 4455 current points in the box in `levels/beltline-eastside/raw/city-addresses.json`. A building gets the city address of the points inside its footprint. When one city address agrees with the OSM `addr:*` tags, the record uses that one; otherwise it uses the address with the most points. The OSM `addr:*` tags are the fallback. The tax parcel layer (25) is not used: it has owner names, and it adds no fact that the address points do not have.
- Result on `beltline-eastside` (1042 buildings): 813 city addresses, 51 OSM addresses, 178 with no address. 35 buildings have a city address and an OSM address that do not agree; the report lists them. The source file uses the city address for them.
- Heights: no City of Atlanta layer in the catalog has a building height. The zoning `HEIGHT` field is a limit, not a measure, so it is not used. The height order does not change: a researched override, the OSM `height` tag, the OSM `building:levels` tag, Overture (capped for small types), then the type default. 110 buildings keep the type default; none of them has an OSM tag or an Overture value.
- The M1-03 status line "1024 of 1045 heights are defaults" was out of date. The level on `main` already had 111 defaults of 1042, because the Overture heights were in the build.
- New override: FORTH Hotel (`w1229184074`, 800 Rankin St NE), 16 stories from Time Out (`https://www.timeout.com/atlanta/hotels/forth-hotel`), 52.2 m (was the 20 m hotel default). One height covers the full footprint, so the low part of the footprint is too tall. This is the only height change in the level.
- Facade: OSM has no `building:material` tag on this level. The facade fact is the game style from `chooseStyle` (source `style-rule`, confidence `low`). It is a game choice, not a surveyed material.
- Floors: 19 from OSM, 5 from research, and 1018 estimates from the height (confidence `low`).
- Level data: the rebuild changes the FORTH Hotel height and adds `stats.buildingSources`. The offline rebuild test fixture (`levels/beltline-eastside/level.json`) changes on purpose.

## 2026-11-03: First load on a phone (#74)

- Rapier WASM as a file: `@dimforge/rapier3d-compat` inlines its 3 MB WASM as base64 in `rapier.mjs`. The Vite plugin `tools/vite/rapier-wasm-file.js` swaps the base64 bytes for the URL of `rapier_wasm3d_bg.wasm`, which the same package ships. The build stops if the pattern does not match exactly once. The dev server does not prebundle Rapier (`optimizeDeps.exclude`), so the URL works in dev too. No new dependency.
- Bundle: `main.js` goes from 4,541 kB (1,742 kB gzip) to 437 kB (113 kB gzip). The WASM is 3,082 kB (1,188 kB gzip). Vercel compresses `application/wasm` (https://vercel.com/docs/compression).
- Early downloads: the physics WASM and the skater GLB start at the top of `src/main.js`, in parallel with the level JSON. `fetchSkaterModel()` reports the GLB bytes to the load screen. A test that started the GLB after the physics gave the same first frame and a later skater, so both start at once.
- Load screen: plain markup and inline CSS in `index.html`, so it shows at the first paint. `src/ui/loader.js` (pure part tested) moves the bar for the level, the physics, and the skater bytes, and fades the screen out after the first game frame.
- Check: `npm run loadcheck -- --gpu` serves `dist/` with `vite preview`, gzips `.wasm` as the host does, and opens the BeltLine level as a Pixel 7 on Fast 4G (9 Mbps, 60 ms) with a 4x CPU throttle. It prints the startup marks (`atl:level`, `atl:meshes`, `atl:scene`, `atl:physics`, `atl:world`, `atl:first-frame`).
- Result, 3 runs each, back to back, machine GPU, load average about 30:
  - Before: first game frame 5,943–6,023 ms, skater 8,893–8,957 ms, 5.51 MB, no load screen.
  - After: first game frame 5,806–5,921 ms, skater 6,351–6,457 ms, 5.08 MB, a load screen at about 0.2 s.
  - With the phone skater (1024 px), load average about 32: first game frame 5,527–5,777 ms, skater 5,658–5,878 ms, 4.00 MB.
- The 4 s target is not met. The marks show the path: `buildGeoMeshes` takes about 2.8 s of main-thread CPU at the 4x throttle, and the physics then waits about 1.1 s for the WASM compile. Next step: build the level meshes at build time or in a worker (#98).
- Phone skater: `assets/skaters/<name>/skater-1024.glb` has a 1024 px base color in place of 2048 px, with the same mesh, rig, and clips (William approved the `npx @gltf-transform/cli@4.1.1` step). Nia goes from 2,735,736 to 1,598,396 bytes, and Marcus from 2,071,416 to 1,493,828 bytes. A phone screen (the `isPhone()` test of the phone tier) or `?quality=phone` loads it, and `?quality=high` keeps 2048 px. The resize decoded the Draco meshes, so a second step compressed them again with the M1-01 quantization. The provenance files record both commands.

## 2026-11-03: The toon material keeps the face decal of Nia

- Problem: `toonSkater()` replaced the face decal material that `attachFace()` adds in `loadSkaterModel()`. The shader key went from `skater-face` to `skater-toon-rim`, so the decal eyes and mouth did not show with `?toon=1` (the default).
- Decision: `toonMaterial()` keeps the `onBeforeCompile` hook of the source material. The source hook runs first, then the rim hook. The shader key is `skater-face+skater-toon-rim`. A material with no hook keeps the key `skater-toon-rim`.
- Why a chain and not a new order: `attachFace()` runs in the loader and returns the `face.set()` handle. A chain keeps the loader and `toonSkater()` as they are, and it works for each future hook on a GLB material.
- The decal writes `diffuseColor` at `map_fragment`, and the rim reads it at `emissivemap_fragment`. Thus the rim also lights the decal colors. The toon shader has no roughness or metalness chunks, so those two decal lines do nothing there. The normal line works, because the toon material keeps `normalMap` (#60).
- Test hooks: `window.__atl.skaterModel.holdFace(eyes, mouth)` holds one face state, `freezePose(true)` stops the clips, and `materialKey` gives the shader key. The Playwright test `e2e/skater-face.spec.js` stops the idle clip, because the clip moves the head and changes the pixels with no decal.
- Evidence: `reports/toon-face/`.
- Review fix: `KEPT` also has `depthWrite`. For glTF alpha blend, GLTFLoader sets `transparent: true` and `depthWrite: false`, and the toon material now keeps both.
- Review fix: `toonSkater()` adds no outline hull to a skinned mesh with a transparent material, because the opaque hull shows through the mesh. Nia and Marcus have only opaque materials, so their hulls do not change.
- Review fix: the chained hook calls the source hook with the source material as `this`, so a hook that reads `this.userData` keeps its state. The rim state stays in `userData.rim` of the toon material.

## 2026-11-03: Phone layout: hints, HUD, credit, and landscape camera (#73)

- Hints: the start hint names the device ("Tap to start the beat" on touch). The developer hints (H for the colliders, `?view=orbit`) show only with `?dev=1` or `?debug=1`.
- HUD pills: each HUD text sits on its own dark pill (`--hud-pill`, black at 82%). The text keeps a WCAG contrast of 4.5:1 or more over a white or a black scene. The combo text uses a lighter pink (`#ff80c4`), because the brand pink gave 4.25:1 on the pill over white. All HUD text is 14 px or larger.
- Compact layout (`@media (max-width: 600px), (max-height: 500px)`): one top line with the short credit "© OpenStreetMap contributors", the score and the HUD column on the left, the beat pulse in the middle, and a smaller skater select on the right. Every position adds the safe-area inset.
- Credit: on a compact screen a tap on the short credit shows the full attribution text (OpenStreetMap, ODbL, Overture, USGS). A desktop shows the full text, as before.
- Review fix: the short credit sits on the dark pill, so the white text keeps 4.5:1 or more. It is 24 px high, the WCAG minimum for a tap target. A keyboard user can focus it, and `aria-controls` points to the full text. A tap or a click removes the focus, so the Space key still jumps.
- Landscape camera: a landscape screen 500 px high or less gets a 42 degree vertical field of view in place of 60 (`fovFor()` in `src/ui/layout.js`). The skater is about 1.5 times as tall, and the test measures at least 15% of the screen height at 844x390.
- Tests: `e2e/phone-layout.spec.js` checks at 390x844 and 844x390 that no item overlaps another with the longest HUD (a 3-move combo, the pending score, a move tag, and the balance meter), the font sizes, and the contrast.
- Not done: a fullscreen button and an orientation hint (MOB-9). A reduced-motion option (MOB-11). A shape cue for "style ready" (MOB-12). The skater select still reloads the page (MOB-13).
- Not verified: iOS Safari (WebKit is not installed) and a real notch or home bar.

## 2026-11-03: The camera tests check ticks, not frames

- Problem: two tests in `e2e/camera.spec.js` failed at a load average of about 20 to 60, on `main` too. They are "the follow camera keeps the skater on screen for a whole lap" and "the follow camera rides the quarter pipe without snapping or flipping". The recorder samples once every N render frames. A slow frame loop gives fewer frames, so `samples.length > 20` and `onRamp.length > 20` failed (11 to 20 seen). Each slow frame also carries up to 5 simulation ticks, so the camera jump per frame went over 1 m (1.46 m seen).
- Decision: the two tests sample every frame (`recorder.start(1)`) and check simulation ticks:
  - The largest tick gap between two samples is at most 5 (`maxStepsPerFrame` in `src/sim/fixed-step.js`), and the samples cover the lap less 10 ticks. Thus the off-screen check sees every rendered frame.
  - The on-ramp samples cover at least 80 ticks. The skater is on the ramp for about 95 ticks.
  - The camera jump limit is 1 m per tick, not per frame. The bug that this check found was a 12 m jump in 1 tick.
- Why not a loose gate: the intent does not change. Each frame that the player sees is checked for the skater on screen, and a camera snap still fails. Only the count of frames no longer depends on the machine.
- Game code: no change. `src/main.js` and the recorder stay as they are.
- Evidence: at a load average of 37 to 39, the old spec failed 4 of 4 runs (17, 19, 14, and 14 samples). At a load average of 120 to 45, the new spec passed 20 of 20 tests with `--repeat-each 5`.

## 2026-11-03: Score ceiling and move balance (#75)

- Problem: the multiplier was equal to the link count, with no repeat decay and no cap. A combo of n links of p points banked n × n × p. A held dance kept the combo open, so 120 s of one input held more than 1,400,000 points (GP-2 in `production/audits/2026-11-playability/fun-gameplay/FINDINGS.md`).
- Repeat decay: in one combo, the same move name earns 100 %, 50 %, then 25 % of its points (`COMBO.repeatDecay`). A repeat past the end of the list earns 0 points and does not raise the multiplier. The decay starts again in each new combo. The key is the move name, so each dance in the Q list and the E list counts as a different move.
- Multiplier cap: the multiplier is the count of links that earn points, from 1 to 10 (`COMBO.maxMultiplier`).
- Grind rate: `COMBO.grindPerSecond` goes from 60 to 300. The best dance (spin) earns 160 points in 0.6 s, or 267 per second. A grind earns `100 + 300 × t` points, which is more than 300 per second for each length `t`.

  | Grind | Old points (per second) | New points (per second) |
  |---|---|---|
  | 1 s | 160 (160) | 400 (400) |
  | 3 s | 280 (93) | 1,000 (333) |

- Ceiling: `src/sim/skate/balance.test.js` replays the three degenerate inputs from `fun-gameplay/balance-sim.json` for 120 s on flat ground. The test fails if the banked score plus the open combo is 25,000 points or more.

  | Input (120 s) | Links | Old points | New points | New multiplier peak |
  |---|---|---|---|---|
  | Push 1 s, then hold W+Q (`holdQLate`) | 99 | 1,470,150 | 789 | 3 |
  | Hold W, Q and E in turn each 1.2 s (`altQE`) | 148 | 3,432,120 | 21,380 | 10 |
  | Hold W, Space every 0.7 s (`hops`) | 171 | 1,462,050 | 264 | 3 |

- `altQE` stays the highest, because the Q and E lists have 8 dance names. The ceiling for one combo with only dances is 8 names × 1.75 × the dance points × 10. A grind, an air and the dances in one combo give more.
- Also: `comboTick` now reads the link window from its `k` argument (GP-10).
- Not verified: real skaters have not reviewed the balance. No human played the new numbers.

## 2026-11-03: The window rooms keep their look when the camera turns

- Problem: the windows on the BeltLine buildings flickered. The room hash in the facade shader (`src/render/geo-view.js`) used the view-space normal. Thus each camera turn gave a room a new color, light, blind, and furniture.
- Decision: the vertex shader makes a seed for each wall face from the model-space normal (rounded to 1/8) and the wall plane distance (rounded to 1 m, mod 97). A `flat` varying sends it to the fragment shader, so all pixels of a wall get the same exact value. The seed does not change with the camera.
- Second change: the blind slats (40 for each floor) fade to their mean where a slat is under about one pixel, so far blinds do not shimmer.
- Effect: two parallel walls of one building at the same plane distance (rounded) get the same rooms. This is rare and does not flicker.
- Shader cache key: `facade-v5`.
- Test: `e2e/window-rooms.spec.js` turns the fixed camera in place by 0.9 degrees and maps each pixel to the first frame. For a pure rotation the mapped pixel sees the same world ray. With the fix, 21 of 53568 pixels changed (0.04%). With the old shader, 2696 of 53568 pixels changed (5.03%), and the test failed. The limit is 0.5%.
- Not changed: the ink lines on thin far ledges (`src/render/post.js`) can still shimmer a little.

## 2026-11-03: The minimap (#86, #108)

- Decision: the minimap is a 2D canvas, not a second 3D render. `src/ui/minimap.js` draws the level one time to a base image: the park areas, the strips (sidewalk, street, path, and the trail last), and the building footprints. Each frame draws only the base image part around the skater, with a move and a turn, then the landmark icons and the skater arrow.
- Pure math: `src/ui/minimap-math.js` converts world coordinates to map pixels (`worldToMap`), makes the view transform for north up and heading up (`viewTransform`), and finds the icon points (`mapLandmarks`). Vitest tests it in `src/ui/minimap-math.test.js`.
- Base image: 1 px per meter, and the largest side is 2048 px or less. The Eastside level gives 971x1946 px. The view shows 240 m across.
- Draw cost: the map draws again only when the skater moves by 0.25 view pixels or more, or turns, or the mode changes (`needsRedraw`). A still skater gives no draws.
- Icons: the landmark buildings of `src/level/geo/landmarks.js` get a gold disc with initials ("PCM", "KSM"), and their footprints are gold. Each named park gets a green triangle. The skater is a white arrow. The trail is the widest line (9 m or more). Thus no item shows by color only. The canvas has `role="img"` and an `aria-label` that names the level, the mode, and the icons.
- Controls: the "N" button and the N key change north up and heading up. In heading up, an "N" mark on the edge shows north. The "×" button and the M key hide the map, and a "Map" button shows it again. The choice stays in `localStorage` (key `atl.minimap`). `?minimap=0` leaves the map out, and `?minimap=north` or `?minimap=heading` sets the mode.
- Layout: a desktop shows a 180 px map in the bottom right corner. The key help line on the bottom left gets a max width, so the map does not cover it. A touch screen shows the map in the top right corner under the skater select. A compact screen shows it 76 px from the top, with a size of `clamp(72px, 100vh - 268px - safe areas, 120px)`, so it ends above the touch buttons. Every position adds the safe-area inset.
- Only a geodata level has the map. The greybox has no footprints or trail.
- Tests: `e2e/minimap.spec.js` checks the trail pixels, the arrow, the icons, the keys, the saved choice, no draws for a still skater, and no overlap with the touch controls, the HUD, the credit, or the skater select at 390x844 and 844x390. `e2e/phone-layout.spec.js` also lists the map in its overlap check. Screenshots: `e2e/__screenshots__/minimap-desktop.png`, `minimap-desktop-close.png`, `minimap-phone-portrait.png`, and `minimap-phone-landscape.png`.
- FPS: not verified against the 55 FPS gate. At a load average of 15 to 19 (other sessions on the same machine), `npm run playtest:beltline` gave a median of 29.9 FPS with `?minimap=0` and 29.9 FPS with the map. Thus the map adds no measurable cost, but the gate run must be done again on an idle machine. Reports: `reports/playtest-beltline-eastside-2026-11-04-01-11-17.json` (no map) and `reports/playtest-beltline-eastside-2026-11-04-01-12-03.json` (map). In the browser, one map draw took 0.1 ms or less (p95 of 300 draws), and the base image took 3.5 ms one time.

## 2026-11-03: The far terrain uses the mesh bounds, not the tile square (#87)

- Problem: on the low tier, the coarse far terrain covered Nia to the waist at the BeltLine spawn. With `?farterrain=0` she showed in full.
- Root cause: `buildGeoMeshes()` puts an item in the 125 m tile of its first point. A long strip runs far out of that tile. The far mesh of tile `1,-3` spans x -153 to 361 and z -375 to 794, and its trail runs under the spawn (337.07, -1.3). `update()` measured the distance to the 125 m tile square, which is 264 m from the spawn. Thus it showed the coarse drape of that trail at the spawn. The coarse drape follows a 16 m terrain and sits above the exact ground that the physics uses.
- Decision: `update()` measures the distance from the camera to the x/z bounds of the near and far meshes of the tile (`meshBounds()`, `unionBounds()`, `boundsDistance()` in `src/level/geo/geo-mesh.js`). A tile shows its far mesh only when no vertex is within `FAR_TERRAIN_DISTANCE` (60 m) of the camera.
- Why not a render order or a depth offset: the drape really sits above the near ground. A draw order change hides the symptom at the spawn but not on other slopes.
- Cost: a tile with a long strip stays near for a longer distance. At the spawn, more than half of the tiles still use the far mesh (Vitest checks this).
- Test hook: `window.__atl.level.terrainLod` gives `{ tiles, far, nearestFar }`. `nearestFar` is the distance from the camera to the nearest far tile.
- Tests: `src/level/geo/geo-mesh.test.js` checks the bounds and tile `1,-3`. `e2e/far-terrain.spec.js` opens the spawn on the low tier, checks `nearestFar > 60`, and saves `e2e/__screenshots__/far-terrain-spawn-low.png`. Not verified: the `nearestFar` check against the old distance test. The old `geo-view.js` has no `terrainLod` hook, so the spec fails there before that check.
- Evidence: `reports/far-terrain/spawn-low-before.png` and `reports/far-terrain/spawn-low-after.png`.

## 2026-11-03: Street-sign names from the City of Atlanta centerlines (#78)

- Problem: the audit (#65, GEO-1 and GEO-4) found sign names that do not match the city data. Two signs said "Closed Lake Ave", an OSM mapper note on way 586825917.
- Source: the City of Atlanta street centerlines, open-data-atl catalog `atl-street-centerlines`. `scripts/city-streets.mjs` writes `levels/beltline-eastside/raw/city-streets.json` (199 segments, fetched 2026-11-03). The build runs offline after the fetch.
- Data model: the strip `name` stays the OSM name (ODbL data). The build adds `signName` (the name on the sign) and `nameSource` (`city`, `reviewed`, or `osm`) to each named street strip. The level attribution adds "Street names: City of Atlanta Department of City Planning".
- Rules (`scripts/street-names.mjs`), in this order for each named street strip:
  1. A city line within 40 m has the same name. The sign uses the OSM name.
  2. A city line within 40 m has the same name without the quadrant, or a spelling one letter apart. The sign uses the city label.
  3. The OSM name is in `REVIEWED`. The sign uses the OSM name.
  4. One city line within 15 m runs along 60% or more of the strip. The sign uses the city label.
  5. No city line matches. The OSM name is the fallback, with `nameSource: "osm"` and no `signName`. A sign does not show a fallback name. The crosswalks at that intersection stay.
- Capitals: the sign keeps the OSM capitals where the words are equal. Thus "Ralph McGill", not the city "Ralph Mcgill", and "Ponce de Leon", not "Ponce De Leon".
- Reviewed name: "John Lewis Freedom Pkwy NE". The city renamed Freedom Parkway in 2018, but the city layer still has "Freedom Pkwy North NE" and "Freedom Pkwy South NE". The audit confirms the new name.
- Changed sign names (old, then new):

  | Old name | New name | Rule | OSM ways |
  |---|---|---|---|
  | Closed Lake Ave | Brickworks Cir NE | 4 | w586825917 |
  | Brickworks Cir | Brickworks Cir NE | 2 | w218549750, w218549751, w218549752, w586825916 |
  | Bishop Way NE | Bishops Way NE | 2 | w243830594 |
  | Austin Ave NE | Lake Ave NE | 4 | w9246448 |
  | Ralph McGill Blvd | Ralph McGill Blvd NE | 2 | w28688645, w630643907 |
  | Patterson Way NE | Patterson Way | 2 | w232548873 |
  | Inman Ln | Inman Ln NE | 2 | w211062133 |
  | Inman Way | Inman Way NE | 2 | w211062141 |
  | Irwin Pl | Irwin Pl NE | 2 | w243830604 |
  | Kendall St | Kendall St NE | 2 | w93212526 |
  | Montag Cir | Montag Cir NE | 2 | w9239208 |
  | Village Pkwy | Village Pkwy NE | 2 | w562435149, w562435152, w93727868 |
  | Randolph St NE | Glen Iris Dr NE | 4 | w41545411, w41545414 |
  | Rankin St NE | Dallas St NE | 4 | w1229184077 |
  | Dallas St NE | Morgan St NE | 4 | w1466674340 |

- The last 3 rows are short OSM pieces on the same line as a longer city segment with the other name. The city layer puts the name change at a different node than OSM. The city layer is the source, so the city name wins.
- OSM fallback names with no sign: Prospect Way NE (w232548874), Garden Park Dr (w182470294), North Angier Ave NE (w1187794330), and Dallas St NE (w496236757). The city layer has no line near these strips. Ford Pl NE (w9277776) is a service road and has no sign in any case.
- Result: 95 signs before, 88 after. 24 old corner pairs went and 17 new pairs came. Examples: "Brickworks Cir / Closed Lake Ave" and "Closed Lake Ave / West Ashland Ave NE" became one sign "Brickworks Cir NE / West Ashland Ave NE". The false corner "Ralph McGill Blvd / Ralph McGill Blvd NE" became "Ralph McGill Blvd NE / Fortune St NE". "Austin Ave NE / Elizabeth St NE" became "Elizabeth St NE / Lake Ave NE".
- Test: `scripts/street-names.test.js` checks every sign name of the level against the city labels. Only a name in `REVIEWED` can differ. It also checks each rule on small fixtures. The byte-for-byte rebuild test in `scripts/build-block.test.js` covers the new raw file.
- Not done: the sign blades are still too small to read on a phone (GEO-5, #24).

## 2026-11-03: Goals, the run timer, and the results screen (#15)

- A run lasts 2:30 of sim time (`RUN_TIME = 150`). The clock counts fixed-step ticks, not wall time, so a slow frame does not shorten the run.
- When the time is out, an open combo can finish. The run ends when the combo banks or bails, or 10 s after the time (`overtime`). This is the THPS rule: the last combo counts.
- After the end the skater gets no input and rolls to a stop. The results screen shows. Enter or "Skate again" starts a new run. `resetSkater()` and `runScript()` also start a new run, so the old tests keep a full clock.
- `?run=free` turns the timer and the goals off.
- The goal module is `src/sim/skate/goals.js`. It is pure and reads the run. It does not change the score, the repeat decay, or the multiplier cap of #75.
- The goals are data per level: `src/level/goals.js` for the greybox, and `levels/beltline-eastside/goals.json` for the Beltline. The level build does not write `goals.json`. Each level has 5 goals: a score target, a combo target (one banked combo), 3 fact cards, and 2 named gaps.
- The medal comes from the score only: bronze, silver, and gold thresholds in the goal data. `computeResults(json, def)` makes the medal and the goal list from the run JSON only (`goalsJson`). The Playwright test compares the screen with that function.
- A named gap is a circle zone in x and z. The skater must be in the air inside the zone, then land with no bail, after 0.2 s of air or more (the same minimum as a scored hop). Optional `from` limits the take-off kind. Optional `landing` is a second zone for the landing point.
- Greybox gaps: "Plaza Stair Gap" (over the 4 stairs, land on the sidewalk past them) and "Quarter Pipe Air" (air off the ramp). Beltline gaps: "Freedom Parkway Underpass Hop" and "Stone Mountain Trail Bridge Hop". Both are hops on the trail under the real bridges (OSM strips with `bridge: true`). The Beltline level has no rails yet, so a gap there is a hop.
- Fact cards: the goal module reads only a count. `main.js` keeps a set of card ids. The fact cards of #17 must call `collectFactCard(id)` in `main.js` (also `window.__atl.goals.collectCard(id)`). A second call with the same id counts once. Card content and placement are for #17.
- The results panel sits under the minimap (z-index 4 under 5) and leaves the minimap column free: 212 px on the right on a wide screen, 146 px on each side on a compact landscape screen, and 212 px at the top on a phone in portrait. The touch controls hide while the panel shows. The replay button is 48 px high.
- The HUD timer sits next to the score on its own pill. It turns yellow for the last 10 s.
- The targets and the medal scores are first guesses. Nobody played them for balance, and real skaters have not reviewed the goals.

## 2026-11-03: Fact cards from the open-data-atl API (M1-07, #17)

- Each level can have a `facts.json` next to its `level.json`. The BeltLine level has 3 cards on the Eastside Trail. Each card names a dataset, one `query_dataset` input, and a one-line template. `level.json` does not change, so the byte-for-byte rebuild test does not change.
- The client is `src/facts/client.js`. It calls `POST /api/tools/query_dataset` on `https://agenticatl.ai`, fills the template from the rows, and runs the content review. The `fetch` function is injected, so Vitest and Node use the same code.
- Offline fallback: `src/facts/fixtures/beltline-eastside.json` holds the recorded responses. The game shows the fixture text at the first frame. A live text replaces a card text only when the live call works and the text passes the review. The game never waits for the network.
- The open-data-atl site sends no CORS header. Thus a browser on another origin cannot read the live response. The dev server proxies `/oda-api` to the site. A production build calls the site directly, and the browser blocks the call, so a production build uses the fixture until the site allows the game origin. This is a follow-up for the open-data-atl repository.
- Playwright uses the fixture: with no `?facts=` parameter, a browser with `navigator.webdriver` set uses the fixture. `?facts=fixture`, `?facts=live`, and `?facts=0` set the mode. The e2e test checks that no request goes to the site.
- Content review (AGENTS.md political rules), applied in code and by hand:
  1. The client does not query the crime, pedestrian crash, or traffic counter datasets.
  2. A card text with a crime, police, danger, decline, or stigma word fails the review.
  3. A card text is one line of 110 characters or fewer.
  4. Each card links to its dataset page on the open-data-atl site.
- The 3 cards, reviewed by hand on 2026-11-03:

  | Card | Text | Dataset |
  |---|---|---|
  | eastside-neighborhoods | The Eastside Trail links 3 neighborhoods here: Inman Park, Old Fourth Ward and Poncey-Highland. | atl-neighborhoods |
  | freedom-park | Freedom Park covers 124 acres of city park land. | atl-parks |
  | marta-rail | Inman Park-Reynoldstown MARTA rail station is within a mile of the trail. | marta-rail-stations |

- **Update 2026-11-25 (#372).** Owner decision of 2026-11-24 (#23): Skate ATL and agenticatl.ai are separate products. The game has no link to agenticatl.ai and sends no request to it. This replaces the live call, the `/oda-api` dev proxy, and item 4 of the content review above:
  - The game uses only the recorded fixture, in dev and in production. There is no live mode. `?facts=0` removes the cards; every other `?facts=` value (also the old `?facts=live`) uses the fixture.
  - Item 4 now reads: each card links to the public City of Atlanta source of its dataset. `citySourceUrl()` in `src/facts/client.js` takes the source URL that the fixture recorded and removes the `/query` part, so the link is the ArcGIS layer on `gis.atlantaga.gov`. A source URL on another host gives no link: the pop-up then shows the source name only.
  - The 3 BeltLine cards link to `https://gis.atlantaga.gov/dpcd/rest/services/OpenDataService1/FeatureServer/<n>`, with layer 3 (Neighborhoods), 26 (Parks), and 28 (MARTA rail stations).
  - `scripts/fetch-facts.mjs` can still record the fixture again, offline from the game. The `query_dataset` call moved to `scripts/facts-query.mjs`, which the game does not import. `ODA_SITE=<origin>` sets the site origin.
  - Guards: `scripts/no-agenticatl.test.js` (Vitest) fails when the string `agenticatl` is in a fact card, in `src/`, in `index.html`, or in `vite.config.js`. `e2e/fact-cards.spec.js` fails when a fact card or a network request names agenticatl, also with `?facts=live`.

- Collection: the skater collects a card within 2.5 m in the ground plane and 4 m in height. A card adds 250 points to the banked score, outside the combo, so a bail does not lose them. The pop-up shows the text for 2 s and does not pause play. The values are in `FACT_CARDS` in `src/sim/fact-cards.js`.
- Run state: `run.cards.count` is the number of cards collected in this run, and `window.__atl.facts.collected` gives the same number. The goal list (#15) reads it. A new run (`resetSkater`) starts at 0.
- Layout: a desktop shows the pop-up at the top middle, between the HUD column and the skater select. A phone in portrait shows it under the minimap. A phone in landscape shows it narrow, between the touch stick and the buttons. The e2e test checks for no overlap at 1280x720, 390x844, and 844x390.
- To record the fixture again, run `node scripts/fetch-facts.mjs`. Then review the printed texts by hand before you commit.
- The greybox level has no cards, because it is not a real neighborhood.

## 2026-11-03: Landmark signs and mural words (#79, #80)

Audit #65 found four problems: GEO-2, GEO-3, GFX-4, GFX-5, and EDU-2.

### Krog Street Market letters (GEO-3, GFX-4)

- Cause: the north wing of the Krog Street Market footprint (`r5413435`) goes 6 m east of the main east wall. The model stood 5 m south of that wing, so the wing box covered the right half of the "MARKET" card.
- Fix: a "ground" landmark now has `model.front` (the box in front of the wall that the model fills). `landmarkPlacements()` tries the anchors best first and takes the first one whose front box is out of every building box. The model also turns square to the wall (yaw 1.474 rad, not 1.571 rad), because the east wall is not exactly north-south.
- Result: the model moved 8 m south, from z = 849.2 to z = 857.2. "KROG STREET MARKET" reads in full.
- The letters face east, to the parking drive, as in `landmarks/krog-street-market/ref/reference.jpg`. The Eastside Trail is 110 m west, on the other side of the building and Krog Street. Thus the letters read in full from the parking drive, not from the trail. A change of the facing needs a new photo, and is not part of this fix.

### Ponce City Market rooftop sign (GEO-2)

- The sign now stands 45 m west of the tower and 12 m south of it, and faces south. Before, it stood on the east edge and faced east.
- Sources (Wikimedia Commons). Both photos look north from Historic Fourth Ward Park:
  1. "Ponce City Market from Historic Fourth Ward Park", Tyler Lahti, 2020, CC BY-SA 2.0. https://commons.wikimedia.org/wiki/File:Ponce_City_Market_from_Historic_Fourth_Ward_Park.jpg (this is also `landmarks/ponce-city-market/ref/reference.jpg`).
  2. "View of Ponce City Market across the stormwater detention pond at Historic Fourth Ward Park, December 2015", Marc Merlin, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:View_of_Ponce_City_Market_across_the_stormwater_detention_pond_at_Historic_Fourth_Ward_Park,_December_2015.jpg
- A third photo shows the same sign close up: "Ponce City Market large neon sign Midtown, Atlanta, GA", Williamcasey, 2016, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Ponce_City_Market_large_neon_sign_Midtown,_Atlanta,_GA.jpg. It shows the sign on the roof of a lower wing, over the market entrance. This photo does not show the direction.
- The repository keeps no copy of photos 2 and 3. The links and the licenses are the record.
- The offset (45 m, 12 m) is an estimate from the photos, not a survey. The photos show red letters on an open steel frame. The game sign is still yellow letters on a dark panel. That is a different issue.

### Mural words (EDU-2)

- Before, the mural word came from a hash of the building id. 6 of 39 BeltLine murals said "SWEET AUBURN", and "KROG", "PONCE", "INMAN", "O4W", and "OLD 4TH WARD" went on any wall.
- The level has no neighborhood boundaries, so the game cannot know the neighborhood of a wall. Thus the atlas words now name no neighborhood: "DOGWOOD", "FLOW", "STRIDE", "SUNSHINE", "GOOD VIBES", and "SMOOTH" replace the 6 place words.
- "ATL" and "A-TOWN" name the city, and "BELTLINE" names the trail. They stay, because every mural is in the city and faces the trail.
- When the level gets neighborhood boundaries from open-data-atl, a mural can name its own neighborhood.
- Test: `src/render/murals.test.js` checks the words against a list of the neighborhood names near the trail.

### Facade kit over murals (GFX-5)

- Before, sills, storefront piers, and the belt course went through 35 of the murals.
- `muralWalls()` now returns the wall index and the span along the wall. `wallDepth()` puts no sill or pier within 0.3 m of a mural.
- The belt course is one ledge around the building. A cut in that ledge is complex, so on a storefront style the mural now starts above the belt course and the awnings. `BELT` and `awningHeight()` moved to `styles.js`, so the murals and the kit use the same numbers.
- Test: `facade-kit.test.js` samples every kit triangle near a mural every 0.2 m. No sample can be in the box in front of a mural. The test found 35 murals before the fix and 0 after.
- Not done: the 39 murals use 13 atlas cells at 256 px (GFX-6).

### Evidence

- `e2e/landmark-signs.spec.js` saves a screenshot of each sign and checks its pixels. The test fails on the old code (no card colors at the "MARKET" end, and the PCM sign edge-on) and passes on the new code.
- Before and after screenshots: `reports/2026-11-79-80-signs-murals/`.

## 2026-11-03: All props in one BatchedMesh, with an LOD for each prop (#89)

- Decision: the 3392 BeltLine props (trees, lamps, roof units, benches, bins, water towers) are one `THREE.BatchedMesh` (`src/render/prop-batch.js`). Each prop is one instance. With `WEBGL_multi_draw` the batch is one draw call. Three.js culls each instance against the view and the shadow camera.
- LOD: each prop picks LOD0 under `PROP_LOD0_DISTANCE` (60 m), LOD1 under `PROP_DRAW_DISTANCE` (200 m), or hidden, by its own distance from the camera. `setGeometryIdAt()` changes the shape. Before, the center of a 50 m tile picked the LOD for all props in the tile.
- Why not `InstancedMesh`: one instanced mesh for each kind and LOD gives about 34 draw calls (17 kinds), and Three.js culls an instanced mesh as one object, so every instance draws. The merged tiles took 7 to 16 calls. The batch takes 1.
- Wind: the prop material reads the world position from the batching matrix, and turns the world wind move into the template space with the inverse of the matrix (a yaw and a uniform scale). The trees sway as before.
- Normals: a kit template with no normals gets its own computed normals. Before, a tile with one such prop computed the normals of every prop in the tile.
- Unchanged: the colliders (`env.props`), the prop templates, the toon material, and the ink outlines.
- `__atl.level.props` now gives `instances`, `kinds`, `drawn`, and `lod0`. The `tiles` and `lod0Tiles` fields are gone.
- Measured (`reports/prop-perf/`, SwiftShader, 3 runs for each build, load average 9 to 27): the draw calls decrease by 6 to 15 (12% to 54%) on the low and phone tiers. The prop triangles decrease by 8% at the spawn and by 65% on the overview camera.
- Not verified: a decrease of the 90th percentile frame time. The effect is smaller than the run-to-run spread on this harness. Without any props the spawn view still draws 48 calls and 116,816 triangles, so the props are not the main cost of a frame. The phone tier holds a median of 59.9 FPS on all four cameras, before and after. The low tier does not hold 55 FPS at the spawn on either build at this load.
- High tier (ANGLE Metal, with the local markings hang fix on both builds): the draw calls decrease by 12 to 30 (8% to 32%), because the props also draw into the shadow map. The GPU holds 60 FPS on both builds.
- Not measured: a real phone GPU.

## 2026-11-03: The road markings match the street width by the sign name (#78 follow-up)

- Problem: after #123 the high tier (`quality=high`) did not load. `streetIntersections()` now gives the city sign names (`signName`), but `roadMarkings()` still found the street width by the OSM `name`. For a renamed street the width was `-Infinity`, so the crosswalk bars went to infinity. `drapeMesh()` then looped over an infinite range of terrain cells. The low tier has no road markings, so the low-tier tests did not find it.
- Fix: `widthOf()` in `src/level/geo/markings.js` matches `signName ?? name`. `drapeMesh()` in `src/level/geo/terrain.js` skips a triangle with a position that is not finite, so one bad triangle cannot stop the load.
- Measured: the BeltLine markings have 8476 triangles again (3192 with the defect). The high tier loads to 5 frames in 10.4 s in headless Chromium (before: no load in 105 s).
- Tests: `src/level/geo/markings.test.js` checks that each marking position and tile is finite on the real level, and that a street with a city name different from its OSM name gets finite crosswalks. Both tests fail without the fix.

## 2026-11-03: Poly Haven props

- Source: Poly Haven (https://polyhaven.com) has CC0 models, textures, and HDRIs. `docs/assets/polyhaven-shortlist.md` lists the assets that fit the game, the gaps (no cone, bollard, ramp, rail, or sign), and the assets that the political rules keep out.
- Format: a Poly Haven model becomes a toon prop in the format of `assets/kit/street-kit.glb`: vertex colors (COLOR_0), no textures, no materials. The texture gives a few flat colors (k-means), with the brightness range of the kit palette. This keeps the cel look and keeps the files small.
- First prop: `assets/props/painted_wooden_bench/painted_wooden_bench.glb`, 630 triangles, 30,804 bytes. `loadKitTemplates()` loads it. No Draco, because the kit loader has no Draco decoder.
- Not done: the bench is not in a level, and it has no LOD1. The Blender MCP add-on is at protocol 7 (the server expects 15), so its Poly Haven import is off. The models came from the Poly Haven API.

## 2026-11-03: Trees from the City of Atlanta canopy, six species, street rows, and card LOD (#137)

- Source: the City of Atlanta "Urban Tree Canopy 2018" raster (open-data-atl catalog `dpcd-9215c7539c5d4d13bdaf4d4627b020e5-4`). `scripts/city-canopy.py` cuts its zoom 16 tiles to a 2 m grid in level coordinates (`levels/beltline-eastside/canopy.json`, 79,687 bytes). 22.7% of the box is canopy. See `docs/sources.md`.
- Why not tree points: OpenStreetMap has 0 `natural=tree` and 0 `tree_row` in the box (2026-11-03). The catalog has no street tree inventory. Thus the raster gives the position and the crown size of each canopy tree. It does not give the species.
- Species: six toon species in `src/level/geo/trees.js`: oak (willow oak), pine (loblolly), magnolia, crape myrtle, dogwood, and a street tree (red maple). Each has a spring, summer, and fall color (`?season=spring|summer|fall`, summer is the default). A seeded hash picks the species from the mix of the setting (`SPECIES_MIX` in `src/level/geo/tree-placement.js`): street rows, trail rows, parks, and yards.
- Canopy trees: a point each 7 m on a seeded, jittered grid gets a tree when the raster shows canopy there. Outside a park, 60% of the points get a tree, so the parks are densest. The crown radius (3 m to 7 m) is the largest radius that the raster fills to 55%. 3772 canopy trees; Historic Fourth Ward Park and Freedom Park each get more than 30.
- Rows: the trail and sidewalk rows keep their spots from `props.js`, so the lamps, benches, bins, and signs do not move (a test compares them). Each row tree gets a species and a kind from its setting. 209 of the 1887 row trees are left out, because no species and scale keep the clearance rules there. Their spots stay taken.
- Clearance: no trunk on a street, sidewalk, path, the trail, a bridge, or in a building. A crown with its lowest leaves under 2.4 m does not hang over a skate surface. No crown goes into a building. `fitTree()` makes the tree smaller (to scale 0.75) or swaps it for a high-crown tree. The `clear` height of each species is the measured lowest leaf; a test checks it.
- LOD: LOD0 is the full puff tree (under 60 m). LOD1 is 3 crossed cards: a crown silhouette and a trunk, 60 triangles, with normals from the crown center so that the toon ramp shades it round. All trees stay in the one prop batch from #89, so the draw calls do not change. The wind sway works on both LODs.
- The canopy grid is a file of its own, not part of `level.json`. `src/level/levels.js` adds it to the level and adds its credit to the attribution. Thus a rebuild of `level.json` (for example by #131) does not drop it.
- Measured (`reports/trees/`, `scripts/prop-perf.mjs`, before = `origin/main` 4e64481). The draw calls do not change on any tier or camera. Triangles in one frame:
  - Low tier (SwiftShader): spawn 124,874 → 134,138 (+7.4%), overview 113,689 → 115,461 (+1.6%), street 94,921 → 95,525 (+0.6%), park 99,471 → 108,703 (+9.3%).
  - Phone tier (SwiftShader): spawn 164,129 → 173,393 (+5.6%), street 127,344 → 127,948 (+0.5%), park 139,090 → 148,322 (+6.6%). Calls 50, 50, 55 (the test budget is under 80).
  - High tier (ANGLE Metal): spawn 580,605 → 625,181 (+7.7%), street 483,281 → 484,489 (+0.2%), park 582,741 → 601,205 (+3.2%). The GPU holds 59.9 FPS on both builds.
- Not verified: the median FPS of 55 on the harness. The load average was 13 to 23 in every run. Both builds gave the same median (phone spawn, 3 runs: 30 FPS and a p90 of 50 ms on each build). Not measured: a real phone GPU.
- The high tier loads to 7 frames in 11.1 s headless (`scripts/high-tier-check.mjs`, load average about 9).
- Props at load: `levelProps()` takes about 165 ms in node (79 ms before), for 6955 props (3392 before).

- In the level: on the trail, each second pair of benches is the painted bench (`bench_painted` in `src/level/geo/props.js`, solid radius 0.65 m). The BeltLine level has 14 kit benches and 13 painted benches. `loadPropTemplates()` in `src/render/geo-view.js` adds the GLB to the kit templates.
- Not done: the painted bench has no LOD1, so it shows the 630-triangle shape at all distances. The Blender MCP add-on is at protocol 7 (the server expects 15), so its Poly Haven import is off. The models came from the Poly Haven API.

## 2026-11-04: The pbr look, leaf cards, and the art loop (rounds 0 to 2)

- Why: the user wants the city to reach the quality of two Three.js/WebGPU city demos (teleoperator.mindblown.ai, greggman.github.io/gen-city-auto), even if the cel look goes. The F-16 demo uses the same data pipeline as Skate ATL (OpenStreetMap footprints, USGS 3DEP terrain, city tree data, hand-built landmarks), so the gap is in the light, the surfaces, and the content, not in the data.
- The look switch (`src/render/look.js`): `?look=toon|pbr`. The high tier gets pbr; the phone and low tiers keep toon. Pbr: standard materials (roughness for each surface, no metal), an environment map made from the sky dome, Neutral tone mapping, smooth glass in the facade shader, and darker wall bases. AgX was tried first and made the art colors gray. The pbr look has no halftone dots. `__atl.tuneLook({...})` tunes the light from the console.
- Spike result: the light change alone gave a small visual change (`reports/2026-11-04-pbr-spike/`). The gap is the content.
- Leaf cards (`src/level/geo/trees.js` `CARDS`, `src/render/leaf-cut.js`): in the pbr look a near tree gets 18 small quads on each crown puff. The shader cuts 7 leaf ellipses out of each card. The shadow pass and the GTAO normal pass use the same cut, so the cards do not cast square shadows or draw square ink lines.
- Facade variation (pbr only): each window pane gets its own glass tone and roughness, and each floor gets a thin slab band.
- Frame rate, one sample on an Apple M4 Max at the Ponce City Market view: pbr 48.8 FPS, toon 51.2 FPS, both 131 draw calls.
- The art loop (`docs/art-loop/`), after gen-city-auto (MIT): a lab (`src/level/geo/lab.js`, `e2e/lab.spec.js`, `?lab=building&kind=&pick=&labview=`) renders one building at 6 fixed views; a judge agent scores it on 9 criteria; a director agent writes a ranked change list; an engineer agent builds the top changes. The lab moves the camera when a footprint blocks the view, raises the eye over a ground rise, looks at the kit's shop-front wall, and puts the sun shadow box at the camera target in a fixed view (before, the box followed the skater, so a fixed view far from the spawn had no shadows).
- Scores for brick-loft pick 0 (w270469054): round 0 3/10, round 1 4/10, round 2 5/10 (`docs/art-loop/reports/`). Part of the gain in rounds 1 and 2 came from the lab fixes, not the art.
- Not verified: no person looked at the rounds in a browser; the lab has only the day sky; the judge's round 2 regressions (window speckle, near-white grass, dashed cornice) are open.

## 2026-11-04: Art loop round 2 (brick-loft): the shade light, the aprons, and the front wall

- Cause of the blue-gray trim (r1 judge, fix 1): in shade the sky environment map is the only strong light. The sky colors are a saturated blue in linear values (zenith 0.03, 0.27, 0.81), and the ground disc was dark (0x6b6a5c). So the light on a wall in shade had blue / red of about 2.6, and the cream trim got blue / red of about 2.3. The hemisphere light is too weak in the pbr look (0.15 / pi) to be the cause.
- Fix (`src/render/look.js`): the environment map uses a copy of the sky material with 45 % of the sky chroma (`ENV_SKY.saturation`) and a ground disc at the value of a sunlit pavement (`ENV_SKY.ground` 0xa89880), as a stand-in for the warm bounce light. `ENV_LIGHT.wall` is 0.8 and the facade material now uses it, so the shade value of a wall stays within 3 % of the old value. The pbr hemisphere sky color is 0xe6eef6; the toon look keeps 0xcfe8ff. The visible sky dome does not change. The model (`wallSkyLight()`) gives cream in shade blue / red 1.03; `src/render/look.test.js` checks at most 1.05.
- Aprons (`src/level/geo/aprons.js`): a concrete strip of 1.8 m on each wall of a storefront building, and 3.5 m on the front wall, in the sidewalk color, 0.012 m over the ground. The view drapes it and merges it into the surface tiles. It is render-only and on the high tier only (`?aprons=0` turns it off). BeltLine: 4,506 triangles before the drape, 42,374 after.
- Front wall (`frontEdge()` in `src/level/geo/facade-kit.js`): with no street wall, a wall of at least 0.7 of the longest wall with the nearest street (the median of 3 sample lines, before a footprint) wins, then the most open ground. The sign band turns the corner onto a next wall that faces a street or 20 m of open ground. The lab building (w270469054) now has its front on the north wall, which faces the park and the road, not the south wall 8 m from a neighbor.
- Ink (`src/render/post.js`): a crease must hold for 2 pixels, so a face under one pixel wide (a sign band top, a name panel end) does not give a dotted line.

## 2026-11-04: Geometry content on the buildings (relief, crown, roof gear, shop base, walks)

- Why: the user compared the toon and the pbr looks and saw almost no change. The gap to the references is geometry content, not light. This pass adds real relief and street life. It does not change `src/render/look.js`, `src/render/post.js`, or `createGeoLights()`.
- Lintels and heads (`wallDepth()` in `src/level/geo/facade-kit.js`): a stone lintel box (0.08 m out) over each upper window of a brick style. It covers the lintel that the facade shader paints, on the same bay and floor grid. The other styles with sills get a thin head trim (0.05 m out, 0.1 m high). A lintel or a head that does not fit under the cornice and its bed molding (or the eave of a house) is not built. So the top floor of a 2-floor loft has no lintel: the cornice covers the frame top there.
- Stacked cornice: a bed molding (0.09 m, 0.2 m out) under the cornice and a cap step (0.12 m, 0.22 m out) on it, in the depth tiles. The bed molding stays over the mural top (0.6 m under the wall top).
- Crown (`crownPanel()`, judge round 2 fix 5): `crown.step` is 1.6 m. An even wall of 6 bays or more gets a 4-bay panel. A wall with 4 more bays than the panel also gets a 0.5 m step of one bay on each side, so the crown reads as a stepped parapet. The stair bulkhead is painted steel.
- Roof plan (`src/level/geo/roof-plan.js`, new, pure): one seeded plan for each flat roof places the bulkhead, the water tower (at the end away from the bulkhead), the roof units (in rows), and the vent stacks. Each part is square to the long walls, inside the footprint with a clear margin, and 0.6 m or more from every other part. `roofProps()` in `src/level/geo/props.js` takes the units and the tower from the plan (kit GLB kinds). The facade kit builds the vents in the depth tiles. `minRect()` moved to this module; `facade-kit.js` exports it again. BeltLine: 1,118 roof units (before: 657) and 23 water towers (before: 21).
- Shop base (`shopEntrance()`): in the door bay of the front wall, a painted door (the sign color) with a glass light and a trim surround, on a 0.15 m stone step that goes down to the plinth foot. A bronze wall lamp with a warm lantern on each inner pier. All in the depth tiles. A bay narrower than 1.85 m (the glass office) gets no door.
- Door bay and walk (`frontWalk()`, `frontEdges()`): for each bay center of the front wall, a march out along the wall normal finds the nearest street, sidewalk, path, or trail before another footprint (to 6 cm). The bay with the nearest street gets the door. `frontEdges()` now keeps its Map for each level object (a WeakMap), because the kit, the aprons, the props, and the lab use it.
- Walk and curb (`src/level/geo/aprons.js`, judge round 2 fix 1): a 2.5 m walk from the front apron to the street edge in front of the door, 0.025 m over the ground (over a park, under a street). A curb 0.18 m wide and 0.1 m high runs on the outer edge of the front apron (open at the walk) and on both sides of the walk. The walk and the curb are render-only: the skater rolls through the 0.1 m curb.
- Planters (`planterSpots()`, `streetProps()`): the kit planter at scale 0.8 at every second inner pier of the front wall, 1.0 m out, not at the door bay. Each planter has a solid circle (radius 0.6 m, 0.82 m high) in the ground sampler, so it is a ledge. No other street prop stands on a walk. BeltLine: 677 planters.
- Triangle counts on the BeltLine level (`facadeKit()`): building tiles 49,648 before, 51,144 after (budget 60,000). Depth tiles 706,568 before, 1,316,242 after; the largest depth tile 20,866 before, 40,726 after (limit 60,000); the worst sum of depth tiles under 120 m from a camera point 54,382 before, 101,058 after (limit 150,000). The heads (50,766 boxes) are most of the new depth triangles.
- Not done: jambs on the window surrounds (the depth budget), a door bay in the facade shader (the door is geometry in front of the shop glass), colliders for the steps and the curbs, a lintel on the top floor of a 2-floor building.

## 2026-11-04: Real PBR materials, building plinths, a lower sun, and the full map with a baked isometric layer

- **The look.** The user saw almost no difference between toon and pbr. The pbr look now has CC0 normal and roughness maps on the walls (brick, plaster) and the ground (asphalt, slabs, trail, grass), a light ink line (0.3), a color grade (`GRADE` in `src/render/look.js`), a darker ground albedo (`GROUND_ALBEDO`), and a lower, warmer sun (27 degrees, not 54). The toon look keeps its sun.
- **Building bases.** A building on a slope had its ground floor under the uphill ground. `buildingSpan()` in `src/level/geo/terrain.js` now puts the ground floor at the highest ground under the footprint, and a stone plinth fills the walls down to 0.5 m under the lowest ground.
- **Two shader bugs.** The window room hash read the interpolated wall color, so each pixel got a different room (the speckle). The hash now uses the color in steps of 1/32. The ground scans streaked on vertical faces (curb sides); only a face that points up gets them now.
- **The full map (M key).** `src/ui/fullmap.js` shows the whole level over the game, and the game stops. It has two layers: the plan (the minimap drawing) and a 3D layer. M opens the full map now; the × button hides the minimap.
- **The 3D layer.** We learned from Isometric Toronto (iso.sloptoronto.ca): one fixed orthographic camera (30 degrees down, turned 45 degrees) renders the whole level into one image, cut into tiles, so every place is where it is in the city and the tiles join with no seam. We do not use Google 3D Tiles (issue 93 and Google's terms) or a generative model: `scripts/bake-iso-map.mjs` renders our own level with the game renderer (`?view=iso`), and `scripts/iso-pyramid.py` makes the zoom levels. The BeltLine level is 17 x 9 tiles at 0.5 m per pixel, 2.5 MB in all, and bakes in about 25 s on the real GPU (`BAKE_GPU=1`). Bake the map again after a change to the level or the look.

## 2026-11-04: Street lines and curb bands, so the road reads at once

- Why: the user could not tell the sidewalks from the roads, and asked for real street lines. Most streets in the BeltLine level have no sidewalk strip beside them.
- `roadMarkings()` in `src/level/geo/markings.js` now adds 4 marks. It stays pure and render-only, and the view merges it into the surface tiles as before.
  1. A curb band on both edges of every street that is not a service road: 0.3 m wide, inside the street edge, in a color 6 % lighter than the sidewalk (`MARKING_COLORS.curb`). It is 1.2 cm over the street, under the paint (2 cm), so a line on a band does not flicker.
  2. A white edge line (0.12 m) on the main streets and the residential streets. It is 0.3 m in from the inner side of the curb band (0.6 m from the street edge), so a dark gap of asphalt shows between the band and the line.
  3. Dashed white lane lines (3 m dash, 9 m gap) on a main street with 2 or more lanes in one direction. A lane is 3.4 m, so a 14 m street has 4 lanes and a 19.8 m street has 5 (2 in each direction). The level has no oneway tag. A strip with `oneway: true` gets no yellow line and white lines between all lanes.
  4. A white stop bar (0.45 m deep) on the inbound half (the right side of the traffic) of each named arm, 1 m before the crosswalk.
- Divided roads (`medianSide()`): the level has no oneway tag, but John Lewis Freedom Parkway has one strip for each direction. A main street strip is one half of a divided road when 30 % or more of its length runs beside a parallel strip of the same name with a gap of 12 m or less. Such a half gets no double yellow line, a yellow edge line on the median side, and white lane lines between all lanes. On the BeltLine level only Freedom Parkway strips (13) match.
- Cuts: a line stops short of a node with a cross street or with 3 or more street arms (service roads do not count). On an arm with a crosswalk, the yellow line, the lane lines, and the edge lines stop at the stop bar, and the curb band stops at the crosswalk. A curb band elsewhere stops 0.5 m past the cross street edge.
- Curves: each line follows the centerline polyline. The quads of two segments share a miter edge, and a strip joins the next strip of the same street and width with a miter. A quad that folds over itself on the inner side of a tight turn is left out.
- Bridge decks keep only the center line, because the markings follow the ground under the deck.
- Cost on the BeltLine level: 8,416 marking triangles before, 17,280 after, before the drape.
- Not done: a real oneway tag in the level build, curb ramps at the crosswalks, and markings on bridge decks.

## 2026-11-04: Fast travel, a darker asphalt, and a bake with no reload

- **Fast travel** (a play-test aid): on the full map, a click picks a place or an icon, and T or "Travel here" moves the skater there (`src/level/geo/travel.js`, `teleportRun()` in `src/sim/skate/run.js`). The skater lands on the nearest trail, path, sidewalk, or street point, outside every building, at rest. The score stays; the combo ends. It is on in the dev server and off in a production build; `?travel=1` or `?travel=0` sets it.
- **Asphalt and sidewalk** (pbr look): `GROUND_ALBEDO` in `src/render/look.js` is now RGB. The asphalt is darker and less blue, and the slab sidewalk is near its art color, so a sidewalk is more than 3 times brighter than a road.
- **The bake** (`scripts/bake-iso-map.mjs`) runs Vite with no hot reload and no watch of `assets/map/`. The game imports the tiles, so each new tile file reloaded the page in the middle of a bake. A tile also gets 3 tries.

## 2026-11-03: Parked cars and calm traffic (#132)

> **Replaced in part** on 2026-11-23 by "Calm traffic with no collision (#261)". The "Collision" rule below is now true only for parked cars. A moving car is a soft wall: a contact never stops the skater and never knocks her down.

- Decision: cars make the streets read as a living neighborhood. A pure traffic module (`src/sim/traffic/traffic.js`) drives calm traffic on the main streets: John Lewis Freedom Parkway, Ponce de Leon Avenue, North Avenue, and Highland Avenue with North Highland Avenue. A pure parking module (`src/sim/traffic/parking.js`) parks cars along the curbs. `?cars=0` turns all cars off, `?traffic=0` keeps only the parked cars, and `?carseed=<n>` picks another seeded traffic.
- Political rules: a car never hits, chases, or threatens the skater. A car slows and stops when the skater is in its lane ahead (30 m look-ahead), stops 2 m past the 2 m circle, waits 1.5 s after the skater leaves, and then goes on. A hard rule rejects any car move that brings the car body nearer than 2 m to the skater (when the skater is less than 3 m above or below the car, so a car on a bridge over the skater goes on). The kit has no police car, no emergency vehicle, no light bar, and no black and white two-tone.
- Lanes: each main street is a chain of street strips. A chain with an opposite carriageway parallel to it (5 m to 50 m away, on at least 40% of the samples) is one-way, and the opposite carriageway is on the left of the driver (right-hand traffic). This finds the Freedom Parkway carriageways (all 24 ways have `oneway=yes` in OSM, but the level has no `oneway` field). A two-way chain gets one lane in each direction, a quarter of the width right of the center line. A lane end links to the lane back (two-way), into a lane of the same street through the end point (a junction), to the nearest lane start at the level edge, or to its own start.
- Stop rules: a car stops at the stop line before each intersection with a named street (`streetIntersections()`), waits 1.2 s, and goes only when no other car is in the intersection and there is room past it. Thus cars from two streets never meet in an intersection, and a queue never blocks one. Speeds: 9 m/s on the trunk, 7.5 m/s on the secondary streets.
- Parked cars: the level has no `parking:lane` tags and no surface lots. The OSM fetch takes only buildings, highways, parks, and grass, and the raw data has 2 ways with a `parking:` tag. Thus the street width and class decide: a named residential, tertiary, unclassified, or living street 8 m wide or more gets cars on one curb (12 m or more: both curbs), in 30% of the 6.5 m slots. Never on a main street, a bridge, within 14 m of an intersection, within 10 m of the trail or a park path, or within 25 m of the spawn. The BeltLine level gets 503 parked cars.
- Not done: cars in parking lots. A lot needs `amenity=parking` areas in the OSM fetch and in the level build. That is a change to the level pipeline, which other sessions change now.
- Collision: `carGroundSampler()` wraps the level sampler. A point in a car body returns the car top, and the controller treats a rise over `SKATE.maxStep` as a wall, so the skater bonks or slides on a car as on any wall. The jump apex is 0.625 m and the lowest car is 1.45 m, so the skater cannot land on a car. A car more than 2.5 m over the skater (on a bridge) is left out. The props and the camera physics (Rapier) do not change.
- Height: a car takes its height from the street strips only (`streetsOnly()`), because building footprints, sidewalks, and the trail overlap the lanes in the map data. Before this rule a North Avenue car climbed 4.4 m onto a building. A car follows the highest street surface up to one step over its last height, so it rolls up a bridge ramp and stays under a bridge over its street. A car changes height by 0.06 m or less in one step, so a step in the street becomes a short ramp. A parked car gets a pitch from the street heights under its front and its back.
- Data findings for #131 (not changed here): the Freedom Parkway bridge way w29094070 starts 0.84 m above the road near (412, -108), and the terrain under way w219329882 rises 5 m over about 10 m near (-173, 267).
- Car kit (`src/render/car-kit.js`): a sedan, a hatchback, a pickup, a van, and a city bus in the MARTA colors (white, blue band, orange line, no logo, no text). Built in code from flat-shaded blocks, 122 to 182 triangles for LOD0 and 10 to 20 for LOD1. There is no generated model, so there is no `provenance.json`. A `paint` vertex attribute mixes the vertex color toward the instance body color (12 colors), so glass, tires, and lights keep their colors.
- Draw: all cars are one `BatchedMesh` (`src/render/car-view.js`), one draw call, as the props (#89). LOD0 under 70 m, LOD1 under 240 m, else hidden.
- Tests: `src/sim/traffic/traffic.test.js` (lanes, one-way detection, stop lines, determinism, no overlap in an intersection, yield and wait, a skater on a bridge, the 2 m circle for a skater who stands still and for one who skates around, the obstacle sampler, and a bonk with the real controller), `src/sim/traffic/parking.test.js`, and `src/render/car-kit.test.js`. `e2e/cars.spec.js` checks the counts, one draw call, `?cars=0`, a stop for the skater in the browser, and a bonk on a parked car, and saves `e2e/__screenshots__/cars-street.png`, `cars-traffic.png`, and `cars-street-phone.png`.
- Measured (SwiftShader, `scripts/prop-perf.mjs`, 3 runs for each build, `reports/car-perf/low.json`): one more draw call (storefront 13 to 14, overview 48 to 49; the spawn view varies from run to run on both builds). The cars add 160 to 240 triangles on those views, and 1,756 to 2,214 triangles on a street view with 8 to 12 cars at LOD0. The car sim and the car sampler add 0.04 ms to each 1/60 s step.
- High tier (SwiftShader, `/?level=beltline-eastside&quality=high&governor=0&view=fixed`): 5 frames in 8.3 s (before: 9.7 s, load average 32 to 37). Draw calls at the spawn: 177 to 181, because the cars also draw into the shadow map.
- Not done: the camera physics (Rapier) has no car colliders, so the follow camera can clip into a car.
- Not verified: the 55 FPS median. The load average was 16 to 32 during the low-tier run (6 to 20 FPS on both builds), and the phone-tier run did not load in 180 s. Run `scripts/prop-perf.mjs` again on a quiet machine.

## 2026-11-03: NPC skaters on the player controller (#134)

- Decision: the NPC skaters (`src/sim/npc/skaters.js`) ride the same pure skater controller as the player (`stepSkater()` in `src/sim/skate/skater.js`). A pilot turns the NPC state into a controller input on each tick: steer, push, brake, jump, grind, and the two dance buttons. The controller rules do not change.
- Why a pilot and not a fixed input list: an open-loop list (like `src/playtest/trail-script.js`) cannot steer around a player. The pilot is pure and closed-loop. With the same level, specs, and obstacles, it gives the same states, tick for tick.
- Routes: on the BeltLine, 5 NPC skaters ride back and forth on a 280 m window of the trail around the spawn. They keep right and make a left U-turn at each end. On the greybox (`?skaters=1` only, so the greybox screenshot does not change), 2 NPC skaters ride street lines, and one of them grinds the straight rail.
- Tricks: each NPC has a list of tricks on a timetable (jump, groove dance, spin dance). A trick waits for a straight, clear route. A dance waits for the next beat when the beat clock runs, so it starts on the beat. The BeltLine level has no rail splines, so the BeltLine NPCs do not grind. The greybox NPC shows the grind.
- Avoidance: the NPC keeps a lane offset clear of the obstacles 22 m ahead: the player (1.3 m side clearance), the crowd, and the other NPC skaters (0.6 m). It slows to a crawl on a collision course, stops in front of the player or the crowd, and turns around after 1 s held still. An NPC stops only for an NPC before it in the list, so two NPCs cannot block each other.
- The player: the NPCs are not obstacles for the player controller, so an NPC can never end the player's combo. `e2e/npc-skaters.spec.js` checks that a 15 s ride with dances gives the same end position and combo with and without the NPC skaters.
- The crowd: `stepCrowd()` takes an optional list of NPC skaters. The crowd sees them in its look-ahead (it slows down and passes), but not in its overlap test, so a skater never freezes the crowd.
- Models: `parseSkaterGltf()` in `src/render/skater-model.js` parses each GLB once. The player and the NPCs share the parse; each NPC is a `SkeletonUtils.clone()` with its own skeleton and the shared geometry, textures, and clips. Each NPC plays its clips through the player skater view (`createSkaterView()`).
- Outfits: `src/render/npc-skaters-view.js` shifts the hue of the clothes in the base color texture, in the fragment shader, before the toon pass. Nia: the green pants and wristband change; her jacket keeps its color, because it has the hue of her skin. Marcus: the teal jacket, the navy shorts, and the wheels change. Each NPC costs 2 draw calls (the skin and the ink hull) when it draws. The high tier draws the 5 nearest NPCs within 90 m of the camera. The low and phone tiers draw the 2 nearest within 45 m, because a skinned NPC and its hull cost about 36 K skinned vertices on a software GPU (`NPC_DRAW` in `src/render/npc-skaters-view.js`).
- `?skaters=0` turns the NPC skaters off.
- Downloads: the NPCs of one model share one GLB download (`npcBytes()` in `src/main.js`).
- Tests: `src/sim/npc/skaters.test.js` runs each NPC alone for 60 s, the full set for 60 s, the set with the seeded crowd, the set with a player who stands on the trail at three places, and the set with a player who rides the trail. There is no fall, no respawn, and no wall bonk in any run.
- Limits: the closest pass to a player who stands still is 0.94 m (the bodies touch at 0.65 m). The crowd does not stop for a skater, so a crowd NPC can brush a skater that waits (one event in the seeded minute, 0.16 m from the skater center).
- Not verified: the median FPS gate (55). The harness gave 10 FPS with the NPC skaters and 12 FPS without them at a load average of 18 to 23, so both runs fail. `e2e/npcs.spec.js` (a 10 s crowd ride in the follow view) timed out at 30 s with the NPC skaters after a merge of main. Cause: the outfit gives the NPC skin its own shader program, and SwiftShader stalled on the first frame with an NPC in view. The first ride took 16.6 s with the NPC skaters and 11.6 s without them. `warm()` in `src/render/npc-skaters-view.js` now compiles the programs after the NPC models load; the first ride then took 10.06 s, and all 8 rides took 9.9 to 10.1 s (load average 15 to 18). Measure the FPS gate again on a quiet machine.
- Not done: real skaters have not reviewed the NPC moves (AGENTS.md requires it before release). An NPC skater does not give a challenge yet (a later issue).

## 2026-11-04: Street furniture at the OpenStreetMap positions

- Decision: the BeltLine level puts a street prop at each bench, waste basket, bicycle parking, and street lamp that OpenStreetMap maps in the box. These props go before the fixed-interval rows. The fixed rows fill only where OSM has nothing near.
- Source: a second Overpass query in `scripts/build-block.mjs` (`furnitureQuery()`) fetches the nodes with `amenity=bench|waste_basket|bicycle_parking|drinking_water`, `highway=street_lamp`, and `barrier=bollard`. The answer goes to `levels/beltline-eastside/raw/street-furniture.json`, and the query and the time go to `raw/street-furniture-fetch.json`. The fetch of 2026-11-04 (OSM base `2026-11-04T14:19:13Z`) has 57 points: 23 benches (12 with `backrest=yes`), 7 waste baskets, 14 bicycle parking, 5 drinking water, 4 street lamps, and 4 bollards.
- Why a second query: a change to the main query fetches the buildings again. New OSM buildings then have no record in `data/buildings/beltline-eastside.json`, and the build stops. The second cache keeps the building data as it is. Use `--refresh-furniture` to fetch only the furniture again.
- Level data: `level.json` has a `furniture` list. Each point has the OSM node id (`n<id>`), the OSM kind, the level `x` and `z`, and the useful tags (`backrest`, `material`, `capacity`, and others). `stats.furniture` has the count for each kind.
- Kit props (`FURNITURE_PROP` in `src/level/geo/props.js`):
  - A bench with `backrest=yes` is the Poly Haven painted bench (`bench_painted`). Another bench is the kit bench (`bench`).
  - A waste basket is a `bin`. A bicycle parking is a `bike_rack`. A street lamp is a `lamp`.
  - A drinking fountain and a bollard have no kit prop. They get no prop.
- Turn: a bench front faces the nearest trail, path, or sidewalk. A bike rack turns along that way. A lamp arm reaches toward that way.
- Rules: the 2.5 m gap and the open-ground rule stay. When the OSM point is on pavement or too near another prop, the prop moves away from the nearest way, 0.5 m at a time, up to 3 m (`FURNITURE_SHIFT`). The street signs go first, then the mapped props, then the fixed rows, then the canopy trees.
- Fill: the fixed rows put no bench and no bin within 30 m, no trail lamp within 12 m, no sidewalk lamp within 18 m, and no bike rack within 90 m of a mapped prop of the same kind. Each distance is half the spacing of its row.
- Result on the BeltLine level: 43 of the 57 points are props (10 kit benches, 12 painted benches, 7 bins, 10 bike racks, and 4 lamps). 14 of the 43 moved off the pavement. 14 points are refused:
  - 9 have no kit prop (5 drinking fountains and 4 bollards).
  - 4 bicycle parking points are on pavement, and no spot within 3 m is open ground.
  - 1 bench (`n4879429399`) is less than 2.5 m from another prop.
- The reason is the reason at the OSM point. `streetProps(level, sample, report)` writes these counts to `report.furniture` and lists each refused point in `report.refusedPoints`.
- Prop counts with the canopy: before, 27 benches, 16 bins, 0 bike racks, and 696 lamps. After, 49 benches, 20 bins, 10 bike racks, and 700 lamps. The tree count does not change (5450). The fixed bike rack row put no rack on open ground before.
- Attribution: the furniture is OSM data under the ODbL 1.0. The level attribution does not change.
- Tests: `src/level/geo/props.test.js` checks that each mapped point is a prop of its kit kind within 3 m of the OSM point, that each bench faces its way, and that the fixed rows leave the mapped spots to OSM. `scripts/build-block.test.js` checks the query and the point data.

## 2026-11-04: Bridge decks meet their roads (#131)

### Root causes

- The terrain grid is 8 m, not 4 m. A deck end cannot meet the road at the OSM end: the ground there ramps down into the cut under the bridge. The deck end also used the ground height at its center point only. The deck is level across, and the approach road drapes on a ground with a cross slope, so the corners had steps up to 2.87 m (Parkway, (393.8, -43.3)).
- Under the decks the ground was up to 1.49 m above the deck (Parkway), and the slab was straight across a deck that sat on the ground.
- The deck end was square to the deck and the road end was square to the road (up to 10 degrees apart), so wedges of grass showed. The deck had no miter at a turn.
- A sidewalk deck next to a road deck had its own height line, up to 3.9 m lower (Highland Ave NE, south side). The two Parkway carriageways had lines up to 0.8 m apart, side by side.
- The parapets stopped in the road with no end, and the road parapets stood inside the sidewalk decks.
- The markings on a deck were draped on the ground, not on the deck.

### Decisions

- `src/level/geo/bridges.js` (new, pure): each deck goes on past its OSM end along the approach road to a joint J, up to 12 m (one grid diagonal). The run-on stops where the approach bends more than 20 degrees. The approach road mesh stops at J. A deck alongside a wider deck in parallel (a sidewalk, or the second carriageway) is hosted: it uses the line of its host. Ribbons are mitered. `project()` measures along a polyline between miter lines, so the height has no jump on the inside of a turn.
- `bridgeDeck()`: on the span, the line from the ground at J0 to the ground at J1, with the arch. On a run-on the deck blends from that line to the ground on the joint edge. So at J the deck is on the ground, the same as the road. The deck never goes under the ground. A free end on another deck (the footway spur at Ponce City Market) starts at that deck height.
- `gradeBridgeEnds()` (build step, after `raiseEmbankments()`, run twice): the ground goes on the deck line, level across the road, within one grid diagonal of each joint, and blends back over 24 m. Under each span the ground stays 5 cm under the deck line. Along a way that passes under a deck (a street, or the BeltLine trail under the Parkway) the grade sets no height: it only lowers the ground under a span. So no arch grows from a fill, and the trail outside the trail bridge approaches keeps its grade.
- The deck top is one drape on the deck height. The slab is on the straight line, 5 cm under the deck top. Each parapet ends at an end post and a 4 m wing wall that turns 30 degrees out and goes down into the ground. A parapet side inside another deck or in an at-grade way at the deck height gets no parapet. A half disk past each joint fills the wedge between the deck end and the next road. A disk fills the wedge where two roads of one kind meet end to end within 40 m of a bridge. The deck top has a vertex row on the center line, and the deck center lines are draped on the deck height, so the deck top never covers them.
- The deck markings follow the deck (`roadMarkings()` returns them in `deck`, not draped again).
- NPC check: after the merge of main, Kiana bonked 3 times on a bench in the crowd test. The cause: the grade raised the trail 11 cm at (339.12, -31.22), in the blend band of the Parkway joint. Her path moved, and a turn took her off the trail into the bench. The grade now keeps the ground along ways under a deck, and the test passes with no NPC script change.

### Evidence

- `src/level/geo/bridges.test.js` (13 tests): deck end on the ground at each of the joints within 2 cm, the deck mesh edge at J on the ground, no terrain over any deck from joint to joint, wing walls off the road, center lines across the Parkway joints, and 2 skater rolls at 3 offsets across each joint with no bonk and no fall.
- `e2e/bridges.spec.js`: high-tier pictures of 17 bridge ends, in `reports/bridges/before/` (origin/main) and `reports/bridges/after/`.
- The high tier loads to 5 frames in 8.2 s headless. Vitest: 645 tests pass (after the merge of main with the cars, the NPC skaters, and the trees).

### Limits

- Where the run-on of one deck meets the graded band of another (the Highland and Randolph corner, the Parkway west end with the Stone Mountain Trail), the deck rides the ground for a few meters. The height is continuous, but the grade has a crease of up to about 10 cm.
- The footway spur `w1118177210` goes from the footway deck (9.5 m) to the ground (4.8 m) in 10 m, as in the OSM data: a 47% ramp.
- The ground sampler is about 1.4 times slower (deck heights now read the terrain).
- Not checked: the low tier far terrain at the bridge ends.

## 2026-11-04: Road detail (#138) and sidewalk detail (#136)

### Road detail (#138)

- Lane tags: `scripts/build-block.mjs` keeps the OSM lane tags of each street (`laneTags()`): `lanes`, `lanesForward`, `lanesBackward`, `oneway`, `turnLanes` (turn:lanes or turn:lanes:forward), `turnLanesBackward`, and `cycleway` (the sides with a painted bike lane). 78 streets have a lane count, 27 have turn lanes, 10 have a bike lane, and 101 are one way. The rebuild from the cache changes only these fields and the new `crossings` list.
- Lanes (`src/level/geo/lanes.js` `laneLayout()`): with a lane tag, the lane count comes from OSM and a lane is at most 3.6 m. The room that is left is a shoulder outside the edge lines. John Lewis Freedom Parkway now has 2 lanes on each carriageway (OSM `lanes=2`), not 4. A street with no lane tag keeps the lane lines of before.
- Turn arrows: from `turnLanes`, one white arrow in each lane, 3 m before the stop bar (or the line cut), on the forward lanes at the strip end and on the backward lanes at the strip start.
- Bike lanes: a green band (1.5 m) inside the curb band on each tagged side.
- Decals: manhole covers (each 45 m on average), storm drains at the curb before each junction, and asphalt patches (each 70 m on average), seeded by the strip id. They are in the marking mesh, so they cost no draw call. Their colors are surface kinds in `SURFACE_COLORS`, so the pbr surface shader gives them the asphalt scan and the asphalt albedo (`GROUND_OF` in `src/render/geo-view.js`).
- Marking cost on the BeltLine level: 20,474 triangles (budget test: 12,000 to 25,000).
- Junctions (`src/level/geo/junctions.js`): each at-grade street strip is split at its junction nodes, and each piece stops where its edges clear the other arms (`armTrim()`). One patch fills each junction: the convex hull of the arm end corners, the arm corners at the node, and the bend corners before the trim. The patch is 4 mm over the street top. Two strips that meet end to end with no junction get a disk at the joint. The ground sampler sees each patch as a street. On the BeltLine level: 344 junctions, 751 pieces, 107 joint disks. The test samples a grid of 0.5 m around each junction: no gap, and under 0.2% of the points are on two pieces (where two junctions are closer than the trims; the patch draws over them).
- Medians (`src/level/geo/medians.js`): the two carriageways of John Lewis Freedom Parkway are 14 m strips with center lines about 12 m apart, so they overlap. The median is the band between the two yellow edge lines, less 0.45 m on each side: a raised grass island (the sidewalk height) with a concrete rim. 8 medians, 1,060 m in all, and 56 median trees (one each 18 m on a median 2.4 m wide or more). The Ponce de Leon Ave carriageways get no median: no run of 3 samples passes the test there.
- Not done: a narrower carriageway. A width from the lane count (9.6 m for 2 lanes) gives a real median, but it changes the bridge decks and the trail grade under the Parkway. Then `src/sim/npc/skaters.test.js` (Rae bonks twice) and the Freedom Parkway gap test fail. Do this in its own issue, with the bridge grade.
- Bridge line ends: a line end that a bridge deck trims gets a square end, not the miter of a joint (`endsOf()` in `roadMarkings()`).
- The bridge center line test now uses the Highland Ave NE bridge: the Parkway carriageways are one way, so they have no center line.

- Cause of the blue-gray trim (r1 judge, fix 1): in shade the sky environment map is the only strong light. The sky colors are a saturated blue in linear values (zenith 0.03, 0.27, 0.81), and the ground disc was dark (0x6b6a5c). So the light on a wall in shade had blue / red of about 2.6, and the cream trim got blue / red of about 2.3. The hemisphere light is too weak in the pbr look (0.15 / pi) to be the cause.
- Fix (`src/render/look.js`): the environment map uses a copy of the sky material with 45 % of the sky chroma (`ENV_SKY.saturation`) and a ground disc at the value of a sunlit pavement (`ENV_SKY.ground` 0xa89880), as a stand-in for the warm bounce light. `ENV_LIGHT.wall` is 0.8 and the facade material now uses it, so the shade value of a wall stays within 3 % of the old value. The pbr hemisphere sky color is 0xe6eef6; the toon look keeps 0xcfe8ff. The visible sky dome does not change. The model (`wallSkyLight()`) gives cream in shade blue / red 1.03; `src/render/look.test.js` checks at most 1.05.
- Aprons (`src/level/geo/aprons.js`): a concrete strip of 1.8 m on each wall of a storefront building, and 3.5 m on the front wall, in the sidewalk color, 0.012 m over the ground. The view drapes it and merges it into the surface tiles. It is render-only and on the high tier only (`?aprons=0` turns it off). BeltLine: 4,506 triangles before the drape, 42,374 after.
- Front wall (`frontEdge()` in `src/level/geo/facade-kit.js`): with no street wall, a wall of at least 0.7 of the longest wall with the nearest street (the median of 3 sample lines, before a footprint) wins, then the most open ground. The sign band turns the corner onto a next wall that faces a street or 20 m of open ground. The lab building (w270469054) now has its front on the north wall, which faces the park and the road, not the south wall 8 m from a neighbor.
- Ink (`src/render/post.js`): a crease must hold for 2 pixels, so a face under one pixel wide (a sign band top, a name panel end) does not give a dotted line.

## 2026-11-04: Day/season weather drives the scene (claude/day-weather-look)

- `src/sim/weather.js` (pure): the real solar position for the level's `origin` lat/lon (declination + hour angle + longitude offset from the zone meridian, simple DST window), a deterministic seasonal weather draw from Atlanta climate normals (wet winters, summer afternoon storm cells, clear falls), and `skyState`, which composes them into renderer values: sun color from Kasten-Young airmass transmittance (from gen-city's sky.ts), cloud/fog/window-lit/wet/rain factors, and a night city-glow term.
- `src/render/weather-view.js` applies the state each frame and re-samples every 30 s with an exponential lerp (the gen-city target+lerp shape): sun direction/color/intensity and the hemisphere light (`setSun`/`setHemi` on `createGeoLights`), sky-dome colors/cloud cover/storm darkening (`uCover`, `uCloudDark` in `sky.js`), fog color and range, facade `uLit`, ground `uWet`, and a small exposure ease.
- Facade (`geo-view.js`): daylit rooms are much darker than the wall (gen-city lesson: ~5–10×), at night lit rooms glow warm and more windows light; a per-window hash gives warm (mostly) and cool lit windows on the no-interior path; the fake sky reflection dims at night.
- Ground (`uWet`): soaked streets darken (×0.72) and, on materials with roughness, get a wet sheen (roughness ×0.3). Rain streaks: `src/render/rain.js`, a port of gen-city's 45-line wrap-box streak shader (instanced, premultiplied-over blend, tinted by sky ambient + city glow).
- Params: `?date=MM-DD`, `?time=HH.HH`, `?weather=auto|clear|clouds|rain|storm`, `?timescale=N`, `?weather=0` off. Default is the real local time, so the city looks like outside. `__atl.weather` exposes the state for tests.
- Verified: 15 Vitest cases incl. real solstice elevations; `__atl.weather` reports the right kind/elevation/lit/wet on live loads; day shots render normally. NOT verified: night and storm frames on the toon look read near-black even after the ambient floor was raised — the hemi/sun path is correct in state but the frames need a real look on a GPU (the pbr env map lifts them); check the pbr merge before judging.
- Split of work: pbr materials/env-map/toon-removal live in `../atl-arcade-pbr` (`claude/pbr-lighting-spike`, another session). This branch only adds weather + time-of-day and merges on top of it.
- Research: `docs/research/2026-11-04-gen-city-auto.md` (the full technique map); teleoperator research delegated to a separate session (docs/research/2026-11-04-teleoperator-city.md when it lands).

## 2026-11-04: epic/city-look — the look merge and the dir bug

- The epic branch merges main (cars #132, npc skaters #134, bridges #131, trees #137), `claude/pbr-lighting-spike` (the pbr look, leaf cards, aprons, the art loop), and `claude/day-weather-look` (the weather). It is the test build for the new city look; it does not merge into main yet.
- Merge notes: `treeTemplate`/`treeTemplates` take `{ season, cards }` (the two branches each added a param); the LOD1 cross-card count is `LOD1_CARDS` (the pbr leaf-card config `CARDS` won the name); `createGeoLights` keeps the look-based intensities and gains `setSun`/`setHemi`/`hemi`; `facadeHash` in the pbr facade shader and `roomHash` in the weather lit-window code are the same function (`roomHash` calls it).
- Bug found on the merge: `lerpState` divided the lerped sun direction by `hypot(d + v·k)` instead of the vector's own norm, so the direction grew each frame until it overflowed. The sky dome's `dot(dir, uSun)` then produced Inf, which the bloom pass spread over the whole frame — every frame with weather after about 15 frames was black on the post tiers. Fixed by lerping and then normalizing (`Math.hypot(...dir)`). Also clamped the rain shader's `pow(sin)` and zero-cross `normalize` against NaN.
- Verified: storm, night-rain, and dusk-clouds frames render on the high tier with rain streaks and lit windows; `__atl.weather` reports the state; the full Vitest suite passes 744 tests. `__atl.scene` and `__atl.sky` debug handles are on `window.__atl`.
- Not verified: the e2e suite and the FPS gate on a quiet machine.

## 2026-11-04: epic — post split, pbr characters, footprint claims

- Post chain (`src/render/post.js`): `createPost` takes `look`. The pbr look drops the ink pass and the halftone dots and adds a light grade pass (contrast, saturation, split tone with a `uWarm` uniform for the weather); the toon chain is unchanged. This is what makes `?look=pbr` read as a different renderer, not toon with different materials.
- Characters (`src/render/toon.js` `pbrSkater`, `npc-skaters-view.js` `dressNpc`): under `?look=pbr` the skater and the NPCs keep their glTF standard materials with `envMapIntensity` set — the sky environment map lights them. No ink hulls under pbr, so an NPC costs 1 draw call, not 2. `?toon=0` still keeps the raw GLB shading on either look.
- Footprint claims (`src/level/geo/landmarks.js` `claimedIds`, `geo-mesh.js`, `geo-view.js`): the teleoperator mechanism — a landmark entry with `claim: true` removes its building from the generic extrusion (its merged tile gets material "claimed", which only the render skips). The collider stays. Nothing is claimed yet: the PCM tower/rooftop sign and the Krog front are add-ons over the extrusion. The mechanism is for the next real building models (for example a true Ponce City Market or Fox Theatre GLB).
- Verified after the merge: 744 Vitest tests + 23 landmark/geo-mesh tests pass; storm, night-rain, and dusk-clouds frames render on the high tier; pbr day and night frames render with no ink.
- Not done on the epic: district facade styles (per-neighborhood wall/style mixes, teleoperator-style district table), district labels and storefront names, the e2e suite, and the FPS gate on a quiet machine.

## 2026-11-04: epic — district facade styles

- `chooseStyle(b, level)` in `src/level/geo/styles.js` takes the level now. A `DISTRICTS` table anchors each neighborhood on a named building in the level (Ponce City Market → poncey-highland, 380 m; Iris O4W → old-fourth-ward, 520 m; Krog Street Market → inman-park, 380 m), and `DISTRICT_MIX` gives each district a style palette: Inman Park leans craftsman/shotgun/brick, O4W leans modern apartments and storefronts, Poncey-Highland leans storefronts and brick lofts.
- The mix applies only to the mid-size fallback bucket of `chooseStyle`: BY_NAME and BY_TYPE still win, and the tower and garage rules stay by size. The same building id keeps the same style (the hash pick is unchanged), and a level without the anchors falls back to the old behavior. `anchors()` memoizes per level object.
- Named landmarks now map to real styles through BY_NAME (PCM → brick-warehouse, Krog → brick-market-hall), so the district mechanism cannot restyle the anchors themselves.
- Verified: styles.test.js (district mix keeps mid-size stock inside its palette; named buildings keep their style) and the full suite still passes.
- Not done: district labels and storefront name decals (teleoperator's RUSSIAN HILL map labels / real-business signs), the e2e suite, and the FPS gate.

## 2026-11-04: epic/assets — Blender facade kit (pbr look)

- `scripts/blender/facade_kit.py` (Blender 5.2.3, headless, no Meshy) builds `assets/facades/facade-kit.glb`: 35 instanceable facade modules + 4 LOD1 nodes in one 400 KB Draco GLB, on **one material** with one procedural trim-sheet atlas (1024 color + 1024 normal + 512 ORM, 12.6 MB GPU with mips, shared). One material keeps a whole tile of modules at one draw call per module type with `InstancedMesh`.
- Module sizes are the style's own facade-shader window frame at its nominal bay/floor (`window + FRAME` cells, `WINDOW_CENTER = 0.55`), and storefront widths match bays 2.6 / 3.2 / 4.5 minus the 0.36 m pier, so a module covers the shader window instead of fighting it; scaling within ±20–25% covers the other bay lengths.
- Placement is a pure function, `scripts/assets/facade-kit-placement.js` (`facadePlacements`, with Vitest tests), driven by the existing `frontEdges()` storefront edges from OSM/Overture street lines, `chooseStyle`, and `buildingSpan`. It is **not wired into the game**; the parent session owns that (docs/facade-kit.md lists the steps, including which procedural kit parts to turn off).
- In-context preview without touching shared files: `scripts/assets/facade-kit-preview.mjs` uses `?kit=0` and the existing `__atl.scene` / `__atl.cameraPosition` debug handles to add the kit as instanced meshes.

## 2026-11-04: epic/assets — four more traffic vehicles (hatchback, van, taxi, box truck)
- Meshy text-to-3D (meshy-t2.5, smart topology, PBR) → `scripts/blender/street_props.py` → `scripts/blender/vehicle_wheels.py --round`, same rig as sedan/pickup/bus (`steer_FL/FR > wheel_FL/FR`, `wheel_RL/RR`, `wheels_roll`). Full commands, task IDs, and credits in `assets/vehicles/provenance.json`.
- Meshy painted made-up emblems and lettering despite "no logos, no text" prompts. `street_props.py --paint scripts/blender/vehicle_paint.json --paint-key <name>` fills those texture boxes with the median color (flat normal), so no asset ships with brand-like marks. The taxi livery is a plain yellow body with a teal checker stripe and a blank roof light.
- `vehicle_wheels.py --round` projects tire-rim vertices onto the fitted radius: Meshy tires are lumpy, and a rolling lumpy tire dipped ~2 cm into the ground. With it every wheel stays within 2.4 mm of the ground through the clip.
- `--width-scale` in `street_props.py` narrows only the x width after scaling to length. The box truck uses `--width-scale 0.9` (it came out ~3.1 m wide at 7.5 m long; now 2.79 m); the other three use 1.0. The over-wide first hatchback was regenerated instead.
- `scripts/assets/vehicles-in-context.mjs` previews GLBs in the real game (`look=pbr`, `cars=0`) next to a parked-car anchor without editing shared code; wiring the vehicles into traffic is left to the integration owner.

## 2026-11-04: storefront dressing (assets/storefronts)

- Procedural Blender 5.2.3 (`scripts/blender/storefronts.py`) for every piece, no Meshy: signs need exact sizes and UVs on the shared atlas, and the patio props came out clean from primitives, so the 45-credit Meshy cap went unused (0 credits).
- One shared 1024 JPEG atlas (`storefront-atlas.jpg`) for all sign art, painted with the Chromium 2D canvas from code (original icons and DejaVu lettering); GLBs reference it as an external image, so it downloads once. Props use vertex colors and no textures.
- Neon, lamp lenses, and bulbs use `sf_neon` with emissive strength 3 to cross the pbr bloom threshold (0.92); light sign backgrounds were darkened so they do not bloom in the pbr sun.
- Grid: 3.5-4.5 m ground floors, 3-6 m bays, board centered on the kit sign band (`facade-kit.js`), patio on the 3.5 m apron. Details in `docs/storefronts.md`.
- Invented businesses only (`scripts/assets/storefront-businesses.json`); no real names or logos.

## 2026-11-04: Landmark facsimiles for the BeltLine Eastside (assets)

- Ponce City Market (full building), Telephone Factory Lofts, Studioplex, New Realm Brewing, and the Eastside Trail bridges (North Avenue, Ralph McGill, Ponce de Leon, Freedom Parkway) are procedural Blender models (`scripts/blender/landmarks.py`) on the real OSM footprints at the game's heights and ground (`scripts/assets/landmark-sites.mjs` → `assets/landmarks/sites.json`, from the game's own `buildingSpan`/`bridgeDeck`). One Draco GLB per landmark with LOD nodes that share materials and tiling textures. See `docs/landmarks.md`.
- Why Blender and not img2threejs or Meshy: the footprints are large and exact (PCM is 183 x 177 m, 26 points); a generator that walks the footprint fits them exactly, keeps triangles low (recessed windows from a shared 1024 px atlas), and can be rerun. Meshy (credit cap 30) was not needed: the water tower is about 600 Blender tris.
- Sign texts are generic or fictional ("CITY MARKET", "STUDIO YARDS", "BREW HALL"); no real lettering or logos.
- Krog Street Tunnel is outside the level bounds: skipped.
- Integration is for the parent session: claim the four footprints, drop the PCM img2threejs tower and rooftop sign entry, add the GLBs as THREE.LOD at their origin with yaw 0. `scripts/assets/landmarks-preview.html` does this as a preview only, without editing shared code.

## 2026-11-04: epic/assets — hatchback, van, taxi and box truck in traffic
- The four PR #148 GLBs are near-LOD models in `src/render/car-models.js` (pbr look), next to sedan, pickup and bus. Farther cars draw the kit shapes.
- `CAR_SIZE` follows the GLB bodies, so the skater's collision box matches what is drawn: hatchback 4.1 m long and 1.55 m tall; van 5.2 × 2.4 × 3.1 m (a high-roof van); taxi 4.9 × 1.95 × 1.65 m (the roof light sticks out above the box); box truck 7.5 × 2.5 × 3.9 m.
- The car kit gains a yellow taxi (its own colors, no paint) and a box truck (painted cab, white box) with far shapes, so the procedural fallback and `?carglb=0` match the new kinds.
- Traffic mix (`pickKind`): sedan 45%, hatchback 20%, pickup 12%, van 10%, taxi 7%, box truck 6%, plus the bus where allowed. Parking is unchanged (no parked taxis or trucks).

## 2026-11-05: epic/assets — landmark GLBs in the game (pbr look)
- In the pbr look, `main.js` calls `claimLandmarkModels()` (`src/level/geo/landmarks.js`) before the level meshes build: the four GLB buildings claim their footprints (no extrusion, facade kit, awnings or murals; the colliders stay), and the Ponce City Market entry loses its img2threejs tower and rooftop sign, which the full model replaces. `?landmarkglb=0` keeps the generic buildings; the toon look is unchanged.
- `src/render/landmark-models.js` loads the eight GLBs as `THREE.LOD`s at their `sites.json` origins (only on the level the sites were built for). The files embed copies of the same brick, concrete and window images, so a GLTFLoader plugin keys every embedded image by its bytes and sampler and hands later files the first texture: each image is uploaded to the GPU once instead of once per file.
- `muralWalls()` skips claimed footprints, so no mural shows through a landmark model (New Realm Brewing had one).

## 2026-11-05: epic/assets — Beltline Eastside landmark fixes (heights, night windows, cost)

- Heights from sources, not map data, where a source gives storeys: PCM 9
  storeys at the OSM 50 m (NRHP form 16000769), the PCM one-story shipping
  room 7 m and the Telephone Factory Lofts 4 storeys at 17.8 m plus a 23 m
  entrance tower (Wikipedia). The two footprint heights are overrides in
  `levels/beltline-eastside/heights.json`, so the colliders match the models.
  The PCM rooftop water tower is removed: the NRHP form puts the tank inside
  the tower.
- PCM is split into 2 x 2 sections, each its own `THREE.LOD` from its own
  center (LOD1 at 110 m, LOD2 at 320 m), instead of one LOD from the center
  of a 180 m building; the LOD0 sill boxes are gone (the window reveal keeps
  the sill line). 3 x 3 cut triangles the same but raised draw calls (150 ->
  194 at the PCM trail camera: 8 sections x 5-11 materials), so 2 x 2 plus
  vertex-color merged materials (dark brick, sill, cream trim) it is.
- Landmark meshes do not cast shadows; one shadow proxy per GLB (the
  coarsest LOD, merged, position only) casts for it, on a layer only the
  shadow cameras see (found in the scene by `landmark-models.js`). Shadows were ~28 calls
  and ~115k triangles at the PCM trail camera.
- Night windows: an emissive map on the window atlas plus a per-window light
  key in TEXCOORD_1, lit by the facade rule of `geo-view.js`
  (`key < windowLit * 0.6`, strength `windowLit`). `landmark-models.js`
  reads the facade `uLit` uniform from the scene, so `main.js` and
  `weather-view.js` are unchanged.
- Texture memory: one red brick color image for every red brick (glTF color
  factors), roughness and the window glow at 256 px, the window color atlas
  at 512 px: about 11 MiB per building instead of 17-19 MiB.
- Studioplex is cut at the level's south bound in the generator
  (`sites.json` carries the bounds); a cut inside the bound would leave the
  uncut claimed-footprint collider as an invisible wall.
- PCM LOD2 window light is keyed per tiled UV cell (a hash of
  `floor(vEmissiveMapUv)`), so far walls do not light all at once.

## 2026-11-05: epic/assets — painted murals for the pbr look (assets/murals)
- 16 original mural designs (dogwood, peach, magnolia, brown thrasher, heron and river, skyline silhouettes, the BeltLine trail, skaters, music, porch-row neighbors, a crowd wave, a night rink) are drawn from code with the Chromium 2D canvas (`scripts/assets/mural-atlas.mjs`, seed 1979), then a per-pixel paint pass adds brush strokes, a ragged dry-brush edge over painted brick or stucco, mortar show-through, weathering, and a roughness atlas. No image model, no Meshy (0 credits), no real murals, artists' styles, or brands.
- Canvas, not Blender: the art is flat paint on a wall, and the 2D canvas gives exact lettering and shapes and runs in seconds; the storefront atlas uses the same tool.
- Designs are drawn at 3:1 and squeezed into the square cells, because `muralWalls()` makes most murals about 3:1 (median 3.1); the old canvas cells are square and stretch three times wider on the wall. A UV crop for walls far from 3:1 is documented for the parent in `docs/murals.md` (geo-mesh.js is not changed).
- `src/render/murals.js` loads `assets/murals/mural-atlas.jpg` (2048 px, 883 KB, 22.3 MB GPU) in the pbr look and keeps the canvas atlas for the toon look, for `?murals=canvas`, and when the image fails. The cells and words are unchanged, so geo-mesh.js needs no change.
- `murals.js` cannot see the GPU tier: it reads `?look` / `?quality` unless geo-view passes `createMuralAtlas(1024, { look })`. That one-line change and the roughness map (`createMuralRoughness()`, 34 KB, 1.4 MB GPU) are left to the parent (`docs/murals.md`). No normal map: mortar relief is below one texel at these wall sizes.

## 2026-11-05: epic/assets — traffic vehicle LODs and a shared 512 px atlas
- `scripts/blender/vehicle_lods.py` (Blender 5.2.3, no Meshy) builds, per kind, LOD1 (collapse decimate to ~35% of LOD0 triangles, same `body > steer_FL/FR > wheel_FL/FR`, `body > wheel_RL/RR` rig and pivots) and LOD2 (~10%, wheels merged into the body).
- Packaging: one sibling file, `assets/vehicles/vehicles_lod.glb` (1.8 MB, Draco), with all 7 kinds' LOD1/LOD2 on one material. Why not inside each `<kind>.glb`: the low tiers would still download and upload the 1024 px LOD0 textures; why not 14 sibling GLBs: one shared atlas lets every far car of every kind draw in one BatchedMesh call instead of 7, and one request instead of 14.
- Textures: a 2048x1024 atlas per role (base color, metallic-roughness, normal), 512x512 per kind and 1024x512 for the 12 m bus, 8 texel padding: 33.5 MB GPU for the whole fleet, vs 16.7 MB per kind for the 1024 sets. LOD0 keeps its 1024 sets on high.
- Distances (`CAR_LOD_DISTANCES` in `src/render/car-models.js`): LOD0 < 25 m, LOD1 to 70 m, LOD2 to 140 m; kit cars only from 140 m to 240 m (they were used from 70 m). `?quality=low|phone` skips the 7 LOD0 GLBs and draws LOD1 near. `src/render/car-view.js` hands every car within `models.range` to the GLB view; `?carglb=0` keeps the kit cars as before.
- LOD1 has no `wheels_roll` clip: the game never played it (car-models.js spins and steers the wheel instances itself).
- Badge cleanup: `scripts/blender/vehicle_cleanup.json` boxes (glTF meters) on the taxi (grille chevron, rear emblem, trunk mark), sedan, pickup, hatchback, and bus (windshield signs, roof-box lettering). Texels are masked by their interpolated 3D position, not face centers, because plates and badges often sit on large faces. The fill is the median of a separate sample box. With `--patch` the script also writes the painted 1024 textures back into the LOD0 GLBs in place (another JPEG encode), so restore `assets/vehicles/*.glb` first; without it, re-runs only rebuild `vehicles_lod.glb`.

## 2026-11-05: epic/assets — painted murals for the pbr look (assets/murals)
- 16 original mural designs (dogwood, peach, magnolia, brown thrasher, heron and river, skyline silhouettes, the BeltLine trail, skaters, music, porch-row neighbors, a crowd wave, a night rink) are drawn from code with the Chromium 2D canvas (`scripts/assets/mural-atlas.mjs`, seed 1979), then a per-pixel paint pass adds brush strokes, a ragged dry-brush edge over painted brick or stucco, mortar show-through, weathering, and a roughness atlas. No image model, no Meshy (0 credits), no real murals, artists' styles, or brands.
- Canvas, not Blender: the art is flat paint on a wall, and the 2D canvas gives exact lettering and shapes and runs in seconds; the storefront atlas uses the same tool.
- Designs are drawn at 3:1 and squeezed into the square cells, because `muralWalls()` makes most murals about 3:1 (median 3.1); the old canvas cells are square and stretch three times wider on the wall. A UV crop for walls far from 3:1 is documented for the parent in `docs/murals.md` (geo-mesh.js is not changed).
- `src/render/murals.js` loads `assets/murals/mural-atlas.jpg` (2048 px, 883 KB, 22.3 MB GPU) in the pbr look and keeps the canvas atlas for the toon look, for `?murals=canvas`, and when the image fails. The cells and words are unchanged, so geo-mesh.js needs no change.
- `murals.js` cannot see the GPU tier: it reads `?look` / `?quality` unless geo-view passes `createMuralAtlas(1024, { look })`. That one-line change and the roughness map (`createMuralRoughness()`, 34 KB, 1.4 MB GPU) are left to the parent (`docs/murals.md`). No normal map: mortar relief is below one texel at these wall sizes.

## 2026-11-05 — Body repair after rejected skater videos

- Treat the earlier `raw/*-animated.glb` videos as rejected outputs.
  Source bone names and animation counts did not prove correct deformation.
- Marcus's failed automatic weights retained whole-part rigid assignments.
  His jacket followed `Spine2`; both shorts legs followed `RightUpLeg`.
  Adjacent parts separated by up to 0.73055 m in the exported motion.
- Fit the body joints and use continuous weights across Marcus's parts.
  Weld coincident vertices before reduction. Preserve UV coordinates on
  face corners. This removes the surface defects introduced by reduction
  of disconnected source vertices.
- Share Nia's weights at part boundaries and bind each skate assembly to
  its foot. Use quaternion foot targets for both new candidates.
  Euler targets caused a 51.79-degree right-foot step in Nia's `coast`.
- Keep candidates separate: `nia/raw/review-v4` and `marcus/raw/review-v6`.
  Both have 65 joints and 24 clips. The game assets remain unchanged.
- Sample separation across all 24 exported clips. The maximum increase is
  0.00002 m for Nia and 0.00571 m for Marcus. The foot-step check also passes.
  Render fresh MP4s from these GLBs at 30 fps. Verify encoded frame counts.
- User approval, runtime checks, and Marcus's independent finger articulation
  remain open. See `scripts/blender/SKATER-REPAIR.md` for commands and limits.

## 2026-11-05 — Tripo PBR skater regeneration (multiview + parts)
- Concept art: Codex imagegen chosen over AutoSprite for all 3 views of both
  skaters (AutoSprite side views broke T-pose; Codex kept strict T + better
  fabric detail). AutoSprite set kept as *-autosprite-*.png. 18 AS + 0 Codex cr.
- Parts flow costs ~145 cr/char vs 115 est. (texture is now a separate 20-cr
  step + 5-cr PBR pass). Remove Lighting toggle ON = no baked shading.
- Rigged exports are FBX-only in the current Studio UI (Blender preset, 4k,
  skeleton). GLB comes out of our Blender step anyway.
- 18k-quad retopo (face-rig test) exceeds Tripo's auto-rig cap — rig fails
  with no charge. Marcus kept as unrigged GLB + FBX for mixamo.com instead.
- MetaHuman-in-three.js is license-legal since MetaHuman 5.6 EULA (any
  engine); not pursued — decals stay the face plan.

## 2026-11-05 — Forward strides and Nia's arm proportions

- The user approved a 40-credit Tripo motion test. Both five-second motions are exported.
  The user judged them as dances, not the required forward stride.
- Preserve the Tripo exports under `raw/tripo-motion-v1/`.
  Use them as dance references. They still need foot-motion cleanup before integration.
- Separate the forward push from the coast. Use distinct motion profiles for each character.
  Nia uses a two-second cycle. Marcus uses a 1.6-second cycle.
- Correct Nia's source proportions in the mesh and skeleton.
  Her arm span changes from 1.23 m to 1.51 m at a height of 1.70 m.
  Her upper arms measure 0.26 m. Her forearms measure 0.23 m.
- Calibrate the knee pole angles for each rig.
  Place each skate from its sole geometry. Transfer the hips over the support skate before recovery.
- Keep the new two-clip candidates under `raw/forward-v1/`.
  The arm, knee, support, loop, separation, and foot-step checks pass.
  The support check failed before correction on Marcus: 0.111 m offset. The corrected offset is 0.035 m.
- The new forward work uses Blender scripts and costs no credits.
  User review, the full clip rebuild, and game verification remain open.

## 2026-11-05 — Blender corrections for forward v2

- Use Blender for Nia's upper-body motion and Marcus's shorts and ankle deformation.
  Preserve the Tripo geometry and the earlier review files.
- Add Nia's arm stroke, elbow variation, and torso counter-rotation.
  Keep her corrected arm proportions and existing leg paths.
- Correct Marcus's hip joints and knee bend planes.
  The old IK solve twisted his right thigh by 113 degrees without changing bone scale.
  The new maximum axial leg twist is 12.64 degrees.
- Spread the ankle bend through the boot cuffs and calves.
  Fit the shorts weights while preserving the attachment seams.
  Preserve the seed GLB, fitted weights, source hashes, and rebuild script.
- Add an exported deformation check across every frame of both forward clips.
  The v1 asset fails. The v2 asset passes the same limits.
  Worst-frame 99th-percentile edge ratios fall from 2.80 to 1.20 for the shorts
  and from 2.36 to 1.19 for the worst ankle.
- Keep the candidates in `raw/forward-v2/`.
  Render full front and side cycles with constant light and source hashes.
  These remain review assets. Marcus's fingers and the full runtime clip set remain open.

## 2026-11-05 — Runtime skater assets from the approved v2 review

- Promote the reviewed v2 bodies into `assets/skaters/<name>/skater.glb` and
  `skater-1024.glb`. The files remain below the 10 MB repository limit.
- Keep the v2 forward push and coast. Append the existing gameplay clip set to
  preserve game coverage. Set `use_fake_user` on imported actions so Blender
  retains them through save and export.
- Add Nia's `dance_smoothquad`, retargeted from the approved Tripo dance FBX
  to her corrected 1.70 m body. Map it as a groove dance.
- Raise the GLB checks to match the approved PBR assets: under 10 MB, under
  45,000 triangles, 65 Mixamo joints, and ground bounds across all primitives.
- Two five-second Tripo motion tests remain approved at 20 credits each.
  The MCP exposes no text-to-motion tool and the carrier task returns 404, so
  generation stays a follow-up Studio task.

## 2026-11-05: epic/assets — skateable features as PBR GLBs (assets/skate-features)
- 18 procedural Blender features (`scripts/blender/skate_features.py`): flat bars 3/6/9 m, round rails 3/6 m, down rails on 4 and 7 stairs, a kinked rail (3 down, landing, 3 down), concrete ledges 3/6 m, a granite-capped planter ledge, a manual pad, a quarter pipe, a kicker, a bank, a pyramid/funbox, a trail bench with a steel edge, and a block bench. No skatestoppers anywhere: the game welcomes skating. See `docs/skate-features.md`.
- One material and one trim sheet (color 1024², normal 1024², ORM 512², strips tiling in U) for the whole set, external to the GLBs: one download, one GPU upload (about 12 MB), one material for batching. `shareSkateFeatureMaterial()` (`src/render/skate-feature-models.js`) undoes GLTFLoader's per-file copies.
- Grind and collision data live in one manifest (`features.json`) in model space, in the `{ points }` spline format of `src/level/splines.js`; `src/level/skate-features.js` places it (position, yaw) as level objects for `prepareGrindables()` and as a ground sampler. Edges of ledges and coping keep their own `kind` (`ledge`, `coping`): grind.js grinds any spline, and only `rail` objects get capsule colliders in `physics/world.js`.
- Only the planter (bushes) is over 1.5k triangles, so it is the only feature with a LOD1 (30 m). Whole set: about 0.55 MB download (GLBs 155 KB, textures 396 KB).
- Meshy/Tripo not used (cap 0); every pixel is painted in code.

## 2026-11-05: epic/assets — murals only on blank walls
- A mural was pasted over the shader's windows (an 8-storey glass wall facing the trail). Murals now go only on walls with no windows behind them.
- `muralWalls()` skips glass offices, parking decks, buildings over `MURAL_MAX_FLOORS` (5) floors, and one-floor storefronts. Real mural walls are blank side walls of walk-ups, lofts and shops, not towers. The level goes from 38 murals to 30.
- The mural wall is `FACE.blank` (facade kind 3) from `floor0` up. For a storefront `floor0` is 1, so its shop floor keeps its glass; otherwise it is 0. The facade shader draws no window, frame, sill, lintel or floor slab on a blank wall, and the facade kit puts no sills there. This costs no extra geometry: the one wall quad becomes two at most.

## 2026-11-05: ACE-Step music drives the beat clock (#110, #20)
- Four original instrumental loops made with ACE-Step 1.5 (`acestep-v15-turbo` DiT, no 5 Hz LM, 8 steps, text-to-music only, `[Instrumental]`) on this VM's CPU (8 threads, no GPU, 0 paid credits): an 80 s take renders in 3.6–5.8 min. Code and weights are MIT and the model card allows commercial use of outputs (`assets/music/LICENSE.md`). Prompts are genre and instrument words only: no artist, song or producer names, no reference audio, no samples.
- Tracks (`assets/music/tracks.json`): Day Trail Bounce (funk, 100 BPM, 24 bars), Peachtree Deep House (124 BPM, 31 bars), Porch Light (trap-soul, 80 BPM, 20 bars), Rink Night (disco/boogie, 120 BPM, 28 bars). Each loop is 56–61 s and 0.78–0.88 MB as Ogg Opus 96 kb/s, plus an AAC (`.m4a`) fallback for Safari versions without Opus.
- Every BPM gives a whole number of samples per loop at 48 kHz. ACE-Step rendered the house prompt at a steady 124 BPM instead of the 125 asked for; the take is gridded at its measured tempo (31 bars at 124 BPM = 60.000 s) rather than re-rendered, because its timing is steadier (jitter 3.7 ms) than the 125 BPM seed 23 take (5.6 ms, one 13 ms step).
- `scripts/music/loop_take.py` measures each take: tempo by folding the onset envelope, the downbeat from the kick and chord-change slot, and per-bar onset offsets tracked bar to bar, so a wrong tempo shows as a ramp. A take is rejected over 2 ms/bar drift or 6 ms jitter. The loop is cut on a bar line (shifted by the mean onset offset), exactly `bars` bars long, and its first beat is crossfaded with the audio past the loop end, so the wrap continues the take with no length change. Drift on the kept loops: −0.05 to +0.46 ms/bar (porch-light −0.65).
- `BeatClock` plays the track on its own AudioContext (48 kHz requested, so the loop points are exact samples) as a looping `AudioBufferSourceNode`, the first downbeat on beat 0, at the track's BPM. Changing tracks waits for the next bar line of the old grid, and beat 0 moves to that bar line. The synthesized click stays the fallback: `?music=0`, the "Click (no music)" choice, or a decode error. Style-move lengths follow the clock's BPM. Timing math is pure in `src/audio/music-math.js`.
- The anchor that maps DOM time to audio time now takes the freshest scheduler reading of the last 500 ms (`envelopeAnchor`), because Chromium updates `currentTime` in chunks and a single reading is late by up to a chunk.
- The results screen has a Music select. `localStorage["skate-atl.music"]` keeps the choice, and `?music=<id>` picks a track for one visit. Evidence: `reports/m2-music-alignment-day-trail.json` (output sample-matched to the grid, lag 0), `reports/m2-beat-alignment-peachtree-house.json` (32 taps at 124 BPM), and `reports/m0-07-beat-alignment.json` (click).
- On this VM the PulseAudio null sink holds Chromium's audio clock still for about 1 s after `resume()`, and the clock runs a little fast or slow against `performance.now()`. Chromium also raises `outputLatency` (40 to about 51 ms) after the stream starts. The tap helper shared by `e2e/beat.spec.js` and `e2e/music.spec.js` (`e2e/beat-taps.js`) waits for the clock to move and reads each tap's target time from the anchor and latency at that moment; the base branch's test failed on this VM the same way (mean −220 ms, then +90 ms).

## 2026-11-05: epic/city-look — full PBR ground sets (assets/textures/ground-pbr, #158)
- Four sets for the surfaces the skater rides on: `sidewalk` (Poly Haven `brushed_concrete_03`), `brick` (`brick_pavement_02`), `asphalt` (`asphalt_pit_lane`), `trail` (`concrete_floor`). Each has albedo (sRGB, de-lit), OpenGL normal and ORM (R AO, G roughness, B metalness 0), 1024 px (high) and 512 px (phone). All CC0 scans, 0 paid credits; `provenance.json` per set. See `docs/ground-textures-pbr.md`.
- Scans, not Blender procedurals: real joints, pores and wear at 2 m tiles for no credits; the scan is chosen per surface from 3 or 4 candidates by a score for baked light (gradient, AO-correlated shadow, side light), seams and blotches, then de-lit (large-scale luminance out, AO- and slope-correlated luminance out) and flattened in the mid band so no stain or patch of light bricks marks the repeat.
- Asphalt is `asphalt_pit_lane`, not the lowest baked-light score `clean_asphalt`: that one has almost no aggregate and reads as flat paint at skating height (a `minDetail` floor in the score now rejects it). `asphalt_track` (the toon set) has light wear stripes that repeat every tile, `asphalt_02` long cracks.
- Tile sizes and mapping follow the ground detail path of `main` (`vGroundXZ / tileMeters`, u along world x, v along world z, `DETAIL_NORMAL.ground`); the albedo means are `SURFACE_COLORS x GROUND_ALBEDO`, so the PBR sets keep the art direction of the current pbr look.
- Not wired into `src/render/geo-view.js` (being merged). `scripts/assets/ground-pbr-preview.html` runs the game with the sets on its surface material; the geo-view change is written up in the doc.
- KTX2: UASTC (RDO + Zstd), not ETC1S. ETC1S lost the brick joints (25.7 dB at 1024 px) and the legacy `toktx` ETC1S output failed `ktx validate`. UASTC transcodes to BC7/ASTC (1 byte a texel, 4x less GPU memory than RGBA8 from JPG) with no visible loss, but downloads more than the JPGs; kept as the option for GPUs with BC7/ASTC, JPG stays the default until the loader is in geo-view.
- Seams: every resize wraps around the tile, and normal, AO and roughness get a narrow edge fix (smoothed edge step ramped out over 24 px, no pixel moves, no ghosting): the Poly Haven `brushed_concrete_03` normal stepped 2x at its wrap edge. The tile-edge step is now at or under the step at the inner JPG block edges for every map but the brick phone normal (1.3x, on a grout line).
### Sidewalk detail (#136)

- Crossings: the build keeps the OSM footway and cycleway crossings in `level.crossings` (191 ways: id, points, `marked`).
- Cuts and ramps (`src/level/geo/curbs.js`): the part of a sidewalk whose center line goes across a street (at more than 30 degrees, not a service road) is cut out, and the last 1.5 m on each side is an end ramp (8% slope). At each crosswalk end and each OSM crossing end, a sidewalk along the street gets a 2.4 m cross ramp from its back edge down to the curb. On the BeltLine level: 108 cuts, 267 end ramps, and 166 cross ramps (127 from OSM crossings). The Overpass query fetches ways only (no `kerb` nodes), and 1 way has a `kerb` tag, so the ramps come from the crossings only.
- Physics: the ground sampler has each ramp as a slope that wins over the sidewalk it cuts, and each sidewalk as its pieces. The curb stays 12 cm (0.15 m sidewalk over a 0.03 m street), under `SKATE.maxStep`.
- Grind features (`src/level/geo/grindables.js`): each street prop at an OSM bench is a ledge (`ledge:bench:<node id>`, 22), and the street side edge of each sidewalk piece is a ledge (`ledge:curb:<way id>:<k>`, 195). `createLevelEnv()` returns them, and `createSkaterEnv(level, extra)` adds them. `findSnap()` skips a grindable with a ground box far from the skater.
- Tests (`src/level/geo/curbs.test.js`): the skater rolls up 5 or more curb cuts from the street with no bonk and no fall, pops 3 or more curbs onto the sidewalk with no bonk, and grinds 3 or more OSM benches and a curb.
- Paving: the sidewalk already has the concrete slab scan with its joints (pbr look). No brick: the level has no historic district tag yet.
- Not done: tree pits and bus stops. The sidewalks are 2 m wide (the default), so a tree pit leaves no room to walk, and the furniture query has no bus stops. Planters, benches, bike racks, bins, and lamps are as before.

### Evidence and limits

- Vitest: 850 tests pass (one full run had a 5 s timeout in `facade-kit.test.js` at a load average of 18; the test takes 3.2 s alone on this branch and 3.5 s on main).
- `e2e/beltline.spec.js` and `e2e/phone-tier.spec.js` pass. `e2e/streets.spec.js` loads the high tier and the low tier with no console error and with the bench and curb ledges, and takes the pictures in `reports/streets/before/` (main: 4 intersections and a crosswalk) and `reports/streets/after/` (the same, and a sidewalk). The iso map is baked again (153 tiles).
- Not verified: the median FPS gate (55). `npm run playtest:beltline` gave 15 FPS and 20 FPS at load averages of 19 to 22. The same harness on main, in a second worktree, did not load in 30 s at that load, so there is no comparison. Measure the gate again on a quiet machine.
- The level setup (`createLevelEnv()`) takes about 400 ms, against about 210 ms on main: the sidewalk layout (about 100 ms), the medians, the junctions, and the ledges. Each one is computed once for each level object.

## 2026-11-04: More detailed buildings: porches, shop boards, roof gear, lintels (#135)

### Decisions

- The level keeps 4 more OSM building tags (`buildingTags()` in `scripts/build-block.mjs`): `levels` (building:levels), `roofShape` (roof:shape), `material` (building:material), and `use` ({ key, value, name } from shop or amenity). The game reads them; the level keeps the OSM values.
- `floorCount()` (`src/level/geo/styles.js`): the OSM level count sets the floors of the facade shader and the kit when it gives a floor height of 2.6 to 6.5 m. `roofForm()`: the OSM roof shape comes first (flat or a gable shape), else a house gets a gable. An untyped brick building gets a brick style.
- Porches (`housePorch()`, `houseFronts()` in `src/level/geo/facade-kit.js`): a house whose front wall has a way within 30 m gets a porch on its door bay: a deck on a skirt, knee walls with a trim cap, 4 posts, a beam, a shed roof under the eave and the second floor sills, a stair down to the terrain in front, and a painted door. The porch, its stair, and its roof overhang stay 0.5 m or more from every way (street, sidewalk, path, trail) and every other building (`wallClear()`). When the full stair does not fit, the stair gets fewer steps. A wall with a mural gets no porch. 219 of 788 houses get a porch. The porches are in the depth tiles, so they show only within 120 m.
- Shop boards (`src/level/geo/shop-signs.js`, `src/render/shop-signs-view.js`): a building with a named use from the `SHOP_USES` list gets one board with the name, on the door bay of its front wall, on the line of the sign band. `NAME_DENY` keeps names off that do not show the city at its best. 7 BeltLine buildings get a board. The round 0 art direction forbids text on the blank boards; these boards are a different part, and they show only real OSM names.
- Roofs: solar rows (`roofPlan()` kind "solar", `roofSolar()`) on the flat roofs of 5 styles, with their own seed, so the other roof parts do not move. One frame and one face for each 2 m panel keep the main kit tiles at 53,866 triangles (budget 60,000). The industrial sheds get the water tower rate 0.5.
- Lintels: on the top floor of a low building the lintel went into the cornice, so `wallDepth()` left it out. Now it gets lower and stays under the bed molding (at least 0.1 m high). Lintels 1,872 to 3,298; heads 50,777 to 59,277.
- Window reveal: the facade shader darkens a 0.16 m band under the window head and a 0.07 m band at each jamb (`REVEAL` in `src/render/geo-view.js`).
- Plinths: `gradeFootprints()` (`src/level/geo/terrain.js`, build step after `gradeTrail()`) puts a pad under each building with a drop of 1 m or more along its walls. A node moves 2.5 m or less. Nodes within 1.5 m of a way and within 10.5 m of the trail keep their height. Plinth (base minus foot): median 1.80 to 1.24 m, over 3 m 146 to 49 buildings. Max change on the trail 0.03 m, on streets p90 0.14 m, on sidewalks p90 0.52 m (the 8 m grid tilts a sidewalk between nodes).
- NPC check: a first version graded before the trail grade and moved the trail by up to 0.44 m. Two NPC skater tests failed (a wall bonk). With the trail band kept, they pass with no NPC change.

### Evidence

- Vitest: new tests in `facade-kit.test.js` (porch span, clear depth, porch placement, porches off every way and building on the BeltLine level, solar rows, level counts), `styles.test.js`, `terrain.test.js` (gradeFootprints), `roof-plan.test.js` (solar), `shop-signs.test.js`, `shop-signs-view.test.js`, and `scripts/build-block.test.js` (buildingTags). The mural test covers the porches.
- Budgets (pure kit, `facadeKit()`): main tiles 51,144 to 53,866 triangles; worst near sum of the depth tiles 101,058 to 107,954 (limit 150,000).
- Before and after: lab PNGs for brick-loft, storefront, and craftsman-house in `reports/lab/<style>-135-{before,after}/`, and 3 streets in `reports/streets/135-{before,after}/` (`e2e/streets.spec.js`). Judge report: `docs/art-loop/reports/brick-loft-r3-judge.md` (the engineer wrote it; not an independent judge).
- The phone tier has no facade kit (`tier.detail` is false), so the porches, the boards, and the solar rows add no triangles there.

### Limits

- Not verified: the 55 FPS median on the harness. `npm run playtest:beltline` gave a median of 20 FPS (FAIL) at a load average of 37 from other sessions (`reports/playtest-beltline-eastside-2026-11-04-22-47-50.json`). Measure it again on a quiet machine. The phone tier adds no triangles (see Evidence).
- The planters stay small at 25 m: `PLANTER` is in `src/level/geo/props.js`, which the roads session owns.
- The porches and the boards have no colliders, like the rest of the kit.

## 2026-11-05: epic/city-look — art direction for the pbr look and the first style frames (#159, #114)
- `docs/art-direction-pbr.md` sets the pbr target: a stylized PBR city with warm sun, sky-lit ambient and reflections, readable materials, saturated but not neon color, and bold original murals and signs. #111 stays the toon (Jet Set Radio / Hi-Fi Rush) direction; the two looks share the level, the facade shader, the murals and the props and differ in light and materials.
- Rules it fixes for #157/#158/#160: an albedo ceiling of 0.6 linear (today's stucco, modern, shotgun and storefront pastels and the white trims are over it), a tonal-range gate (day frames p2 ≤ 20, p98 ≥ 230 luma), roughness and metalness ranges per material class, one warm key and one cool fill per time of day, lamp pools and hot signs at night, per-district palettes and accents, texture sizes per tier, and the AGENTS.md political rules.
- Honest "today" frames come from the real renderer at fixed cameras (`scripts/art/pbr-frames.mjs`, `scripts/art/shots-today.json`): trail, O4W storefront street with murals, Ponce City Market, skater close-up, dusk, night (`docs/style-frames/today/`); the trail, skater and night frames are also option A of their style-frame subject.
- Style frames (#114) use free methods only: in-game captures with URL params (time, weather) and a page-side runtime tune (`tuneLook`, grade and bloom uniforms, applied from the page, no game source change), plus scripted ImageMagick paintovers (`scripts/art/paintover.sh`) of the captures. No image model was used (0 credits): the paintovers already show the two biggest gaps (the pale hazy lawn and the compressed tonal range), and a generated frame would show a city the renderer cannot match. An image-model batch stays an option for the owner, with the cost shown first.
- Frames ship as JPGs with one `<frame>.provenance.json` each and a folder `provenance.json` listing them in `docs/style-frames/<subject>/`, with a grouped contact sheet; the owner chooses the frames to keep, and the chosen ones go into the doc.

## 2026-11-06: epic/city-look — art direction for the pbr look, second check (#159)

(Placed next to the first #159 entry, not at the end of the file, so it does not conflict with open PRs.)

- `docs/art-direction-pbr.md` is rewritten after PR #182: target references in words, the palette with hex values, material rules per surface (brick, concrete, asphalt, trail, glass, metal, foliage), light and time of day, fog and grade, skaters and NPCs, mural rules, and a table of what the low, phone and high tiers keep under `?look=pbr`.
- The phone tier keeps the standard materials, the palette albedos, small ground scans, the sky light, a cheap grade, the skater rim and the bold far windows. It drops shadow maps, GTAO, bloom, height fog, wall scans, the facade kit, leaf cards and the toon ink. The phone and low tiers still default to toon (#191: pbr costs 8 to 12 times the toon frame per pixel on the software GPU).
- Check: nine headless frames at commit de429e3 (six BeltLine places on high, one night, the trail on phone and low), in `docs/art-direction-pbr/` with `provenance.json`; cameras in `scripts/art/shots-159.json`. Brick, glass, asphalt, trail, the day light, the skater and the murals meet the target. The gaps are issues #195 to #203: phone ink and grade, night lamp pools, flat lime lawn, flat mural walls, bridge concrete, lines over Ponce City Market, flat sky (tonal gate), leaf-card speckle, and Nia's green pants on the lawn.
- No `src/` change in this entry; it is docs and screenshots only.

## 2026-11-05: epic/city-look — style frames, round two: one clear direction per option (#114)

- The owner found the first round of options too close to tell apart: in-game time-of-day and grade changes barely move the pbr look (a #160 finding in its own right), and the first paintovers were mild.
- Round two keeps option A as the game today and makes B–E one clear direction each: hot noon, golden hour, overcast soft, neon night, wet street, warm lamps. They are heavier scripted ImageMagick paintovers of the same captures (`scripts/art/paintover.sh` modes `hot`, `golden`, `soft`, `neon`, `wet`): lawn recolor, lilac asphalt darkened, sky replaced, regrade. 0 credits; no image model.
- Each contact-sheet tile carries a "Look at:" line naming what changed; the per-frame provenance records the paintover mode and its tuning variables.

## 2026-11-06: epic/city-look — pbr materials, Atlanta palette and look pass (#157, #160)

(This entry is placed here, not at the end of the file, so it does not conflict with the open PRs that add entries at the end.)

### Decisions

- No toon material in `?look=pbr`. The procedural cars, the crowd NPCs, the street sign blades, the landmark sign boards and the landmark far LOD now use `litMaterial(look, ...)` (metal/rough under pbr). `window.__atl.materials` lists the material types and any toon material left; at the six standard cameras it lists none. `MeshBasicMaterial` stays only for lamps, fact cards, tree impostors and the shadow blob (unlit by design).
- New pure module `src/render/pbr-palette.js`: albedo ceiling (0.6 linear) and floor, roughness and metalness per material class, the palette, accent, grade tint and fog tint per district, the grade by time of day, the height fog formula, the env light by sky luma, the bloom threshold by daylight, the bold far-window colors and the material audit. The shaders use GLSL copies of the same formulas. The values are in `docs/style-sheet-pbr.md`.
- New `src/render/pbr-look.js` writes the light each frame: the grade pass uniforms (time of day × the district at the camera, blended over 120 m past each anchor radius), the fog tint, the skater rim, the pbr sun (weather sun × 1.4), the bloom threshold, and a new env map baked from the sky when its colors move. `?pbrgrade=0` turns it off; `?heightfog=0` keeps the stock fog.
- Env light: before, the env map was baked once from the noon sky, so dusk and night were lit by a noon sky (the blue-gray dusk and night of the art direction). Now the map follows the sky, and its light falls only with the square root of the sky luma (cap × 3), with a ground bounce floor of 0.15 (`envForSky()`).
- Sun: the weather sun (3.0 peak) is set for the toon ramp; under pbr a 0.6 albedo wall reached about 186 of 255 and no day frame had a highlight. The pbr look scales it by 1.4. The bloom threshold goes to 2.4 in the day, so no sunlit surface glows (0.92 at night).
- Grade pass: contrast on the luma around 0.18 (as `gradeColor()` in look.js intended; the old shader turned around 0.5 in linear HDR), saturation, split tone, black lift, district tint. Day 1.14 contrast, golden hour warm, dusk cool with lifted blacks, night warm split.
- Height fog: the stock fog chunks are replaced in the pbr look only. The fog is thinner high up (× 0.55) and full under the eye, with a light ground haze, and full at the far plane at every height, so the far cut never shows. The fog color takes 40 % of the district fog tint by day.
- Far windows: a window cell under 34 px goes to one flat bold color (deep blue, teal, indigo, sky, one warm pane in five); under 16 px the interior room is not computed at all. Fine detail (scan relief, sill, lintel and slab bands, pane wobble) fades from 48 to 20 px per cell. The far facade mean uses the bold window mean.
- Ground: grass gets a per-channel albedo factor (lawn `#628a46`, park `#548d3f`, in the `#4f7a3a`–`#6f9a4a` target) and a roughness floor of 0.92; the mint-gray haze is gone. Asphalt goes to about 0.09 linear with no lilac cast.
- Skater: a rim light from the horizon color (no ink pass), 0.55 by day, 0.8 at golden hour, 0.3 at night, chained after the NPC outfit hook; a roughness floor of 0.42 on non-metal skater materials (no plastic skin).
- Not changed: the GTAO settings and pass (open PR #166 changes those lines), the facade kit placement (PR #174), the pedestrians, the terrain (PR #172). The style wall colors in `styles.js` are shared with the toon look and are not re-authored; the pbr shader caps them at the ceiling and keeps the hue.

### Evidence

- Vitest: `src/render/pbr-palette.test.js` (44 tests: ceiling, palette limits, ground greens and asphalt, classes, character roughness, window colors, screen fades, district weights, time grade continuity, grade formula, height fog, env by sky, bloom, material audit, the skater rim and hook chain) and a sun-scale test in `look.test.js`. Full suite: 1 failure, the known base failure in `src/level/geo/styles.test.js` (it fails the same way on `epic/city-look` adf3577). Some heavy tests time out at 5 s when a headless browser runs at the same time; they pass with a longer timeout.
- `npm run build` passes.
- Playwright headless before/after at the six standard cameras, 1280×720: `reports/pbr-look-pass/` (README with the table, `before-after.jpg`). Draw calls are the same at every camera (358, 218, 144, 526, 404, 226); triangles are the same or lower (Ponce City Market −72).
- Tonal range (luma p2 / p50 / p98): trail 14/135/215 → 0/148/235, skater 14/148/221 → 0/164/230 (both meet the day gate p2 ≤ 20, p98 ≥ 230); street 17/135/189 → 14/148/196 and Ponce City Market 14/70/198 → 20/84/210 (better, not yet at 230); dusk 12/48/180 → 0/50/189; night 13/37/183 → 7/26/179.

### Limits

- Not verified: the 55 FPS median on the high tier (#157). The cloud machine has no GPU (SwiftShader). Measure on a real GPU.
- Phone tier: the default phone look is toon, and every change is behind the pbr look. Measured (SwiftShader, 640×360, trail camera, mean of 4 frames, two runs each): draw calls 86 → 86, triangles 194,291 → 194,291, frame time 106 and 342 ms before, 97 and 91 ms after (noisy on a shared CPU, not worse). Phone-tier decision for the pbr look: it stays off by default on the phone tier (`lookFor()`); `?look=pbr` still works there and on the low tier (checked: no page error, no toon material).
- `?look=toon`, `?quality=low` and `?quality=phone` load with no page error after the change.
- The street and Ponce City Market day frames do not reach p98 230 (the pale sky fills their top half).
- The olive pants of Nia now sit on a mid-green lawn; the rim and the value step keep her readable, but an outfit color review is a follow-up.

## 2026-11-05: epic/city-look — traffic lane following (IDM), lamps, signals, crosswalk yields

> **Replaced** (the traffic policy) on 2026-11-23 by "Calm traffic with no collision (#261)". The lane following, the lamps, the signals and the crosswalk yields stay as they are.
- Lanes: `trafficLanes()` (`src/sim/traffic/traffic.js`) now builds one lane per travel lane of `laneLayout()` (`src/level/geo/lanes.js`), at the lane centers between the painted lines (`runLaneOffsets()` in `src/sim/cars.js`), curb lane first. The BeltLine level goes from 9 to 15 lanes (54 to 68 moving cars) (Ponce de Leon 3 + 2, North Avenue and John Lewis 1 + 1 each, Freedom Parkway one-way). Cars stay in their lane: no lane changes yet.
- Following: the Intelligent Driver Model (`idmAccel()`, a 1.5, b 2.5, s0 3 m, T 1.4 s, delta 4, hard limit 6 m/s²) replaces the target-speed rule. Stop lines, crosswalks, and the yield point before the skater are fixed points (`idmStopAccel()`): the IDM toward a virtual car at rest, plus a 1 m/s creep and a kinematic last half metre, because the plain IDM reaches a stop point only asymptotically. A car on a two-way street slows to 3 m/s for its U-turn, and spawns no faster than a calm stop before the next stop line allows.
- Crosswalks: each lane keeps the `crosswalksOf()` crosswalks on its path. A car stops 1 m before a crosswalk with the skater on it (even on the far half, out of the car lane) and waits; the intersection stop also waits for a clear far crosswalk. The 2 m hard rule and the in-lane yield are unchanged. Calm traffic only (AGENTS.md): cars never threaten the skater.
- State for the view: `accel`, `brake` (`brakeLevel()`: 0 cruising, 0.4 to 1 on deceleration over 0.3 m/s², 0.8 at rest), `signal` (`turnSignal()` on the heading change over the next 30 m, with hysteresis; U-turns signal left), and `crossing`.
- Lamps: the vehicle GLBs share one atlas material, so the lamps are their own unlit layer (`lampLayout()`, `lampLevels()` in `src/render/car-models.js`; `createLamps()` in `src/render/car-view.js`): head, tail/brake and amber corner signal quads on every moving car within 240 m, and an additive headlight pool on the street within 120 m. Headlights are dim running lamps by day and full at night by the weather window factor (`weatherView.state.windowLit`, the facade `uLit`), passed from `src/main.js`; no weather file changed. Brake lamps brighten over the tail glow. Signals blink at 1.5 Hz with a per-car phase. Cost: 2 draw calls at night (1 by day), 2 triangles per lamp.

### Evidence
- Vitest: `src/sim/cars.test.js` (free road, standstill gap, the IDM equilibrium gap, a 6-car platoon behind a braking car with no collision, stop points without overshoot or crawl, lane centers from lane tags, signals, brake levels, crosswalk test), new `traffic.test.js` cases (brake lamps at a stop line, U-turn signal and speed, crosswalk stop with the skater out of the lane), `car-models.test.js` lamp cases.
- Playwright (headless Chromium, `?level=beltline-eastside&quality=high&view=fixed`, same cameras before and after), screenshots in `reports/traffic-flow/`. Cars: draw calls 4 to 6 at night, 4 to 5 by day; triangles at the North Avenue camera 33,978 to 38,421 (the car mix in view differs by the new spawn, lamps add under 1,000); download 50.96 to 51.08 MB (code only, no new assets). Skater on the North Avenue crosswalk: both approaching cars stopped 6.2 m from the skater (`crossingYields` 2) with the brake lamps on.

### Limits
- No lane changes or merges, no traffic lights (stop-sign style boxes as before). Parked cars have no lamps. Headless frame rate makes the sim slow in wall time, so browser yield checks wait longer.

## 2026-11-05: epic/city-look — the Blender facade kit in the pbr look

### Decisions

- The pbr look draws `assets/facades/facade-kit.glb` (docs/facade-kit.md, "In the game"): `src/level/geo/facade-kit-glb.js` (pure) runs `facadePlacements()` on every building that is not a claimed landmark footprint, from `frontEdges()`, `chooseStyle()`, `buildingSpan()`, `muralWalls()` and `floorCount()`; `main.js` loads the GLB while the meshes build (a failed load keeps the whole procedural kit) and `src/render/facade-kit-view.js` draws the kit. The toon look keeps the whole procedural kit. `?kit=0` drops both kits, `?depth=0` both depth-tile kits, and `?kitglb=0` the GLB kit only (the BEFORE of the evidence).
- Cost: the whole GLB kit is one `BatchedMesh` (all nodes share the kit material), the shop names on its sign boards a second one, so it adds 2 draw calls at any camera. One `InstancedMesh` per module per 50 m tile cost 30–112 draw calls at the test cameras. Culling is per building, not per tile: a building is drawn while its procedural depth tile is (tile center closer than `DEPTH_DISTANCE`, 120 m) or while the building is closer than 120 m (the far wall of a long building), and it switches to far geometry past `LOD1_DISTANCE` (30 m, was 60; the `_lod1` nodes, else `farGeometry()`, the street-facing and large horizontal faces, about 40% of a frame), and drops the small trim (`TRIM`) past `TRIM_DISTANCE` (35 m). Past 120 m the shader facade alone is drawn, as before. Without `WEBGL_multi_draw` the batch would draw once per instance, so the GLB stays off there (the prop batch has the same dependency).
- The window and shop glass panes of the GLB are cut out at load (`withoutGlass()`, the atlas glass strip), so the facade shader's glass and room interiors show through the frames; the GLB panes were flat dark glass over them. The door glass stays.
- The procedural kit leaves out what the GLB replaces, per slot (`kitCovers()`): the sill, lintel and head of a window with a GLB frame, the pier on a bay line with a GLB pilaster, the sign band of a bay with GLB shop glass, and the procedural door where there is a GLB door (the step and the lamps stay, the lamps on the pilaster face). The shader shop glass and windows stay: the modules frame them (their panes cut out).
- Kept procedural (`GLB_SKIP`): the awnings (they match the street awnings), and the cornice, coping and belt course. Those are in the building tiles, drawn at every distance; the GLB runs in the depth tiles would leave the roof line bare past 120 m.
- The shop-name decals (`shop-names.js`) go on the GLB sign boards; a GLB sign board under a named shop sign (`shop-signs.js`) is left out. `decalQuad()` wrote each quad past the end of its buffers (it started at the buffer capacity), so no shop name drew before; it now writes quad by quad (`shop-names.test.js`).
- `facadePlacements()` takes `floors` (the shader's floor count, OSM levels included, so the frames stay on the shader windows) and the door bay of `frontEdges()`, and tags each module with its slot (`bay`, `floor`, `line`).

### Evidence

- See the PR: labeled BEFORE (`?kitglb=0`) / AFTER shots from the same cameras (`node scripts/assets/facade-kit-wired.mjs OUT_DIR`), with the costs.

### Limits

- The GLB kit has no colliders, like the rest of the kit.

## 2026-11-05: epic/city-look — Meshy pedestrians, street furniture and BeltLine props (#133, #115)
- The owner set a hard cap of 400 Meshy credits; the lean list cost 351: six rigged people at 26 each (meshy-t2.5 preview 5 + refine 10, rigging 5, two library clips at 3), and 13 static props at 15 each (dog, stroller, drinking fountain, bollard, cone, barricade, e-scooter, city bike, bike dock, food cart, picnic table, umbrella, one original sculpture). `scripts/assets/meshy-people-props.mjs` checks its task log before every paid call and refuses a task that would pass the cap.
- meshy-t2.5 in a T-pose rigs cleanly, and every rigged person gets the same 24-bone humanoid skeleton, so clips bought for one person are copied to the others in Blender (`people.py --share`) for free: each person ends with walk, run, idle, sit and cheer; the dog walker's idle, the elder's sit and the stroller dad's push are bought once.
- Meshy rigs only humanoids, so the dog gets a 14-bone armature and walk/idle clips keyed in Blender (`scripts/blender/dog_rig.py`), 0 credits.
- People: about 6k triangles (lod0) and 1.2k (lod1 at 25 m) on one skin, 1K base color, 0.5-0.75 MB per GLB. Props: 0.4-4k triangles with lod1s at 20 m (sculpture 60 m). The 19 GLBs total 7.1 MB; none is over 0.8 MB.
- First shipped as assets only (the placement files were being merged by another session); the owner then asked for them in the game (below).
- The cyclist's `ride` is a seated pedaling loop keyed in Blender over the sit pose (0 credits). The bike first shipped static; its wheels and crank now turn (below).
- Review of the first shots (owner): the people had a dark smoky halo, moved oddly and looked lumpy. Causes and fixes:
  - Halo: the game's GTAO counted anything within 4 m in depth as an occluder, so a person in front of open ground darkened it. `thickness` is now 1 m in `src/render/post.js` (one value, whole game): wall feet and inside corners stay dark, nothing in open ground haloes.
  - Specks (owner, after the remake): a speckled dark patch was still left around feet and paws: the GTAO samples took the legs as occluders of the ground right behind them. In the pbr look the GTAO depth/normal pass now skips skinned meshes (Nia, the NPC skaters, the people, the dog), as it already skips points and lines; the sun shadow grounds them. Static props still occlude. The toon look keeps them (its ink outlines read that depth). Side effects: a character's own pixels take the AO of what is behind it, and photo-mode tilt-shift sees the depth behind a character; the preview's `people` shot also drops from 400 to 268 draw calls (the AO pass no longer draws the people). Same-camera BEFORE/AFTER: `scripts/assets/people-props-shots.mjs` (now `peds=0`).
  - Motion: two library clips walked off (Push_and_Walk_Forward 2.7 m, Catching_Breath 4.3 m) and popped back each loop; every clip now has its Hips drift removed. Shared clips were copied as local rotations, but each Meshy rig has its own rest orientations, which tilted the body; they are now baked per bone in armature space relative to the rest. `push` and `ride` are keyed with a two-bone IK in Python (`people_ik.py`; Blender's IK constraint misses on these rigs because the glTF importer's bone tails are not the child joints): hands on the stroller handle, and on the bike's grips with feet on the pedals.
  - Shape: meshy-t2.5 at 6k triangles was blocky up close next to Nia and Marcus (17-18k). The owner approved a new 400-credit cap for remaking the six bodies on meshy-7.1 (standard, remeshed to 15k triangles): 205 credits, preview 20 + refine 10 each plus rigging 5 on five of them (the first rig was charged 0); all-in 351 + 205 = 556. The clips bought with the first bodies are reused on the new skins, so no clips were bought again.

- Free Blender fixes (owner: the remake's 400 was its own budget; a further 200 credits were offered and kept unspent, so these cost 0):
  - Wheels: `scripts/blender/prop_wheels.py` cuts the wheels of the `city_bike`, `e_scooter` and `stroller` (and the bike's crank arms and pedals) out of lod0 as child nodes pivoted on their axles, found as the faces inside a cylinder around the axle, narrow enough across to leave the fork and stays (the bike's whole wheel, with the dark spoke panels Meshy painted, turns; the scooter and stroller keep their hubs still), and keys one looping clip: bike `ride` (crank one turn per second in phase with the cyclist's feet, wheels two), stroller `push`, scooter `roll`. lod1 stays static. Each spinning part is one more draw call (bike 3, stroller 2, scooter 2). Rings, not new bones: the props stay unskinned.
  - The cyclist's feet circled 16 cm behind the crank and pedaled backwards; the ankle circle is now centered over the crank axle measured on the bike (radius 0.137 m, its crank length) and turns forward. Saddle and grips moved 2-3 cm so the legs and arms reach (worst miss 3 cm, was 6).
  - Stroller dad's far hand: it left the handle for half the loop (15 cm away) because the walk sampled for `push` came out mixed with the NLA tracks of the clips made before it, not because the arm was short. Sampling now mutes the other tracks (`ride` too); both hands stay on the handle through the loop (0 cm miss), with a slight lean into it.
  - Leash: the dog walker and the dog are separate models that move independently, so the leash is not baked: `src/render/leash.js` hangs a parabola of fixed length (sag solved for the arc) between the walker's `LeftHand` and the dog's `neck`, which the preview draws as a thin tube each frame.

## 2026-11-06: epic/city-look — the Meshy people and props in the game (#133, #115)
- Owner: "put them in a game". The walkers from #171 are the crowd, so in the pbr look the nearest of them (8 on high, 3 on phone, 0 on low, within 45 m) become the rigged Meshy people. The rest keep the instanced figures, which cost one draw call per variant. This keeps the skinned cost bounded: up to 8 people at 15.6k triangles each (1.2k past 25 m), plus a dog, a stroller and a leash per pair. The walk clip plays at the walker's pace, and the idle when it stops. `src/render/ped-models.js`; `peds-view.js` skips those walkers. `?pedglb=0` turns it off.
- Props go through `src/level/geo/props.js`: `FURNITURE_PROP` maps `drinking_water` and `bollard` to the Meshy fountain and bollard, and a BeltLine stop rule adds tables, umbrellas, carts, docks with a bike and a scooter, and sculptures. The stops go before the row trees, so a tree doesn't take their spot; the trail trees around a stop move. The sculpture turn has its own seed, so every other tree keeps its draws. They are solids (`PROP_SOLID`). The kit batch skips kinds with no kit template, so `src/render/people-props-view.js` draws them as one InstancedMesh per GLB mesh and LOD, refilled every 2 m of camera travel.
- Not used: the cyclist (no bike lane or rider sim yet), the sit pose (no seat goal for walkers), cones and barricades (no construction data).
- Bike front wheel: the dark spoke panel Meshy painted on it was left out of the wheel because the cylinder around the hint axle cut through it. The wheel cut now uses the axle measured on the mesh and r 0.38, so the whole wheel turns, panel included.

## 2026-11-05: epic/city-look — skating grades on the playable ways (terrain A)

- Problem: the DEM put 40%+ ramps on the ways (bridge footway `w1118177210` about 47%, a Beltline access path 75%, streets to 42%). At 47% gravity on the slope (20 m/s² × 0.42) beats the push (8 m/s²), so the skater stops and rolls back.
- `gradeWays()` (`src/level/geo/terrain.js`, called from `scripts/build-block.mjs` after `gradeTrail()` and again after the embankments and bridge ends) grades the grid nodes under the streets, sidewalks and paths to `WAY_GRADE.max` (10%). It takes the upper and lower grade envelopes of the way network (a Dijkstra-style pass with a binary heap; ties go to the lower node index, so the output does not depend on the strip order) and keeps their mean, then blends the change into the next 32 m. The trail band (already at rail grade from `gradeTrail()`) and the bridge nodes (`bridgeNodes()`) are pinned, so the trail, the underpasses and the deck ends keep their height. A last `gradeFootprints()` pass after it keeps the plinths low.
- Result on the BeltLine level (terrain normal at the way samples, streets + sidewalks + paths): p50 grade 0.208 → 0.091, p90 0.480 → 0.140, samples over 30% 323 → 51. The effective ground under the skater (`wayGrades()`): streets max 0.415 → 0.195, sidewalks 0.306 → 0.204, paths 0.753 → 0.390. Plinths: median 1.38 m, 56 over 3 m.
- Grade limit: the ground sampler (`src/level/geo/geo-ground.js`) bends each terrain and deck normal to at most `GRADE_LIMIT` (0.3) with `limitGrade()`; the height stays the real one. The slope pull is then at most 5.7 m/s², under the push, so the skater can push up any short ramp that is left (bridge stairs, embankments, lawns) and only a real wall (`SKATE.maxStep`) stops her. The controller is unchanged. 0.15 and 0.2 were tried: both changed the seeded NPC crowd run enough to fail `skaters.test.js` (a near contact, a short distance); 0.3 passes it and leaves the ways (10%) and the trail untouched.
- Side effect (Devin Review flag): the bent normal (y 0.96) passes the controller's flat-ground gate for the wall probe, so ground that rises more than `SKATE.maxStep` within the body ring (about 77% or more, 93 half-cell samples on the level, 78 within 20 m of a way, mostly embankment faces) now counts as a wall: the skater bonks off it instead of rolling back down. Neither case lets her climb it; the bonk is the usual wall response and she can turn away, so it is kept.
- Hosted bridge ends: a footway deck that lands on another deck (`w1118177210` on `w431443668`) now has a level landing over the host's width (`deckLine()` lands), so the stair meets the host deck at its height and the skater rolls on with no bonk.
- `buildingSpan()` samples the walls every 1 m (`WALL_STEP`): the graded ground near a way bends more between 2 m samples, and the plinth missed the lowest foot.
- The level was rebaked with `scripts/build-block.mjs --offline` from the cached raw data; only `terrain.data` and `stats` change, so the #146 and #147 data stay as they were.

### Limits

- A few short ways stay steeper than 10% where they meet a bridge end or the trail (path `w30977457` 39%, `w431443667` 26%); the grade limit keeps them skatable. The trail keeps its rail grades (up to 66% on the bridge approach `w83291378`), which `gradeTrail()` owns.
- `assets/map/beltline-eastside/iso.json` (the baked isometric map) moves by half a meter with the new terrain; `iso-map.test.js` fails until it is baked again with `scripts/bake-iso-map.mjs`.

## 2026-11-05: epic/city-look — pedestrians on the trail, the sidewalks and the street edges
- New: `src/sim/peds.js` (pure, seeded, Vitest in `src/sim/peds.test.js`) and `src/render/peds-view.js`, with a small hook in `src/main.js`. `?peds=0` leaves them out; `?npcseed=<n>` seeds them with the crowd. `window.__atl.peds` gives the count, the min gap, the draw calls, the triangles and the list.
- The gen-city approach (`docs/research/2026-11-04-gen-city-auto.md`): a pool of walkers lives around the camera (140 low, 110 phone, 320 high; radius 150, 140, 200 m, inside the fog). A walker that leaves the pool comes back at the pool edge; a fast travel (a focus jump over 60 m) scatters the pool again. The existing crowd (`src/sim/npc/crowd.js`, a fixed set near the spawn) stays as it is.
- Routes (`pedRoutes()`): the BeltLine trail (keep right 1.7 m off center, the shoulder as room), the sidewalks less the parts on a street (the `sidewalkLayout()` cuts), chained over the joints, and the street edges: 1.1 m past each side of a main or residential street (`EDGE` in `lanes.js`) where that line is on open ground or a park (`edgeWalks()`). BeltLine level: 2 trail routes (2.3 km), 174 sidewalk routes (29.9 km), 319 edge routes (25.5 km). Walkers do not use the street lanes.
- Density: a base per route kind (trail 1, sidewalk 0.3, edge 0.1) times one plus the sum of Gaussian hub bumps (sigma 30 m): storefront fronts (`frontEdges()`, peak 1.2), named shops (`shopSignName()`, peak 3) and landmark outlines (`LANDMARKS`, peak 4 every 25 m). 233 hubs on the BeltLine level (161 storefront, 8 shop, 64 landmark). Near a hub, walkers stop now and then (window shopping) and some spawn standing.
- Behavior: walkers keep right, follow a slower walker going their way, step aside for Nia (7 m), the crowd, the NPC skaters, the street props and each other, and turn around at a route end or after 3 s held. A move that would overlap another walker or Nia does not happen, so walkers never overlap (min gap 0.000 m over 60 s × 3 seeds × 3 places at 320 walkers). They never change Nia's motion; the e2e crowd test that compares her ride with the pure controller still applies.
- Render: 3 part-packed figures (walker 152, dress with a tote 188, backpack and cap 176 triangles), each one `InstancedMesh`, so 3 draw calls. Each vertex carries its part (leg side, arm side, joint height) and its tint channel (shirt, skin, pants, or fixed); each instance carries its shirt, skin and pants colors and `pedAnim` = (phase, stride). The vertex shader turns the legs about the hip and the arms about the shoulder and bobs the body; the CPU writes one matrix and a few numbers per walker. No skeleton and no CPU animation. The phase advances with the distance walked, so feet do not slide. The material is `litMaterial()`, so the figures follow the toon or the pbr look. Procedural geometry only: no generated assets, so no provenance file.
- Tone: bright shirts (Hawks red, Braves navy among them), a range of skin tones, people out walking and shopping. No conflict, no danger content.

### Evidence
- Vitest: `src/sim/peds.test.js` (14 tests: routes on the right surfaces, hubs, hub weighting, seeding, no overlap, recycle around a moving focus, fast travel, give way to Nia, pauses near hubs, phase). Full suite: 1 failure, the known base failure in `src/level/geo/styles.test.js`.
- Download: main chunk 938.8 → 953.4 kB (+14.6 kB), gzip 245.9 → 251.3 kB (+5.4 kB), on `epic/city-look` a3ba26e. No new asset files.
- Draw calls and triangles, the same build with `?peds=0` (BEFORE) and without it (AFTER), the same cameras (`scripts/art/pbr-frames.mjs`, pbr look, `npcs=0&cars=0`):
  - high tier: trail 352 → 358 calls, 889,749 → 1,000,133 triangles; street 212 → 218, 859,549 → 970,317; Ponce City Market 138 → 144, 391,219 → 500,883. The GTAO pass (`src/render/post.js`) draws the scene a second time there, so the 3 walker meshes count twice (320 walkers).
  - low tier: trail 69 → 72 calls, 152,484 → 176,752 triangles (140 walkers).
- Walkers grow in over the outer 15% of the pool (`createPedsView`), so the ones that come and go at its edge do not pop inside the fog-free distance on the high tier (fog starts at 260 m, the pool ends at 200 m).
- Heights come from the level less its buildings, so a walker at a footprint edge stays on the sidewalk. The crowd, the NPC skaters and Nia block spawns and moves.

## 2026-11-05 — Marcus fingers, knee pads, and wristbands (#168)

- Fit Marcus's 40 finger joints to his hand mesh. The joints came from Nia's
  rig and sat 0.13 m behind the wrist. No vertex had a finger weight.
- Find the fingers with a geodesic merge tree from the wrist. Each finger
  region is complete when it joins another large region. Sort the regions
  from the thumb. The fit stops if a hand has fewer than five fingers.
- Split only the hand weight between the hand and the finger chains. Keep the
  forearm weight, so the wrist seam does not change.
- Weight each knee pad from one field: the cap and the lower strap follow the
  shin, and the thigh share starts at the knee joint and ends 0.06 m above it.
  A lower band (0.02 to 0.08 m) pulled the thigh skin away from the shorts hem.
  A higher band left the cap fold in place. Skin within 0.03 m takes the pad weights.
- Give the skin under each wristband the band weights.
- Keep the 24 runtime clips unchanged in this step. The clip rebuild (#170)
  re-keys them on the corrected body.
- Evidence: `reports/skater-168/` (Blender close renders of the exported GLB,
  before and after) and the Playwright contact sheets in
  `assets/skaters/marcus/clips/`. Real skaters and the owner must still
  review the hands in motion.

## 2026-11-05 — All runtime clips on the v2 bodies (#170)

- Drop the legacy clip transfer. Key the 22 `nia_clips.py` clips on the v2
  body from `raw/forward-v2`. Keep the reviewed `push` and `coast`.
- Use the forward IK for every clip: calibrated pole angles, poles that turn
  with the foot yaw, quaternion foot targets. Also turn the pole at each leg
  key until the knee points over the skate, because one calibrated pole
  angle left Nia's knees 17 to 20 degrees inward in `jump` and `ride_back`.
- Scale `at()` foot x by hip width. Marcus's hips are 1.64 times Nia's.
- Curl each finger about its own axis, so Marcus's splayed fingers close.
- Give Marcus `dance_smoothquad` from the same approved Tripo dance as Nia.
  The clip name stays the same, so the style table and #107 still bind.
- Clip names do not change. Both GLBs have 25 clips.
- Known: the e2e T-pose gate fails its control check (too few silhouette
  pixels) on the base GLBs and on these GLBs. It finds no T-pose frame.

## 2026-11-05 — Tripo text-to-motion tests (#169)

- Generate two 5 s motions in Tripo Studio on the Nia carrier project
  72bfc452, through Claude in Chrome: "Dancing in Place" (an Atlanta Laffy
  Taffy groove) and "Skating Turn" (a forward glide into crossover steps).
  Cost: 40 credits, approved by the owner. Balance 2755 to 2715.
- Export each motion as its own FBX (Blender preset, skeleton on). Retarget
  each onto the v2 Nia and Marcus bodies with `skater_motion_retarget.py`.
- Keep both as review clips in `raw/tripo-motion-v2/`. They are not in the
  runtime GLBs. The clip names `dance_laffytaffy` and `skate_crossover` are
  proposals. Adding them needs entries in `src/render/skater-anim.js` and
  owner approval, as for `dance_smoothquad`.
- The retarget removes the forward travel of the skating turn (5.55 m on
  Nia), because the game controller supplies travel. The turn still changes
  the heading by about 90 degrees, so the clip does not loop in place.
- Evidence: `reports/skater-169/`.

## 2026-11-06: #107 (code part) — clip blends, carve lean, foot IK
- Scope: runtime code only. No new clips. The wall slide, bonk, and hard landing clips need Blender and the raw `.blend` files. #170 rebuilds all clips on the v2 bodies later. The code keys on clip names and bone names, not on the bone data of the current clips.
- Fade times: `FADES` and `fadeFor(from, to)` in `src/render/skater-anim.js`. Rules match a clip name, a clip group (`groupOf()`), or `*`. The first rule that matches wins. Fast fades go into an impact (bail 0.05 s, land 0.05 s, jump 0.06 s). Slow fades go between ground clips (carve to carve 0.35 s, into idle 0.4 s, into and out of the backward ride 0.35 s, the half-turn time). A clip with no rule (a new clip name) gets 0.2 s.
- Blender: `src/render/anim-blend.js` (pure). Each clip has a weight. A change starts a smoothstep fade from the weights of the current frame, so the weights always sum to 1. The view no longer uses `crossFadeTo()`. That call reset a clip that was still fading out to weight 0 when a second change came back to it (a pop). Now a looping clip that still has weight keeps its time. A one-time clip (jump, land, bail) starts again.
- Lean: the body banks about the forward axis at 0.6 of the centripetal angle `atan(v * yawRate / g)`, at most 0.22 rad (12.6 degrees), with a 0.12 s smoothing that does not depend on the frame rate. On the coast and the push, the carve clips add a lean pose (`makeClipAdditive()` of the middle pose of `carve_left` or `carve_right` less the middle pose of `coast`), at most weight 0.6. The carve clips themselves get the bank only. `?lean=0` turns the lean off.
- Foot IK: `src/render/foot-ik.js` (pure) plans the feet. It samples the level ground (`env.sampleGround`, no Rapier query) at the ankle and the toe of each skate and takes the higher one, so a skate across a stair edge sits on the step nose. The pelvis drops with the lower foot (at most 0.3 m). A two-bone solve bends each leg in the plane of the clip pose. Each skate tilts toward the ground normal (at most 0.6 rad). A tilted skate holds its ankle at h / cos(tilt) over the ground. The IK is off in the air, on a rail, and in a bail. It fades in over 0.15 s and out over 0.06 s. The leg bones are found by name: Mixamo with any prefix, and Blender `thigh.L` names.
- Phone: the foot IK is off on the phone tier and on a phone device (the same check as the 1024 px skater). `?footik=1` or `?footik=0` sets it. NPC skaters have no foot IK. They get the lean.
- Test page: `anim-lab.html` (`src/viewer/anim-lab.js`) puts a skater on the greybox ramp and stairs and draws the contact sheets for `e2e/skater-blend.spec.js`.

### Evidence
- Vitest: `src/render/anim-blend.test.js` (fade table, blender, lean) and `src/render/foot-ik.test.js` (bone names of both GLBs, two-bone solve, foot plan on the greybox stairs and quarter pipe, tilt, IK weight). 31 tests.
- Playwright: `e2e/skater-blend.spec.js`. Contact sheets: `e2e/__screenshots__/anim-107-{nia,marcus}-{blend,lean,contact}.png`.
  - Stairs (the left skate one 0.17 m step down): gap 0.170 m with IK off, 0.000 m with IK on, for both skaters.
  - Ramp (1.2 m up the 3 m quarter pipe, about 24 degrees, riding across it): Nia uphill skate -0.097 m (into the ramp) to -0.015 m, downhill 0.039 m to 0.000 m. Marcus -0.127 m to -0.042 m, and 0.050 m to -0.015 m.
  - Pop check (largest bone turn in one frame, rad): changes 0.127 (Nia) and 0.121 (Marcus); the push clip alone turns 0.133 and 0.180.
  - IK cost in headless SwiftShader: 0.06 to 0.11 ms per frame.

### Limits
- On a slope the uphill skate can still go 1.5 to 4.2 cm into the surface: the toe moves after the tilt, and the plan samples the ground before it. A second sample pass would fix it for about twice the cost.
- The body stays upright on a ramp. Only the legs and the skates follow the surface.
- The lean pose uses one frame of each carve clip. #170 changes the clips, so look at the lean sheet again after it.
- FPS gate not verified: `npm run playtest` gives a median of 6.7 FPS on this cloud machine (4 CPUs, SwiftShader) for this branch and for `epic/city-look` alike (gate 55). Run it again on the Mac.
- `e2e/skater-anim.spec.js` (3 tests) and `e2e/skater-face.spec.js` (1 test) fail on this branch and on `epic/city-look` with the same errors (for example, the Marcus GLB has no `dance_smoothquad` clip). They are not part of this change.
- No person played it. Real skaters did not review the lean or the blends.

## 2026-11-06 — The BeltLine Eastside is the default level

- A URL with no `level` opens `beltline-eastside` (`DEFAULT_LEVEL` in `src/level/levels.js`). This replaces "The greybox stays the default" in the M1 shell entry.
- The greybox is the debug level. Open it with `?level=greybox`. The e2e specs that need the greybox ask for it by name.

## 2026-11-06 — Fewer walkers (performance)

- The owner reported too many NPCs and a slow game. The walker step (`stepPeds`) was the main cost: 320 walkers on the high tier took 7.0 ms per frame in Node, 140 took 1.6 ms, and 120 took 1.3 ms.
- New counts in `PED_COUNT` (`src/sim/peds.js`): high 120 (was 320), low 70 (was 140), phone 50 (was 110).
- `?peds=<n>` sets the count (0 to 400). `?peds=0` still turns the walkers off.
- The trail crowd (40, 0.2 ms), the traffic (68 moving cars, 0.9 ms) and the NPC skaters (5, 1.3 ms) do not change.
- Not verified: the FPS on a real phone, and the FPS in the browser at 60 Hz (the test browser window was not in view).

## 2026-11-06 — Settings menu for the render tiers (#94)

- O or the SETTINGS button opens a menu: the render tier (Auto, Low, Phone, High), the look (Auto, Toon, PBR), the walker count, and the shadow, ink outline and bloom switches. The game stops while it is open.
- Order: a URL flag (`?quality`, `?look`, `?peds`) wins, then the saved choice, then the device default. The logic is pure in `src/ui/settings.js`; the menu is `src/ui/settings-menu.js`.
- Saved in `localStorage` under `atl.settings.v1`. Every read and write is in try/catch. With no storage the menu still works for the page and says so. The music choice now uses the same safe storage: a blocked `localStorage` used to stop the game from loading.
- The ink and the bloom switch at once (`src/render/post-toggles.js`). The tier, the look, the walkers and the shadows build the scene, so they apply with a reload: the menu says which change needs it and shows "Reload now". That reload drops the URL flags of the changed settings, so the saved choice wins. With no storage, that reload puts the choice in the URL flags instead; the shadows have no URL flag, so the menu says they cannot apply.
- Device default (`qualityFor`): a software GPU gets low; a phone user agent or a touch device with a small screen gets phone; a CPU with 2 cores or less gets phone; every other device gets high. The user agent and core count rules are new.
- The menu is a native `<dialog>` with `showModal()`: the focus stays in it, Escape closes it, and the focus goes back to the button. Every control has a label. The text contrast is 11:1 or more, and the buttons are 44 px tall.
- Not verified: a real phone, and a real GPU (the test browser uses SwiftShader, so its auto tier is low).

## 2026-11-06 — First load: the level builds in workers (#98)

- `drapeMesh()` (`src/level/geo/terrain.js`) was most of the mesh build: it welded vertices with text keys. It now uses number keys in a hash chain and flat vertex arrays, with the same math in the same order. The output is the same to the bit (a SHA-256 of the whole BeltLine build, the far build, and the plain build; `drape.test.js` keeps the first version as a reference). The full build takes 1.4 s in Node, down from 3.6 s.
- The meshes, the low tier's far surface tiles, and the street prop placements (`levelProps()`) build in Web Workers (`geo-mesh-worker.js`, `geo-mesh-async.js`) while the main thread makes the lights, the sky, and the skate env, and the Rapier WASM compiles. The mesh buffers are transferred, not copied.
- A mesh build can be split in tile shards (`shard: { index, count }` in `buildGeoMeshes()`, `shardOf()`, `mergeGeoShards()`). Each (material, tile) mesh is built whole in one shard, so the merged list is the same as one build. Up to 2 mesh workers, one core stays for the main thread; `?meshshards=<n>` sets the count. On the 4-core test machine 1, 2, and 3 shards gave the same first frame (within the noise); more workers help when the build, not the main thread, is the limit.
- Chromium boots a worker with tasks on the main thread. A worker made just before a long main-thread task started only after it (5 s later). So `main.js` waits for the workers' `ready` message (at most 2 s) before the long steps.
- The main thread claims the landmark GLB footprints in its own module copy (`claimLandmarkModels()`); the worker gets a `claimLandmarks` flag and claims them in its copy.
- A missing Worker, a worker error, or `?meshworker=0` builds on the main thread, as before.
- Rejected: baking the meshes at build time. The merged meshes are 20.7 MB raw and 5.0 MB gzipped, against 0.15 MB for the gzipped level file: about 4.5 s more download on the 9 Mbps phone profile, more than the build time it saves.
- `npm run loadcheck` now writes the long tasks (over 50 ms) before the first game frame, and takes `--query <&params>`.
- Not verified: `npm run loadcheck -- --gpu` on a Mac (the issue's gate, under 4 s). This machine has no GPU; the numbers in the PR are SwiftShader with a 4x CPU throttle.
- Next big main-thread step: from `atl:view` to `atl:scene` (the weather, the walkers, the cars, the NPC skaters), about 6 s here.

## 2026-11-06 — Performance baseline and budget (#185)

- One command, `npm run perf` (`scripts/perf.mjs`), measures the BeltLine Eastside on each tier (low, phone, high) and each look (pbr, toon) in headless Chromium. It rides the same 15 s trail path in every run and writes `reports/perf/perf.json`. `npm run perf:baseline` (2 runs each) writes `docs/perf/baseline.json` and the tables in `docs/perf/baseline.md`. It replaces `scripts/prop-perf.mjs` for the baseline; `prop-perf.mjs` stays for fixed-camera A/B checks, and `scripts/load-check.mjs` stays for the phone first load on Fast 4G.
- `?perf=1` times each system per frame with `performance.now()` (`src/perf/frame-cost.js`, read as `__atl.perf.report()`). Off by default: the calls go to a no-op object. The sim systems report a cost per 1/60 s step, because a slow software frame runs up to 5 steps.
- The governor is off in the runs (`?governor=0`), so a slow software frame does not step the tier down during the ride. All tiers use a 1280 x 720 viewport at pixel ratio 1.
- The budget (`docs/perf/budget.json`, checked by `npm run perf:check`) caps only the numbers that do not depend on the GPU: draw calls, triangles, geometries, textures, heap, download. The caps are about 10% over the baseline. Frame times are not capped: headless Chromium uses SwiftShader, a software GPU, so they are relative only. The FPS targets on real devices (the phone tier at 60 FPS on a mid-range phone) are in `docs/perf/baseline.md`.
- The script writes the JSON after each run: a run with the software GPU on the high tier takes about 3 minutes, and a stopped run keeps its rows. The ride stops after 150 s of wall time (`--max-wall`).
- Not verified: any number on a real GPU or a phone.
- The baseline pbr rides did not finish in 150 s on the 4-CPU cloud machine, so their geometries and textures came from an early place on the trail. On a 14-CPU Mac (M4 Max) the low and phone pbr rides finish (about 60 s) and load more: low/pbr 173 geometries and 331 textures, phone/pbr 179 and 341, high/pbr 224 geometries. The PR head before the merge gave the same (low/pbr 172 and 305), so the cause is the ride length, not #98 or #94. The pbr caps for geometries and textures are now about 10% over the finished rides. `perf:check` warns when a ride stops early.

## 2026-11-06 — Sim and view CPU per frame (#189)

- The ground sampler (`src/level/geo/geo-ground.js`) tests the shape box before the shape, and a bridge deck tests its segment before it walks the whole bridge line for the deck height. The output is the same: 300,000 random samples on the BeltLine gave 0 differences against the old code. This was most of the skater and NPC skater step (each sample walked every bridge line in its cell).
- Far-step (`src/sim/far-step.js`): an agent far from the camera and the skater steps every few ticks, with dt times the stride, staggered by its id. Walkers: stride 2 past 40 m, 4 past 80 m, 6 past 130 m (`PEDS.far`). Traffic: 2 past 80 m, 4 past 200 m (`TRAFFIC.far`; the climb cap scales with the stride). Crowd: 2 past 80 m, 4 past 160 m (`CROWD.far`). NPC skaters: 2 past 90 m (`PILOT.far`), past the high tier draw distance; the skater controller rides 60 s at 1/30 s with no fall or bonk. Near the player every agent steps on every tick, so the give-way, the overlap rules and the "crowd never steps into a waiting skater" rule are as before; the overlap rules hold for far agents too, because each move is still checked against the others where they are.
- The far-step needs the camera: `stepTraffic`, `stepCrowd` and `stepNpcSkaters` take `{ focus }`, and without it (the tests) every agent steps on every tick, as before. The walkers always have their pool focus.
- Walkers: a uniform grid (`src/sim/grid.js`, 4 m cells) for the other walkers, and an 8 m grid for the crowd, the NPC skaters and Nia, in place of a scan of the whole pool for each walker.
- Views: the Meshy people and the NPC skaters out of the camera view (`src/render/view-cull.js`, a 2.5 m margin for the shadows) keep their place but skip the clip update, the leash rebuild and the clip, lean and IK part of the skater view sync. A culled NPC skater still moves to its sim position and heading on each frame (`place()` in `src/render/skater-view.js`), so no frozen body or shadow stays at an old place. The traffic view keeps the pitch of a car that has not moved (`cachedPitch` in traffic.js).
- Result on the high tier, `?perf=1`, this 4-CPU cloud machine: the four sim steps (walkers, crowd, traffic, NPC skaters) went from 5.2 to 1.4 ms (pbr) and 3.2 to 1.5 ms (toon); their four views from 1.9 to 1.7 ms (pbr) and 1.3 to 0.9 ms (toon). The skater step went from 0.8 to 0.07 ms (pbr). `npm run perf:sim` (`scripts/sim-bench.mjs`) times the sim steps in Node on the same ride, in seconds, with no browser.
- Rejected for now: one step for far agents with no motion at all (they pop when they come near), and interpolation in the views (more code for a jump of under 0.15 m at 80 m and more).
- Not touched: the other views (HUD, minimap, sky, weather, the pbr light pass, signs, props), about 2.4 to 2.6 ms; the car view's own LOD loop (`src/render/car-view.js`, near the draw call work of #188).
- Not verified: a phone CPU.

## 2026-11-06 — Smaller skater GLBs: WebP textures, lighter clips (#187)

- The four skater GLBs (nia and marcus, `skater.glb` and `skater-1024.glb`) keep their mesh, rig, joints, and 25 clip names. `scripts/assets/compress-skaters.mjs` (gltf-transform 4.5.1) re-encodes them: JPEG textures to WebP (`EXT_texture_webp`, the same pixel sizes), clips resampled (tolerance 1e-4) with the rotation keys as normalized int16, and the meshes Draco again with the M1-01 quantization. Quality: 85 (normal maps 90) for `skater.glb`, 80 (normal maps 85) for the phone files.
- Sizes: nia 6.31 → 2.21 MB and 5.42 → 1.76 MB; marcus 7.81 → 3.18 MB and 5.36 → 2.31 MB. The phone pair went from 10.6 MB to 4.1 MB.
- `npm run perf` on the same cloud machine, before → after (MB on the wire): phone/toon 15.13 → 8.73, low/toon 18.32 → 9.99, high/toon 19.61 → 11.29, phone/pbr 25.87 → 19.46, low/pbr 24.17 → 15.85, high/pbr 36.69 → 28.37. The phone first download is now under the 10 MB target. `docs/perf/budget.json` caps the downloads about 10% over the new numbers. The pbr rides stop early on the 4-CPU machine, so a finished pbr ride (on a Mac) may load a little more.
- Same look: the five views and the face close-up, before and after, differ by PSNR 45 dB or more. The clips differ by at most 0.18 degrees and 0.45 mm at the old key times.
- WebP needs Safari 14 or newer; GLTFLoader reads it with no new code.
- The NPC-only skater model now downloads after the first frame (`src/main.js`, `npcBytes`), so it does not compete with the player skater and the level. The total download is the same.
- Not done, and why:
  - KTX2 (Basis): it saves GPU memory, not download. ETC1S is known to blur photo-like textures such as these Tripo ones, UASTC is bigger than JPEG, and the Basis transcoder adds to the download. Not tried here: the encoder (`toktx`) is not in the build tools. A follow-up if GPU memory on phones becomes the limit.
  - meshopt: with float positions (the face decal shader reads bind-pose positions in meters) the meshopt meshes are bigger than Draco, and gltf-transform writes a second copy of a Draco mesh when meshopt is on for the clips.
  - One shared texture set: the two skaters are separate Tripo models with their own UV layouts.

## 2026-11-06 — PBR ground sets for the pbr look (#158)

- Five PBR sets for the ground of the pbr look: asphalt (street and street decals), concrete (sidewalk and path), trail (the BeltLine), grass (lawn and park), and brick (pavers). Each set has an albedo, an OpenGL normal map, and a packed ORM map (R ambient occlusion, G roughness, B metalness 0). Build: `python3 -I scripts/ground-textures-pbr.py`.
- Source: Poly Haven CC0 scans. Each set (but grass) had 2 to 4 candidates. The script scores each one: `light` (low-frequency light left in the albedo), `shadow` (albedo luminance against the AO map: baked shadows follow the AO), and `seam` (the step across the tile edge over the step inside). It rejects light > 0.06 or seam > 1.6, and picks the lowest light + shadow. A look at the contact sheet rejected four more (a crack line, small pavers, a two-tone pattern, cracks and stains). Picks: `asphalt_floor`, `brushed_concrete_03`, `granular_concrete`, `leafy_grass`, `herringbone_brick`. All scores are in `assets/ground/pbr/sets.json` and each `assets/ground/<set>/provenance.json`.
- The albedo is delit: divided by its wrapped low-pass luminance, so no light patch is left and the tile repeat does not show from 8 m. The surface shader keeps the second, rotated 4.7× sample that breaks the repeat.
- The palette stays: the shader uses the scan over its mean, times the art color × 0.72 × `GROUND_ALBEDO` (look.js). Brick gets a new factor for about `#9c5a45` (linear 0.33, 0.10, 0.06). The AO goes on the sky light only, over its mean, so the mean shade stays. Roughness floors are the low end of each material class (asphalt 0.85, concrete 0.75, grass 0.92, brick 0.8).
- Format: WebP strips, one layer per set, uploaded as WebGL2 texture arrays (`src/render/pbr-ground.js`). The shader needs 3 samplers instead of 12 (the old pbr path, 4 sets × color, normal, roughness), and reads only the layer of its own surface kind, with `textureGrad` so the mip level is right across layers. One material for all ground tiles, as before.
- Tiers. High: 1024 px albedo and normal, 512 px ORM, 2.02 MB download, 60 MiB GPU (RGBA8 with mips). Phone and low (only with `?look=pbr`; their default look is toon): 512 px albedo and ORM, no normal map, 0.32 MB, 13 MiB. Before this, the pbr high tier downloaded 4 color, 4 normal, and 4 roughness JPGs (3.24 MB measured) and the pbr phone and low tiers had no ground maps. Draw calls are the same before and after on every tier and view (`reports/ground-pbr/*/metrics.json`).
- KTX2 / Basis was not used: the Basis transcoder (about 0.5 MB of wasm and JS) would eat most of the download saving, and ETC1S blocks the grain of the normal maps. It would cut the GPU memory by 4 to 8×. Try it if the GPU memory of the high tier shows up on a real device.
- Brick on real places only: `build-block.mjs` marks a footway with OSM `surface=paving_stones|sett|brick` as `surface: "brick"`, with the kind still `path`. In the BeltLine Eastside level that is four footways in Historic Fourth Ward Park. The brick art color is 0.015 from the path color, so the toon look (which draws the vertex colors on the low and phone tiers) shows them as paths; the pbr shader tells them apart.
- The toon look keeps its own maps (`assets/ground/<set>/color.jpg`) and shader. The old pbr-only `normal.jpg` and `rough.jpg` files are removed.
- Evidence: `e2e/ground-pbr.spec.js` (GROUND_SHOTS=before|after) and `reports/ground-pbr/`.

## 2026-11-07 — PBR sky: gradient, sun glow and fair-weather clouds (#201)

- Problem: day frames with a large area of sky missed the tonal gate (luma p98 ≥ 230, `docs/art-direction-pbr.md`). The sky was one flat light blue with no clouds on a clear day, so the top of the frame had no highlight. Ponce City Market p98 190, mural wall 184, Krog 227.
- Change (`src/render/sky.js`, pbr look only, `PBR_SKY` values): a deeper zenith (× 0.72), a gradient that stays pale higher up (power 0.8, toon 0.55), a warm pale band at the horizon (1.22 × the horizon luma, falls to 1/e at sin(elevation) 0.09), a wide sun glow, and fair-weather clouds on the high tier. All of these parts fade out with the sun height (`pbrSkyDay()`: 0 at the horizon, 1 at about 15°), so dusk and night keep the weather colors. Pure mirrors with Vitest tests: `pbrSkyColor()`, `pbrSkyDay()`, `pbrFairChance()`.
- The fair-weather clouds use a grid on the cloud plane with at most one cloud in each cell (45 % of the cells, radius 0.22 to 0.40 of a cell), with a noise warp for a lumpy outline and a gray-blue base on the side away from the zenith. They fade out when the weather cover goes from 0.2 to 0.6 (the weather clouds take over) and at night.
- Rejected: a lower threshold on the old fbm clouds. Its cover changed very much with the view direction (in a sky-only render: 34 % to 64 % to the north, 0 % to 6 % to the south, 0 % in the mural wall corner), so a frame got clouds by chance. The grid gives 13 % to 28 % in each direction.
- At night the pbr sky is the same as the toon sky: the weather clouds keep the toon colors and edges at day 0. In a sky-only render at night, the pbr and toon skies have the same pixels in seven directions. The first version gave the night clouds the sky colors; that removed their light from the night env map and the night lawn went darker (p50 27 → 23), so it was changed back. Note: the hash of the cloud noise is exactly 0 in the grid cell (0, 0), so the grid uses an offset.
- The env map follows the new sky with no new code: `createSkyEnvironment()` bakes a copy of the sky material, with its defines. `envForSky()` does not change: it reads the weather zenith and horizon colors, and the new parts are 0 at night. A test keeps the mean light from the sky gradient on a wall within 10 % of the old value.
- No new draw call or texture: the change is only in the sky fragment shader. The phone and low tiers have no sky dome; their env map gets the pbr gradient without clouds.
- The toon look sky does not change: a sky-only render with the old and the new `sky.js` gives the same pixels.
- Frames (`scripts/art/pbr-frames.mjs`, `scripts/art/shots-159.json`, SwiftShader, 1280 × 720), luma p50 / p98 before → after: PCM 91 / 190 → 98 / 236; mural wall 85 / 184 → 93 / 249; Krog 126 / 227 → 135 / 241; night street 27 / 185 → 27 / 185. Extra: PCM at dusk (20.9 h) 55 / 143 → 55 / 143; Krog at golden hour (19.3 h) 111 / 221 → 116 / 232. No wall albedo changed.
- Caveat: a frame with a small area of sky reaches the gate only when a cloud is in it. The grid makes this likely in every direction, but not certain. An earlier layout gave PCM p98 221 because the building hid its clouds.

## 2026-11-07 — PBR ground: lamp pools at night, hot sign cores, a mid-green lawn (#196, #197)

Both issues change the pbr ground shader (`src/render/pbr-ground.js`), so one PR does both. The toon look does not change: every change is behind `look === "pbr"`.

- **One ground light map, no real lights.** `src/render/ground-light.js` bakes one RG8 texture over the level from the prop placements, once, when the props load. R is the light pool of each street and trail lamp. G is the mulch or bare soil patch under each tree. The ground shader reads it with one texture sample. It does not add a draw call, a light, or a shader loop per lamp. Rejected: one point light or spot light per lamp (hundreds of lights; the forward renderer pays for each on every lit pixel); a uniform array of the nearest lamps (a fixed shader loop, and pools pop in and out at the edge of the set).
- **Map size.** 1 m per texel, with a 12 m margin around the placements. The texel grows when a side is over 2048 texels. On BeltLine Eastside the map is 992 × 1967 texels (3.9 MB of GPU memory, no mips) for 691 lamps and 1729 trees, and the bake takes about 60 ms once, on the main thread, when the props load. The phone and low tiers with `?look=pbr` get the same map; their default look is toon, which does not use it.
- **Lamp pool.** The pool is under the lamp globe, 0.92 m out on the lamp arm (`assets/kit/street-kit.glb`). Radius 8.5 m, falloff (1 − d²/r²)², pools that touch add. Color 4000 K (linear 1.0, 0.64, 0.37). At night the shader adds albedo × color × pool × uLit × 3.2 to the emissive light, so the pool takes the color of the ground under it. uLit is the window light of the weather (0 day, 1 night). The trail lamps are each 24 m and the sidewalk lamps each 36 m, so there is dark ground between the pools.
- **Lamp globe.** The warm globe of the kit lamp (vertex color 1, 0.85, 0.45) glows ×4 × uLit, over the night bloom threshold (0.92).
- **Hot sign cores.** The letters and border of the shop name boards (`src/render/shop-signs-view.js`) and the shop names on the facade sign boards (`src/render/shop-names.js`) are emissive at night: ×8 × uLit, warm white. A second canvas atlas with the letters only is the emissive map of the boards; same mesh, same draw call. The district names painted on the trail do not glow. At night a far shop name keeps its alpha (×4 at 60 m), so it stays a strip of light and does not drop out under the alpha test. The yellow fact card is a tone-mapped basic material, so it stays under the signs and lamps. No mural carries neon today, so no mural line changed.
- **Lawn.** In full sun the grass layer read lime (screen mean `#69ad40`). The grass layer now keeps 85 % of its chroma and 80 % of its value (`LAWN` in pbr-ground.js, also in `groundAlbedo()`), so the mean albedo is in the doc range `#4f7a3a`–`#6f9a4a`. Value noise in world x and z at 41 m and 13 m changes the value ±10 % and the hue ±7 % (warmer and drier, or cooler and fuller). Mulch (linear 0.075, 0.05, 0.032) or bare soil (0.13, 0.095, 0.062) fills a 1.3–2.3 m patch under each tree, with a ragged edge from noise. All of this is in the ground shader, with no extra draw call.
- **Results** (Playwright, SwiftShader, the #159 cameras, `scripts/art/pbr-frames.mjs`; frames and numbers in `reports/pbr-196-197/`):
  - Sunlit lawn screen mean (green pixels in the lower half): Ponce City Market `#6fb343` (S 0.62, V 0.70) → `#6a9d51` (S 0.49, V 0.62); Krog `#76b347` (S 0.60, V 0.70) → `#709f54` (S 0.47, V 0.62); trail `#79af4d` → `#719954`. The target `#60a040` is S 0.60, V 0.63.
  - Night street, peak luma before → after: shop sign 63 → 242, lamp globe 68 → 240, lamp pool on the path 39 → 206, lit window 207 → 207, fact card about 185. The signs and the lamps are now the brightest things in the frame.
  - Draw calls and triangles at the four cameras do not go up (pcm 188 / 389k, krog 230 / 513k, night 295 / 1.05M, trail 303 / 847k when base and branch run at the same time; the walkers move between runs, so a run can show ±1 call).
  - The toon look does not change: toon frames before and after (trail by day, night street) have the same draw calls and triangles, and differ only on wind-moved tree edges, walkers and the turning fact card.
- **Cost** (`npm run perf:check`, the same 4-CPU cloud machine, SwiftShader, so relative only; budget PASS before and after, no cap changed): the ground shader adds one texture sample, two value-noise calls on grass and a few on mulch, per ground pixel. Draw calls and triangles do not go up at fixed cameras. The perf ride on the pbr tiers and the high toon tier stops at the 150 s wall limit at a slightly different place in each run, so its draw calls move by a few (high/pbr 505 → 508, high/toon 836 → 784, where the toon path did not change). Frame mean before → after: high/pbr 7540 → 7601 ms, phone/pbr 2289 → 2175 ms, low/pbr 2725 → 2702 ms; the toon rows are within noise. Textures: +2 on the pbr tiers (the map and the sign letter atlas).

## 2026-11-06 — The gates of epic/city-look pass again

- Problem: the epic CI runs only the Vercel deploy, so unit, e2e and perf failures reached the epic. This entry records the cause of each failure and the fix.
- perf:check geometry caps (phone/toon 167 > 155, low/toon 166 > 160, high/toon 236 > 220): no code regression. Machine load changes the count. The caps stay as they are.
  - Evidence, on a 14-CPU Mac, toon look, all rides finished: the baseline commit bf88815 gave low 152/152 and phone 150/150 at load 18–22. The epic head (with #192, #194, #206) gave low 152/152, phone 149/150 and high 214/215 at load 12–15. Both pass.
  - The same head at load 50–58 gave phone 169 and high 230 (high stopped at 150 s). The #206 session saw the same: 161/158/221 at load 13–28, 169/166/253 at load 50–67.
  - #192 adds no geometry: a probe at the spawn, after the late loads, read 102 before #192 and 103 after.
  - `perf:check` now warns when the load average is over the CPU count. Run it again on a quiet machine before you raise a cap.
  - Not done: the cause of the load effect inside the renderer. `renderer.info.memory.geometries` counts each geometry that was drawn once and not disposed. So the count depends on which frames draw, and a loaded machine draws other frames.
- e2e skater-anim (T-pose mask 148 px): a code bug. The v2 GLBs (#167) have one glTF mesh with 22 (Nia) or 26 (Marcus) primitives, so Three.js loads one skinned mesh per material. The silhouette painted only the first one white. It now paints all of them (`loaded.skinnedMeshes`).
- e2e skater-face (the viewer close-up): a code bug of the same cause. `attachFace()` put the decal on the first mesh, not on the head (`tripo_part_3`). It now puts the decal on each mesh with front vertices under the eye or mouth rect. The in-game toon test passed, but its "closed-smile" screenshot showed open eyes.
- e2e goals (3 results screen tests): a stale test. Since 3a7c54e the controller does not turn the skater around on a grade, and the Vitest hop faces north (yaw +PI/2). The e2e hop still faced south.
- e2e cars (2 draw calls): a stale test. The lamp layer of #173 adds up to 2 calls (lamp quads and headlight pools). The test now checks that the kit bodies are 1 call and the lamps 2 or fewer.
- e2e phone-tier (90–91 calls, limit 80): a stale test. The 80 is from #72, before the BeltLine level, the people, the props and the NPC skaters. The count also changed from 47 to 129 with the time of the read. The test now reads the calls after the late loads, as `scripts/perf.mjs` does, and compares them with the phone cap in `docs/perf/budget.json` (185). This raises the limit; the reason is above.
- e2e autopilot (body_yaw 112–117, limit 120): two code bugs.
  - The main cause: each failed connect to the agent service called `releaseAll()`. The test points the bridge at a closed port, so each retry (1 s, 2 s, 4 s) let go of the push and steer keys of the move hook. The skater stopped after about 0.1 m, and the turn depended on the retry time. The bridge now lets go of the keys only when a connected agent leaves.
  - The `move` hook counted its seconds in wall time, but `gameTime()` counts the fixed ticks. Under load, fewer ticks ran in the same wall time. The hook now counts game time, and stops after 10 times the seconds of wall time when the game is paused.
- e2e landmark-signs (Ponce City Market, 0 yellow pixels): a stale test, and also a base failure that the first list did not have. Without `?time=`, the game uses the clock of the computer, and after dark the sign is dark. The test now pins `time=14&weather=clear`.
- e2e bridges (high tier, timeout at 180 s): a stale test, also a base failure. Since #182 the high tier draws the pbr look, and a pbr frame on the software GPU takes 4 to 10 s. The test takes 17 pictures of the deck joints, which do not depend on the look. It now pins `look=toon`, `time=14` and `weather=clear`. It takes about 2 minutes, so the time limit is now 360 s for a loaded machine.

## 2026-11-06 — The high tier's draw calls and triangles (#188)

- `?perf=1` now splits the draw calls and triangles of each frame by pass and by object kind (`src/perf/draw-split.js`, read as `__atl.drawSplit`, saved in each `npm run perf` row). It wraps `renderer.renderBufferDirect`, which every three.js draw goes through.
- The split showed why high toon had 56% more draw calls than high pbr: not the ink or halftone pass (1 draw call each), not the draw distance. The skaters were. A skater GLB is 22 (Nia) or 26 (Marcus) parts. The toon look gave each part an outline hull (92 hulls), and the toon GTAO normal pass drew the parts and the hulls again (the pbr GTAO pass leaves the skinned meshes out). So the skaters were 184 of the 284 main draws and as many again in the GTAO pass.
- Second cause, both looks: the GTAO pass draws the scene with `renderer.render()`, and three.js draws the sun shadow map in every `renderer.render()` of a lit scene. The shadow map was drawn twice per frame (103 to 107 draw calls and 146 to 156 k triangles on toon).
- Fixes, none of which changes the picture:
  - The GTAO normal pass keeps this frame's shadow map (`keepShadowMap()` in `src/render/post.js`). Its normal material reads no shadow.
  - The parts of a skater merge into one skinned geometry (`src/render/skin-merge.js`): position, normal, skin index and weight, on the same bones. One merged outline hull per skater (toon) in place of 22 to 26. The colour pass keeps the parts: each has its own textures, and an atlas is GLB work (#187).
  - The toon GTAO normal pass draws the merged hull in place of the parts. Under the pass's override material the hull is the same surface (the outline push is in the hull's own material), so the depth and normals are the same.
  - One hidden shadow stand-in per skater (the merged geometry with a plain material of the parts' side) casts in place of the parts; `src/render/shadow-pass.js` shows it only while the shadow map draws. A layer cannot do it: three.js r186 tests the main camera's layers in the shadow pass, not the shadow camera's.
  - `src/render/shadow-pass.js` also skips a caster whose shadow cannot reach the view: its bounding sphere swept along the sun direction (down to 15 m under it) is outside a frustum plane. The same per instance for the batches (props, cars), while each builds its shadow draw list. It is exact but small here: the sun is behind the camera on the ride, so most shadows fall into the view. `?shadowcull=0` turns it off.
- One LOD change: the high tier now shows the coarse far ground of the low tier (`FAR_TERRAIN_BUILD`, a quarter of the triangles) past 350 m (`QUALITY.high.farTerrain`; low keeps 60 m, phone has none). The ground tiles past 350 m were about 118 k of the 252 k ground triangles at the spawn, and they were drawn twice (main and GTAO). At 350 m the fog is already 23%. The coarse ground has no road markings; a marking past 350 m is under half a pixel wide. `?farterrain=0` keeps the exact ground, `?farterrain=<m>` sets the distance; the iso map bake keeps the exact ground.
- Not taken: GTAO from the main pass depth (no second scene pass). The main target has MSAA, and GTAO would rebuild the normals from depth: the AO and the toon ink creases would change.
- Found, not changed: the landmark shadow proxies (`src/render/landmark-models.js`) move to layer 7 and turn on that layer on the shadow camera. Because three.js r186 tests the main camera's layers, those proxies cast no shadow once they move. Fixing it would add shadow draws and change the picture, so it is left for its own issue.
- The parts of an NPC skater clone each have their own `Skeleton` over the same bones (`SkeletonUtils.clone()`), so each part updates its bone matrices every frame. One shared skeleton would save CPU (#189).

## 2026-11-07 — PBR phone and low tiers: no toon ink, the grade stays (#195)

- Problem: with `?look=pbr`, the phone tier went through the lite post pass (`createLitePost`, `src/render/post.js`). That pass drew the toon ink and the halftone and had no grade. The low tier has no post pass, so it also had no grade. The pbr grade (time of day), the split tone and the district tint were lost on both tiers.
- Phone tier, pbr look: `createLitePost` gets a second shader. It keeps the same structure (one scene pass into an 8-bit sRGB target with no MSAA, then one fullscreen pass), but the pass reads one texel and no depth, and applies the grade, the tone mapping and the output color space. No ink, no halftone, no depth texture. `post.grade.uniforms` has the same names as the high tier grade pass, so `src/render/pbr-look.js` writes both in the same way.
- Low tier and the last governor rung (no post pass): the grade goes into the materials. `installMaterialGrade()` (`src/render/pbr-look.js`) adds the grade before the tone mapping in the `tonemapping_fragment` chunk. The tone mapping runs only in a draw to the canvas, so a draw into a render target (the full and lite post chains, the environment bake) gets no grade from the materials. The values are one shared object (`MATERIAL_GRADE`) in the uniforms of each `THREE.ShaderLib` entry: Three.js clones those uniforms per material but keeps a plain object by reference. A `ShaderMaterial` does not get the uniform; GLSL gives it 0, so the grade is off there. `pbr-look.js` sets `on` to 1 only when the post chain has no grade pass, so the grade never applies two times.
- One grade formula in GLSL (`PBR_GRADE_GLSL`, `src/render/post.js`) for the high tier pass, the phone pass and the materials. It is the same formula as `gradePixel()` in `src/render/pbr-palette.js`.
- Rejected: a direct draw to the canvas on the phone tier with the grade in the materials. It removes the fullscreen pass, but the canvas has MSAA (`antialias: true`), and the scene in MSAA cost more: phone/pbr mean frame 2.3 s → 3.0 s on SwiftShader.
- Rejected: a grade pass on the low tier. The low tier has no render target today; a pass adds one target and one fullscreen pass to the cheapest tier.
- Known differences from the high tier. On the low tier the material grade comes before the fog (the Three.js chunk order), so the fog color and the flat background color are not graded. On the phone tier the 8-bit target clips linear values over 1 before the grade, as the ink pass did before.
- The toon look does not change: `installMaterialGrade()` runs only in `createPbrLook()`, and the toon lite pass keeps its shader.
- Perf (`scripts/perf.mjs`, SwiftShader, 4-CPU cloud machine, relative only). Phone/pbr mean frame: before 2327, 2305, 2295, 2228 ms (mean 2289); after 2340, 2316 ms (mean 2328), +1.7 %. Low/pbr: before 2949, 3155 ms; after 3080, 3152 ms. `--budget docs/perf/budget.json`: PASS for phone/pbr and low/pbr; no cap changed. Draw calls and triangles do not change (trail frame: phone 87 calls and 240k triangles, low 82 and 168k, before and after).
- Frames at the same camera (`docs/art-direction-pbr.md`, section 9): luma p50 phone 143 → 149, low 146 → 151. The phone ink is gone. The toon frames on phone, low and high, and the pbr frame on high, are the same before and after (only the people and the leaves in the wind move).

## 2026-11-07 — PBR trees: soft leaf edges, no dark speckle (#202)

- Cause of the dark speckle: two causes. (1) The leaf cut was binary, and at mid range a leaf is less than 2 pixels wide, so the cut aliased into green and sky noise. (2) The GTAO pass saw the leaf cards. Its depth changed at each pixel inside a crown, and the AO turned that depth into dark speckle and a near-black inside. A probe frame with GTAO off removed most of the speckle.
- Leaf edges (`src/render/leaf-cut.js`): the leaf field is now continuous and the shader makes a coverage ramp one pixel wide from `fwidth`. On the high tier the prop material uses alpha to coverage, so the MSAA x4 resolve of the scene target blends the edge. When a leaf on a card gets less than about 2 pixels wide, the card changes to one soft, lobed clump of leaves (`LEAF_AA`). The veins fade out under one pixel. The impostor alpha gets the same ramp. The shadow map pass uses the same cut, so the crown shadows also change to clumps far away.
- Phone and low tiers: no MSAA, so no alpha to coverage. They keep the cut at 0.5 coverage. The clump change still removes the mid-range noise there.
- GTAO: `withLeafCut()` now drops the leaf cards from the AO normal and depth pass. Trunks, crown cores and impostors stay. A leaf pixel gets the smooth AO of what is behind it. Only the pbr look has leaf cards, so the toon ink does not change.
- Darker inside: a crown occlusion on the sky (indirect) light of the leaf cards only (`CROWN_AO`, min 0.5 where the crown normal points down). It replaces the AO that the cards gave, but it is smooth. The albedo does not change. The crown cores do not get it, because GTAO still sees them (with both, the core undersides went near black).
- Crown cores: the icosphere cores of the Blender trees (`markCrownCores()`, in `glbTreeTemplates()`) and the puffs of the procedural trees (`PUFF_CORE_CODE` in `trees.js`) get leaf code -5 and a uv in meters. The shader gives them leafy blotches (0.7 to 1.0), so a core between thin cards does not read as a large flat polygon.
- Albedo floor: Vitest checks that the darkest leaf (vein, clump rim, crown occlusion of the Blender trees, darkest tree tint, pbr scale 0.8) and the darkest core stay over 0.03 linear for every species and season.
- Cost: the same meshes and materials, so the draw calls and the triangles do not change. The fragment shader of a leaf card does a little more work (derivatives and one clump shape).
- Renderer change: one line in `src/main.js` passes `leafCoverage: tier.post === "full"` to `createGeoView()`. No change to the renderer, the composer or `src/render/post.js`.
- Not done: TAA (no TAA pass in the chain). The phone tier depth ink (`post.js`, owned by #195) still draws some ink at leaf edges near the camera.
- Evidence: `docs/art-direction-pbr/202/` (before and after at trail, telephone-factory, mural-wall, trail on phone and low), from `scripts/art/pbr-frames.mjs` with `scripts/art/shots-159.json`. SwiftShader MSAA can differ from a real GPU.

## 2026-11-07 — Nia's joggers are navy (#203)

- Problem: the pbr art direction (#159, `docs/art-direction-pbr/skater.jpg`) showed Nia's dark green joggers on the green BeltLine lawn. The lower half of her silhouette lost its edge. Section 6 of `docs/art-direction-pbr.md` says outfits avoid grass green and trail sand for big areas.
- Decision: the owner chose navy. The joggers change from forest green (texture mean sRGB 51,74,44) to navy `#2E3D6B` (HSV 225°, 0.57, 0.42; luma 61, above the `#303030` albedo floor). The orange jacket, cream top, knee pads and boots, gold wheels, peach toe stops and green wristband do not change.
- Method: `scripts/assets/recolor-skater.mjs` (recipe `nia-navy`) changes only the base color images where the joggers color covers 5% or more: `tripo_part_1`, `2`, `15`, `16` (joggers) and `8`, `9` (the pant cuffs on the boot texture). A texel changes when its hue is 80–125°, its saturation 0.22 or more and its value 36–95 (soft edges). The new texel keeps the linear luminance pattern of the old texel, so folds and stitches stay. The script writes the new WebP images into the GLB binary chunk. The Draco mesh, the rig, the 25 clips and the other 60 images stay byte for byte. Vitest: `scripts/assets/recolor-skater.test.js`.
- Sizes: `skater.glb` 2,210,000 → 2,203,728 bytes (WebP quality 84; 85 made it 3 KB bigger). `skater-1024.glb` 1,755,420 → 1,753,764 bytes (quality 80, as in #187). The download does not go up.
- NPC outfits: the Nia NPC outfits (`src/render/npc-skaters-view.js`) hue-shifted the green band (70–170°). They now shift the navy band (205–245°, saturation 0.3 or more). The green wristband and the bluish metal trucks are outside the band. "cobalt" became "wine" (shift +115°, about 340°), because cobalt is too near the new navy. "plum" now shifts +65° (about 290°).
- Marcus: no change. His colors are a teal jacket and wristbands (hue about 185°, a blue-green, not grass green), navy shorts, white and light gray shirt and pads, dark gray boots and teal wheels. No green or sand areas. The owner decides if the teal is too near the lawn.
- `npm run perf:check` on the 4-CPU cloud machine: budget PASS, no cap changed. MB on the wire: phone/toon 8.73, low/toon 9.99, high/toon 11.29, phone/pbr 19.77, low/pbr 16.15, high/pbr 27.2 (the pbr rides stop early on this machine).
- Evidence: `docs/art-direction-pbr/203/` (before and after at the 159-skater camera on the pbr and toon looks, `scripts/art/shots-203.json`). A headless run on the low, phone and high tiers loaded and animated Nia with no console errors; the phone tier loaded `skater-1024.glb`.
- The turnaround renders in `assets/skaters/nia/views/` and the 25 clip contact sheets in `assets/skaters/nia/clips/` show the navy joggers. The e2e run made them again: `e2e/skater-anim.spec.js` writes the clip sheets, and `e2e/skater-model.spec.js` writes the views to `e2e/__screenshots__/`, from where they were copied. The old views showed the v1 model, so the framing changes too.
- Real skaters still review the look with the move set.

## 2026-11-07 — PBR murals, bridges and the Ponce City Market roof (#198, #199, #200)

Three gaps of the pbr art direction (#159). The toon look does not change.

**Murals (#198).** A mural is paint on a real wall.
- A facade wall that is not brick gets the grain of the plaster scan in its albedo (`WALL_GRAIN`, ±16 % at full grain), from the fine scan and from the same scan six times larger, so the patches read at street distance, not only in the normal and the roughness. The scan is the roughness map that the facade already loads, so no texture is added. Brick walls keep the brick scan. `facadeWallAlbedo()` in `src/render/pbr-palette.js` is the same math as the shader, and the test holds every style wall color inside the albedo limits.
- The mural atlas showed a painted brick or stucco edge that did not match the host wall (painted brick on the gray wall at Krog). `scripts/assets/mural-atlas.mjs` now writes the paint coverage into the red channel of `mural-roughness.jpg` (green and blue stay the roughness). The pbr mural material loads that atlas and discards each pixel with coverage under 0.5 (`withMuralEdge()`, `src/render/murals.js`), so the real wall 8 cm behind shows at the dry-brush edge. The color atlas is the file of 2026-11-05: a new JPEG encode of the same seed differs only by encoder noise.
- There are no free-standing mural panels in the level: every mural is on a building wall (`muralWalls()`). The wall that reads as a panel at Krog is the end wall of a building that the mural almost fills. So each mural gets a plain cast-stone cap and base in the facade kit (`muralFrame()`, pbr only), in the style trim color under the trim ceiling (0.7). The kit joins the building tiles, so it adds no draw call.
- Cost on the pbr tiers: one texture (the mural roughness atlas, 512 px, 46 KB). No draw call.

**Bridges (#199).** Two things drew the bridges:
- The geo bridge structure (slab, parapets, end posts, wing walls) was a cornice face with `BRIDGE.color` (0.8 linear), which the pbr facade shader did not calibrate: near white parapets and a flat beige deck. These faces are now `FACE.concrete`. Under `?look=pbr` they get the concrete class (`CONCRETE`): warm gray 0.37 linear with the plaster scan grain (±14 %), held in 0.25–0.5, roughness 0.75–0.92 from the same scan, and the scan relief on the vertical faces. The scan is in world meters on the plane of the face. The toon look draws `FACE.concrete` as before (as a cornice).
- The black piers and beams were not a material. They were the shadow proxy of the bridge GLB (a mesh with positions only) on the main layer: only a landmark window material moved the proxies to the shadow layer, and a bridge has no window, so with no landmark window in view the proxy drew black. The proxies now start on the shadow layer, and the shadow cameras get that layer when the models are ready.
- The GLB concrete (`lm_concrete` of the four bridge GLBs) gets the same class: the map is tinted to `CONCRETE.albedo` (0.29–0.40 linear from the 1st to the 99th percentile texel). The darkest texels (0.12 linear) are under the band, so the shader clamps the albedo into 0.25–0.5. Its roughness map is mapped into 0.75–0.92.
- No water stains yet: the class allows darker stains only where water runs, and the geo bridges do not know where the water runs. A follow-up can add drip stains under the deck edges.
- The geo bridge structure still draws under the GLB bridges in the pbr look. A follow-up can claim those strips for the GLB, as the landmark footprints are claimed.

**Ponce City Market (#200).** The broken white lines over the roof were the procedural facade kit (cornice, coping, crown panel, solar rows) of the OSM footprint `w184803195`. The GLB claims the footprint, and `claimedIds()` says a claimed footprint gets no facade kit, but `facadeKit()` did not check it. On the slope `buildingSpan()` puts that roof at 65 m, 11 m over the GLB roof (54 m), so its thin trim floated in the sky. `facadeKit()` now skips claimed footprints. The same fix removes the floating kit of the Telephone Factory Lofts, Studioplex and New Realm Brewing. Only the pbr look claims these footprints, so the toon look does not change.

## 2026-11-07 — The pbr look's downloads and first frame (#190)

- Problem (2026-11-06 baseline, after #187): high pbr downloaded 27.3 MB in the perf ride and drew its first frame at 10.3 s on localhost (high toon: 11.3 MB, 6.0 s). Target: 25 MB or less and 6 s or less.
- Smaller GLBs. `scripts/assets/compress-glb.mjs` (gltf-transform 4.5.1, the same tools as `compress-skaters.mjs`, #187) re-encodes the 38 pbr GLBs that still had JPEG or PNG textures: the 7 cars and `vehicles_lod`, the 8 Meshy people, the 8 landmark GLBs, the facade kit, and the 14 Meshy street props. Textures go to WebP (`EXT_texture_webp`) at quality 82, normal maps 88, at the same pixel size, but the `vehicles_lod` atlas goes from 2048 x 1024 to 1024 x 512 (it draws cars from 25 m to 140 m). The people's clips are resampled (tolerance 1e-4) with int16 rotation keys. Meshes, node names, materials and clip names do not change (the script checks). Together 18.9 → 10.1 MB on disk; each `provenance.json` has a `webp_2026_11_07` note with the bytes before and after.
- The landmark GLBs share their textures across files (`sharedTextures`, `src/render/landmark-models.js`). GLTFLoader asks its own `EXT_texture_webp` plugin first, so the sharing plugin now goes first in the plugin list and reads the WebP source too (`sharedImageIndex`, tested). Without this the 8 landmarks held 63 textures instead of 15.
- The NPC-only skater model is the 1024 px file on every tier (3.1 → 2.3 MB on high): an NPC is never as near as the player.
- After the first frame (`src/main.js`, one `firstFrame` promise): the car GLBs, the Meshy people, the Meshy props, the landmark GLBs (an `after` option on their loaders), and, with the GLB trees (pbr), the street prop batch: its tree impostor bake took 1.3 to 2.4 s on the software GPU and ran before the first frame while `main.js` waited on the fact card import. The kit cars, the walker capsules, and the generic buildings show until the GLBs come in. The fact card import now starts right after the level loads.
- The pbr environment map bakes after the level workers are done, just before `createGeoView` (its main-thread build leaves the other CPUs free). With SwiftShader the bake ran on the same 4 CPUs as the 4 level workers and held them back by about 1.2 s (`atl:meshes` 3.3 s → 2.1 s).
- The ground sampler caches (`sidewalkLayout`, `streetJunctions`, `medianStrips`) are keyed by the level's `strips` array, the only part they read (plus `surfaces` and `crossings` for the sidewalks). The walker ground sampler (the level without buildings) now reuses them: 0.3 s less before the first frame on every look.
- Measured with `scripts/first-frame-probe.mjs` (the `atl:` marks and the long tasks): the first draw of high pbr is 1.5 s against 0.6 to 0.9 s for toon, almost all of it the shader link (`WebGLProgram.getUniforms`). That is the pbr shaders (#191), not the downloads. `renderer.compileAsync()` before the physics world did not shorten it.
- Results (`npm run perf:baseline`, 2 runs, 2026-11-07, `docs/perf/baseline.md`), before → after, MB on the wire and first frame on localhost: high pbr 27.25 → 19.51 MB, 10.3 → 6.2 s (runs 5.9 and 6.6 s); phone pbr 19.46 → 14.96 MB, 7.5 → 4.2 s; low pbr 15.85 → 12.41 MB, 9.1 → 4.7 s; high toon 11.29 → 9.4 MB, 6.0 → 5.4 s; phone toon 8.73 → 7.67 MB; low toon 9.99 → 8.1 MB. The 25 MB target is met; the 6 s first frame is met by the median only, not with margin: the rest is the pbr shader link (#191).
- `docs/perf/budget.json`: every download cap is lowered to about 10% over these numbers (high pbr 31.2 → 21.5 MB, high 12.4 → 10.4, phone pbr 21.5 → 16.5, phone 9.6 → 8.5, low pbr 17.5 → 13.7, low 11.0 → 9.0). Two caps go up: phone/pbr triangles 375,000 → 420,000 (every walker is a Meshy person in the pbr look; one run was 382 k; phone defaults to toon), and low textures 235 → 260 (the same low/toon build counted 211 and 238 textures at the end of the ride: the count follows what has loaded by then).
- Visual check: `docs/perf/190/` has the GLB shots before and after (Ponce City Market, Telephone Factory, the trail, high pbr): the same frames but for the walkers, the clouds, and the wind in the leaves, so no PSNR. And the walkers: the old figures, the baked crowd at 3 m (LOD0) and at 10 m, a rig forced to LOD1 at 3 m (torn: why the crowd uses LOD0 near).
- Tests: Vitest all pass but `facade-kit.test.js` "puts no kit geometry on a mural" (a 5 s timeout, the same on the base branch). Playwright (npcs, npc-skaters, cars, fact-cards, landmark-signs, shell, beltline, skater-model, phone-tier): 38 pass; 3 time out in long `runScript` rides (beltline 121, cars 115, npcs 27), and the same 3 time out on the base branch on this machine.
- Walkers (pbr): only the 8 walkers nearest the camera (within 45 m) were Meshy people; the other 112 were the instanced toon figures (`peds-view.js`), so a walker turned from a blocky figure into a person as the camera came near, and in a crowd a walker 10 m away could stay blocky. Now every walker is a Meshy person (`src/render/ped-crowd.js`): the nearest 8 keep their rigs (clips, leash, stroller wheels), and the rest are baked poses, 8 frames of the walk clip and the idle pose for each kind's LOD0 and LOD1, in one BatchedMesh per kind (one draw call with `WEBGL_multi_draw`). A walker picks its frame from its stride phase and its LOD from its distance (LOD1 from 25 m, as the rigs; LOD1 is torn up close). The figures stay hidden while the GLBs load. Without `WEBGL_multi_draw`, or with `?pedcrowd=0`, the far walkers keep the figures; `?pedrigs=<n>` sets the rig count.
- Cost: no skinning or mixer for the baked walkers; the per-frame work is a matrix and a geometry id per walker, as for the figures. The bake is 0.34 s of main-thread time at load in 7 tasks of about 50 ms (the first version, with the matrices per vertex, took 2.9 s in one task). GPU memory: about 14 MB of baked vertices. In the trail view (`cam=320,3,-150`): 345 draw calls and 0.80 M triangles with the baked walkers against 342 and 0.81 M with the figures. Not done: a leash on the baked dog walkers (the nearest 8 have theirs).

## 2026-11-07 — The pbr shading cost, and pbr stays off on the phone (#191)

- **Decision: toon stays the default look on the phone and low tiers** (`lookFor()` in `src/render/look.js` does not change). `?look=pbr` still works on every tier. The phone gets pbr by default only after a run on a mid-range phone (Pixel 6a, Galaxy A54 class) shows the pbr phone tier inside the phone target (mean 16.7 ms, p95 20 ms, `docs/perf/baseline.md`). Why: on SwiftShader the pbr phone frame is still about 10.8x the toon frame on the ride after this work (15.3x before, same machine), and there is no phone run yet. The cloud machine has no real GPU and no phone, so this issue did the SwiftShader ratio work only. Still open: `npm run perf -- --gpu` (high tier, pbr against toon, also the FPS gate of #157) and a phone run.
- **Where the cost was** (fixed camera, phone tier, `docs/perf/191/README.md`): the leaf cards of the pbr trees (2.3 s of a 3.4 s frame: many card layers, each cut with `discard`, each running the whole lit shader and the leaf cut), the env map lookup (`textureCubeUV`, about 1.1 s), and the pbr ground (8x anisotropic filtering, about 0.5 s). The height fog, the grade pass and the landmark materials each cost under 0.1 s, so they do not change.
- **Changes**, none of which changes the look by more than noise (luma p2/p50/p98 within 1/255):
  - Phone and low: the env lookups of the standard and physical materials read 9 spherical harmonics of the same sky (`installSkySh()`, `src/render/pbr-look.js`). The diffuse sky light is the SH irradiance; the reflection is the SH radiance in the reflection direction, mixed toward the irradiance / PI by the roughness. Each material keeps its `envMapIntensity` and the BRDF. These tiers have no clouds, so 9 coefficients hold the sky gradient; a sharp reflection (glass) gets a soft sky. The SH come from the env sky scene rendered into a 16 px cube (`skyShFromScene()`), and live in one struct uniform shared by reference (the same trick as `MATERIAL_GRADE`: three.js copies an array of vectors per material but keeps a plain object). `?skysh=0` keeps the map. High keeps the map: its sky has clouds and it bakes again when the sky moves.
  - Phone and low: the pbr ground arrays use 2x anisotropic filtering, high keeps 8x (`GROUND_ANISOTROPY`). No visible change at skating height; 4x kept most of the cost.
  - All tiers: the leaf cut skips the leaf loop on a card that draws as one clump, and skips the turn and shape of a leaf out of reach of the pixel. The leaf places are the same.
- **Rejected**: a depth pre-pass for the props (lit once per pixel with depth EQUAL): slower on SwiftShader (3.4 s to 4.4 s). A sin-free leaf hash: it moved the leaves and the near crowns lost their fine leaves. No leaf cards on phone and low (`?trees=kit`, 1.16 s): a look change, left for the owner with the art-direction tier table ("Leaf cards: drop (impostors)").

## 2026-11-07 — Unique NPC people, and fewer of them

The owner saw too many repeat characters, and maybe too many NPCs. `node scripts/npc-variety.mjs` measures it: it opens the BeltLine Eastside for each look and tier, stops at 3 points on the trail and in one close view, and counts the people on screen (`__atl.people.inView()`) and the pairs with the same look within 40 m.

**Before** (high tier): 40 crowd NPCs, 120 walkers, 8 GLB people (pbr). On screen: 21 to 57 people. The walkers had 3 box shapes, each with one fixed hair color; only the shirt, the pants and the skin changed. The crowd figures had no hair and one pants color per type. The 8 GLB slots shared 5 models, so 2 of the same person were often near: at the first stop 4 GLB people showed 2 models (2 repeat pairs; two yellow-sundress women within 20 m).

**Decision: a procedural walker in the toon look, and outfit variants of the Meshy people in the pbr look.** One part-packed figure (`src/render/peds-view.js`) has every optional part: 5 hair styles, a cap, a beanie, a beard, short and long sleeves, an open jacket, long pants, a skirt, a backpack, a tote, a crossbody bag, headphones, glasses. `pedLook()` (`src/render/ped-look.js`) gives each walker a seeded height (1.52 to 1.94 m, mean about 1.73 m), a build (width 0.88 to 1.16), one of 12 skin tones, 12 hair colors, 20 shirt, 13 pants and 12 accent colors, and the feature bits. The vertex shader folds the parts whose bit is off to one point. In 500 seeded looks, at most 1 pair matches. All walkers are now one instanced mesh: 1 draw call, not 3.
- **The pbr walkers (after #190/#226 made every pbr walker a Meshy person): outfit variants.** After the merge of #226, the pbr high tier showed 4 repeat pairs within 40 m at the busy stop (5 people for 90 walkers). The owner chose Meshy retexture and approved 150 credits. Each of the 5 people got 3 retextures on its own mesh and UVs (meshy-7, `enable_original_uv`): 15 × 10 credits = 150 credits, 5,722 → 5,572. One (`stroller_dad_v1`) had lettering on the hoodie and is left out, so there are 14 variants and 19 looks. The base colors ship as 512 px JPEGs (`assets/people/variants/`, 1.0 MB in all, `provenance.json`); the people keep their own normal and metal-rough maps.
  - `createLookPicker()` (`src/render/ped-variants.js`) gives each walker a look (a person and a variant) that no walker within 40 m has, and keeps it until the walker respawns.
  - The rigs (8 on high, 3 on phone, as #190) take a material clone with the variant texture.
  - The baked crowd keeps one BatchedMesh per person: its material reads a 1024 px atlas (the person's texture and its variants as 2×2 tiles of 512 px), and the batch color of each instance holds its tile offset (`atlasMaterial()`). So the variants add no draw call.
  - Result: 0 repeat pairs within 40 m at every stop, pbr high and phone (also with `?pedrigs=0`).
- The crowd figures get a hair cap, a seeded pants and hair color, and a height scale of 0.92 to 1.08 (`crowdLook()`, `src/render/npc-view.js`).
- Why the toon walkers stay procedural: a new Meshy person costs about 41 credits (meshy-7.1 preview 20, refine 10, rig 5, 2 clips 6), and the toon look draws the box figure style. A retexture (10 credits) gives a new look on a rigged person at a quarter of that cost, so the pbr look uses retextures. The procedural figure costs no credits and no download. More GLB people stay an option for the near view (see the PR).

**Decision: fewer NPCs.** With the walkers, the trail read as a queue of people, and the owner said there may be too many. The walker pool goes from 120/70/50 to 90/60/45 (high/low/phone, `PED_COUNT` in `src/sim/peds.js`): on high, 130 NPCs in all, not 160. The crowd stays at 40 (`DEFAULT_MIX`): with 20 trail NPCs, not 28, the seeded NPC skater `dre` rode only 121 m in the 60 s test (`src/sim/npc/skaters.test.js` needs 150 m), and the trail crowd is the moving part of the scene (skaters, joggers, cyclists). `?peds=<n>` and the settings menu still set another count.

**Heights**: the GLB people (and their variants) are 1.65 to 1.82 m (manifest), the walkers 1.52 to 1.94 m, the crowd adults about 1.59 to 1.87 m. All are adult heights. The child of a crowd family is about 1.07 m.

**Perf cap: high/pbr textures 400 → 480.** `npm run perf:check` on this branch: every cap passes but high/pbr textures, 432 > 400. The same ride on `epic/city-look` at 314abe2 (after #226, no change of this branch) counts 437 textures and 258 geometries on high/pbr, so the base branch is already over the texture cap (and the geometry cap of 245, which this branch passes). The texture count follows what the ride has loaded (see #190). The variants add 8 to 10 textures at a fixed view (`?pedvariants=0` against the default: 357 → 367 on high, 184 → 192 on phone) and at most about 38 (14 variant textures for each of the 2 rig materials, 5 atlases, 5 batch color textures). The new cap is about 10 % over the base count of 437. Load average in the runs: 7.6 to 15 on 14 CPUs. `?pedvariants=0` turns the variants off.

## 2026-11-07 — Skater animation v3: the sideways fix, the stride upper body, the brake, and a separate Marcus set

**The sideways bug.** On a recorded ride, Nia and Marcus turned up to 62.6 degrees off the travel direction in a push or a coast after a carve. The cause was the carve lean layer (`src/render/skater-view.js`, #107), not a clip root, the facing pivot, or the controller heading. `THREE.AnimationUtils.makeClipAdditive()` subtracts only the tracks that the reference clip also has. The Blender export prunes a track that stays at rest, so the coast has no Hips rotation track, and the layer added the absolute carve Hips rotation with the -90 degree Mixamo rest yaw. At the layer weight 0.6 that is about 48 degrees. `leanClip()` (`src/render/lean-clip.js`) gives each carve track with no coast track the bone rest value as the reference. On the same ride the hips now stay within 12.6 degrees (the authored carve turn). `e2e/skater-moves.spec.js` fails a ride with more than 20 degrees on a forward clip.

**The brake.** The controller sets `braking` (as `pushing`) while the brake button is held on the ground. The render layer plays `brake` for that flag, or for a slow-down over `ANIM.brakeDecel` (5 m/s²; the roll friction and drag stay under 4.8 at the top speed). The slow-down must last 0.1 s (`ANIM.brakeHold`), so a one-tick drop (a wall slide, a landing) does not play the brake. A 0.25 s lock stops a short tap from flicker. The controller stays pure.

**The pop check.** `e2e/skater-blend.spec.js` compares the worst bone turn at a clip change with the largest steady clip turn. The idle-to-coast release of Nia's hand from her hip turns 0.1215 rad in one frame on the v2 clips too; the jerky v2 push (steady peak 0.134 rad) hid it. The v3 push is smoother (0.055 rad), so the reference now has a floor of 0.13 rad per frame. The v3 value is 0.114 rad. The anim lab reports the bone and the frame of the worst turn.

**The clips.** `scripts/blender/skater_anim_v3.py` keys the clips on the forward-v2 bodies, and `scripts/assets/graft-clips.mjs` puts them into the shipped GLBs. The graft keeps the mesh and the textures (the #203 recolor stays) and stops on a rest pose mismatch.
- Nia: `push` and `coast` again with arm swing (44 degrees), torso counter turn, chest roll over the support skate, and a drop on each drive. A T-stop `brake`. Her other clips stay.
- Marcus: his own idle (drum count), stride, crossover carves, and toe-stop drag brake. His other procedural clips take the other lead foot, a lower and wider stance, and staccato timing. Three Marcus-only dances: `dance_jamgroove` (the paid Tripo test of 2026-11-05), and `dance_drumline` and `dance_jamstep` (Meshy text to motion, 20 credits, approved by the owner). A STYLE dance with `skaters: ["marcus"]` plays only for Marcus (`dancesFor()`); `skaterEnv.skater` carries the name.
- The Meshy clips use the SMPL-H skeleton. `skater_motion_retarget.py --map smplh` maps the 52 bones to the Mixamo names.
- Download: Nia skater.glb +38.6 KB, skater-1024.glb +38.6 KB; Marcus skater.glb +273.8 KB, skater-1024.glb +273.8 KB (the three retargeted dances are dense keys).

**The pbr look.** The toon and pbr looks load the same skater GLBs; the pbr look changes only the materials (`pbrSkater()`). So the clips, the brake, and the fix are the same on both looks. `e2e/skater-moves.spec.js` rides each skater on the greybox level (toon) and on `beltline-eastside` with `look=pbr`, and draws pbr frame strips in the skater viewer (`skater.html?look=pbr`, new). Evidence: `docs/characters/anim-v3/` (`game-<look>-<skater>.jpg`: idle, cruise, turn, dance, brake in the game; `pbr-<skater>-strips.jpg`: six frames of each clip). Worst hips offset on a forward clip: 17.0 degrees (Marcus) and 16.6 degrees (Nia), on both looks.

**Perf.** `npm run perf:check` on this machine (load average 22 to 36 on 14 CPUs, from other sessions): every download is under its cap (MB: low/toon 10.29, phone/toon 9.03, high/toon 11.59, low/pbr 16.5, phone/pbr 20.12, high/pbr 27.54). The geometry counts of the three toon tiers were over their caps, but the base branch was over too at the same load (base 172, 168, 237; this branch 157, 159, 236). The clips add no geometry. No cap changed. Run perf:check again on a quiet machine.

**Open.** Real Atlanta skaters review the full move set (both skaters, the brake, and the new dances) before release. Owner review of the stride upper body and of Marcus' style is open. The NPC skaters share the player's `skaterEnv`, so they see the player's dance list; an NPC with the other model holds its clip when the dance is not in its GLB.

**Second pass (owner playtest, 2026-11-07).**
- The push and the turns had too little knee bend. The push hips are lower: the hip-to-ankle distance is 80% (Nia) and 77% (Marcus) of the leg length (was 90% and 87%), and the chest leans 24 and 28 degrees. The coast is 87% and 84%. The carves drop the hips 9 cm more.
- The carve lean layer no longer includes the leg bones. The legs come from the base clip, so the carve crouch does not lift a skate off the ground in a turn under push.
- Marcus' idle skates are under his hips.
- The NPC skaters are off by default (`?skaters=1` turns them on). They reused the Nia and Marcus models, and other copies of the playable skaters must not ride the trail. Skater NPCs can come later with their own models. This also removes the download of the second skater GLB.

**Third pass (owner playtest, 2026-11-07).** The owner saw no step, no knee drive, and no ankle push-off. Cause: the v3 push and coast poses had no foot targets, so the feet stayed at their rest targets (the thigh turned 13.6 degrees in the push; 38.4 on v2). The push is now a stroke in phases for each leg: push out and back with an ankle push-off (the heel comes up 30 to 34 degrees), a step with a knee drive (the skate lifts 15 to 18 cm), and a glide with the weight over the skate. Evidence: `docs/characters/anim-v3/push-side-front.jpg`.

## 2026-11-07 — The skater bodies set the model scale and the skating physics

The owner saw the playable skaters as too small next to the NPCs, and asked that height and weight also change the skating physics.
- Measured before: the skater GLBs were 1.70 m (Nia) and 1.78 m (Marcus) from the wheels to the top of the head, so the bodies were about 1.60 and 1.68 m without skates. Nia's head top was at 1.55 m in her idle crouch. The pedestrians' head joints stood 1.30 to 1.48 m above their feet (about 1.55 to 1.73 m tall).
- The dossiers (`docs/characters/nia-sway-ellis.md`, `marcus-tempo-reid.md`) now have a Body section: Nia 1.68 m and 61 kg, Marcus 1.88 m and 79 kg, barefoot. A quad skate adds 0.10 m. `SKATER_BODIES` in `src/sim/skate/body.js` holds the same values.
- The model scale is (height + 0.10 m) / GLB height: Nia 1.047 (1.78 m on skates), Marcus 1.112 (1.98 m on skates). `wrapModel()` applies it. The GLBs do not change.
- `skateFor()` changes the SKATE constants (tuned for 1.75 m, 70 kg) with small scaling laws: top speed and stroke time with sqrt(height); push acceleration with weight^(-1/3) and sqrt(height); air drag with sqrt(height / weight); brake with weight^(-1/3); turn rate with height^(-1/2) weight^(-1/6); jump with weight^(-1/6) height^(1/4); collision radius with sqrt(weight / height). Each constant stays within its min and max in `constants.js`, and within 12% of SKATE. The roll friction stays the same. `skaterEnv.skate` carries the constants into `stepSkater()`; the capsule keeps SKATE.
- The tables in the dossiers list each constant for each skater.

## 2026-11-08 — A construction fence at the level edge (#229)

An Autopilot playtest (run `20261107-171547`) rode east from the spawn off the BeltLine Eastside level. Past the bounds the ground sampler returns null, so the skater fell and the controller sent it back to the spawn with no warning. The level had no barrier at its edges. The greybox has barriers at each edge and does not change.

**The fence.** `src/level/edge-fence.js` puts a construction fence 3 m inside the bounds, on all four sides of a geodata level. `createLevelEnv()` wraps the ground sampler with it (`withEdgeFence()`). In a band 0.5 m wide the sample is a wall. The band is wider than one step of a skater at top speed (0.2 m at 12 m/s and 60 Hz), and the controller ring probes one body radius ahead, so no step goes through it. The skater slides along the fence on a shallow approach and stops (bonks) on a head-on approach, with the existing wall response. No controller change.

**The wall height.** The render shows a fence 2.2 m tall. For the controller, the wall top is 2.2 m above the ground or 2.2 m above the height `y` of the sample, when that is higher. The controller gives `y` on each sample, so the wall is always taller than a step, and a skater that falls off a roof near the edge cannot fly over it. The Vitest level test found this case (a roof at 28.9 m, 10 m from the west fence). A fixed tall wall was rejected: the photo-mode camera uses the sampler as its floor, and it would jump up at the fence. The photo-mode floor skips a sample with the id `edge-fence`.

**The grind lines.** A grind does not sample the ground, so a curb ledge that crosses the fence line carried the skater through the fence (found in the PR review: `ledge:curb:w1384901292:0` ended at x = 482.83 m, past the fence). `clipGrindables()` cuts each bench and curb ledge 1 m inside the fence. At the cut end the grind stops, and the fence wall stops the skater.

**The hint.** Within 5 m of the fence the HUD shows "Edge of the map. Turn around and keep skating." The soft stop with no fence was rejected: a slow-down near an invisible line does not show the player why.

**The look.** Construction fencing, as AGENTS.md allows: steel posts in block feet, and a teal scrim with orange stripes and the words SKATE ATL. No police tape, no traffic barriers. On a building or a street prop the fence stands on the terrain, so it does not go over a roof. One mesh for the scrim and two instanced meshes for the posts and the feet (1666 panels on this level).

**The backstop.** The out-of-bounds respawn in `stepSkate()` stays. It catches anything that gets past the fence.

**Evidence.** `src/level/edge-fence.test.js`: a skater at top speed into the bound stops and does not respawn (flat ground, each of the four edges, a shallow approach, a jump, and a fall from 20 m); on the real level, at each edge, the lanes where the skater rode off before the fence now stop it. `e2e/edge-fence.spec.js` rides at full push into the east fence (`?look=toon` and `?look=pbr`, `time=14&weather=clear`, quality low): no respawn, the skater stops within 1 m of the fence, and the hint shows. Screenshots: `e2e/__screenshots__/edge-fence-east-toon.png`, `edge-fence-east-pbr.png`. The spec turns off the walkers, the NPC skaters, and the moving cars, so none of them stands in the lane.

**Open.** No person played into the fence yet. The fence goes through the buildings at the edge. Where a bridge crosses the fence line, the fence stands on the deck, so a skater on the road under the bridge stops at a wall with no fence picture.

## 2026-11-08 — The skater faces the heading at the spawn (#231)

An Autopilot playtest read the model rotation at the spawn as 110.7 degrees off the sim heading. The debug reading was correct. Two causes:
- `resetSkater()` and `fastTravel()` gave the sim a new skater, but the view kept the old rotation, clip, lean and backward facing until the next `skaterView.sync()`. While the render is paused (the Autopilot `pause` hook), `frame()` does not call `sync()`, so the old values stayed for the full pause. In a probe after a carve, the model was -236.8 degrees (Nia) and 78.4 degrees (Marcus) off the heading, in the `push` clip, with a lean of 0.22 rad. After the next frame the heading was correct, but the push pose and the lean stayed for some frames.
- The first `requestAnimationFrame` time can be before `last` (set with `performance.now()`). The negative step made the follow camera smoothing extrapolate, so the camera state went far away (x 401317 m) and the wall ray put the camera about 65 degrees to the side of the skater. A player saw the skater from the side at the spawn, although the model faced the heading.

The fix:
- `skaterView.respawn(state)` puts the group on the new position and heading with no lean, and puts the model on the clip and the facing of the new state (`respawnAnim()`) with no fade. It applies the pose at once, so it is correct also while the render is paused. `resetSkater()` and `fastTravel()` call it.
- `frame()` never uses a negative step.
- The PR #225 fix for the sideways skater does not change: `sync()` sets the rotation from the yaw as before.

Check: `e2e/skater-spawn.spec.js` (each skater: at the load and after a paused respawn, the model rotation is within 5 degrees of the heading, and the camera is behind the skater). It fails on the old code. Evidence: `docs/characters/spawn-231/<skater>-before-after.jpg` (Beltline spawn; top row old code, bottom row fix; left the load, right the first frame after a respawn) and `e2e/__screenshots__/spawn-231-<skater>.png`, `respawn-231-<skater>.png`.

## 2026-11-08 — The follow camera stays out of the tree canopies (#230)

The Autopilot playtest on 2026-11-07 found the follow camera inside a tree canopy on the BeltLine (129.0 s), with the skater hidden. The wall ray hits only the Rapier colliders, and the trees have none, so nothing stopped the camera in a crown.

The fix is in the camera, not in the trees:
- `src/sim/camera.js` builds a canopy volume for each tree prop (`treeVolume()`, `canopyVolumes()`): an ellipsoid around the crown and an upright cylinder around the trunk. The sizes come from the species table of the procedural trees (`TREE_SPECIES` in `src/level/geo/trees.js`) times the placement scale: the crown from the species `clear` height (the lowest leaf) to the top puff, as wide as `crownReach()`. A crape myrtle's leaning trunks get a wider cylinder.
- `createCanopyIndex()` puts the volumes in a 16 m grid. `canopyDistance()` gives the distance from the pivot to the first volume on the segment to the camera, like the wall ray's hit.
- `src/render/follow-camera.js` takes the nearer of the wall hit and the canopy hit, and `resolveClip()` does the rest: the camera snaps in front of the crown and eases back out after the tree, the same as at a wall. A volume that holds the pivot is skipped, so the camera never lands on the skater.

Rejected: fading or hiding the crowns near the camera. That changes the tree materials, which the #191 work (leaf cards in the pbr look) owns, and a faded crown with the camera in it still fills the screen with leaves. Rejected: Rapier colliders on the crowns. The skater would hit them, and 5,496 more colliders on the BeltLine cost physics time for a camera test. Rejected: lifting the camera over the crown. Most crowns are 5 to 13 m high, so a lift goes into the crown or far above the skater; pulling in keeps her large on screen.

Cost: on the BeltLine level, 5,496 trees; the index takes about 12 ms to build once (node), and one query about 1.5 µs per frame. Nothing in `docs/perf/budget.json` changes.

`?canopycam=0` turns the canopy test off (for the before evidence). `window.__atl.canopy` gives the volume count, `inside(x, y, z)`, and `near(x, z, r)`; the recorder samples carry `canopyHit`.

Evidence: `src/sim/camera.test.js` ("tree canopy": a magnolia around the camera goal; the camera ends outside it, pulled in toward the skater, with a clear line to her). `e2e/canopy-camera.spec.js` rides the Eastside Trail past a street tree (a red maple at x 221, z -314.7, on the slope under the raised trail) at `?level=beltline-eastside&quality=low&time=14&weather=clear`: with `?canopycam=0` the camera goes into the crown; by default no frame has the camera in a canopy and the skater is on screen. Screenshots: `e2e/__screenshots__/canopy-camera-before.png`, `canopy-camera-after.png`.

Open. The volumes follow the procedural trees; the GLB trees of the pbr look (`?look=pbr`) have their own shapes, and were not checked against the volumes. The kit trees (`?trees=kit`) use the same volumes. Not checked on a phone. The 129.0 s frame of the playtest was not replayed (its video is a local file).

## 2026-11-08 — The pbr look: a material audit test, the walker roughness, the style sheet (#157)

This change does the parts of #157 that need no real GPU. The FPS gate (median over 55 FPS on the first block, high tier, real GPU) is not done here. The cloud machine renders with SwiftShader, so a frame rate from it is not a measurement. #157 stays open for that gate.

**The audit.** `materialAudit()` (`src/render/pbr-palette.js`, `window.__atl.materials`) found only `MeshToonMaterial`. Now it also finds the toon ink hulls (`userData.outlineOf`), a toon ramp (`gradientMap`) on any material, and the Lambert, Phong and Matcap materials, and it lists the unlit materials by object path. `clean` is true when there is no toon material, hull, ramp or Lambert/Phong material.

**The test.** `e2e/pbr-materials.spec.js` loads `?look=pbr&time=14&weather=clear&skaters=1` with all parts of the scene on: the level, the player skater, the NPC skaters with their outfits, the procedural walkers, the Meshy walkers and their outfit variants (PR #227), the crowd, the traffic with the car GLBs, and the landmark GLBs. It walks the full scene graph with the audit and fails on a toon leftover, or on an unlit material that is not on its list (lamps, fact cards, tree impostors, shadow proxies, shadow blobs). On the high tier the skater then fast-travels to each landmark GLB, so the pools that fill near the camera are in the scene, and the audit runs at each stop. The phone and low tiers are checked at the spawn. A toon run is the control: the audit must find the toon materials and the ink hulls there.

**The result.** No toon material was left in the pbr look on the high, phone and low tiers (the work of 2026-11-06 and the PR #227 walkers already use `litMaterial(look, ...)`, and every view gets `look` from `main.js`). Two small fixes:
- The skater shadow blob on the phone and low tiers had no name, so the audit could not put it on the unlit list. It is now `skater-blob`.
- The procedural walkers used the wall roughness (0.88) for the full figure, which is out of the skin class. In the pbr look the skin part now gets 0.55 (skin class) and the other parts get 0.82 (cloth class), from `MATERIAL_CLASSES` (`PED_ROUGHNESS`, `src/render/peds-view.js`). Still one material and one draw call. The toon look does not change.

**The measurement.** For the GLBs with a metal/rough map the factor is 1 and the value is in the map, so the roughness and metalness were read from the maps in the running game. People and skaters are in their classes, with three exceptions that are recorded as open items in `docs/style-sheet-pbr.md`: the landmark concrete maps read 0.61–0.64 (class 0.75–0.95), the NPC skater model of three outfits has metal noise up to 0.21 in its map (cloth must be 0), and the Meshy walkers have one map for skin and clothes. These need asset work (bake or clean the maps), not a shader rule, so this change does not hide them.

**The style sheet.** `docs/style-sheet-pbr.md` now has the eight classes of #157 (brick, stucco, glass, asphalt, concrete, skin, cloth, paint) with the range from the code and the measured value in the game, the people palette from `src/render/ped-look.js`, and three new reference screenshots pinned to `time=14&weather=clear` (`scripts/art/shots-style-sheet.json`): the O4W street, Ponce City Market and the skater.

**Evidence.** Vitest: `src/render/pbr-palette.test.js` (the audit finds a toon skater and its hull, and a pbr skater is clean), `src/render/peds-view.test.js` (the walker roughness is in the skin and cloth classes, and the toon walker gets no patch). Playwright: `e2e/pbr-materials.spec.js`, 4 passed (17.1 min on SwiftShader; the high-tier walk is 14.7 min).

**Not done.** The 55 FPS median on a real GPU (#157 stays open). The phone-tier decision for the pbr look does not change (toon stays the default on phone and low, entry of 2026-11-07).

## 2026-11-08 — Comic effects: speed lines, impact frames, bursts (#113)

**What.** A render-layer effects module in `src/render/effects/`, as `docs/art-direction-pbr.md` section 11 asks:
- Speed lines: thin warm-white (`#fff1d6`) streaks at the frame edge at high speed (from 9.5 m/s, full at 13 m/s). Each streak is on a ray from the skater and starts out of a clear circle with the skater's screen half height plus 30 %, so no streak goes over the skater.
- Impact frame: on a bonk (the skater went 3 m/s or more before the hit) or a hard landing (0.9 s or more in the air, or a fall at 7 m/s or more). A radial burst of spikes in the district accent around the skater, for 3 rendered frames (2 on the phone tier). It counts frames, not seconds. A cooldown of 0.35 s stops a repeat. No full-screen flash.
- Burst: on a grind start (`justSnapped`) and on an on-beat move (`run.moves[].onBeat`). A ring flat on the ground at the feet and a star beside the skater, in the accent. Only the star core goes over the bloom threshold.

**The controller does not change.** `fx.js effectTriggers()` reads the skater before and after each simulation tick and the moves of the tick. `main.js simulate()` calls `effects.observe()` after `stepRun()`.

**Pure and render parts.** `fx.js` holds the triggers, the timers, the tier and reduced-motion gates, the streak and spike layouts, and the accent pick, with 41 Vitest tests. `effects-view.js` draws them with two instanced meshes (one draw call each). A mesh with nothing to draw is hidden, so the layer costs 0 draw calls when no effect runs.

**Emissive overlays.** The effects use their own shader materials. They do not change a material or the grade, read no light, and write no depth. The effect body is at emissive 0.8, under the night bloom threshold (0.92). The star core is at 3.2, over the day threshold (2.4), so only the core blooms. `post.js` keeps meshes with `userData.overlay` out of the GTAO normal pass, so the toon ink and the AO do not see them.

**The accent.** The brightest accent of the district at the skater (`DISTRICT_LOOKS`). The dark trail accents (oxblood, navy) were rejected: on the screen they read as a dark stain, and the landmark GDD asks for no red on rings.

**Gates.** `EFFECT_TIERS`: low off; phone 10 streaks, 2 impact frames, a ring and no star (no bloom on phone); high 18 streaks, 3 frames, ring and star with a core. `prefers-reduced-motion` turns all effects off on every tier, also live when the setting changes. `?fx=0` turns them off. Photo mode, the full map and the settings menu hide them.

**For #221.** The burst is a general particle (position, velocity, gravity, shape star / ring / petal, flat or facing the camera, life, core). The landmark claim spawns its star-and-ring burst and its petals with `effects.burst()`, adds its own row (`claim`) to `EFFECT_TIERS` (the GDD keeps a ring on low), and uses `pulse()` for the map icon. #221 is not built here.

**Both looks.** The effects show in `?look=toon` and `?look=pbr`.

**Cost.** 0 draw calls with no effect, 2 with effects, on phone and high; under every cap in `docs/perf/budget.json`. See `docs/perf/113/README.md`. Frame time was not measured on a real GPU.

**Evidence.** `src/render/effects/fx.test.js` (41 tests: the triggers, also from the real controller; the timers; the tier, reduced-motion and `?fx=0` gates; no streak over the skater; the spikes cover under 6 % of the frame). `e2e/effects.spec.js`: a picture of each effect in each look on the high tier, `time=14&weather=clear` (`e2e/__screenshots__/fx-{speed,impact,grind,beat}-{toon,pbr}.png`); the draw calls on each tier; a full-push ride into the edge fence starts an impact frame from the bonk flag; `prefers-reduced-motion` turns the effects off at the load and live (`fx-reduced-motion-pbr.png`).

**Open.** No person played with the effects. The speed lines are faint on a bright sky. Real skaters did not review them. The landing threshold (0.9 s air or 7 m/s) is a first value.

## 2026-11-08 — A baked leaf cut for the leaf cards on phone and low (#191)

PR #224 measured the leaf cards of the pbr trees as the largest cost left on the phone and low tiers. Each card layer of a crown is cut with `discard` and runs the procedural leaf loop. The leaf cards stay (no look change).

- **Decision: the phone and low tiers read the leaf cut from a baked texture array.** `bakeLeafCut()` (`src/render/leaf-cut.js`) draws the leaf field of the 7 leaf shapes, 8 seeds each, at load into 56 layers of 128 px with mips (RG8, 2.45 MB on the GPU, no download, no generated art file). The bake runs the same GLSL as the procedural cut. A card reads the layer of its shape and of its nearest seed with one texture read, not the loop. The coverage, the clump change by distance and the edge anti-aliasing of #202 do not change. High keeps the procedural cut (`leafCutFor()`); `?leafcut=procedural|baked` sets it.
- **Result** (SwiftShader, phone tier, fixed cameras, method of PR #224, `docs/perf/191/leaf-cards.md`): spawn 1968 → 1456 ms (-26 %), street 1198 → 1062 ms (-11 %), park 1286 → 1123 ms (-13 %). Low: spawn -23 %, street -14 %. High: no change.
- **The look**: the canopy silhouette and the mean leaf color stay within the limits of `e2e/leaf-cut.spec.js` (leaf part within 10 %, color within 8/255). On SwiftShader the procedural near crowns were pixel noise (the leaf hash amplifies the interpolation error of the seed); the baked leaves are whole and anti-aliased. Each card shows one of 8 layouts per shape. The dark speckle of #202 does not come back: the AO pass still skips the cards, and the mips filter the veins.
- **Rejected**: a cheaper lit model for the cards (no lighting at all saves only 2 to 8 %); fewer card layers (half the layers saves 13 to 20 % more, but the near crowns get holes); alpha to coverage (it needs MSAA, which phone and low do not have).
- **Open**: a real-GPU run and a phone run. #191 stays open.

## 2026-11-08 — The follow camera stays inside the edge fence

The Autopilot playtest of `5514c62` (`reports/autopilot/playtest-2026-11-08-report.json`, game time 203.8 s) saw the follow camera swing outside the edge fence. The banner read mirrored, the fence hid the skater, and past the bounds the view showed sky where the ground stops. The fence of #229 is a wall only in the ground sampler. It has no Rapier collider, so the camera ray did not see it.

- **Decision: the camera ray also stops at the inner face of the fence.** `fenceRayDistance()` (`src/level/edge-fence.js`, pure) gives the distance along the ray from the pivot to the camera at which the ray leaves the fence rectangle. `createFollowCamera` takes `fence` and adds that distance to the wall hit, so `resolveClip` pulls the camera in front of the fence like in front of a wall.
- **The fence height does not count.** Past the fence there are only 3 m of ground before the bounds, so a camera above the fence top must stay inside too.
- **A pivot on or past the inner face ignores the fence**, as a pivot inside a canopy ignores the canopy: a hit at 0 would put the camera on the skater.
- **Rejected**: a Rapier collider for the fence. The camera needs only the inner face, and a collider would also need a group that the skater and the NPCs skip.

**Evidence.** `src/level/edge-fence.test.js` (6 new tests). `e2e/edge-fence.spec.js`, "the follow camera stays inside the east edge fence": Nia stands 1.5 m from the east fence and faces west. With no fence test the camera reaches x = 487.25 m, 4.94 m past the face at 482.31 m. With the test, every camera sample stays inside. `e2e/__screenshots__/edge-fence-camera-after.png`.

## 2026-11-09 — The pbr street kit, GLB trees, murals and ground maps load after the first frame (#190)

PR #226 moved the cars, the Meshy people and props, the landmark GLBs and the NPC-only skater after the first frame. The per-file list (`docs/perf/190/pbr-downloads.md`) showed four more pbr groups that loaded before the first frame but are not in it: the GLB trees and the street kit (the pbr prop batch already waited for the first frame; only the download came first), the painted mural atlas, and the pbr ground maps.

- **Decision: these four groups start after the first frame on the pbr look.** `src/render/late-load.js` (pure, tested) holds the plan and the gate, and records when each group starts and ends (`__atl.lateLoads`). Until a group arrives, the fallback is the one the code already had: no prop batch, the host wall in place of a mural (the dry-brush cut reads 0), and the mean scan color on the ground. `?lateload=0` loads them at once. The toon look does not change.
- **Result** (SwiftShader, 2 runs per row, `docs/perf/190/late-load.md`): the MB asked for before the first frame go from 6.74 to 4.33 (low pbr), 6.31 to 3.90 (phone pbr) and 8.57 to 4.54 (high pbr). The total download, draw calls and triangles do not change. On an emulated 1.6 Mbps link the first frame comes 5.7 s (phone pbr, 25.8 → 20.1 s) and 10.1 s (high pbr, 33.3 → 23.1 s) sooner. On localhost and on Fast 4G the first frame is CPU-bound on this machine and does not change beyond the noise.
- **The budget caps the new number.** `perf.mjs` writes `firstDownloadMB`; `docs/perf/budget.json` caps it on the pbr look (low 4.8, phone 4.3, high 5.0 MB). The resource timing buffer of `perf.mjs` and `load-check.mjs` is now 2000 entries: the default of 250 lost the start times of the late files on high pbr.
- **A deferred props load waits up to 120 s for each GLB** (`LATE_PROP_TIMEOUT_MS`), not 15 s. With the 15 s limit, on a 1.6 Mbps link every GLB tree missed it after the first frame (the cars, people and landmarks share the link) and the procedural trees stayed. The base build lost 2 of 6 species there too. Nothing in the first frame waits for the props, so the longer limit costs no time.
- **Kept before the first frame**: the facade kit on high (it is on the walls near the spawn, and the view waits up to 3 s for it), the img2threejs landmark towers and the wall detail maps (both looks, small).
- **Rejected**: a shader compile with `compileAsync()` while the physics builds. On SwiftShader (no `KHR_parallel_shader_compile`) it made the high pbr first frame 0.3 to 1.1 s later. A real-GPU run can test it again.
- **Open**: the 6 s first frame on high pbr is not met on this machine (7.7 s before and 8.0 s after, localhost); the first frame there is the level view build and the first draw, not the downloads. No real GPU, phone, or network run.

## 2026-11-09 — Review findings of the PBR epic PRs #232 to #238

The reviews of the PRs that merged into `epic/city-look` on 2026-11-08 left minor findings open. This change examines each finding in the code and fixes it.

- **Decision: the camera canopy volume of a tree comes from a fit for each species and variant.** `treeVolume()` (`src/sim/camera.js`) used the species table only. It did not use the `grow` scale (0.9 to 1.15) and the crown offset (up to 0.3 m) of the variant. A measurement showed up to 4 % of the crown vertices outside the volume, for the procedural trees and for the GLB trees of the pbr look, to 1.44 times the radius (dogwood 2, GLB). `scripts/canopy-fit.mjs` reads both meshes of each variant (the GLB files in Chromium, because they use Draco) and writes `src/sim/canopy-fit.js` with `fitCrown()`. The ellipsoid stays round about the trunk, so the yaw of a placement does not change it, and one table is correct for the toon look and the pbr look. The toon volumes become a little larger.
- **The canopy index does not allocate in a query.** `distance()` and `inside()` use numeric cell keys, one reused list and a stamp for each volume. `near()` still gives a new array, for the tests and the debug hook.
- **`e2e/canopy-camera.spec.js` writes its screenshots to the test output folder.** `CANOPY_SHOTS=1` updates the committed evidence.
- **The material audit has an `other` bucket.** `materialAudit()` lists each material type that is not metal/rough, toon, legacy or unlit (`ShaderMaterial`, `RawShaderMaterial`, `LineBasicMaterial`). `e2e/pbr-materials.spec.js` fails on a type that is not on `OTHER_OK`: the sky, the rain (now named `rain`), the effects and the collider lines. The impostor and lamp patterns of `UNLIT_OK` now test the mesh name only. The spec fails when `fastTravel()` gives null.
- **The baked leaf cut**: a new bake frees the old texture. The shadow depth material reads the baked cut when the cards do, so the shadow holes match the leaves.
- **A sim respawn** (out of bounds or under the fall floor) calls `skaterView.respawn()`, as a reset does. `respawn()` also clears the face state and the foot IK plan of the old run.
- **Provenance**: `docs/style-sheet-pbr/provenance.json` names the merge commit of PR #235 (`6eca11de`).

**Evidence.** `src/sim/camera.test.js` (each crown vertex of each procedural variant is in its volume; the index gives the same answers as the plain test over 300 random queries), `e2e/canopy-camera.spec.js` (each GLB crown vertex is in its volume), `src/render/pbr-palette.test.js`, `src/render/leaf-cut.test.js` (the old texture is freed; the shadow pass gets the baked cut; the program cache key changes with `leafBaked`), `src/render/skater-view.test.js` and `e2e/skater-spawn.spec.js` (a fall under the floor: the carve lean is 0 in the first frame; it was 0.041 rad before the fix).

## 2026-11-09 — Game feel: bonk shake, landing dust, wall sparks, speed view, sounds (#105)

**What.** #105 asks for feedback on hits, speed and landings. The comic effects of #113 already give the speed lines, the impact frames and the grind and beat bursts, and #107 gave the carve lean. This change adds the rest:
- Bonk: a camera shake of 0.3 s, at most 0.022 rad (1.3°), as a rotation after the camera placement, so the shake cannot move the camera into a wall. A bonk under 1.5 m/s (a push into a wall from rest) gives no shake. A bonk sound: a low sine thud and a short noise knock, louder and lower for a faster hit.
- Wall slide: orange sparks that fly back from the skates on each slide tick (3 per tick on high, 2 on phone, none on low), and a scrape sound (band-passed noise, louder and brighter at speed).
- Landing: a dust puff from a fall of 2.5 m/s or more (about 0.16 m), with more, bigger and faster puffs for a higher fall (7 on high, 4 on phone, none on low). A landing sound from the fall height: a wheel clack on a small drop, a deep thud on a big one.
- Speed: the field of view opens by up to 7° between 8 and 13 m/s (the speed lines start at 9.5 m/s). It opens over 0.5 s and closes over 0.9 s.

**The controller does not change.** `src/render/effects/feel.js` (pure) reads the flags `bonked`, `wallSlide`, `justLanded`, `speed` and `velocity` from the skater before and after each simulation tick. `main.js simulate()` gives each tick to `effects.observe()`, `sfx.observe()` and `follow.observe()`. The fall height is `v² / 2g` with the controller's gravity (20 m/s²).

**Pure and render parts.** `feel.js` holds the triggers, the shake, the field-of-view curve and the dust and spark layouts (20 Vitest tests, also from the real controller). `src/audio/sfx-math.js` holds the sound levels (`src/audio/sfx.test.js`, 7 tests, with a fake AudioContext). `follow-camera.js` applies the shake and the field of view. `renderer.js` keeps the base field of view for the screen shape in `camera.userData.baseFov`; the boost adds to it.

**Particles.** The dust (a soft disc, `puff`) and the sparks (a thin streak, `spark`) are new shapes of the #113 burst mesh, so they add no draw call. The particle pool is 96 (was 48). The colors stay under the night bloom threshold (0.92), so they do not bloom.

**Sounds.** Synthesized with Web Audio on the beat clock's AudioContext. There are no sample files, so no license and no `provenance.json`. They play after the first key or pointer press, like the music, and not with `?mute=1`. The scrape fades to 0 by itself when the slide ticks stop (the slide ends, a pause, photo mode).

**Gates.** `prefers-reduced-motion` and `?fx=0` turn off the shake, the field of view, the dust and the sparks on every tier, also live. The sounds stay on with reduced motion: it is about motion on the screen. The low tier keeps the shake and the field of view (no render cost) and has no particles (the #113 layer is off there).

**Review fixes from PR #236** (`effects-view.js`): one kept `Vector2` for the drawing buffer size and one kept anchor; the attribute values are written by index, with no temporary arrays; the attributes upload only when the mesh draws. `anchorOf()` used mirrored x and y when the skater was behind the camera: the new `screenAnchor()` (`fx.js`) turns them back and puts the anchor at the frame edge. `watchReducedMotion()` now has Vitest tests with a fake `matchMedia` (`effects-view.test.js`, 10 tests). `effects.info.triggers` is now a copy, so two reads do not share one object (`e2e/feel.spec.js` found this).

**Cost.** 0 new draw calls. The phone frame time does not get worse: see `docs/perf/105/README.md`.

**Evidence.** `src/render/effects/feel.test.js`, `src/render/effects/effects-view.test.js`, `src/audio/sfx.test.js`. `e2e/feel.spec.js`: a picture of each effect on phone/toon and high/pbr (`e2e/__screenshots__/feel-{none,shake,fov,dust,sparks}-{phone-toon,high-pbr}.png`); a slide along the edge fence makes sparks and a scrape; a 3 m drop makes dust and a landing sound for about 3 m; a full-push ride into the edge fence opens the field of view, then the bonk shakes and plays a sound on a running AudioContext; reduced motion keeps the camera still and draws no particles, and the sounds stay.

**Open.** No person played with the effects or listened to the sounds. Real skaters must review the feel and the tuning (the shake size, the field-of-view range, the dust and spark amounts, the sounds), together with `wallBonkAngle`, `wallSlideKeep`, the push and the carve (AGENTS.md). The sounds were not heard on a real speaker. The frame time was not measured on a real GPU or a real phone.

## 2026-11-09 — Walkers: groups, talks, jogs, places to be, and a cheer (#133)

The walkers (`src/sim/peds.js`) did a walk and a short stop near a shop. Now they also do other activities. The walker count per tier does not change (`PED_COUNT` 90/60/45, the owner decision of 2026-11-07).

- **Decision: a pure activity module.** `src/sim/ped-activity.js` holds the rules: the role of a new walker, the group slots, the goal choice, the places, the bus stops, and the cheer. It has no Three.js and no `Math.random`. The walker sim calls it with its seeded random generator, so the same seed gives the same activities, step for step.
- **Activities.** Each new walker gets a role from one random number, by route kind (`ACT.role`): a jog (2.4 to 3.2 m/s, a longer stride), a group leader, a talk, or a walk. A group leader takes the next 1 or 2 walkers that spawn (in 3 s) as members. A member walks beside the leader, or behind it when there is no room. A talk leader takes the next walker that spawns as its partner. Two walkers who pass each other near a hub can also stop and talk (`ACT.chatMeet`). A big combo (1000 points or more, banked) makes the walkers within 22 m of Nia stop, turn to her, and cheer for 2.2 to 3.4 s. The walkers still give way to Nia as before.
- **Places to be.** A place is one spot for one person: a bench seat (two per bench, from the street props), a bus stop slot, or a shop door slot. Each place has an anchor on a walker route. A plain walker that passes a free anchor can take the place (`ACT.goalChance`): it walks in a straight line to the place, stays (`ACT.stay`; on a bench it sits), and walks back to its route spot and on. The line from the route to the place is checked when the places are made (no street, median, or building on it), so the way there never crosses a street. 30 % of the new plain walkers start at a free place within 30 m, part way into the stay, so the places show people at once.
- **Bus stops.** The level has no bus stop data (see the #138 entry). A bus stop goes on a sidewalk route each 240 m where a main street (trunk to tertiary) is within 6 m. The people stand at the curb side and face the street. No bus stop sign or shelter model is drawn yet.
- **More people at the named places.** The density hubs (the spawn weight) get a bus hub at each stop (1.5) and a park hub each 25 m of the outline of Historic Fourth Ward Park (2). The landmark hubs of Ponce City Market and Krog Street Market (4) and the trail weight do not change. The total count stays in the tier budget, so the walkers move to these places from the other places.
- **The people with dogs and the people on bikes** on the trail are the crowd of M1-09 (`src/sim/npc/crowd.js`, `DEFAULT_MIX`). That crowd does not change. The dog walker GLB person of the pbr look also walks a dog.
- **Never on a street.** Two old route faults showed up in the new test, and they are fixed: a walker on the trail shoulder at a street crossing or on a bridge went off the deck or onto the street (now `roomAt()` gives no shoulder there), and some sidewalk and edge walk ends went onto a junction, past the level edge, or across a building corner (now `routeOpen()` checks each 4 m piece of a sidewalk or edge walk the first time a walker comes there, and a walker turns around at a closed piece). A check of all 54 km of these routes at load took about 450 ms, so the check is lazy. A walker within 3 m of a mapped crossing can be on the street: that is a crosswalk.
- **Views.** The poses go to all three walker views. The instanced figures (`peds-view.js`): a 4th value in the anim attribute is the pose; the shader seats the figure (thighs forward, shins down from the knee, the hip at 0.47 m), raises and waves both arms for a cheer, and moves one hand for a talk. The GLB people (`ped-models.js`) play the `sit`, `cheer`, `idle` (talk) or `run` (jog) clip; every person GLB has them. The baked crowd (`ped-crowd.js`) gets a seat and a cheer pose after the idle pose. No new draw call, mesh, or texture.
- **Cost.** `npm run perf:sim` (`scripts/sim-bench.mjs`, Node, the perf ride, median of 3 runs, this 4-CPU cloud machine), walker step per 1/60 s: 90 walkers (high) 0.23 → 0.29 ms; 45 walkers (phone) 0.14 → 0.18 ms. The four sim steps together: 0.80 → 0.86 ms (high). The one-time route build (`pedRoutes`): 152 → 284 ms (the street sampler for the bus stops, the trail shoulder scan, the places). `createPeds`: 6 → 27 ms.
- **Budget.** `scripts/perf.mjs` (SwiftShader, 1280 × 720, one run each, base `7372b02` → this branch): phone toon 94 → 95 draw calls, 309,531 → 310,301 triangles; phone pbr 112 → 109 calls, 368,509 → 381,353 triangles; high toon 246 → 248 calls; high pbr 315 → 322 calls. All are under the caps of `docs/perf/budget.json`. The calls of the walker figures stay 1; the other changes are in the parts of the scene that the ride sees. The median FPS on SwiftShader is the same (phone toon 5.5 and 5.5); it is not the 55 FPS gate, which is measured on a Mac.

**Evidence.** `src/sim/ped-activity.test.js` (22 tests: each role, the group slots, the goal choice, the places and their lines, the bus stops, a full bench visit, one walker per place, the place spawn, the talk, the jog, the cheer, the seed, and no walker on a street at the spawn, Krog Street Market, and Ponce City Market). View tests in `peds-view.test.js`, `ped-models.test.js`, `ped-crowd.test.js`. `e2e/ped-activities.spec.js` (9 tests, about 40 min on SwiftShader): pictures at 14:00 in clear weather of a talk and a shop stop at Krog Street Market, a seat on a trail bench and a bus stop (pbr and toon), a group, a jog and a cheer on the trail (pbr), the toon figures seated and cheering, and the trail and a market on an iPhone 15 viewport with the phone draw call and triangle caps (`e2e/__screenshots__/peds-*.png`). The spec finds a walker in the activity anywhere in the pool and moves the camera to it in hops of under 60 m, because a longer move scatters the pool again. `e2e/npcs.spec.js`: 2 tests pass; "a bump never knocks one down" passes with `--timeout=600000` (53 s) and times out at the default 30 s on this machine, as on the base branch.

**Open.** No person played it. Real skaters did not review the cheer. The frame rate was not measured on a real device (SwiftShader only). No bus stop sign or shelter model. The seated GLB people use the `sit` clip of a chair; on a bench it was checked only in the screenshots.

## 2026-11-09 — The follow camera swings around a close wall, and the bonk shake is bigger

**Problem.** The autopilot playtest of 2026-11-09 (phone tier, `49a637f`) found two camera problems:
- The camera came in to 0.77 m from the skater, so her back filled the screen. A wall or the edge fence was between her and the camera goal, close to her. For example, she rode away from the fence on a diagonal, so the goal behind her was outside the fence. `resolveClip` correctly kept the camera in front of the blocker, but the blocker was less than 1 m from the pivot.
- The bonk shake did not show. The bonk started the shake (`e2e/feel.spec.js` has `shakeSeq: 1`), but 0.022 rad for 0.3 s with no camera movement was too small to see at 11 fps.

**Decision.**
- **Swing.** When a blocker on the camera ray is nearer than `swingBelow` (0.55) of the camera range, the follow camera tests orbit offsets around the skater, in steps of `swingStep` (0.3 rad) up to `swingMax` (1.5 rad) to each side. It swings to the smallest offset with a clear ray, on the side it already uses first, at up to `swingRate` (5 rad/s). The offset goes back to 0 when the ray behind her is clear. The offset adds to the look yaw, and the camera point turns with it, so the camera does not lag behind the swing. On vert the swing holds. `resolveClip` still keeps the camera in front of a blocker on every frame. The pure parts are `chooseSwing`, `stepSwing` and `orbitAbout` in `src/sim/camera.js`.
- **Shake.** The peak rotation goes from 0.022 rad to 0.04 rad (2.3°) and the time from 0.3 s to 0.45 s. A new punch moves the camera up to 0.35 m toward the skater at the hit, and it decays with the shake (`shakePunch` in `src/render/effects/feel.js`). The punch moves along the clear ray from the pivot and keeps the camera at least 1 m from the pivot, so it cannot move the camera into a wall. Reduced motion and `?fx=0` still turn it off.

**Evidence.** `src/sim/camera.test.js` (8 swing tests: a wall 0.4 m from the skater gives a hit under 1.2 m, the swing clears it within 0.3 s at 60 fps, and `orbitAbout` matches the look offset). `src/render/effects/feel.test.js` (the shake size and the punch). `e2e/camera-pushin.spec.js`: 0.4 m from the east fence, riding north and away from it at 0.6 rad, the nearest camera distance was 1.00 m before this change and 4.19 m after it; a wall slide along the fence stays at 7.1 m; the camera stays inside the fence (`e2e/__screenshots__/camera-pushin-after.png`). The edge fence, canopy camera, feel and spawn e2e specs pass (15 tests). `e2e/__screenshots__/feel-shake-{phone-toon,high-pbr}.png` show the bigger shake.

**Open.** No person played it. Real skaters must review the shake size and the punch (AGENTS.md). The swing probes cast up to 11 rays on a frame while a blocker is close; the frame time was not measured on a real device.

## 2026-11-09 — The skater Blender sources go into git

**Problem.** `.gitignore` excludes `assets/skaters/*/raw/`, so the Blender sources of the skaters were only on the author's machine. A cloud session with Blender 5.2 could not key new clips for #107 (slide, bonk and hard landing clips, clip blends, foot IK).

**Decision.** The source of `scripts/blender/skater_anim_v3.py` goes into git for each skater: `assets/skaters/nia/source/nia-forward.blend` (7,342,935 bytes) and `assets/skaters/marcus/source/marcus-forward.blend` (12,529,233 bytes), with a `provenance.json` next to each. Nia's file linked its 88 textures from `raw/`, so they are now packed into it. Marcus's file already packed its 80 textures. Both files are Blender 5.2 files. The rest of `raw/` stays out of git (1.7 GB of exports and work files).

**Exception.** AGENTS.md blocks GLB files over 10 MB. Marcus's `.blend` is 12.5 MB. The owner accepted it on 2026-11-09: it is a source file, the browser never downloads it, and a smaller texture would make the source worse than the shipped skater.

**Evidence.** In Blender 5.2.2, both files have 0 external images, 0 missing files and 0 libraries. `skater_anim_v3.py --name nia --source assets/skaters/nia/source/nia-forward.blend` ran to exit 0 (5 clips, knee residual 0.0 degrees).

## 2026-11-07: Landmark facts may cite public sources (landmark discovery GDD)

The landmark discovery feature (`design/gdd/landmark-discovery.md`) needs history facts, for example the 1926 Sears, Roebuck building at Ponce City Market. The Atlanta open data catalog has numbers about parks, stations and neighborhoods, but it has no landmark history. The rule in `AGENTS.md` ("facts sourced from the open data catalog") changes for landmark story cards: a fact comes from the open data catalog or from a cited public source (National Register / NPS, City of Atlanta, Atlanta History Center, Georgia Encyclopedia, Atlanta BeltLine Inc., or the landmark's own site). Every fact keeps a source name and URL, and stays positive or neutral. Wikipedia is a pointer only, never the source. Fact cards (`levels/<level>/facts.json`) keep the catalog-only rule. Research: `docs/research/2026-11-07-eastside-landmarks.md`.

## 2026-11-10: Landmark data file and validator (#216)

### Decisions

- `levels/beltline-eastside/landmarks.json` has 12 claim spots and 2 edge markers, not the 20 and 2 of the GDD (`design/gdd/landmark-discovery.md`). 8 spots are out:
  - The 4 art spots: no written permission from an artist exists (`docs/permissions/` has no record).
  - Historic Fourth Ward Skatepark: it ships after #222.
  - Excelsior Mill: the sources are good, but the level has no building at 695 North Ave, so its position is not verified.
  - Atlanta Art Park and Parque en el centro bonito: no accepted source has a fact about them.
- Sources: the Historic Fourth Ward Park Conservancy (h4wpc.org) and the Freedom Park Conservancy (freedompark.org) count as primary sources, with the list of 2026-11-07 (the entry above, the same text as in #228). A spot can cite its own site when it names the host in `site`. The validator (`src/landmarks/validate.js`, `PRIMARY_HOSTS`, `POINTER_HOSTS`) rejects every other host.
- Art in a fact: no card fact names a trail art piece or its artist until the credit of that piece is cleared. The first Ponce de Leon Avenue Bridge card named the Caddo bear sculpture; that fact is out.
- Host list: `PRIMARY_HOSTS` holds only the hosts of the 2026-11-07 list and the 2 conservancies. A new host needs an entry here first.
- Evidence: the sentence behind each fact is in `docs/research/2026-11-10-landmark-facts.md`, with the facts for the spots that are out.
- Schema: `v`, `level`, `spots`. A spot has `id`, `kind`, `name`, `at`, `footprint` (`building` or `areas`, level ids), `find` (`edge`, or `r` with an optional `at`), `site`, `short`, `card`, `challenge`, and `credit` (art only). A challenge has `type`, `tier`, `hint`, and the values of its type: `zone` (gap, combo, grind), `landing` (hard gap), `goal` (the gap goal of `goals.json` at the same zone), `feature` and `meters` (grind), `checkpoints` and `seconds` (line), `points` (combo).
- Find zones: Ponce City Market, Telephone Factory Lofts and New Realm Brewing use a circle on the trail (`find.r`), not the edge distance. The trail is 41 m, 21 m and 18 m from their outlines, and the edge distance stops at 12 m.
- Challenges differ from the GDD tier map where the level has no feature: the tiers are 5 easy, 5 typical and 2 hard. Only 3 spots have a grind feature in reach (curb ledges at Krog Street, Ponce de Leon Avenue and Ralph McGill Boulevard). The Ralph McGill curb is on the street below the trail bridge.
- Goals: the Freedom Parkway bridge spot has the zone of the goal `gap-freedom-parkway`. The goal `gap-stone-mountain` matches none of the 4 bridges of the GDD, so no spot has it.
- Build: `npm run build` runs `npm run validate:landmarks` first (`prebuild`). An error stops the build.

### Evidence and limits

- Vitest: `src/landmarks/validate.test.js`, 17 tests (each rule on a small test level, and the real file).
- Not verified: no person played a challenge, so no zone, rail or checkpoint is checked in the game. No person read the facts or opened the links. The outfit unlock counts of the GDD (7, 14, 20) do not fit 12 spots; with the GDD fractions they are 5, 9 and 12.
- New Realm Brewing and Krog Street Market have 3 facts each from one Atlanta BeltLine page; the Stove Works year and products have no primary source yet.

## 2026-11-10: The pure landmark module (#217)

### Decisions

- Place: `src/sim/landmarks.js`, with `src/sim/landmarks.test.js`. It has no DOM, no Three.js and no file access. It imports `LANDMARK_RULES` and `outlineDistance` from `src/landmarks/validate.js` and `COMBO.minAirTime` from `src/sim/skate/constants.js`. No file under `src/sim/skate` changes (GDD AC-4). The module is not in `src/main.js` yet: #218 and #219 call it.
- Input: one step takes an observation `{ position, airborne, landed, bailed, teleported, grind: { id, s }, linked, banked }`. `landmarkObs(run)` makes it from a run of `src/sim/skate/run.js`. The step also takes `active`: false before the run timer starts and after the run and its overtime end. Then no spot changes and the open attempts are dropped; the banners still count down.
- Tier values: a challenge reads the value in the file (`zone.r`, `meters`, `seconds`, `points`); the validator already holds each one to its tier. A value that the file leaves out comes from `LANDMARK_RULES`. The claim points, the run cap, the checkpoint radius, the banner times and the unlock fractions are in `LANDMARKS` in the module.
- Claim points of the file: 5 easy, 5 typical and 2 hard spots give 5 × 200 + 5 × 300 + 2 × 500 = 3500 points over the whole save, not the 5800 of the GDD (20 spots). The test computes the sum from the file and also checks that the 20 spots of the GDD give 5800.
- Outfit unlocks: `unlockCounts(N)` with N = the claim spots of the file. The Beltline file gives 5, 9 and 12. The fractions count in whole percent, so a float product cannot move a count.
- Gap: the rule is the rule of the gap goals (`src/sim/skate/goals.js`): in the air inside the zone, 0.2 s or more of air, then a landing with no bail. A hard gap also needs the landing in its landing zone. So the spot and the goal `gap-freedom-parkway` complete on the same tick (tested with the real controller). `gapGoalOf(spot, goals)` gives the goal of a spot: only a `gap` challenge with the same zone has one. The goal list itself stays in `stepGoals`, so a bridge that is already Claimed still needs the gap in each run.
- Grind: one grind on the feature must touch the zone and reach `meters`. The claim comes on the tick the length is reached, not at the end of the grind. The length is the change of the rail position `s`, in either direction.
- Line: the timer starts at checkpoint 1 and starts again on each tick the skater is in checkpoint 1. A checkpoint out of order does not count and does not reset the attempt. A time over `seconds` or a bail drops the attempt.
- Combo: the check runs on the bank tick with the banked value (pending × multiplier) and the position of the last link. The distance is to the center of `challenge.zone`, not to the map point `at`: the 3 combo spots of the file have their zone on the trail.
- Banner queue: a banner on show is not cut. Its time is set when it starts, from the count of banners that wait then. 2 Found banners can wait; the newest one past that is dropped. When a spot is Claimed while its Found banner still waits, that Found banner leaves the queue.
- Save: the level entry has one more field than the GDD: `outfits`, the most outfits the level unlocked. "Reset progress" clears `found` and `claimed` of every level and keeps `outfits`. An id that the level file does not have is ignored and is not written back. A value that is not JSON or has another version reads as empty; the first change of a spot writes version 1 over it. The storage is an injected object. When it is missing or throws, the tracker keeps the states in memory and `tracker.saved` is false (for the notice in the settings menu).
- Medals: `medalScore(score, state)` adds the claim points of the run. The results screen must use it for the medal only; the score goal reads the banked score (#220).
- Test hook (GDD Open Question 2): `landmarkTestHook(tracker, { dev })` gives `states`, `view`, `banner`, `run`, `saved`, `find`, `claim` and `reset`, and null when `dev` is false. #219 puts it at `window.__atl.landmarks` in a dev build. The draw calls are not in it.

### Open GDD points

- The GDD table "Interactions with Other Systems" says claim points go to the banked score; the Formulas section and #217 say medals only. This module follows #217.
- The GDD says the Found banner shows for 3.0 s (AC-2) and also 2.1 s with 1 banner that waits (F-7). Here the first of 2 banners of one step shows for 2.1 s, because 1 banner waits when it starts.

### Evidence and limits

- Vitest: `src/sim/landmarks.test.js`, 75 tests: AC-2, AC-4, AC-5, AC-6, F-1 to F-8, E-1, E-2, E-4, E-6, the blocked storage, a hostile save (`__proto__` level), the test hook, and 5 tests with the real controller on the Beltline level. `npm test`: 1621 of 1622 pass; the 1 failure is the 5 s timeout in `facade-kit.test.js`, which fails the same way on `epic/city-look`.
- Not verified: nothing runs in a browser, because the module is not in the game yet. No person played a challenge. The real grind, line and combo spots of the file are tested with scripted observations only; only the Freedom Parkway gap ran with the real controller.

## 2026-11-10 — Mobile audit re-run on the city look, and a SWITCH button for touch

**Problem.** The mobile audit #65 ran before the pbr look, the phone tier, the late loads (#190), the edge fence (#229), game feel (#105), more walkers (#133) and the camera swing (#243). A touch player could not skate backward: `mapTouch()` always gave `switch: false`, and the touch overlay had no button for it. A button tap that started and ended between two input samples was lost.

**Decision.**
- The audit runs again with the #65 method on four profiles (iPhone 15 portrait and landscape, Pixel 7, 360x640), on the phone tier, in both looks. The report is `production/audits/2026-11-playability/mobile-pbr/FINDINGS.md`. The frame times are from SwiftShader and compare the runs only; they are not phone numbers.
- The touch overlay gets a fifth button, SWITCH (56 px). It is in the top row of the thumb arc with GROOVE and SPIN. The stick base rest place moves 8 px to the left, so SWITCH stays clear of it on a 360 px screen. Each label has 4 px or more of space inside its circle.
- `createButtonState()` in `src/input/touch-map.js` keeps the touch buttons per pointer, and keeps a press for one input sample after a short tap.
- New P1 findings go to #245 (the PHOTO and SETTINGS buttons cover the skater buttons in portrait) and #246 (the pbr look on the phone tier). The other open items stay with #97 and #74.

**Evidence.** `src/input/touch-map.test.js` (SWITCH, the button list, the tap latch). `e2e/touch.spec.js` on iPhone 15 and Pixel 7: SWITCH turns the skater backward and forward again, a held SWITCH does not flip her twice, every label fits its circle. The audit touch run: every touch action works in toon on the four profiles (`touch.json`). `e2e/phone-layout.spec.js` "landscape › no item overlaps" fails on `balance x stick` on the base branch and on this branch (MOB2-5).

**Open.** No person played it on a real phone. Real skaters did not review the SWITCH place. CDP lifts one finger of two only when the last finger lifts, so a button tap while the stick is held was not tested.

## 2026-11-10 — Phone polish: fullscreen, reduced motion, the style ready cue, and the skater switch (#97)

**Problem.** The mobile audit (`production/audits/2026-11-playability/mobile/FINDINGS.md`) has 4 open P2 items: MOB-9 (no fullscreen, no orientation help), MOB-11 (no reduced-motion option), MOB-12 (the "style ready" cue is only a color change), MOB-13 (a skater change reloads the page).

**Decision.**
- **MOB-9, orientation.** Landscape plays better. Measured on this branch with the Pixel 7 profile at 390 × 844 and 844 × 390: the skater is 31% of the screen height in landscape (the 42° view of `src/ui/layout.js`) and 21% in portrait. The UI covers 26% of the screen in landscape and 24% in portrait. In portrait the PHOTO and SETTINGS buttons covered the skater select: a tap on Marcus opened the settings. So a touch screen in portrait shows the hint "Turn your phone sideways for a bigger view." It shows after the first frame, each time the phone turns to portrait, and goes after 8 s, an OK tap, or a turn to landscape. The game does not lock the orientation. `BETTER_ORIENTATION` in `src/ui/screen.js` holds the result.
- **MOB-9, fullscreen.** A touch screen gets a FULL SCREEN button (`src/ui/screen-controls.js`). It uses `requestFullscreen`, or `webkitRequestFullscreen` on an older iPad. iPhone Safari has no fullscreen for a page element, so `fullscreenApi()` gives null and the button does not show. Landscape: the button sits at the bottom, between the stick zone and the touch buttons. Portrait: SETTINGS, PHOTO and FULL SCREEN go in a column under the minimap, and the key hints (O, P) do not show on a touch screen. This also removes the overlap with the skater select.
- **MOB-11.** The settings menu has a "Reduce motion" box (`reduceMotion` in `src/ui/settings.js`: `"auto"`, `true` or `false`). "auto" follows `prefers-reduced-motion`; a box value that agrees with the device saves "auto". It applies at once: `effects.setReducedMotion()` sets the value that `motionPolicy` (camera shake and wider view) and `effectsPolicy` (the comic effects) already read. The beat pulse does not grow with reduced motion; it still flashes, so the beat shows (`pulseLook` in `src/ui/hud.js`). The sounds stay. `?fx=0` still turns the camera motion and the effects off.
- **MOB-12.** When the style meter is full, its label changes from "STYLE" to "★ READY" and the bar gets diagonal stripes. The green color stays as a third cue.
- **MOB-13.** The skater select switches the skater in place (`createSkaterSwitch` in `src/ui/skater-select.js`). It loads the other GLB (the 1024 px file on a phone, as at the start), applies the look, and calls `skaterView.attachModel()`, which now removes the old model and its mixer. The run, the score and the position stay. The skate constants and the dances follow the new skater, as after a reload. The URL gets `?skater=<id>` with `history.replaceState`. A second click while a model loads cancels the first; a failed load keeps the current skater. A switch back reuses the first load.

**Evidence.** Vitest: `src/ui/screen.test.js`, `src/ui/hud.test.js`, new tests in `src/ui/settings.test.js`, `src/ui/skater-select.test.js` and `src/render/effects/effects-view.test.js`. `e2e/phone-polish.spec.js` (iPhone 15 portrait and landscape, Pixel 7, Chromium): the button and the hint are 44 px or more, the text is 4.5:1 or more on a white and on a black scene, nothing overlaps, fullscreen goes on and off, no button with the Fullscreen API removed (as on iPhone Safari), the reduced-motion box starts from the media query and changes the effects and the pulse at once, the ready label and stripes show in a grayscale picture, and Marcus loads with no reload and the same score. Screenshots: `e2e/__screenshots__/phone-polish-*.png`. `e2e/settings.spec.js` now also checks that SETTINGS and PHOTO do not cover the skater select.

**Open.** WebKit is not installed, so no test ran in real iOS Safari. No person played it. The hint text and the orientation choice were not tested with players.

## 2026-11-10: The Historic Fourth Ward Skatepark as a skate spot (#222)

### Decisions

- **Name.** The spot is "Thomas Taylor Memorial Skatepark". Atlanta BeltLine, Inc. says "Historic Fourth Ward Skatepark was renamed in 2024 to honor Thomas F. Taylor", and its page has the new name. The spot id stays `historic-fourth-ward-skatepark` (the name of the issue and of the GDD), so a later name change does not lose a save. The card has the fact about the new name.
- **Position: approximate.** `levels/beltline-eastside/raw/overpass.json` does not have the skatepark: the Overpass query of `build-block.mjs` fetches buildings, highways, parks and grass only. The Overpass API is not reachable from the cloud container (the network policy blocks the host), so the outline was not fetched. The evidence in the repository is the research note `docs/research/2026-11-02-stage-accuracy-and-characters.md`: OSM way 182470291 (`leisure=pitch`, `sport=skateboard`) at 33.76472, -84.36039. That is [264.4, 3.3] in level meters: west of the Eastside Trail (x = 336 there), north of the Freedom Parkway bridge, in the triangle between the OSM paths w182470305 and w186813134. The city address point "830 WILLOUGHBY WAY NE" (`raw/city-addresses.json`) is 53 m to the northwest, [224.5, -32.1]. The pad is a 30 m by 14 m rectangle on the OSM center, along the middle line between the 2 paths. The size and the shape are not from a source (`skatepark.json` has `"approximate": true`). The feature layout is a game layout, not a copy of the real park (the real park has bowls; the feature set has none).
- **Kit.** The park uses the 11 of the 18 features of `assets/skate-features` (#136; original work, `provenance.json` is there), in both looks. The Polyfork Skatepark kit of the issue is not in the repository and was not downloaded: the existing set has the rails, ledges and ramps that the spot needs. No new model and no new texture came in, so no new `provenance.json` is necessary and no GLB grew. The toon look puts the color map of the trim sheet on a toon material with the 3-step ramp.
- **Level ground.** The site slopes 6% (2 m over the pad), and the feature models are rigid. `withSkatepark()` (`src/level/skatepark.js`) grades the terrain grid when the level loads: each node within 12 m of the pad gets the mean height of those nodes, and the change fades to 0 at 20 m. `level.json` does not change (the byte for byte rebuild test stays). The pad is an area of kind `sidewalk` (concrete, 0.15 m over the ground), so the level meshes, the ground sampler and the Rapier ground have it with no new render code. The steepest new grade is 31%, at the foot of the Freedom Parkway embankment 10 m south of the pad (21% before).
- **Data.** `levels/beltline-eastside/skatepark.json` holds the pad and the features in pad meters. `src/level/levels.js` loads it with the level. A script or a test that reads `level.json` alone gets the level with no skatepark; `scripts/validate-landmarks.mjs` and `e2e/skatepark-ride.js` add it with `withSkatepark()`.
- **Skating.** `createLevelEnv()` adds the ramp faces and the ledge tops to the ground sampler, and 21 grind edges to `grindables`: ids `rail:skatepark:h4w-skatepark:<feature>:<edge>` (3: the 9 m flat bar, the 3 m round rail, the quarter pipe coping) and `ledge:skatepark:...` (18). The id prefix sets the combo name ("Rail Grind" or "Ledge Grind", `src/sim/skate/run.js`). Props and trees do not stand on the pad. The features have no Rapier collider: the skater does not use Rapier, and the camera rays pass through a ramp.
- **Render.** `src/render/skatepark-view.js` merges all placed features into 1 mesh with 1 material (1 draw call), after the first frame. Off the high tier it takes the coarse LOD of the planter.
- **Landmark spot.** Kind `skate`, combo, hard: 2000 points, zone radius 10 m (the GDD tier map). `find.r` is 20 m at the pad center (the pad half diagonal is 16.6 m). `footprint.areas` is the pad area `skatepark:h4w-skatepark`. The zone center is on the rail lane, at the east half of the pad, because the combo line ends there.
- **Validator.** `src/landmarks/validate.js` has 2 new rules, both for kind `skate` only: a skate spot needs a footprint, and its combo zone center can be on its pad (the other kinds need a trail, a path or a sidewalk). The validator context is the level with the skatepark.
- **Facts.** The 5 card facts and the `short` line are the facts of `docs/research/2026-11-10-landmark-facts.md` (Atlanta BeltLine, Inc. and the Historic Fourth Ward Park Conservancy), with "spring 2011" as the sources say. The sixth fact of the note (Tony Hawk praised the design) is out: a card has 5 facts at most.
- **Pictures.** The skatepark test saves JPEG files (quality 85, about 0.3 MB each), not PNG files (1.4 MB each).

### Evidence and limits

- Vitest: `src/level/skatepark.test.js` (13 tests: the pad frame, the grading, the position on the OSM center, the clearance from the paths, the level pad, the features on the pad, the ground, the grindables, the props), `src/render/skatepark-view.test.js` (6 tests), and 3 new tests in `src/landmarks/validate.test.js` (20 in all). `npm test` in the cloud container: 1569 of 1570 pass; the 1 failure is the 5 s timeout in `src/level/geo/facade-kit.test.js` ("puts no kit geometry on a mural", 7.2 s), which fails the same way on `epic/city-look`.
- `npm run validate:landmarks`: OK, 13 claim spots and 2 edge markers. `npm run build` passes.
- Playwright, headless Chromium (SwiftShader), `e2e/skatepark.spec.js`: 6 of 6 pass (28.8 min in the container; the high tier runs at about 2 ticks per second there).
  - High tier, toon look and pbr look: the skater rides the pyramid, the manual pad, the quarter pipe (to 1.2 m), the kicker and the bank (to 0.9 m). The page ends each ride within 1 cm of the pure simulation, the feet are never under the ground (lowest gap 0), and no ride has a respawn or a bail.
  - The combo line in both looks: a 9 m rail grind (330 points), a jump to the 6 m ledge (245), a jump to the 3 m rail (120, which counts 60 as a repeat of "Rail Grind"), and a hop (50): 685 points times 4 links = 2740 points, banked once. The last link is 7.8 m from the zone center (the zone radius is 10 m). The move list and the banked points are the same in the page and in the simulation.
  - Phone tier and high tier, both looks: the models load in 1 draw call with no console error. Phone tier: 2979 triangles.
  - Pictures: `e2e/__screenshots__/skatepark-{toon,pbr}-{overview,overview-east,pyramid,quarter,kicker,bank,rail-grind,ledge-grind,combo-banked}.jpg` and `skatepark-phone-{toon,pbr}-{overview,overview-east}.jpg`.
- The production build in headless Chromium (`vite preview`, phone tier): the toon look asks for the color map only; the pbr look asks for the 3 maps; no request fails. This check found a fault: each feature GLB names its textures by a relative path, and a build gives the GLB a hashed name or inlines it, so the paths broke. The loader now maps each trim texture to its built URL.
- `npm run perf:check`: budget PASS. Phone tier: 108 draw calls (pbr) and 94 (toon), cap 185; 324,385 and 309,591 triangles, caps 420,000 and 375,000; download 14.34 MB (pbr, cap 16.5) and 5.82 MB (toon, cap 8.5). No cap changed. The script notes that 4 rides stopped at its 150 s wall-time limit and that the load average was over the CPU count in 3 runs.
- Not verified: no person skated the park, on a keyboard, a gamepad or a phone. The combo line is a script at full speed (11 to 12 m/s) with exact timing; no person tried a 2000 point combo there, so the "hard" tier is not checked by play. The park did not run on a real GPU or a real phone. Real skaters did not review the layout.
- Not done: the outline, the size and the features of the real park (see "Position" above). The minimap has no mark for the pad (it draws parks only; the landmark icons come with #217 and its map work). The landmark module (#217) is another session's work: the game does not yet find or claim the spot. The skater at rest on the graded ground west and east of the pad rolls downhill, as on any slope of the level.
- For #217: the spot's `footprint.areas` id `skatepark:h4w-skatepark` is in the loaded level (`loadLevel()` or `withSkatepark()`), not in `level.json`.

### After the merge of #217

- The landmark file has 13 claim spots and 2 edge markers. The claim points of the save sum to 4000 (5 easy, 5 typical, 3 hard), and the outfit unlocks are at 5, 10 and 13 claims. The #217 entry above has the values for 12 spots.
- The pad `skatepark:h4w-skatepark` is an area of the loaded level only (`withSkatepark()`), not of `level.json`. The landmark module needs the loaded level: `src/sim/landmarks.test.js` builds it with `withSkatepark()`, and #218 and #219 must pass the level from `loadLevel()`.

## 2026-11-10 — The pbr look stays on phones as "pbr lite" (#246)

Finding MOB2-2 of the mobile audit: on the phone tier the pbr look took 6 to 9 times the toon frame and 2 times the download. The issue asked for a decision: hide pbr on phones, or make a pbr lite.

- **Decision (the owner, 2026-11-10): the pbr look STAYS on phones, and the settings menu keeps it.** He wants as much parity with the full pbr look as the phone can pay for. So the pbr look on the phone tier is "pbr lite" (`src/render/pbr-lite.js`). Toon stays the phone default (`lookFor()` does not change, #191). The high tier's pbr look does not change. `?pbrlite=0` gives the phone tier's old pbr look.
- **Measured first** (`docs/perf/246/README.md`; SwiftShader, relative only; `scripts/phone-look-perf.mjs` and `scripts/phone-look-split.mjs` on the audit's phone profiles, at 3 fixed views). The ranking: (1) the leaf cards of the Blender trees, 79 % of the extra frame by the spawn; (2) the pbr ground shader, 250 to 400 ms against 14 ms in toon, of which 125 ms is the second albedo sample; (3) the walls, 154 ms; then the props, the GLB cars and the Meshy people, each under 110 ms. The phone tier has no shadow map, no GTAO, no bloom and one cheap grade pass, so the passes were not the cost. Draw calls, triangles and texture count do not explain the frame time.
- **What pbr lite cuts**: the Blender trees (the trees are the procedural species trees with a solid crown and 6 leaf cards on each crown puff, baked cut); the second albedo sample of the ground scans; the mural atlas goes to 1024 px (`assets/murals/mural-atlas-1024.jpg`, a downscale, in `provenance.json`). **What it keeps**: the standard materials and the palette, the grade pass, the sky light, the ground scans, the painted murals, the Meshy people, the GLB cars, the landmark GLBs.
- **Result** (12 rows: 4 phone profiles x 3 views): pbr / toon was 4.0x to 10.3x and is 3.1x to 5.6x. By the spawn 7.8x to 10.2x became 3.9x to 5.1x; at Krog Street Market 4.0x to 4.8x became 3.1x to 3.5x (what is left there is the standard material on the ground and the walls). Download 15.77 MB to 14.16 MB (toon 7.49 MB): 2.1x to 1.89x.
- **Budget**: `docs/perf/budget.json` `phone/pbr` is now the pbr lite budget: calls 125, triangles 350,000 (was 420,000), textures 225 (375), geometries 160 (197), texture memory 360 MB (new, an estimate from `src/perf/texture-memory.js`), download 13.5 MB (16.5), and a new `vsToon` block: calls 1.3x, triangles 1.15x, texture memory 1.5x, download 2.35x of the phone/toon run of the same pass. `npm run perf:check` passes for pbr lite and fails for the old phone pbr (`--extra "&pbrlite=0"`).
- **Governor**: on pbr lite the ladder is pixel ratio 1.5, 1.25, 1, then the toon look (`ladderFor(tier, { lookDown: true })`, `LITE_GOVERNOR`). The step to toon is a reload (the look builds the scene): the saved look and the `?look` flag go to toon, and the next page shows one HUD line, "Switched to the toon look to keep the game smooth." (`src/render/look-down.js`). The other ladders do not change.
- **Review fixes (2026-11-10, before the PR)**: the step to toon uses `location.replace()`, so the Back button does not return to the slow pbr page (which would step down again). When the save of the look fails (full or blocked storage), the address carries `?look=toon`; before, the next page started in pbr and stepped down again, in a loop. `?groundcuts` takes only the own names of `GROUND_CUTS` (a name like `constructor` put a broken define in the ground shader).
- **Readout**: `?fps=1` shows the median and p95 frame time of the last 2 minutes, the look, the tier, the pixel ratio and the governor rung (`src/perf/frame-readout.js`).
- **Rejected**: no leaf cards at all (450 ms by the spawn against 654 ms with 6 cards, but every crown is a smooth blob); pixel ratio 1.25 as the start of pbr lite (the governor takes that step only on a phone that needs it); ground anisotropy 1, the mean ORM, a flat lawn (each inside the noise or a visible loss); hiding pbr in the menu (the owner's decision).
- **Limits**: no real phone and no real GPU. The acceptance of #246 (the frame time on a real mid-range phone under the #24 target) is NOT verified; the steps for the owner are in `docs/perf/246/README.md`. The step to toon restarts the run at the spawn. The Meshy people (3.97 MB) are the largest pbr download left; 512 px people textures are not done. The audit file `production/audits/2026-11-playability/mobile-pbr/FINDINGS.md` is not on `epic/city-look`; the issue text stood in for it.

## 2026-11-10: The texture memory estimate counts compile-time textures, and its caps move (#246)

- A review found that the texture memory estimate (`src/perf/texture-memory.js`) did not count the textures that a material gets in `onBeforeCompile`: the pbr ground arrays, the facade detail maps and the baked leaf textures. It now reads the uniforms of the compiled shader from the renderer, and the texture accessors in `material.userData`.
- The cost of the game did not change; the count did. Phone tier, one run on 2026-11-10: pbr lite 366.1 MB (333.8 MB with the old count) and toon 243.5 MB, so pbr lite is 1.5 times toon, not 1.38 times.
- The caps for `phone/pbr` in `docs/perf/budget.json` move with the count, about 10% over this run: `textureMB` 360 to 400, and the ratio to toon 1.5 to 1.65. The other tiers have no `textureMB` cap.
- The same run stopped at the 150 s wall limit and counted 349,980 triangles for `phone/pbr`, against a cap of 350,000; an earlier run counted 292,758. The triangle count depends on where the ride stops, so this cap is at its limit on a slow machine.

## 2026-11-10: The phone pbr triangle cap after the skatepark, and a longer wall limit for the budget check (#246)

- After the merge of the skatepark (#222), `phone/pbr` was over its new triangle cap. The cause was the measurement first: on the software GPU the pbr ride did not finish in the 150 s wall limit, so the count came from where the ride stopped, and the people near the camera change it a lot. Three runs of the pbr lite code gave 292,758, 349,980 and 431,903 triangles; in the last one the people alone were 82,000 triangles more than in the run before it (the dog walker batch 3,600 and 49,041).
- `npm run perf:check` now runs with `--max-wall 240`, so the phone pbr ride finishes (154 s in the run below) and the count is from the end of the ride, the same place as the toon count.
- With the ride finished, on the base with the skatepark: 361,072 triangles for pbr lite and 309,591 for toon (1.17 times). The caps of `phone/pbr` move to about 10% over this run: `triangles` 350,000 to 397,000 and the ratio to toon 1.15 to 1.28. The cap of the base before #246 was 420,000.
- The people are the largest gap between the 2 looks on a phone: 119,534 triangles in pbr lite and 45,730 in toon in this run. A coarser people model near the camera is the next cut to try if a real phone needs it. It costs parity, so it is not in this change.
- One run, at a load average of up to 4.1 on 4 CPUs. Run `npm run perf:check` again on a quiet machine before a cap moves again.


## 2026-11-12: Landmark icons on the maps and the Guide tab (#218)

### Decisions

- **Place.** The pure part is `src/ui/landmark-icons.js` (looks, sizes, glyph strokes, the icon list, the Guide rows, the panel text, the link check, the pulse), with `src/ui/landmark-icons.test.js`. The canvas part is `src/ui/spot-icon.js` (`drawSpotIcon`), and the DOM part is `src/ui/landmark-guide.js`. The minimap, the full map, the legend and the Guide rows all draw with `drawSpotIcon`. No state logic is here: the states and the counts come from `landmarkView()` of `src/sim/landmarks.js`.
- **`mapLandmarks()` is gone.** `mapParks(level)` in `src/ui/minimap-math.js` keeps the park part. The spot list of the tracker replaces the landmark part. A park has no park icon when a spot has its name or names one of its areas (`parkIcons()`): Freedom Park and Historic Fourth Ward Park are spots now.
- **Tracker in `src/main.js`.** `const landmarkTracker = createLandmarkTracker({ data: landmarkData, level, storage: settingsStorage })` stands right after the `skateparkView` block, with the loaded level (the skatepark pad). `loadLandmarks(level.name)` in `src/level/levels.js` loads the file. `window.__atl.landmarks` is `landmarkTestHook(landmarkTracker, { dev: import.meta.env.DEV })`: the dev server only, so a release build has no way to set a spot. This branch only reads the tracker; #219 steps it.
- **Icons.** Unknown: a gray circle with a dashed light outline and "?". Found: a white circle with a thick ink outline and the kind glyph. Claimed: a gold circle with the glyph and a check mark in an ink disc at the lower right. Edge marker, Found: a white square with an arrow that points to the nearest side of the level. Size: 24 px on the full map; `max(14, 12% of the minimap width)` on the minimap (22 px on the 180 px desktop map, 14 px on a phone).
- **Edge marker color: white, not gold.** The GDD has 2 answers: "States and Transitions" says the icon of an edge marker turns gold when Found, and the "Map icons" table says a white square. The issue says a white square, so the map follows the table. `landmarkView().gold` is still true for a Found edge marker; the maps do not read it.
- **An Unknown edge marker** is a "?" circle like every other Unknown spot. The GDD table has no row for it.
- **No name before a find.** For an Unknown spot the icon list, the Guide row, the panel and the `aria-label` of both canvases carry no name, no `short` line and no fact. The pure functions leave them out, so the DOM never gets them.
- **No gold footprints.** `drawMapBase()` no longer colors the Ponce City Market and Krog Street Market footprints gold. Gold means Claimed now, and a gold footprint also marked a spot that is still Unknown.
- **Names on the full map.** A Found or Claimed spot has its name beside the icon, on the right, or on the left when the right side is off the screen or taken (`namePlace()`). A name with no free side is not drawn; the chosen spot always shows its name.
- **Guide tab.** The header has 2 tabs, "Map" and "Guide" (G key). The Guide lists the spots by kind (Buildings, Bridges, Parks, Skate spots, Art, Past the map edge; a kind with no spot has no group) with "n of N claimed" and "m of M found" from `landmarkView().counts`. A row opens the panel and centers the map on the spot.
- **Panel.** Plain, not the trading card of #220. Unknown: "?" and "Not found yet". Found: the name, the `short` line, the challenge hint and "Claim it to unlock"; in a free run (`?run=free`) "Start a timed run to claim it" replaces the last 2 (GDD Edge Cases). Claimed, or an edge marker that is Found: the facts with their sources. "Travel here" moves into the panel. The file text goes in with `textContent`. A source is a link only when its URL is `https` (`safeSourceUrl()`), with `rel="noopener noreferrer"`.
- **Closing.** Escape closes the open panel; with no panel it closes the map, as before. The close button and a tap outside the panel close it too. A tap on another spot opens that spot.
- **Keyboard.** Enter and Space now press the focused button or link of the full map. Before, the map key handler cancelled every key but Tab, so the close button did not answer Enter. In the Guide list and the panel the arrow keys scroll and do not pan the map.
- **Pulse (R-1).** A newly claimed icon swells once for 0.7 s with a gold ring, on the minimap at once and on the full map when it opens the next time (the game is paused while the map is open, so no claim comes then). A saved claim does not pulse on load. Reduced motion (the setting or the device) turns it off.

### Evidence and limits

- Vitest: `src/ui/landmark-icons.test.js`, 28 tests; `src/ui/minimap-math.test.js` for `mapParks`.
- Playwright: `e2e/landmark-map.spec.js`, 11 tests; screenshots `e2e/__screenshots__/landmark-map-*` and `landmark-panel-*`. The spec sets the states with the test hook.
- `npm run perf:check -- --tiers phone`: budget PASS (95 draw calls in toon, 111 in pbr lite; the maps are 2D canvases and add no draw call to the scene). The low and high tiers were not checked.
- M-3 is a manual check: `landmark-map-grayscale*.png` are the pictures, and a person must judge them.
- Not verified: no person used the maps or read a panel; no real phone; the pulse has no picture (the test reads a counter). The 2D maps are the same code in both looks, so the pbr pictures differ only in the 3D scene behind the minimap.

## 2026-11-12: Landmark rings, banners, the HUD goal line and the chimes (#219)

Design: `design/gdd/landmark-discovery.md` (on `main`): Core Rules 2 to 5 and 7, "Banner time", "Visual/Audio Requirements", the Edge Cases, and AC-2, AC-3, AC-5, AC-7, E-3, E-7, P-1, R-1, V-1, S-4. The rules of the spots are in `src/sim/landmarks.js` (#217); this change wires that module into the game and draws and sounds its output. No file under `src/sim/skate` changes.

### Decisions

- **The tracker in `src/main.js`.** One `const landmarkTracker = createLandmarkTracker({ data, level, storage })` right after the `skateparkView` block, with the LOADED level (the skatepark pad is an area of it). After the merge of #218 the data comes from its `loadLandmarks(level.name)` in `src/level/levels.js`; this branch's own loader is gone. A level with no landmark file (the greybox) has no tracker. The save uses the storage of the settings (`safeStorage()`).
- **The test hook (GDD Open Question 2).** `window.__atl.landmarks` is `landmarkTestHook(landmarkTracker, { dev })`, and `dev` is `import.meta.env.DEV || import.meta.env.MODE === "debug"` (#218 had `DEV` only; the merge keeps one hook with the debug mode added): the dev server (`npm run dev`, which the Playwright tests use) or a debug build (`vite build --mode debug`). A release build (`npm run build`) gets `null`, so a player has no way to set a spot; a URL flag does not turn the hook on. The hook marks a spot outside a simulation tick, so the game plays no chime for it. What #219 draws is at `window.__atl.landmarkFx` in every build, read only: the rings, the banner, the goal line, the chimes, and `ringCost()` (the draw calls of 1 frame with no ring and of the same frame with the rings, for P-1).
- **When a step runs** (`src/landmarks/play.js`, pure). The landmark step runs in `simulate()`, after the goals and the fact cards of the tick. The run timer starts on the first tick of a run, so the find checks start there, and they stop when the run ends (the overtime is part of the run). Photo mode, the full map and the settings menu do not call `simulate()`, so nothing changes while one of them is open; the banner time also stops. "Travel here" sets a flag, and the first tick after it is a travel step (`teleported`): the spot can become Found, and no challenge reads that tick.
- **A free run** (`?run=free`) finds spots and claims none: its observation is a travel step on every tick, which every challenge ignores. It shows no ring, and the HUD line reads "Start a timed run to claim it".
- **Gap goals.** `stepGoals` clears a gap goal by the same rule on the same tick as the claim. `withGapGoal()` adds the goal of a claim (`challenge.goal`) only when the goal list did not clear it; then the `gap` event is pushed once.
- **Medals.** `withClaimMedal()` gives the results the medal from `medalScore()` (banked score + the claim points of the run). The score and the score goal keep the banked score; the results object has `score`, `claimPoints` and `medalScore`. The results screen shows the medal only; the row of claimed spots and the cards are #220.
- **The banner waits for the fact pop-up** (GDD Edge Cases). `stepBanner` and `stepLandmarks` take a new option, `hold`: while the fact pop-up shows, no banner starts. A banner that was on show goes back to its full time, hides, and shows again for its whole time when the pop-up closes (a rest of 0.1 s would only flash). The spot state changes at once; only the banner waits. This is the one change to `src/sim/landmarks.js`.
- **The banner** (`src/ui/landmark-banner.js`, `#landmark-banner` in `shell.css`). Its own element, not the HUD notice line. Center, 30 vh from the top; the width of the fact pop-up, and never under 280 px. On a compact screen its top is `max(30vh, 206px)`: at 360 x 640, 30 vh is 192 px, 4 px into the minimap. The opacity and the slide come from the banner time of the module (a 0.3 s fade at each end, an 18 px slide from above), so they stop with the simulation. Reduced motion (`effects.reducedMotion`: the game setting, or `prefers-reduced-motion` when the setting is "auto") gives the fade with no slide. The Claimed fill is the brightest accent of the district at the skater (the accent of the comic effects), made lighter until the ink reads at 4.5:1; it is never the oxblood accent. The name, the `short` line and the points go in with `textContent`. No story card shows in play.
- **The banner and the other UI.** The banner hides while the fact pop-up shows, while the game is paused (photo mode, the full map, the settings menu: its time stops too) and under the results screen. Its `z-index` is 21: on a phone the SETTINGS, PHOTO and FULL SCREEN buttons (20) sit in its band, and at 20 or less they covered its text. The banner takes no pointer input, so the buttons still take a tap. The fact pop-up (15) has the same overlap with those buttons on a phone; that is not changed here.
- **The HUD goal line** (`#hud-goal`): "Claim it: " and the hint of the nearest Found spot (the distance to its zone center or its next checkpoint), with no range limit. A line in progress reads "Ring 2 of 3: 9 s left". No text of the line challenge has the word "bail". The line is 276 px wide at most (it wraps), so the HUD column ends left of the banner on a narrow desktop window (1024 x 550). On a phone in landscape the HUD column is full to the stick, so the line leaves the column: it sits low in the middle, over the FULL SCREEN button. `e2e/phone-layout.spec.js` has the line in its item list.
- **The rings** (`src/render/landmark-rings.js`, pure part in `landmark-rings-math.js`). 1 `InstancedMesh`, 1 shared `MeshBasicMaterial` (with `onBeforeCompile`), 1 atlas texture (384 x 64 px: band, dash, the numbers 1 to 3, the cone fade): 1 draw call for all rings, and the mesh hides when no spot is Found. The material is `forceSinglePass`: a transparent double-sided material draws twice without it. One instance has 2 band strips (the second for the double ring) and 1 billboard quad (the checkpoint number). The band lies 0.1 m over the ground, from 16 height samples around the ring; a sample off the level of the zone (a roof, the road under a bridge) takes its neighbors. `userData.overlay` keeps the mesh out of the AO and ink depth pass.
  - Shape, not color: gap = full circle, grind = dashed circle, line = a ring at each checkpoint with its number over it, combo = double ring. One color: `#ffd166` with an ink line on each side. No red, no stripes on the ground.
  - Toon: values 1 and 1 (flat, unlit). Pbr: 0.8; at night the core of the band goes to 1.6 on the high tier (the only tier with bloom), the rest stays at 0.8 (`ringEmissive()`, V-1).
  - Tiers: low = no pulse; phone = a 2% scale pulse each 3.2 s; high = a 3% pulse each 2.4 s and a 3 m fade cone (a second instanced mesh, 1 more draw call). Reduced motion: no pulse.
  - A claim: the ring turns all gold, grows 12% and fades in 0.5 s; with reduced motion it only fades, in 0.3 s. The claim burst, the petals, the rim and the icon pulse are #221.
- **The chimes** (`src/audio/chimes.js`, pure part in `chime-math.js`). Synthesized with Web Audio on the beat clock's context: no audio file, so no `provenance.json`. Found: E5 to A5, 0.38 s. Claimed: C5, E5, G5 and a band-passed noise roll (the wheels), 0.84 s. A chime starts on the next beat or half beat of the beat grid (at least 20 ms away, so under half a beat), or at once when the clock is off or before beat 0. The music gain goes to 0.5 of its value in 80 ms, holds, and returns in 300 ms. One chime plays at a time; Claimed goes before Found. The next chime starts only while the simulation runs.

### GDD points decided here

- **Ring width.** The GDD says 0.15 m. A band of 0.15 m at 12 m radius is under 2 px wide on its far side at 720p. The band is 0.15 m (plus the ink) within 33 m of the camera and grows with the distance past that (0.007 m per meter, 4 times at most).
- **A ring on a bridge.** The gap zone of the Ponce de Leon bridge (8 m) is wider than the deck. The ring keeps the deck height past the deck edges, so it reads as a hoop around the bridge; from above the parapets hide the part on the deck. The ring is not cut at the deck edge: 2 short arcs would not read as a full circle.
- **The banner over the skater.** At 30 vh a 2-line banner ends at about 43 vh on a 720p desktop, just over the skater's head. The GDD position stays.
- **The Claimed fill by the trail** is the trail accent `#c9962e`, an ochre near the landmark gold. The GDD says "No other gold fill shows on the screen": the Claimed banner is the only gold-like fill, and the ring of the spot fades when it shows.
- **"If the clock is off, play the chime at once."** A browser plays no sound before the first key or pointer press, and then the beat clock has no running context. In that case, and with `?mute=1`, the chime is dropped (it is counted in `landmarkFx.chimes`); it does not play late.
- **The first banner of a new save.** The spawn is 19.9 m from the Freedom Parkway spot (`find.r` 20), so a new save shows that Found banner on the first tick of the first run (GDD E-2).

### Evidence and limits (#219)

- Vitest, cloud container: `npm test` 1771 of 1773 pass; the 2 failures are the known 5 s timeouts in `facade-kit.test.js` and `geo-mesh.test.js`. New tests: `src/landmarks/play.test.js`, `src/landmarks/rides.test.js`, `src/render/landmark-rings-math.test.js` (V-1), `src/ui/landmark-banner.test.js`, `src/audio/chime-math.test.js`, and the `hold` tests in `src/sim/landmarks.test.js`.
- **All 13 challenges are ridden with the real controller in the pure simulation** (`src/landmarks/rides.test.js`, planner `e2e/landmark-rides.js`): each claims with no bail. The rides are scripts at full speed with exact timing, planned in a closed loop; they show that each position can be ridden, not that the tier is right for a person.
- Playwright, headless Chromium (SwiftShader), `e2e/landmarks.spec.js`: 19 of 19 pass (about 29 minutes). Pictures: `e2e/__screenshots__/landmarks-*.jpg`.
  - Toon and pbr, 1280 x 720, low tier: a ride from outside the zone finds the Freedom Parkway bridge (banner with the name and the `short` line, banner time 3.0 s, 180 ticks on the screen, new ticks in every frame of it), the HUD line and 1 ring show on the next frame, the hop claims it ("SPOT CLAIMED", +200, the gap goal marked once, the score with no claim points and the medal total with them), the ring turns gold and fades, and after a reload the spot is Claimed with no banner and no ring. No card fact and no "bail" on the screen.
  - Toon and pbr, in the browser with the real controller: the Ralph McGill curb grind (15 m), the Telephone Factory line (3 rings, "Ring 2 of 3: 14 s left"), and the skatepark combo (2740 points). Each ride ends within 2 cm of the pure simulation.
  - Toon and pbr: a ring of each type from a fixed camera; the ring pixels (the difference of 1 frame drawn with and with no ring) have no red pixel and are 30% gold or more.
  - Phone tier, 390 x 844 and 360 x 640, toon and pbr lite: the Found and Claimed banners are 280 px wide or more, on the screen, and clear of the HUD, the minimap and the touch controls. P-1: 5 Found spots (7 rings) add 1 draw call; 0 Found spots add 0.
  - 360 x 640 and 1024 x 550: a find and a fact card in the same step; the banner waits and shows when the pop-up closes.
  - E-7: with photo mode open and the skater in a zone, no state changes, no banner, no ring, no chime; the same for the full map and the settings menu. E-3: a travel step in the air into the gap zone gives Found and no claim.
  - R-1: `prefers-reduced-motion` and the game setting each give a banner that fades and never moves, a pulse of 1, and a claimed ring that only fades; with motion the banner slides and the phone ring pulses.
  - Chimes, with sound on: both start on the half-beat grid (0.08 s and 0.29 s after the event in one run; a beat is 0.6 s), and the Claimed chime ducked the track.
  - A free run finds, shows "Start a timed run to claim it" and no ring, and claims nothing.
- High tier, pbr, night (`?time=23`), 1 manual run (`landmarks-high-pbr-night-*.jpg`): the rings draw with the core at 1.6 and the cone; rings and cones add 2 draw calls; no console error. The high tier is not in the spec (about 2 ticks per second on the software GPU).
- Release build (`npm run build`, `vite preview`): `window.__atl.landmarks` is `null`, also with `?debug=1&dev=1`; the banner, the goal line and the ring run, and the save is written.
- `npm run perf:check`: budget PASS, no cap changed. Phone tier: 95 draw calls (toon) and 111 (pbr lite), caps 185 and 125; pbr lite is 1.17 times toon (cap 1.3). The ride of the check starts at the spawn, so its count has the ring of the Freedom Parkway spot. The low/pbr and the 2 high tier rides stopped at the 240 s wall limit, and the load average was over the CPU count in 1 run.
- The last change (the goal line on a phone in landscape, CSS only) came after the 19 of 19 run; `phone-layout` ran after it.
- Other specs on this branch: `fact-cards`, `goals` and `phone-layout` have 4 failures that fail the same way on `epic/city-look` (1034dfc) in this container: `fact-cards.spec.js:91` (the pop-up is gone after the test's waits), the 2 phone tests of `goals.spec.js:179` (30 s timeout), and `phone-layout` landscape ("balance x stick"). The full e2e suite did not run.
- Not verified: no person played a challenge, heard a chime, or read a banner on a phone. No real GPU and no real phone (P-2 is open). The chimes were not heard: the test reads the scheduled times. The night bloom of the core was seen in 1 software-rendered picture only. The ring in the pbr look by day was not measured against the bloom threshold in the frame; the value is the material value (0.8). Real skaters did not review the challenges.
- **After the merge of #218.** One tracker (the `loadLandmarks()` data loader of #218) and one test hook, with the debug build mode. `e2e/landmark-map.spec.js` (#218) set the states through the hook and assumed the game did not step the tracker; now the spawn finds the Freedom Parkway spot on the first tick, so its `ready()` moves the skater to [150, 600] (no find zone near) and resets every spot first. Its 11 tests pass on the merged branch, and `e2e/landmarks.spec.js` 19 of 19.

## 2026-11-13: Fast travel in the City pitch demo (#271), PROPOSED, not decided

- **Status: PROPOSED, not decided.** The repository owner decides. This entry is a draft. Replace it with the decision.
- Proposal: `docs/proposals/271-fast-travel.md`. Options: A keep as is (off in the demo build), B found and claimed spots only, C Tour mode only (#260), D any point in all modes.
- Recommendation in the proposal: B.
- No default changed. `?travel=found` (opt-in) tries option B. No parameter still means "any" in the dev server and "off" in a production build (2026-11-04).

## 2026-11-13: HUD text: a short combo line, a "+N" that fades, a ring line restart message (#269)

Context: the design audit of 2026-11-13 (findings C7 and E2) found 3 HUD text problems in Autopilot runs. The combo line grew with no limit (about 90 characters at 8 links). The "+N" of a bank stayed until the next combo. A return to ring 1 set the line timer back to its full time with no message.

Decision:
- `comboLine()` in `src/sim/skate/combo.js` builds the combo line. It is pure. A long combo shows "… " and its last links, then the link count in brackets, for example "… Rail Grind + Hop! + Rail Grind + Hop! (8)". Desktop shows 4 links and 48 characters at most; a compact screen (`isCompact()`, as on a phone) shows 3 links and 30 characters at most (`COMBO_LINE`). The line drops older links until it fits, and always keeps the last link. `comboString()` stays for the full list.
- The "+N" shows for 2.5 s after the bank, fades in 0.4 s, then goes (`bankedLine()` in `src/ui/hud.js`, the opacity transition in `src/shell.css`). With reduced motion there is no transition.
- The landmark module marks a line attempt `restarted` when the skater rides into ring 1 after ring 2, or after 1 s or more outside ring 1 (`lineRestartAfter`). A stay in ring 1 is no restart. The HUD goal line then reads "Ring line restarted" on its own line above "Ring 2 of 3: 14 s left", for 2 s of the attempt (`lineRestartShow`), or until ring 2. The rules of the claim do not change.

Verification:
- Vitest: `comboLine` (8 links, repeated names, phone, long names, 1 to 40 links), `bankedLine`, the restart rule in `src/sim/landmarks.test.js`, and the goal line text in `src/landmarks/play.test.js`.
- Playwright, headless Chromium: `e2e/hud-text.spec.js` with screenshots `e2e/__screenshots__/hud-text-*.png`: a long combo on desktop (1280 x 720) and phone landscape (844 x 390), the "+N" that shows, fades and goes, and a real-controller ride (planned by `rideLineRestart()` in `e2e/landmark-rides.js`) that rides back into ring 1 of the Telephone Factory line.
- Results in the cloud container: `npm test` 1809 of 1811 pass (the 2 failures are the known 5 s timeouts in `facade-kit.test.js` and `geo-mesh.test.js`; they pass with a 60 s timeout). `npm run build` passes. Playwright: `hud-text`, `combo` and `landmarks` pass (27 tests); `phone-layout` landscape "balance x stick" fails, and it fails the same way on `epic/city-look` in this container.
- Not verified: no person read the new text on a real phone. The restart message was seen in the default look only.

## 2026-11-13: The round goals and their progress on the HUD (#268)

The 2026-11-13 design audit (finding A2) found that a player sees the round goals only on the "Time!" screen. The HUD now shows them during play.

- The HUD shows one chip per goal type: Score, Combo, Cards and Gaps. Each chip shows the progress, for example "Score 2,340/6,000". The named gaps share one chip ("Gaps 1/2"), so the list stays short. The results screen still lists each gap by name.
- On the phone tier the numbers are short: "Score 2.3K/6K".
- A met goal gets a check mark and a green color on its chip, so the cue does not need color vision. A line "✓ Goal met: <goal label>" shows for 2.6 s at the bottom middle, at the moment the goal is met. Two goals met at the same time show one after the other. The line has `role="status"`.
- The status of each goal comes from `computeResults`, the same function as the results screen, so the HUD and the results always agree. The pure helper is `src/ui/goal-progress.js` (Vitest). The DOM part is `src/ui/hud-goals.js`, so the change to `src/ui/hud.js` is a few lines.
- Place: on a desktop the chips are in the score line, after the timer. On a phone the HUD column must keep its height: in portrait it must end above the fact pop-up and the landmark banner (206 px), and in landscape above the stick. So in portrait the chips sit in a band just above the touch controls, and the confirmation sits over them. In landscape the chips stand in a column at the left of the minimap. The fact pop-up and the landmark banner in landscape now keep 262 px on each side (was 232 px), so they stay clear of that column.
- The landmark goal line ("Claim it: ...", #219) is a different element and does not change.
- Combo and score count when a combo banks, because the goals count the banked score (src/sim/skate/goals.js). The chip does not show an open combo as progress.

## 2026-11-13: No find is lost, and a large spot is found near its icon (#270)

The 2026-11-13 design audit (finding B6, Autopilot run `20261113-094125`) found 2 problems with the find banners.

**Banners merge, and no banner drops.** Before, at most 2 Found banners could wait, and the module dropped a third (`foundQueueMax`). A player could find a spot and never see its banner. Now, when a third Found banner comes, the waiting Found banners past the first merge into one banner. Its title is "N SPOTS FOUND" and its text lists the spot names. A later find joins the merged banner. A Claimed banner never merges, and it still goes before the Found banners. When a spot in a merged banner is claimed, its name leaves the merged banner; with one name left, the banner is a normal Found banner again. The cap stays at 2, so the banner times (F-7) do not change. The chimes keep their cap of 2 waiting Found chimes: a merged banner has no chime of its own. The test hook reports `merged` (the count of banners that merged into another) in place of `dropped`.

**A large spot is found near its icon.** Before, a `find.edge` spot was found within `find.edge` m of its whole footprint. Freedom Park has a footprint that is about 1.3 km long, and the audit run found it about 300 m from its map icon, near the spawn. The banner named a place the player could not see. New rule:

- A `find.edge` spot can have `find.reach` (20 to 60 m). Then the find zone is the old zone cut to `find.reach` m of the icon (`at`).
- A large spot needs `find.reach`. A spot is large when its `find.edge` zone reaches more than 150 m from its icon (the farthest footprint corner plus `find.edge`). The validator (`src/landmarks/validate.js`) fails the file otherwise.
- A trail, path, or sidewalk must come into the cut zone, so a player can reach it.

The 2 parks of the Beltline Eastside file are large: Freedom Park (1339 m) and Historic Fourth Ward Park (350 m). Both now have `find.reach: 40`. The Freedom Park icon is on the Stone Mountain Trail. The buildings stay as they were (the largest, Studioplex, reaches 124 m, and a building is easy to see).

We chose the icon over a list of entrances because the icon is what the map shows, and the data has no entrance points yet. A later file can add an entrance as a second point if a park needs one.

This changes 2 rules of `design/gdd/landmark-discovery.md`. That GDD is on `main` and not on `epic/city-look`. When the branches meet, update these GDD lines:

- The find formula ("Buildings and parks: the skater is Found when the distance to the footprint outline is `d_edge` or less"): add the `find.reach` cut for a large spot.
- The banner rules ("A Found banner that does not fit is dropped") and acceptance criterion F-7 ("a third Found has no banner"): a third Found banner merges into the last one that waits.

## 2026-11-11: Camera effects as a pure module on top of the follow camera (#253)

The follow camera gets short effects for the big moments of a run, as RenderATL Rush has (`src/fx/cameraEvents.js` there): a speed FOV, a landing dip, a shake on a hard landing or a fall, a grind lean, a zoom punch and a flash on a gap or a big bank. The pure module `src/sim/camera-fx.js` reads the skater and the sim events and gives offsets. `src/render/follow-camera.js` applies them after the wall clip.

- The offsets are 0 at a standstill and under 1.5 m/s, so the base FOV from `fovFor` (#73) stays exact for the tests and the phone layout.
- The shake is a sum of sines, not `Math.random`, so a replay gives the same frames. While the wall clip holds the camera in front of a wall, the dip and the shake stop, because they move the camera off the clip ray. A photo uses the base FOV.
- The flash is a DOM layer, not a post pass, so it works on every quality tier and never goes into a photo mode save.
- `prefers-reduced-motion: reduce` or `?camfx=0` keeps only the speed FOV, at half size. The game has no settings toggle for it yet.

## 2026-11-14: Far tree impostors from the prop draw distance to 450 m (#281)

The props hide past `PROP_DRAW_DISTANCE` (200 m), so the city edge had no trees from a height. A far layer in `src/render/tree-impostors.js` now shows each tree past that distance as a camera-facing card: one `InstancedMesh`, one draw call, 2 triangles for each tree.

- The art is one atlas, `assets/trees/impostors.png`, with a cell for `tree_round` (the oak) and a cell for `tree_tall` (the pine). `scripts/bake-tree-impostors.mjs` renders our own procedural trees with Three.js; no generative model draws it (see `provenance.json`). The texture holds the toon shade, a bark mask, and the coverage, not a color. Each card gets the leaf and the bark colors of its LOD1 tree, so the cards follow `?season=`. The pine has its own cell; every other species uses the round cell.
- A card fades in with a screen-door dither from 180 m to 200 m, while the LOD1 tree still shows, so the cards are full when the LOD1 tree hides. A card fades out from 390 m to 450 m, so the tree line has no hard edge. The CPU picks the trees in the ring again when the camera moves 10 m.
- The cards stay out of the GTAO normal pass, so the layer is 1 draw call on each tier. The AO and the ink are faint at that distance.
- The layer ends at the far plane of the tier: 450 m on high, 320 m on phone. On phone the fog is full at 320 m, so there is no fade-out band (the dither showed as grain in the fog). The iso map bake does not show the layer. `?farTrees=0` turns it off.
- The low tier has no layer. `scripts/prop-perf.mjs` on low (SwiftShader, `reports/prop-perf/281-far-trees-low.json`) gave +1 draw call and a median FPS drop of 0.7 to 1.1 from about 7 FPS (about 10%), and the cards there are in thick fog. `?farTrees=1` turns the layer on there for a test.
- The high tier FPS check needs a real GPU (`--gpu`). SwiftShader draws about 1 frame in 4 s on high, so the cloud session could only check the draw calls there (+1 on each camera).

## 2026-11-14: Timed dither fade at the LOD switch of props and cars (#279)

A prop or a car that changes its LOD (60 m and 70 m) or that hides or shows at the draw distance (200 m and 240 m) does not pop. For 0.3 s (`LOD_FADE_SECONDS`) the old shape and the new shape both draw, with complementary 4x4 screen-door dither. The fade starts when the instance crosses the switch distance. It does not use a distance band, so only the few instances that crossed in the last 0.3 s draw twice (the memoryfloater LOD study: a band fade drew about 60 trees twice, a timed fade 0 to 2).

- The fade state is the pure module `src/render/lod-fade.js` (Vitest). `src/render/lod-dither.js` keeps one dither value per instance in a float texture and patches the color material and the shadow depth material. A depth material that is set later (the leaf cut of the pbr trees) also gets the dither, so a shadow does not pop.
- Each batch keeps spare instances for the fade copies (at most 256). With no free copy, the switch is hard. The draw calls stay the same (1 for the props, 1 for the cars).
- A hide keeps the old shape and fades it out. A show fades in. Both need no copy.
- No fade on the first frame of a level, and no fade when the camera moves more than 20 m in one update (a teleport or a fast travel).
- `propLodFor` and the switch distances do not change. `?lodfade=0` turns the fade off for an A/B test.
- The GTAO normal pass of the high tier does not use the dither. For 0.3 s the AO and the ink outline can see both shapes. This is small, and we accept it.

## 2026-11-14: LOD1 skater model for far NPC skaters, with vertex colors (#280)

A far NPC skater (25 m or more from the camera) uses a LOD1 model of about 3,000 triangles in place of the full model (17,896 triangles for Nia, 17,006 for Marcus). `scripts/skater-lod.mjs` makes `assets/skaters/<name>/skater-lod1.glb` with meshoptimizer 1.3.0 (`simplifyWithAttributes`) and gltf-transform 4.5.1.

- Vertex colors, not the texture. The Tripo UV map has many small islands. When the simplifier keeps the UV seams, it stops at about 7,100 triangles. When it collapses the seams, the texture smears into patches. Thus the script bakes the base color into `COLOR_0` (the mean of 9 x 9 texels), removes the UVs, welds the vertices at one position, and then simplifies. Result: 2,997 and 3,000 triangles, about 1,500 vertices, 60 KB. All the welded vertices had the same skin.
- Same skeleton, same clips. The simplifier only removes vertices, so each LOD1 vertex keeps its skin weights. The LOD1 GLB has the 65 `mixamorig:` joints in the order of `skater.glb`, and it has no clips and no textures. `cloneSkaterModel(..., { lod1: true })` binds the LOD1 mesh to the skeleton of the NPC clone, so one mixer moves both meshes. The ink hull of LOD1 comes from the LOD1 mesh (`toonSkater()`). The outfit hue shift now runs after `color_fragment`, so it also changes the vertex colors.
- The LOD choice is pure: `pickLods()` in `src/render/npc-skaters-view.js`. It has a 2 m hysteresis and a cap (`full`) on the NPCs that use the full model. The player skater always uses the full model.
- Evidence: `e2e/skater-lod.spec.js` plays all 24 clips at 5 times. Each skinned LOD1 vertex stays within 0.09 mm of its LOD0 copy. The screenshots are `e2e/__screenshots__/skater-lod-<name>-<pose>.png`.
- Perf (`scripts/npc-perf.mjs`, SwiftShader, the "line" camera along the NPC skaters, median of 3 runs on the phone tier and 2 on the high tier (the mean of the two middle values); reports in `reports/npc-perf/280-*.json`):

  | Case | NPCs drawn | On LOD1 | NPC skinned vertices | Triangles | Median FPS |
  |---|---|---|---|---|---|
  | phone, `main` (max 2, 45 m) | 2 | 0 | about 82 K | 217,236 | 6.7 |
  | phone, full model only, max 5 to 300 m | 5 | 0 | 204,296 | 326,037 | 6.0 |
  | phone, LOD1, max 5 to 300 m | 5 | 3.9 | 56,106 | 207,899 | 7.5 |
  | phone, new values (max 5, 90 m, full 2) | 2 | 0.9 | 47,110 | 191,854 | 7.5 |
  | high 640x360, `main` (max 5, 90 m) | 3 | 0 | about 222 K | 969,912 | 0.70 |
  | high 640x360, full model only, 150 m | 4 | 0 | 288,832 | 1,071,939 | 0.85 |
  | high 640x360, new values (150 m, full 3) | 4 | 3 | 83,004 | 814,476 | 0.75 |

- New `NPC_DRAW`: the low and phone tiers draw 5 NPC skaters (was 2) within 90 m (was 45 m), at most 2 on the full model. The high tier draws them within 150 m (was 90 m), at most 3 on the full model. Each value keeps the FPS of `main` or better and has fewer triangles. The BeltLine has 5 NPC skaters, so `max` stays at 5; more NPC skaters need new specs in `src/sim/npc/skaters.js` (not in this change).
- Limits: the high tier runs at about 1 FPS on SwiftShader, so its FPS figures are noise; its triangles and skinned vertices are exact. Measure the high tier on a real GPU (`--gpu` is not in `npc-perf.mjs` yet). The LOD1 model has no face detail and no texture detail; at 25 m the skater is about 50 px tall.

## 2026-11-14: Procedural animation layers on every skater clip (#291)

A review found the dances stiff: the hips did not bob on the beat, the head and the arms stopped dead with the body, and the upper body did not twist against the hips. We add three procedural layers after the mixer update. The clip files do not change.

- Pure part: `src/render/anim-fx.js` (the damped spring, the beat phase, the hip drop, and one frame of the layers). It has no Three.js and no `Math.random`. Tests: `src/render/anim-fx.test.js`.
- Bone part: `src/render/anim-fx-rig.js` finds the Mixamo bones and adds the layers as rotations in the armature frame. Thus the bone roll of a model does not change the result. Before the next mixer update, `restore()` puts the clip values back, so a bone with no clip track does not collect the layers.
- Beat bounce: a hip drop of 3 cm on each game beat (`BEAT.bpm`), in the dances and the ride clips (coast, carves, backward ride, push). The drop is a smooth pulse, (0.5 + 0.5 cos 2πp)², so there is no jump at the beat. It fades in and out over 0.2 s when the clip changes.
- Follow-through: a damped spring (3.2 Hz, damping ratio 0.55) on the neck, the head, the upper arms, and the forearms. The input is the chest turn rate of the clip plus the body yaw rate (the steer, the dance spin, and the facing turn). The target is the opposite turn over 0.09 s. The lag is capped at 0.3 rad on each axis and on the vector length. A 1 rad step settles to 2 % in less than 0.6 s, with an overshoot of less than 25 %.
- Upper-body twist: 0.16 rad for each rad/s of yaw rate, capped at 0.3 rad, on a 2.2 Hz spring. The hips turn 35 % of the twist the other way, and the three spine bones turn the rest, so the chest turns by the full twist.
- A chest or body turn of more than 0.5 rad in one frame is a break in the pose (a loop seam, a spin dance that stops), not a turn, so it gives no lag. An NPC that comes back into view starts its layers from rest.
- `?animfx=0` turns the layers off (for an A/B test). `prefers-reduced-motion` scales them to 40 %. The NPC skaters get the same layers, because they use the same skater view (`createSkaterView`). An NPC that does not draw does not sync, so it costs nothing.
- Evidence: `scripts/anim-fx-sheet.mjs` renders `anim-fx.html` (a dev page, not in the build). The contact sheets `reports/anim-fx/contact-nia.png` and `contact-marcus.png` show Bankhead Bounce, Toe Spin, and Swag Surf with and without the layers at beats 2, 2.25, 2.5, and 2.75. `contact-nia-carve.png` shows the carves. `reports/anim-fx/probe.json` gives the measured hip drop (3 cm on the beat, 0 at the half beat), the head lag (to 17° in Swag Surf), and the chest twist (11° in a 1.2 rad/s carve).
- Perf: `scripts/anim-fx-perf.mjs` times `view.sync()` for 6 skater views (the player and the 5 NPC skaters of the phone tier) with and without the layers, with the CDP CPU throttle at 4x. At 4x, the layers add 0.104 ms to the frame (0.192 ms without them, 0.296 ms with them). At 6x, they add 0.166 ms (0.282 ms to 0.448 ms). The budget is 0.3 ms. The layers add no draw call and no vertex. Reports: `reports/anim-fx/perf-throttle4.json` and `perf-throttle6.json`.
- Browser check: the e2e specs `skater-anim`, `skater-face`, `npc-skaters`, and `phone-tier` pass with the layers on (14 tests). The T-pose gate and the frozen-face test still pass.

## 2026-11-15: A wider base stance, and a knee pole angle for each rig (#290)

The base stance in `ride()` and `glide()` (`scripts/blender/nia_clips.py`) puts the skates 0.33 m apart (`STANCE_X`), not 0.18 m, and the hips are 0.03 m lower (`RIDE_Z = -0.14`). All clips of Nia and Marcus were keyed again.

- The cause of the pinched knees was also in the leg IK. The pole angle was 0 for all rigs. On Nia that turned the knees in, and on Marcus it turned them out, because each Tripo rig has its own bone roll. `calibrate_pole()` now finds the angle for each rig, so the knee is in the plane through the hip, the ankle, and the pole target. A new pose key `knees` moves the pole targets out; the ride stance and the ATL Ryde use 0.10 m, so the knees point over the toes.
- Result (`scripts/blender/clip_metrics.py`): in the ride clips and the 8 dances, the smallest gap between the knee meshes is now 6.6 cm or more for Nia (was 0.1 cm in The Prep) and 9.7 cm or more for Marcus. The lowest skate point is the same as before in each ground clip, so the IK still holds the wheels on the ground. The before and after sheets and the tables are in `docs/characters/reviews/290-stance/`.
- The source `.blend` files are not in git. `scripts/blender/skater_reclip.py` keys the clips on the shipped `skater.glb`, and `scripts/skater-clips-splice.mjs` copies only the clips into `skater.glb` and `skater-1024.glb`. The meshes, the textures, and the skin do not change, and the phone variant does not need a new resize. A run with the old script gave the shipped clips within 0.0006, so the import does not change the clips.
- The grinds, the airs, the manual, and the bail also get the calibrated knee angle, but their poses do not use `ride()` feet. `grind_unity` crosses the legs on purpose.

## 2026-11-15: Five dances rekeyed with clear poses; the dances stay 2 beats (#292)

`scripts/blender/nia_clips.py` keys the Bankhead Bounce, The Prep, Crisscross, Toe Spin, and Sit Spin again, for Nia and Marcus. Swag Surf was the model: a large, clear pose on each beat, plus an anticipation key before the beat and a follow-through key after it.

- Bankhead Bounce: an X of the forearms on beat 1 and a "goalpost" on beat 2, a 24 degree shrug on each "&", and a weight shift. The Prep: the left toe stop touches behind the right heel, then a clap at the chest. Crisscross: the left skate crosses in front on beat 1, the right skate on beat 2, and the skates open wide between the beats.
- The spins: the renderer turns the body at a constant rate over 1 beat. The clips add a wind-up at f0, a tight pose in the middle of the turn, and an open finish at f24.
- Beats: the groove dances stay at 2 beats and the spins at 1 beat. Each dance now changes pose on each beat, so 4 beats do not read better. Thus `STYLE.moves[].beats`, the combo points per second, and the 2026-11 balance values do not change.
- Evidence: `docs/characters/reviews/292-dances/` (before and after sheets, a pixel-change table, and in-game videos of Nia).
- The keys are greybox quality. Real skaters and dancers review them before release.

## 2026-11-15: Meshy text-to-motion for the dances: keep the hand keys, wait for #116 (#293)

We tested Meshy text-to-motion (mode `prime`, 10 credits for each clip, 20 credits in total) for the Bankhead Bounce and The Prep. The prompts came from `docs/characters/atl-dance-references.md`. `scripts/blender/meshy_retarget.py` retargeted each motion to the Mixamo rig of Nia and Marcus. The evidence is in `docs/characters/reviews/293-meshy-dances/`.

- Decision: **keep the hand keys** (after #292) for the 8 dances. **Do not use Meshy** for the Atlanta dances now. **Wait for the motion capture with real dancers (#116)** for the final dances.
- Reason: Meshy did not make the moves. The Bankhead Bounce clip is a static "fists up" pose: the arms move 3 degrees or less (the hand keys move them 84 to 126 degrees), and there is no shoulder bounce and no cross of the forearms. The Prep clip is a forward walk: the right foot crosses in front (the source says the left foot crosses behind), and the hands meet at the waist, not in a clap at the chest. Possible causes (not verified): the model does not know these regional dances, and a 400-character prompt cannot describe them in enough detail.
- Meshy gives a more natural weight shift than the hand keys. But it stands upright, with no skate crouch.
- Keep the pipeline: the retarget from SMPL-H, the loop cut, the retime to 2 clip beats, and the leg IK work (the lowest skate point is -0.2 cm to 0 cm on all 4 clips). It can retarget a motion-capture clip from #116 if that clip uses an SMPL or SMPL-H skeleton.
- The Meshy clips are in `assets/dances/meshy-293/`, with a `provenance.json` for each dance. The game does not load them. `dance-compare.html` is a dev page and is not in the build.
- A second round of prompts (shorter moves, for example only the forearm cross, then a layer) can give a better result. It needs a new credit approval.
- Round 2 (the same day, 41 more credits, 61 in total): prompts that tell body actions (no dance name, no BPM) gave much more motion. The Bankhead forearms cross and open (93 degrees), the Prep has a real clap, and the Nae Nae (no hand-keyed clip yet) reads well. Snap Lean stayed static, Walk It Out turned a full circle, and no clip did the foot work of the Prep. The Meshy animation library (33 dances) gives smooth, generic dances; 6 were retargeted to Nia. Details and sheets: `docs/characters/reviews/293-meshy-dances/README.md`, section "Round 2".
- The decision does not change for the shipped dances: keep the hand keys, and wait for #116. Two uses of Meshy are worth a follow-up issue: (1) the swift Nae Nae and the round 2 Bankhead arms as a start point for a hand-key pass or an upper-body layer, and (2) library dances for NPC skaters and crowds, after a license check. A Meshy clip also needs a skate crouch, because Meshy stands upright.

## 2026-11-20: epic/city-look merges into main (#257)

`epic/city-look` (475 commits) merges into `main` (14 commits after the merge base 8d746f6f). Production deploys from `main`, so the city look, the landmark discovery, the H4W skatepark, pbr lite, and the BeltLine Eastside default level (`DEFAULT_LEVEL = "beltline-eastside"`) go to production with this merge. Both sides stay. The conflicts and their resolution:

- Camera (#105 on the epic, #253 on main): both effect sets stay. The #105 feel module (`src/render/effects/feel.js`) keeps the speed FOV, the bonk shake, and the screenshot hooks. The #253 module (`src/sim/camera-fx.js`) keeps the landing dip, the landing and fall shake, the grind lean, the zoom punch, and the flash. The follow camera calls #253 with `speedFov: 0`, so the speed FOV does not add twice. `follow.fx.fov` is now the zoom punch only.
- Prop LOD fade (#279 on main, the GLB tree crossfade on the epic): both stay in `createPropBatch`. The tree kinds with a crossfade band keep two instances each. Every other prop gets the timed dither fade. The main option `fade: true|false` of the prop batch is now `lodFade`, because the epic option `fade` is the band object. The cars keep the timed fade, and a car in GLB range fades its kit shape out.
- Far trees (#281 on main) and the epic PBR tree impostors used the same file name, `src/render/tree-impostors.js`. The epic file keeps the name. The main far-tree layer moves to `src/render/far-trees.js` (`createTreeImpostors` is now `createFarTrees`). `assets/trees/provenance.json` holds the epic tree GLBs and a `far_tree_impostors` key for `impostors.png`; `scripts/bake-tree-impostors.mjs` writes only that key.
- Skater assets: the epic bodies win (the v2 PBR bodies, the navy joggers #203, the v3 stride clips, the Marcus move set). The main clip work of #290 (wider stance) and #292 (five dances rekeyed) was keyed on the old bodies, and it is not in the merged GLBs. The merged `scripts/blender/nia_clips.py` has the #290 and #292 script changes, but the v3 clips come from `skater_anim_v3.py`. Redo #290 and #292 on the v3 bodies in a new issue.
- LOD1 skaters (#280): `skater-lod1.glb` is made again from the epic bodies. `scripts/skater-lod.mjs` now bakes the base color of each primitive (one for each material, #167) into vertex colors and joins the primitives before the weld. The epic keeps the NPC skaters off by default (`?skaters=1`), so the LOD1 model shows only with that parameter.
- Procedural animation layers (#291 on main) and the epic foot IK and carve lean: both stay in `skater-view.js`. The layers apply after the mixer, and the foot IK applies after the layers. Each frame undoes them in the reverse order: the foot IK first, then the layers. The other order wrote the layer twist back each frame, and the hips turned without a stop in a turn (e2e/skater-moves.spec.js found it: 180 degrees off the travel direction). `e2e/skater-blend.spec.js` loads the lab with `?animfx=0`, because it measures the blend, lean, and IK layers only; `e2e/anim-fx.spec.js` tests the layers.
- The camera debug getter `__atl.cameraFx` adds `speedFov` (the #105 boost). `?camfx=0` now also turns the #105 speed FOV off, so the #253 rule "camfx=0 keeps at most a smaller speed FOV" stays true.
- Ink hulls and LOD1: the epic merges the skinned parts of a skater into one hull. The LOD1 mesh stays out of that hull and out of the merged shadow caster, and it keeps its own hull, so the LOD switch hides the correct hull.
- Five e2e tests failed on the epic tip before the merge too (hud-goals desktop, minimap desktop, and pbr-materials on 3 tiers). The specs change: the minimap allows 0 or 1 found spot at the spawn (the spawn is in a find zone), the HUD spec shows the banner by hand (the banner waits while the first fact pop-up shows), and the pbr audit allows the landmark rings (a shader ground decal) and the #281 far-tree `ShaderMaterial`. Open question: the far trees use the toon ramp of the props in the pbr look too.
- NPC skaters: the LOD levels take all the skinned meshes of a multi-primitive body. The view keeps the epic view cull and the `look` option.
- **Perf cap: high/pbr triangles 1,200,000 → 1,300,000 (owner decision).** `npm run perf:check` on the merge failed on this cap only. A rerun (`--tiers high --looks pbr --repeat 2 --max-wall 900`) counted 1,274,608 and 1,272,708 triangles on the merge, and 1,271,510 and 1,273,305 on the `epic/city-look` tip (60647caa). The merge adds no triangles; the epic tip was already over the cap. Load average in the runs: 9.9 to 23.2 on 14 CPUs. The new cap is about 2% over the measured count.
- **perf:check wall limit 240 s → 900 s (owner decision).** With `--max-wall 240`, the high/pbr ride stopped early on this machine (about 1.5 s for each frame on SwiftShader), so the script read the triangles at another place on the trail: 1,396,024 and 1,415,991, against 1.27 M for a full ride. `npm run perf:check` now sets `--max-wall 900`. No CI workflow runs perf.

## 2026-11-20: Game UI tools spike and logo options (#299, #300)

Full note: `docs/research/2026-11-20-game-ui-tools.md`.

- Tested at these commits (7 days old or older): `gongnyang/awesome-ai-motion` `1e3c249`, `op7418/logo-generator-skill` `bf4e9ac`, `majidmanzarpour/threejs-game-skills` `8286774`, `gamedev-skills/awesome-gamedev-agent-skills` `c6ca6c4`. The full SHAs are in the note.
- Keep as references: the motion skill (timings from its cards and recipes), `threejs-game-ui-designer` with `references/ui-patterns.md`, and `game-ui-ux` (checklist). Use the logo generator's design rules only: it makes abstract marks, not wordmarks.
- Skip: the threejs-game-skills scaffold (TypeScript; our code is plain JavaScript), its director and its 3 generator skills, and the paid HiAPI and Scenario tools (no keys).
- The skills are not in `.claude/skills/` yet. A committed skill loads into every cloud session, so the owner decides. The note gives the install commands. Decision: deferred (see 2026-11-21, "The UI skills stay out").
- Title screen and in-game text graphics: build them in code (DOM and CSS). Mock: `prototypes/title-screen-mock/`.
- Logo: 3 options in `assets/brand/logo-options/`, made from OFL font outlines and code shapes, no generative model.

## 2026-11-21: The logo is option B, "Trail Speed" (#300)

The owner chose option B on 2026-11-21 (PR #306). Reasons: it is the only option where both words read at 32 px, and its one-line shape fits a title bar and a HUD corner.

- Files: `assets/brand/logo/skate-atl-logo.svg` (master), `skate-atl-logo-1024.png` (1024 x 299, transparent), `skate-atl-logo-32.png` (110 x 32 check). Script: `scripts/brand/logo-final.mjs`.
- The final file crops the view box to the ink with a 3 % margin. The option B file cut about 19 units (2 %) off the right end of the swoosh (its view box was too narrow); the final file has the full art.
- Font: Anton (SIL OFL 1.1), as outlines. Colors: cream `#fff6e8`, peach `#f6905a`, gold `#ffc533`, teal `#17a398`, ink `#1b1f3b`.
- Key art: `assets/brand/key-art/skate-atl-key-art-1920x1080.png`. It is a capture of the real game renderer (pbr look, quality high, 9:30 on 21 June, clear): Nia mid-push on the Eastside Trail, with people on the trail under the bridge. A soft navy grade and the logo (34 % of the width, top left) are on top. No paintover, no image model. The raw frame is next to it, for later title and store images.
- Method (`scripts/brand/key-art.mjs`, shots in `scripts/brand/key-art-shots.json`): load the level, hold the push key for 12 frames, open the settings menu to stop the simulation (the frame still draws; the menu DOM is hidden), then place the camera from the skater's real position and heading with `__atl.setFixedCamera`. Heading is `(cos yaw, -sin yaw)`. On SwiftShader the level load takes about 17 minutes and each 1920 x 1080 view about 5 more.
- We chose a game capture over a generated image: it shows the game as it is, it costs 0 credits, and the same script can make it again after the look changes.

## 2026-11-21 — Teach the moves in the world (#76)

Branch `feat/76-teach-moves` from `epic/city-look`. A new player gets no guide, so the game teaches the moves in the first 30 seconds.

Design:

- One prompt at a time, at the bottom middle of the screen: push, steer, jump, dance, grind, then one combo tip ("Chain 3 moves for a combo"). The tip goes after a 3-link combo or after 12 s. It supports the concept hypothesis (a new player chains a 3-move combo within 3 minutes).
- Dance comes before grind. The issue lists grind before dance, but the grind needs a ride to a feature and a player can fail it many times. Push, steer, jump and dance work on the spawn trail, so 4 of 5 moves show in about 10 s.
- A step is done when the player does the move: push held 0.6 s while rolling; steer held 0.5 s at 1 m/s or more; a jump (also a jump off a rail); the start of a dance; a grind snap. A move done before its turn counts, so its prompt does not show. After each move a check mark and "Good" show for 700 ms.
- The icon follows `input.source`: key caps from the live bindings (a rebind changes the prompt), gamepad buttons by the standard mapping (X push, A jump, Y and B dance, RT grind, left stick), and touch (the stick, and the JUMP, GROOVE, SPIN, GRIND buttons). Each input type has its own icon shape, so the type does not need color. Before the first input, a touch screen shows touch and a connected gamepad shows the gamepad. On touch, the button of the step glows.
- The grind step shows a pin over a real feature: on BeltLine Eastside, the end rail and the line ledge of the Historic Fourth Ward skatepark, 58 to 67 m west of the spawn (`TEACH_SPOTS`); the pin shows the nearer one. Other levels use the nearest rail or ledge. Off the screen, the pin sits on the screen edge with an arrow. A straight ride from the spawn to the pin snaps onto the rail in 9.3 s (pure simulation).
- The prompts and the pin are DOM, not WebGL: they add no draw call.
- The prompts show once per browser (`localStorage` key `atl.teach.v1` = `done` after the combo tip). `?teach=1` shows them again, `?teach=0` turns them off. They show on geodata levels only, so the greybox screenshot test does not change.

Code: `src/ui/teach-steps.js` (pure: steps, prompts, target, pin place), `src/ui/teach-prompt.js` (DOM), `src/ui/teach.css` (its own file, so it does not touch `src/shell.css`, which #305 also changes). `src/main.js` has 6 new lines: the import, the create call, one `observe` per tick, one `update` per frame, and `window.__atl.teach`. No change to the HUD files.

## 2026-11-21: The UI skills stay out of `.claude/skills/` for now (#299)

The owner decided on 2026-11-21: defer the install of `threejs-game-ui-designer` and `game-ui-ux`.

- A skill in `.claude/skills/` loads into every cloud session on this repository, and its instructions apply there. Several sessions work on the repository at the same time.
- The useful parts are 3 short files. Agents read them at the tested commits: `majidmanzarpour/threejs-game-skills` `8286774b22a2566bf894dbc825825c16921866af` and `gamedev-skills/awesome-gamedev-agent-skills` `c6ca6c41c839b68319ffc08430b99ab768debc32`. The install commands are in `docs/research/2026-11-20-game-ui-tools.md`, section "Install".
- This replaces the open point in the 2026-11-20 entry ("the owner decides").
- Look at this again when the title, pause, and settings screens start. An install then must use the tested commits or newer commits that are at least 7 days old.

## 2026-11-20: Fighting game text callouts (#305)

The owner wants punchy text graphics, as the "FIGHT" and "YOU WIN" cards of fighting games. No open-source tool makes these (comment on #298). Decision: build the text in code, DOM and CSS. No video file and no image, so the text scales and can be translated.

**Callouts.**

| Moment | Cards | Beats | Trigger |
|---|---|---|---|
| Round start | "3", "2", "1", "SKATE!" | 1, 1, 1, 2 | The first key or tap of a timed run (the music starts then), and each replay from the results screen |
| Landmark claim | "SPOT CLAIMED" and "+points" | 3 | A `landmark-claimed` event |
| Long combo | The combo name and "x6  12,400" | 3 | A banked combo of 4 links or more and 2,500 points or more |
| Round end | "ROUND OVER", then "GOLD", "SILVER" or "BRONZE" with the score | 3, then 4 | The run ends (the results screen opens) |

- Combo names by banked points: 2,500 "NICE COMBO", 6,000 "BIG COMBO", 12,000 "HUGE COMBO", 25,000 "ATL LEGEND". All words are positive (political rules).
- With no medal, "ROUND OVER" shows the score and no medal card follows.
- The round end score is `medalScore` (the score plus the claim points), the number that sets the medal.

**Timing source.** The motion design skill of the X post on #298 is `gongnyang/awesome-ai-motion` (MIT, "637 techniques"). The X post did not load in the cloud container; the repo matches by the count and the subject. We read its files as text and did not install it. The numbers:
- Main card, "Stamp Impact" (Nº 635, `effects/stamp-impact`): scale 1.2 to 1 and opacity 0 to 1 in 180 ms (power4.in); press to scaleY 0.98 for 50 ms and back (power2.out); 2 px shake for 3 frames of 33 ms; then a still hold.
- The skill says to stamp once per screen. So the count-in digits use a "pop": the same drop with no press and no shake.
- Exit ("exit before enter" rule): fade and rise 12 px in 0.25 s (power2.out). On a 1 beat digit the exit is a third of the card.
- Reduced motion: a fade in and a fade out of 0.2 s, no scale, no move (issue rule; the skill's swap fade is 200 ms or less).

**Beat.** Each callout starts on the next beat of the music (at most 1 beat of wait), and each card is a whole number of beats long. One beat is kept between 0.4 s and 0.75 s, so a fast or a slow track does not make a callout too short or too long. With no music (before the first gesture, or with the click track off) the callout starts at once with the beat length of the track. The count-in waits while the beat clock starts and the track loads, for at most 3 s of game time, so the first card does not land on the music start.

**Beat after a pause or a slow frame (#310 review).** Each card finds the music beat again when it starts: a card that comes up to 60 ms after a beat starts on that beat, a later card waits for the next beat. The callout clock uses the real frame time (at most 1 s), not the 0.1 s cap of the views, so a slow frame does not put it behind the music. A card that waits for its beat keeps its start while the callout clock and the music agree (20 ms or less off a beat). When a pause in the wait puts the start off the beat, the card finds the next beat. The round end also cancels a count-in that still waits.

**Queue.** One callout shows at a time. Priority: round end > claim > round start > combo. A new combo replaces a combo that waits. At most 3 wait; the lowest priority leaves. The round end clears the queue and stops the callout on show. The callout clock stops while the game is paused (photo mode, the full map, the settings menu).

**Place.** Center, 58 vh from the top on a desktop (56 vh on a phone): under the landmark banner (30 vh), clear of the HUD column, the minimap and the touch controls. The type is heavy italic system-ui with a dark ink outline and a hard offset shadow, so it reads on a bright sky or a white wall. On a phone in landscape the callout stays between the HUD column and the buttons (262 px on each side, as the banner). During "ROUND OVER" and the medal the results card waits at opacity 0 and then fades in. The results screen is open and works during that time (Enter and Replay work).

**Overlap with the Claimed banner (#219).** The banner also says "SPOT CLAIMED", above the callout. We kept the banner as it is: its text is tested, and it also gives the spot name. If the two read as one too many, the owner can choose to change the banner title to the spot name.

**Files.** `src/ui/callout-math.js` (pure: queue, beat timing, card look), `src/ui/callout-math.test.js`, `src/ui/callouts.js` (DOM), `src/ui/callouts.css`, about 40 lines in `src/main.js`, `e2e/callouts.spec.js`. `?callouts=0` turns the callouts off. Test hook: `window.__atl.callouts` (`state`, `start`, `claim`, `combo`, `end`, `stopOn`, `maxStep`).

**Verification (cloud container, headless Chromium with SwiftShader).**
- Vitest: `src/ui/callout-math.test.js`, 24 tests pass (queue, priority, beat timing, combo names, card look, reduced motion). `npm test`: 1855 of 1858 pass; the 3 failures are the known 5 s timeouts in `facade-kit.test.js` and `geo-mesh.test.js` (80 of 80 pass with a 60 s limit). `npm run build` passes.
- Playwright `e2e/callouts.spec.js`, 5 of 5 pass. Screenshots `e2e/__screenshots__/callout-high-*.jpg` (1280 x 720, `?quality=high`) and `callout-phone-portrait-*.jpg` (390 x 844, touch, `?quality=phone`): 3, SKATE!, SPOT CLAIMED, HUGE COMBO, ROUND OVER, GOLD. Each picture is the still hold. The test checks that each card is inside the screen and does not cover the HUD score, combo and goal lines, the minimap, the landmark banner or a touch control. The spec pushes the claim and combo callouts through the test hook: the claim and the combo bank hooks in `src/main.js` are not verified with a real claim or a real bank. The spec also checks: reduced motion (scale 1, no move, only the opacity changes), the first key plays 3, 2, 1, SKATE! once, the round end hides the results card and then fades it in, replay plays the count-in again, and `?callouts=0`.
- SwiftShader draws the high tier at about 0.3 fps here, so the high tier test takes about 20 to 24 minutes.
- FPS gate: NOT verified. `npm run playtest:beltline` gives a median of 3.5 FPS in this container with or without the callouts (A/B on this branch, load average 2.5 to 4.7: `?callouts=0` 3.5 and 3.5; on 3.5 and 3.3; reports `reports/playtest-beltline-eastside-2026-11-21-*.json`). The gate is 55. The callouts add no draw call (DOM, not WebGL) and set 2 style values per frame only while a card shows. The gate session does no tricks, so no callout shows in it. Run the gate again on a machine with a GPU.
- Other specs: `goals.spec.js` 6 of 8 and `music.spec.js` 8 of 10 pass. The 2 phone results tests fail with the 30 s test limit on this branch and on `epic/city-look`. The beat timing test "first downbeat on beat 0" is flaky here: it passed 2 of 9 runs on `epic/city-look` and 0 of 11 on this branch (also 0 of 2 with `?callouts=0`). In the failed runs the music decode ends late and the track starts on bar 2, so the first windows are silent. Run it again on a quiet machine before the merge.
- With the callouts on, the `goals.spec.js` phone screenshots `results-phone-*.png` show "ROUND OVER" over a hidden results card. The box checks of that test do not change (opacity does not move a box).
- Not verified: no person saw the motion at full speed (the container is too slow to judge the 180 ms drop); no real phone; no landscape phone screenshot; the callout text is not translated yet.

## 2026-11-21: The short map credit on every screen

On a desktop screen, the full map credit (about 330 characters) wrapped across the top of the screen and covered the timer and the score chips.

- Every screen now shows the short credit "© OpenStreetMap contributors" as a pill at the top right (top left on a compact screen). A click or a tap shows the full text.
- This replaces the 2026-11 rule from #73 that a desktop shows the full credit. The ODbL credit to OpenStreetMap stays visible at all times.
- Owner decision, 2026-11-21.

## 2026-11-21: Skatepark fixes: the ledge catch, the quarter pipe lip, the grind score, the body in walls (#262)

Branch `fix/262-skatepark` from `epic/city-look`. Source: the 2026-11-13 design audit, run 3 (`production/audits/2026-11-13-design-audit/REPORT.md`, C2, C3, C5, C6). Tests: `src/sim/skate/skatepark-262.test.js` (11 tests on the real H4W park; 10 fail on `epic/city-look`, the head-on bonk test passes on both), `src/sim/skate/balance.test.js`, and the Playwright test "the skatepark fixes of #262" in `e2e/skatepark.spec.js`.

**1. The ledge catch (skater.js).** Cause: the 6 m ledge is 0.4 m high, over the 0.25 m step, so its side is a wall. A grind snap needs the heading within 60 degrees of the edge (`minAlongDot` 0.5). A steeper approach bonks to 0 m/s, and a grind after it starts at the 2.5 m/s floor. With no balance input a grind falls in 0.9 s at any speed, so a slow grind tips over before the end. Decision: a bonk keeps the speed from before the hit for `GRIND.catchWindow` (0.25 s). In that window a grind (held, or pressed late) snaps at up to about 78 degrees (`GRIND.catchAlongDot` 0.2) with that speed. Result: a 70 degree approach at 6 m/s snaps at 4.67 m/s (the speed at the hit) and rides to the ledge end. A head-on hit (over 78 degrees) with no grind press still bonks, as a real ledge does. The ledge keeps its solid body.

**2. The quarter pipe lip and the kicker pop (controller.js).** Cause: the H4W quarter pipe tops out at normal y 0.357 (computed from its profile in `assets/skate-features/features.json`; the audit's 0.36 is correct). The vert launch needs normal y under 0.15, so the skater rolled onto the 0.9 m deck and off its back, and the ramp lane carried the skater off the pad. A roll off any edge also cut the vertical speed to 0, so the kicker gave no pop. Decisions:
- `SKATE.lipNormalY` 0.5: on a face steeper than that, the skater launches straight up at its lip. The lip is where the next column is a flat deck no more than a step down, or a drop with the heading within 45 degrees of straight up the face. The air is "Vert Air" (200 points). `launchNormalY` 0.15 stays for a near-vertical face.
- Up a ramp (normal y under `rampNormalY` 0.97) and off its end, the skater keeps the upward speed. `airFrom` is "launch", and the combo scores "Ramp Air" (`COMBO.rampAirPoints` 100). A skater who leaves the side of the quarter pipe also gets "Ramp Air", not "Vert Air".
- Not changed: the bank and the pyramid end in a flat deck, so riding them gives no link alone. A jump off them scores a Hop.
The lip is 1.2 m high: the skater needs about 7 m/s at the foot to reach it (v^2 / 2g at g = 20). Under that the skater rolls back down, as before.

**3. The grind score (run.js, grind.js).** Cause: a grind scored `grindBase + grindPerSecond * seconds` (100 + 300/s), so a slow grind of the same rail scored more. The "Long" name (1.5 s) also favored a slow grind. Formula now:

`points = grindBase + grindPerMeter * meters on the rail` = 100 + 35 * m. "Long Rail Grind" / "Long Ledge Grind": 10 m or more on one rail (`COMBO.longGrindMeters`).

A fast grind of a rail scores the same as a slow grind of the same length, and a faster grind covers more rail in the same time. 35 points per m equals the old 300 points per s at 8.6 m/s, so the score scale stays near the old one. The scripted combo line banks 3356 points (2740 before, +22 %): it grinds at 11 to 12 m/s, faster than 8.6 m/s, so the faster line now earns more, as intended. The goal targets and the challenge points need no change.
Trade-off (for the owner to confirm): the #75 rule "a grind earns more per second than any dance" now holds at 8 m/s or faster (35 * 8 = 280/s against the spin's 267/s), not at every speed. A slow grind earns less per second than a dance. The other choice is 120 points per m: #75 then holds at the 2.5 m/s floor, but the combo line banks 8600 points (3.1 times), and the 600, 1000 and 2000 point challenges and the 1000 point combo goal become easy. To change it, set `COMBO.grindPerMeter`; the balance test checks the rule at 8 m/s.
The run reads the grind as it ended (`endedGrind` on the exit state), so the last tick on the rail counts.

**4. The body in walls (controller.js).** Measured in the pure simulation: rides at the planter, the quarter pipe, the kicker and the bank from 24 directions, at 3, 6 and 9 m/s, rolling and with a jump (96 rides each). The check: a feature column more than a step above the feet inside the 0.3 m body radius. Before: up to 0.26 m into the planter caps, 0.28 m into the quarter pipe and the kicker, 0.22 m into the bank. Causes and decisions:
- An air bonk kept the column. A skater who came down beside a box (a planter cap, the ledge, a bench) was above it on the last tick, so the body was already over its edge. The air wall test now uses the lower of the two heights of the tick, and an air bonk pushes the body out: the shortest move, in one of the 16 ring directions, that clears the body ring.
- The wall ring saw only flat tops (normal y over 0.9), so the sides of the ramps were not walls. A ramp sample is now a wall when its surface plane, taken to the skater's column, is still more than a step above the feet. From the foot of a ramp the plane goes down to the feet (ground to ride); from the side or the back it stays high (a wall).
- Leaving the ground (off an edge or off the side of a ramp) pushes the body out of a wall too, because the ring is off on a ramp face.
After: 0.00 m for the planter and the quarter pipe, 0.02 m for the bank. The kicker: in the worst ride, 1 tick (16.7 ms) at 0.26 m: its back is tall only in its last few cm, between the ring probes, and a skater who jumps onto it from behind is in it for 1 tick, then lands on its face. A second ring at half the radius made it 0.14 m and cost 50 % more ground samples per wall check, so it is not in.
Not changed: on a ramp face the ring stays off (#58). The renderer keeps the body upright, so just under the quarter pipe lip the deck is up to 0.18 m into the legs for about 4 ticks before the launch. A body that tilts with the ramp is a render change, not in #262.

**Not in this branch:** the beat lines that cross the park features (a render change), and an Autopilot run in the park (the acceptance asks for one; the Playwright rides replace it here: vert air off the quarter pipe and ramp air off the kicker score links).

## 2026-11-21: A stopped car never holds the skater (#285)

Autopilot run `20261114-135744` found a van-size car on Freedom Parkway near (454, -262) that held the skater for more than 60 s. Cause: a deadlock between two yield rules.

- A car stopped for the skater while she was anywhere beside its body: `skaterAhead` counted her as "in the lane ahead" from `along >= -length`, so a skater beside the car held it at rest.
- The skater treats a car as a wall. Scripted steering pushed her into the car side, so she did not move away.

Each waited for the other. A Vitest test (`src/sim/traffic/traffic.test.js`, "a stopped car never pins the skater") put her between a stopped sedan and a parked car, pushing into the sedan. Before the fix she did not move in 60 s.

**Rule.** When the skater is inside `TRAFFIC.safeRadius` (2 m) of a car body, she came to the car, so the car leaves her:

- It crawls away: back when she is at its front half, on when she is at its rear half. If that way is blocked, it tries the other way. If both are blocked, it waits.
- The crawl is at most `creepSpeed` 3 m/s (7 mph), with `creepAccel` 2.5 m/s² (the top of the calm accel range).
- No crawl step brings the body nearer to her. A crawl never goes past the next stop line or the lane end, never backs onto the previous lane, and keeps 0.5 m to the other cars.
- When she is out of the 2 m circle again, the normal rules apply. A car that backed off her front stops and waits with a gap of 2 m to 2.5 m. A car that drove on past her side goes on.

We chose "the car leaves" over "the car is not solid while she touches it". A skater who goes through a car body looks broken, and a car that moves slowly away from a skater is calm traffic, not traffic danger (AGENTS.md political rules). The car never pushes, chases, or holds her.

**Measured** (Vitest, flat street, skater 0.32 m from the side and pressed in by a parked car, push held): she moves free (0.3 m) in 0.98 s when she is at a quarter of the car length from an end. At the middle of the side, the worst spot: hatchback 1.57 s, sedan 1.60 s, taxi 1.67 s, van 1.75 s, pickup 1.83 s, box truck 2.10 s, bus 2.83 s. The box truck and the bus are longer than 2 s at the middle of the side because they are 7.5 m and 12 m long. The test sets their limits to 2.5 s and 3 s.

## 2026-11-21: Physics pass on push, coast, and carve in Blender, not Cascadeur

Goal: make the skate clips more physically plausible, as a quality test. The first choice was Cascadeur (AutoPhysics, balance, and inertia), in the cloud only, never on the owner's Mac.

Cascadeur result: it did not run.
- This cloud session had no Cascadeur MCP and no Blender MCP (tool search: `No matching deferred tools found`). The earlier MCP check ran on the owner's Mac.
- The network policy refused `cascadeur.com` (`CONNECT tunnel failed, response 403`). The owner allowed `cascadeur.com` and `www.cascadeur.com` on the `atl-arcade` environment.
- The download needs an accepted Nekki end-user licence (version 2025.1) and a registered account, and the app needs a sign-in. The Linux requirements ask for an NVIDIA GPU (GTX 950 or better). The container has 4 CPU cores, 15 GB memory, and no GPU. The download was not started.
- Owner decision: use Blender for now.

What was done:
- Blender 5.2.3 LTS installs in the container from `download.blender.org` in 20 s and runs with no screen. No Blender MCP is necessary: the scripts use the Blender Python API with `blender -b -P`.
- `scripts/blender/skater_physics_pass.py` does a Cascadeur-like pass on the shipped clips: centre of mass from segment masses, a zero moment point (ZMP) balance solve, less fore-aft CoM motion on free rollers (inertia), a symmetric filter on the hips path and the upper body (no time shift), and a follow-through lag on the forearms, hands, and head. A two-bone IK solve keeps each skate where it was. `carve_right` is the mirror of the new `carve_left`.
- `scripts/assets/graft-clips.mjs` put the 4 clips into `skater.glb` and `skater-1024.glb` of Nia and Marcus. The mesh, the textures, the rig, and the other clips do not change. Sizes: Nia 2,461,308 and 2,011,348 bytes; Marcus 3,662,144 and 2,789,532 bytes (all under 10 MB; the phone GLBs under 3 MB).
- New wheel rule: a skate that never lifts more than 4 cm in a clip drags or glides, so it stays on the ground all clip long.

Found and fixed: the Nia carves put a skate up to 3.9 cm into the ground on 20 of 48 frames (browser check), and the dragging skate also floated up to 3.4 cm. After the pass, no frame of the 8 clips is more than 5 mm below or above the ground. In the Nia carve and Marcus push, the CoM dropped at almost free fall (-9.8 and -12.0 m/s^2). It is now -4.4 m/s^2 or less.

Not fixed (stated plainly):
- Nia carve, beat 2: she stands on the dragging left skate only, 10 to 27 cm behind her centre of mass, for 13 frames. The ZMP excess is half of what it was (0.154 to 0.071 m), but the balance is still not possible. The step or the drag must change.
- Marcus push: the ZMP is still outside the support on 25 of 44 frames (mean 4.8 cm, was 12.9 cm).
- The coast is smoother, but the arms move less. It can look less lively. No person looked at it in the game.
- The pass does not know the game speed or the turn rate. The renderer adds the carve bank lean and the procedural layers (#291) on top.

Evidence: `docs/characters/physics-pass/` (before and after sheets at 3 frames, the metrics, the browser checks with 0 console errors). `npx vitest run`: 1937 of 1938 pass; the failure is a 5 s timeout in `src/level/geo/facade-kit.test.js`, which also fails on `main`. `e2e/skater-anim.spec.js` and `e2e/skater-model.spec.js`: 7 of 7 pass. Real skaters must review the move set before release.

Next clips that the pass can improve (not in this change): `brake` and `ride_back` (ground clips; the same wheel and balance checks), `idle`, `manual` (balance over the back wheels), `land` (the vertical acceleration at the impact), and the `dance_*` clips that stay on the ground (smoothness and wheel contact). Not `jump`, `air_*`, `grind_*`, or `bail`: the pass has no flight phase and no rail contact. Owner idea for the next pass: take the joint limits and the recoil lessons of the Crossroads animation work.

## 2026-11-21: Crossroads joint limits and attacker recoil on the skate clips

Owner request: use the lessons of the Crossroads animation work (joint limits, recoil, a sense of speed and movement) on the skate clips. The sources are in `William-Hill/crossroads`: `pipeline/joint_limit_gate.py` (#465) and `docs/animation/attacker-recoil-rule.md` (#765, approved on three Duke clips on 2026-11-16).

Joint limits:
- `scripts/blender/skater_joint_limits.py` is a port of the Crossroads gate to the Mixamo rig: the same LIMITS (WARN) and IMPOSSIBLE (FAIL) values, the same hinge measure for the knee and the elbow, and the same pelvis and chest frames (Spine1 and Spine2 for Spine01 and Spine02). Head yaw is not measured, because the rig has no face-front joint.
- `--self-test`: the rest pose and normal knee and elbow bends pass; a knee bent to the side, a hyperextended knee and elbow, and a spine bent 130 degrees fail. It passes on both rigs.
- On `main` and on the new GLBs, every clip of both skaters passes. One WARN was already on `main`: Marcus `dance_drumline`, left knee 30.9 degrees off its hinge (limit 30). The knee off-hinge reads 23 degrees in the Nia leg clips: this is the knee pole angle of #170 (L 24 degrees), not a fault.

Recoil (adapted for skating):
- The "strike" of a skater is the end of a drive. Events: the push skate leaves the ground (push), a stepping skate lands (carve), and each downbeat (coast).
- One bounce along the momentum: forward and toward the glide skate for the push, along the CoM velocity with a drop for the landings and the beats. The pelvis moves first, then the chest, the upper arms, and the head, each 1 frame later. The skates do not move.
- Timing at 30 fps: 3 frames up to the stop frame and 4 frames back. That is the slow end of the rule (6 up and 8 back at 60 Hz), because a skate stroke is slower and heavier than a punch. A faster bounce (2 and 3 frames) put the Nia coast out of balance on 15 frames and doubled the jerk of the push. It was rejected.
- The pelvis bounce goes into the target CoM path before the balance solve, so the solve cuts the part that the skates cannot hold. After the solve, the pelvis moves 1.1 to 1.4 cm in the push and the carve and 0.7 cm in the coast; the chest leans 2.5 to 5 degrees.

Result (before = `main`): the ZMP excess falls in the push and the carves (Nia push 0.088 to 0.003 m, Marcus push 0.129 to 0.017 m, Marcus carve 0.133 to 0.032 m, Nia carve 0.154 to 0.071 m), and the coast stays balanced. The wheel fix and the clip lengths of the physics pass stay. The jerk is higher than on `main` in the coast (Nia 4 to 23, Marcus 16 to 25) and the same in the Marcus carve (85 to 87): the bounce is on purpose. Before-and-after sheets and an 8-frame recoil strip of each push are in `docs/characters/physics-pass/`.

Faster push drive (owner request, the same day): the Crossroads recipe makes the swing faster (the swing length times 10/18) and adds a deeper load before it.
- In the push, the drive is the time with both skates on the ground, from the touch-down of the other skate to the lift-off of the drive skate (Nia 15 frames, Marcus 13). A monotone cubic time warp plays each drive in 10/18 of its frames (Nia 8, Marcus 7). The lift-off frames and the clip length stay; the other skate lands later, so the glide on one skate gets the saved frames. The hips dip 1 cm more at the start of each drive.
- The peak speed of the drive skate against the hips is about two times higher: Nia 0.85 to 1.84 m/s, Marcus 1.40 to 2.74 m/s.
- The longer glide on one skate needs the body over the glide skate. With the 6 cm hips limit, the push lost its balance (Marcus ZMP excess 0.093 m). In the push, the hips may now move 12 cm to the side; the push ZMP excess is then 0.000 for both skaters. The same 12 cm in the carve put the Nia knee 35 degrees off its hinge (a joint-limit WARN), so the other clips keep 6 cm.
- Open: the game moves the skater at the sim speed. If the push impulse of the sim does not come at the drive of the clip, the feet and the speed do not agree. No person has looked at it in the game.

Before and after videos (real speed and half speed) are in `docs/characters/physics-pass/videos/`. No person has looked at the recoil or the drive at game speed, and real skaters must review the move set before release.

## 2026-11-21: Athletic stance for the coast and the push

Owner feedback: the coast "doesn't fit biomechanically with skating"; the skaters look like they stand straight up when they coast. They should be in a more athletic stance, with a lean.

Measured on `main`: the coast was the most upright skating clip. Trunk lean (Hips to Neck, from the vertical) was 7.5 degrees for Nia and 12 degrees for Marcus, against 17 to 21 degrees in the push and 20 to 22 degrees in the carve. The hips dropped only 10 cm from the rest pose (hip-ankle 0.86 and 0.83 of the leg length).

Sources (`docs/characters/skate-style-references.md`, rule 3a): WFTDA ("bend at the knees, not at the waist", the weight centered over the skates), derby coaching (the shoulders, knees, and toes in a line; a straight back, the head and chest up), Rollerenligne (lean slightly forward with a straight back). The speed-skating basic position (knees about 100 degrees, thighs almost parallel) is deeper than a recreational coast and was not used. Games: no written analysis of the skate poses in Jet Set Radio or Bomb Rush Cyberfunk was found, and the session did not watch video. Hi-Fi Rush has no roller skating; its animation lesson is that the end of each action lands on the beat.

Change: a stance layer (STANCE in `scripts/blender/skater_physics_pass.py`) runs before the physics pass. It hinges the body forward at the hips until the shoulders are over the knees (the derby rule), lowers the coast hips to 0.78 of the leg length, puts 80% of the hinge back in the neck and head (the gaze stays level), and brings the arms 12 degrees forward in the coast. The leg IK keeps the skates where they were. The push gets the same hinge rule, so a blend between the coast and the push does not lift the chest.

Result: coast trunk lean Nia 7.5 to 34.5 degrees, Marcus 12 to 24 degrees; coast knee bend (flexion from a straight leg) about 60 to 76 degrees, below the 75 to 85 degree target of rule 3a (the target is not met); push lean Nia 17 to 33 degrees, Marcus 21 to 24 degrees. The coast and the push stay balanced (ZMP excess 0.000), no wheel leaves the ground or goes into it, and the joint-limit gate passes on every clip. A real skater must confirm the depth and the lean.

## 2026-11-21: Marcus's right arm, and a clipping fix in the skate clips

Owner feedback: Marcus's right arm stays bent for no reason; fix the clipping. The owner also asked what the carve move is (see `docs/characters/physics-pass/README.md`: Nia's carve is the ATL Ryde corner step, Marcus's carve is jam crossovers).

Marcus's right arm: `skater_anim_v3.py` keys his right elbow at 84 degrees with half the swing of the left arm ("like a drum stick"). This was already on `main` and not from the physics pass. In the push and the coast, the right arm is now the mirror of the left arm half a clip later, in the frame of the chest (ARM_MIRROR in `skater_physics_pass.py`). The raw Blender sources of his clips are not in git, so the fix is a layer on the shipped clips and not a new key in `skater_anim_v3.py`. Right elbow: push 70..89 to 12..39 degrees, coast 76..83 to 21..30 degrees. The brake and the carves keep their deliberate asymmetric arm shapes.

Clipping: a first probe (a mesh-inside test) reported a clip on most frames, because cloth layers and the inner thighs always touch. It was replaced by `scripts/blender/skater_clip_probe.py`: limb capsules (radius from the rest mesh; the median for the thighs and forearms, which wear cloth), knee spheres (with the knee pads), and skate boxes, with thigh against thigh left out. Cycles close-ups checked each flagged spot. One "clip" (Marcus's knee pads in the carve, seen from the side) was one knee behind the other, 31 cm apart; the probe agreed.

The fix in the pass: a leg that goes into the other leg moves its skate (the lifted or faster one) in the ground plane until there is a 5 mm gap, so the wheels stay down; a hand or forearm more than 2 cm into a thigh or knee swings the upper arm away from the thigh with a bias out to the side. Then the hips shift so that the centre of mass path is the same as before the fix, and the probe runs again. The mirrored carve gets the fix too, because the rig is not exactly symmetric.

Result (deepest clip, before = `main`): Marcus carve skates 5.6 cm to none over 1 cm; Marcus carve_right skates 11.1 cm to none; Nia push and carve hands and forearms 10 to 12 cm to 2.4 cm or less; Marcus push hand 4.7 cm to 1.9 cm. The rest is cloth contact (up to 2.4 cm). The balance is the same as before the fix, every clip passes the joint-limit gate, and no wheel leaves the ground.

Tests: `npx vitest run src/render` 642 of 642. `e2e/skater-model.spec.js` and the contact-sheet tests pass. "the scripted sessions show no marcus T-pose frame" times out at 120 s; it also times out with the `main` GLBs on this machine, so the cause is the scripted sessions merged from `main` on a 4-core SwiftShader container, not the clips. The Nia T-pose session test passes.

## 2026-11-21: Nia's carve step on beat 2

Owner request: fix Nia's carve step on beat 2. On `main`, the right skate is in the air for 13 frames, and Nia stands on the left skate while it drags on its toe stop (pitched 28 degrees up) 10 to 27 cm behind her centre of mass. The ZMP excess of beat 2 was 0.163 m (mean).

Fix (SUPPORT in `skater_physics_pass.py`, Nia's carve only): when one skate is in the air, the skate on the ground is levelled onto its wheels and rolls along its own heading until the CoM is over the middle 30% of its wheelbase (up to 21 cm). A roll along the heading needs no skid. The roll blends in while both skates are down and out after the landing. A drag skate never counts as lifted. When a foot target moves, the leg IK now turns the knee bend toward the heading of the foot (as the knee pole of `skater_runtime.py`); without this, the knee went 34 to 36 degrees off its hinge (a joint-limit WARN). Marcus's crossover carve was already in balance and does not get the layer (it made his ZMP excess 0.024 to 0.054 m).

Recoil changes: a landing bounce now starts at the touch-down (before, it started 3 frames before it, when the body was still on one skate). The carve landing bounce is mostly horizontal (drop weight 0.25, was 1.0): at a touch-down the ground pushes up, so a sharp drop is the wrong sign. Nia's carve has no pelvis bounce at the landing (ZMP excess 0.040 m without it, 0.048 to 0.051 m with it); the chest, arms, and head still follow through.

Result: Nia carve beat 2 ZMP excess 0.163 to 0.039 m (mean); whole clip 0.154 to 0.040 m; Marcus carve 0.133 to 0.001 m. Every clip passes the joint-limit gate, no clip is deeper than 2.4 cm (cloth contact), and no wheel leaves the ground. Open: beat 1& (both skates down) is still out by up to 0.19 m. The T-pose session tests time out at 120 s for both skaters with the `main` GLBs too (the scripted sessions from `main` on this machine).

## 2026-11-21: Arm IK with hand targets

Owner request: add arm IK with hand targets. Before this, the arms, the spine, and the head had no IK: they were keyed as rotations (FK).

Measured on `main` (palm to target): Nia's grabs missed the skate by 24 cm (mute), 5 to 10 cm (japan), and 8 cm (liu kang); Marcus's mirrored grabs missed by 26 to 32 cm (his mute hand was above his head); the `dance_prep` claps did not meet (Nia 7 cm, Marcus 7 to 14 cm between the palm centres at the clap).

Change (`scripts/blender/skater_physics_pass.py`, HAND_TARGETS):
- A two-bone arm IK in `write_pose`: the elbow stays in its own bend plane, the hand follows the forearm.
- Grab targets: the nearest point of the grabbed skate box, one hand radius off the surface, every frame. When the skate is out of reach, the leg IK brings the skate toward the hand, scaled down on each frame until the leg is inside the joint LIMITS (the first version moved Marcus's skate 21 to 23 cm and failed the gate: a knee 74 degrees off its hinge, a hip extended 174 degrees). The rest is a chest bend toward the skate (up to 30 degrees, inside the spine LIMITS).
- Clap targets: one clap per beat, at the closest palms of that beat. The first version took every small minimum of the palm distance and pulled the hands together during the hands-at-the-hips hold; this was wrong and was fixed before the commit.
- Marcus's air clips and `dance_prep` are the mirror of Nia's, so his sides swap.

Result: every grab holds the skate (palm to target 1 cm or less), every clap meets, and every clip passes the joint-limit gate with no WARN. Nia's grabs move the skate 6 to 19 cm toward the hand with a chest bend of 4 to 7 degrees; Marcus's mute and japan move it 16 to 19 cm with a chest bend of 28 to 30 degrees. The grab point is the nearest point of the boot, often the upper boot, not the wheel frame. A real skater must review the grabs.


## 2026-11-22: Nia's arms: loose arms, and no backswing through the body (#323)

Owner feedback after #313: Nia's arms are too stiff while she skates, and on the backswing her arms go through her body.

Causes: the clip probe tested only the hands against the torso, and its torso capsule stopped at the `Hips` joint, so the hips and the seat of the pants were not in it. The #313 thigh fix turned the upper arm about a new axis on each frame (a default fore-aft axis next to a clip); the arm jumped up to 30 degrees in one frame and went through the hip, and in the carve the arm went 8 to 9 cm into the jacket. The elbow range was 33 degrees in the push and 12.5 degrees in the coast.

Decisions:
- The torso in the probe has a radius from the mesh in 16 directions and 4 bands (the pelvis, Hips, Spine, Spine1), not one radius. The jacket is 17 to 19 cm wide at each side but 9 to 12 cm deep.
- The upper-arm pair covers the elbow end only (the last 25% of the upper arm), with the radius of the arm inside the sleeve (30th percentile). Nia's shoulder joint is 12 cm from the mid line and her jacket is 19 cm wide at each side, so the upper half of a hanging sleeve is always in the jacket (cloth on cloth). With the whole upper arm, a relaxed arm 30 degrees out from the body read as 5 cm deep. This calibration is a choice, and the README says what it does not measure.
- An arm fix is one abduction about the forward axis of the chest, the same on every frame. The thigh-away direction of #313 was removed, because it drove the arm into the torso in the carve.
- ARM_LOOSE for Nia's push and coast: more elbow bend (more at the front), a 2-frame forearm follow-through on the backswing, a 1-frame wrist lag, and the upper arm out by up to 12 degrees at the back. The swing timing stays, so the arms stay in opposition to the legs.

Result: no arm capsule goes more than 1 cm into the torso in Nia's push, coast, carve_left, carve_right, or brake (before: 6.7, 6.9, 8.7, 8.1 cm, and none). Elbow range: push 33.1 to 54.7 degrees, coast 12.5 to 26.6 degrees. The hand angular jerk in the push fell from about 1500 to about 470. The ZMP balance, the recoil events, and the push drive frames of #313 stay. The joint-limit gate passes on all 26 clips. Marcus has no torso pair over 1 cm and does not change. Open: in the carve, the hand rests on the knee pad (2.4 cm, cloth contact); a check in the game and the owner approval are still to do. Evidence: `docs/characters/arm-pass/README.md`.

Review fixes (#332): the wrist lag used the left-handed order (side, fwd, up) of the chest frame, so the wrist went with the forearm turn; it now uses (fwd, side, up). The arm swing-out limit (ARM_OUT_MAX, 45 degrees) now bounds the total of all clip-fix rounds, not each round. The probe report writes the open pelvis band limit as `null`, not `-Infinity`.


## 2026-11-22: A circular filter for the loop seam of Nia's Walk It Out

Context: the GVHMR mocap test (PR #316) measured all 23 looping clips of Nia. `dance_walkitout` had the largest seam after `dance_swagsurf`: 1.368 m/s, so the arms snapped once in each loop. The owner asked for the fix, with a playtest.

Decision: filter only `dance_walkitout`, with a circular Gaussian of 0.08 s on the local bone rotations and the hips location (`scripts/blender/skater_loop_smooth.py`), and graft it with `scripts/assets/graft-clips.mjs`. Do not filter `push`: #313 already took its seam to 0.236 m/s, and its fast drive and recoil are deliberate. Do not filter `dance_swagsurf` yet: the filter takes its seam only from 1.711 to approximately 1.4 m/s, so its keys must change in `scripts/blender/nia_clips.py`.

Result: seam 1.368 -> 0.577 m/s, jitter 11.89 -> 5.12 m/s². The other clips have the same metrics. Evidence: `docs/characters/loop-seam/`. A person must look at the dance at full game speed.

## 2026-11-22: Marcus gets the loose-arm layer (#323)

Owner feedback after the Nia arm pass: Marcus's arms look stiff too. He had no arm in the torso, so only the loose-arm layer applies. `ARM_LOOSE` has a `marcus` entry with Nia's settings. It runs after the #313 arm mirror, so his arms stay in opposition. Result: elbow range push 26.6 to 46.6 degrees, coast 9.7 to 23.9 degrees; no arm capsule over 1 cm in the torso; the balance, the drive, and the recoil of #313 stay; the joint-limit gate passes (with the `dance_drumline` WARN that was already on `main`). The hand angular jerk goes up (push 494 and 357 to 749 and 539; coast 148 and 147 to 332 and 324), because the hands now move more and the wrist trails the forearm (the clips are built with the wrist sign fix of the #332 review). A check in the game and the owner approval are still to do. Evidence: `docs/characters/arm-pass/README.md`.

## 2026-11-22: Trick input with a direction plus a button (#324)

Owner feedback: the tricks must feel like Tony Hawk's Pro Skater. The player chooses a trick with a direction plus a button. Before this, the game chose: Q/E started the next dance in a list, air grabs and grind stances cycled by themselves, and the manual had no input.

Design: `docs/gdd/trick-input.md` (the `design-system` skill, with the `game-designer` and `systems-designer` agents; lean review mode). No gameplay code changed.

Owner choices (all the recommended option):
1. Up and down: a fresh direction. A direction counts only if it starts 150 ms before to 60 ms after the press, so a held W (push) or S (brake) gives the neutral trick.
2. Manual: hold GRIND on the ground with no rail in snap range. A rail in range wins.
3. Phone: a tap on a trick button gives the neutral trick; a flick from the button gives the direction. No new button (#245).
4. Bail: the combo banks 25% of the pending points at multiplier 1.
5. A grab held at the touchdown: a stumble (speed 0.7 times, the link pays half, the combo continues).
6. Beat bonus for air: judged at the touchdown. A new PERFECT tier pays 1.75 times.
7. Clips: 5 new per skater (2 grabs, 2 grind stances, 1 toe roll), 10 in total. The present clips are reused.
8. One-button mode: TRICK picks from the context.

Rejected: a modifier hold (it stops the push), push off W (the phone needs a new button), the THPS up-down tap for the manual (it collides with push and brake), a full loss of the combo on a bail (against Pillar 1).

Design review (independent agent, lean depth): NEEDS REVISION, with 4 blockers (spins could not happen at `SKATE.airTurnRate` 3 rad/s, the manual cap against the link window, the one-button precedence, the phone flick timing). The revision of the same day fixes all 4 and 9 smaller findings; see "Review log" in the GDD. A second review did not run.

Specialist pass on the trick input GDD (#324, the same day): `creative-director` (CD-GDD-ALIGN), `art-director`, and `qa-lead` each gave CONCERNS. The owner chose (the recommended option each time):
- Add an ATL Rydin clip in the SPIN up slot. This changes choice 7 above: 6 new clips per skater, 12 in total.
- Put Swag Surf in Marcus's neutral TRICK slot, in place of Jam Groove (no source).
- Use the placeholder name "Side Grab" for the `air_liukang` grab now (trademark risk). The skater review picks the final name.

Other fixes: "Crisscross" becomes "Cross Step" (its sourced name); the moves with no source say "rink move (no source yet)"; `manual_toe` rolls on the front wheels with the toe stops clear of the ground; the sim input gets `dir` and `dirAge`; the manual gets `manualFriction`; 62 acceptance criteria. See "Review log, pass 2" in `docs/gdd/trick-input.md`.

Second design review of the trick input GDD (#324, the same day): NEEDS REVISION (3 blocking, 9 recommended, 5 nice-to-have). Pass 5 fixes all 17. The main rule changes: a GRIND held from a grind exit starts a manual at the touchdown (the THPS 2 link); a stumble is a grab still held at the touchdown, and `landingGrace` voids a late grab, so a larger value is more lenient; the input gives `dir`, `lastDir`, and `lastDirAt` from 4 new direction actions, and the newest key wins; ATL Rydin has 8 beats and 600 points. A third review did not run.


## 2026-11-14: A short phone: the landmark banner, the goal chips and the buttons do not overlap (#277)

The gate review of PR 276 (#268) found that the landmark banner covered the round goal chips (`#hud-goals`) by about 28 px on a 667 x 375 landscape phone. No test checked that size. A measure at 667 x 375 found more overlaps: the banner also covered the goal confirmation (`#hud-met`) and SWITCH, and SETTINGS covered the Nia button. At 360 x 640 portrait, the goal confirmation covered FULL SCREEN, and the "turn your phone" hint covered the goal chips and the goal confirmation.

Decision, for a short landscape phone (height 500 px or less, width 740 px or less):
- There is no room for a centered banner. The full HUD column (the longest combo line, the move tag) ends at 245 px from the left. The widest chips ("✓ Combo 1K/1K") start 251 px from the right edge. So, while a banner shows (3 s at most), the chips step aside (`visibility: hidden`). The banner takes the band from 253 px to the left edge of the chip column, 84 px from the top, under the combo line. The chips come back when the banner goes. The goal confirmation does not step aside.
- The banner text is smaller (title 18 px, text 14 px). The short line of a single Found banner shows 2 lines at most. Screen readers still get the full line. A merged banner and a Claimed banner show all their text.
- The goal confirmation is as wide as the gap to SWITCH allows, so a long goal takes 2 lines and ends under the banner.
- PHOTO and SETTINGS hide the key hints (O, P), and stand as a pair 8 px from the top, between the map credit and the skater select.

Other changes:
- Every landscape phone: the banner keeps 272 px on each side (was 262 px), because a met chip is 126 px wide. Its minimum width is 200 px (was 280 px). It sits 84 px from the top (was 30 vh), as the fact pop-up, so it ends above the goal confirmation.
- A short portrait phone (height 700 px or less): the goal confirmation moves to the left of the button column. The turn hint moves into the band of the goal chips, and the chips step aside while it shows (8 s at the start, or until OK).
- A merged Found banner (#270) shows at most 2 names and a count for the rest: "Freedom Park, Skatepark +2" (`mergedText()` in `src/sim/landmarks.js`, `mergedNamesMax`). The names are joined with ", " (was " · "). The banner keeps every spot, so no find is lost.
- The overlap check of `e2e/phone-layout.spec.js` now measures 2 real states. Before the beat, the start hint shows. During play, the HUD hides the start hint (any touch or key starts the beat), and the combo, the move tag and the balance meter show. Before, the check showed the start hint and the balance meter together, which cannot happen. That state gave the known "balance x stick" failure at 844 x 390.

Verification:
- Vitest: `mergedText` and the merged queue text in `src/sim/landmarks.test.js`.
- Playwright, headless Chromium: `e2e/phone-layout.spec.js` runs at 390 x 844, 844 x 390, 667 x 375 and 360 x 640. A new test checks the banner, the goal chips, the goal confirmation, PHOTO, SETTINGS and the turn hint against each other and against the touch controls, the skater select, the minimap, FULL SCREEN and the landmark goal line, with the widest chips and the longest phone combo line. In landscape it also checks the HUD column. It checks again with no banner. Screenshots: `e2e/__screenshots__/phone-banner-*.png`.
- Results in the cloud container: `npm test` 1837 of 1839 pass (the 2 failures are the known 5 s timeouts in `facade-kit.test.js` and `geo-mesh.test.js`). `npm run build` passes. Playwright: the phone-layout, phone-polish, phone-tier, hud-goals, hud-text, landmarks, landmark-map, landmark-signs, touch, photo-mode and settings specs: 89 of 90 pass. "photo mode on the high tier" times out while it waits for `#photo-strength`. It times out the same way on `epic/city-look` in this container.

Not decided here, and not changed:
- In portrait, the banner draws over SETTINGS, PHOTO and FULL SCREEN, as before (#219). It takes no tap, and the buttons still work.
- In portrait, a full HUD column (a combo, the "+N", a move tag and the landmark goal line) can reach the banner band at 390 x 844 and 360 x 640. That is the column height limit of #268. The new test allows it in portrait.
- The fact pop-up in landscape still uses 262 px on each side. At 667 x 375 it can touch a met chip ("✓ Combo 1K/1K"). It was not measured.
- No person checked the layout on a real phone.

## 2026-11-23: The landmark loop: a Tour mode, reach warnings, the next spot, and a soft round end (#260)

The design audit of 2026-11-13 (`production/audits/2026-11-13-design-audit/REPORT.md`, B1 to B3, E1) found that the 150 s round cuts the landmark loop. The level is about 1.9 km long. The timer cut 2 routes with no warning, and the near spots are done after the first round.

Decision: a Tour mode with no timer, not a longer demo round. A longer round keeps the cut, only later. A tour lets a player at the pitch ride the whole Beltline at their own speed, and the timed round stays as the score game.

- **Tour mode** (`?run=tour`, `src/sim/skate/run-mode.js`): no round timer, no goal chips, no results screen and no medal. Spots are found and claimed, with the rings, the claim line and the banners, from the first tick. The HUD timer place reads `TOUR`. A tour has no medal, so its claims have no run cap (`LANDMARKS.runCap` applies to a timed round only): each first claim pays its full tier points.
- **The way in:** the results screen has a second button, "Tour (no timer)". It loads the same address with `run=tour` (a reload). This is the only change to the results screen, so #220 can build on it. The title screen (#301) can offer the mode later with `modeHref()`.
- **The next spot** (`src/landmarks/guide.js`): when no spot to do is within `GUIDE.near` (150 m), the HUD goal line reads "Nearby spots done" and "Next: <name>, 420 m ahead left". An Unknown spot shows as "a new spot" (its icon is already on the minimap). The direction is from the skater's heading, in 8 sectors. When an Unknown spot is near, the line stays empty, as before: the player finds it by riding on. When every spot is done, the line reads "All spots done. Free skate!". In a free run, only Unknown spots count as to do.
- **The reach warning** (timed round only): the line adds "Too far for the time left" when `distance * REACH.detour / REACH.speed` plus the challenge time is more than the time left. `REACH.speed` 6.5 m/s and `REACH.detour` 1.25 are first guesses (at 150 s the reach is about 700 m); a playtest tunes them. A ring attempt in progress has its own timer, so it gets no warning. There is no warning in a tour or a free run.
- **The soft round end** (`src/sim/skate/round-end.js`): in the overtime (the time is out, a combo is open), the HUD notice line reads "Time! Land the combo to bank it: N s". When the run ends, the input stops, the line reads "Time! The round is over", ROUND OVER starts, and the skater rolls on. The results screen shows `ROUND_END.hold` (1.5 s of sim time) later. The guide line and the teach card hide in that time.
- **The held key after "Skate again" (audit E1):** not reproduced. A Playwright test holds W from before the end, through the results, and after a replay with Enter and with a click: the skater pushes at once both times. The input keeps held keys through the results screen (only photo mode, the full map and the settings menu clear them). The 20 s stop of run 1 was most likely the Autopilot hold (its lease or its pause), not the game. The test stays as a guard.

Rejected: a longer demo round (it moves the cut, it does not remove it); a timer that pauses near a spot (hard to read); a compass arrow on the screen (a new HUD element in a full phone layout; the minimap already shows the icons).

## 2026-11-23: Share assets: social card, favicon set, and load screen art (#303)

- **Files.** `scripts/brand/share-assets.mjs` makes all of them from the brand files of #300. No image model, 0 credits. Each file has a `<file>.provenance.json` next to it.
  - `public/share/skate-atl-card-1200x630.jpg`: the key art, scaled to 1200 x 675 and cropped to 630 high (15 px off the top, 30 px off the bottom). JPEG quality 88, 170 KB.
  - `public/favicon.svg`, `public/favicon-32.png`, `public/apple-touch-icon.png` (180 x 180): the mark. The mark is the three trail stripes and the S of the logo, cut from the logo SVG with a clip. The full word mark is not legible at 32 px. The Apple icon has a cream background, because iOS fills a transparent icon with black.
  - `public/brand/loader-art.svg`: the logo over a flat skyline of generic towers and the three trail stripes, in the logo style (navy outline, brand colors). The towers do not copy any real building.
- **Why `public/`.** Vite copies `public/` to the site root with no hash in the name. Link preview crawlers and browsers need a stable URL. Files under `assets/` get a hashed name in the build.
- **Absolute URLs.** `og:image` and `twitter:image` use `https://skate-atl.vercel.app`, the production domain of the Vercel project `skate-atl`. If the production domain changes (for example, a city domain), change the URLs in `index.html` and `og:url`.
- **Load screen.** The art replaces the pink "Skate ATL" text title in `#loader`. The bar fill uses the three stripe colors. `src/ui/loader.js` is unchanged: it moves the bar and removes the screen, as before.
- **Not verified.** The link preview check with a card validator on the production URL: this cloud session cannot reach the production host, and the files are not on production before this change merges.

## 2026-11-23: The phone teach card and the button column do not overlap (#347, #245)

At 360 x 740 portrait, the "Dance while you roll" teach card was 208 px wide and covered FULL SCREEN by 1 px (#347). The button column is 10 px from the right edge, and FULL SCREEN is its widest button (about 127 px).

Decision, for a phone in portrait (width 600 px or less):
- The teach card starts 10 px from the left (was 16 px). It keeps 146 px on the right free for the column and an 8 px gap. At 360 px the card is 204 px wide or less.
- At 380 px wide or less, the teach title is 16 px (was 17 px). "Dance while you roll" is then about 158 px wide, so it stays on one line with a margin for other system fonts.

Decision, for a landscape phone (height 500 px or less): the beat pulse was under PHOTO (#245, MOB2-1 P2). It moves to 90 px left of the middle, to the left of the PHOTO and SETTINGS pair. The pair of #277 (no key letters, PHOTO 44 px high, 8 px from the top) was for a width of 740 px or less. At 844 x 390, PHOTO was centered, 36 px high, showed its key letter and sat over the pulse. Now every landscape phone uses the pair.

Verification: a new test in `e2e/phone-layout.spec.js` checks PHOTO, SETTINGS and FULL SCREEN at 360 x 640, iPhone 15, Pixel 7, iPhone 15 landscape and 844 x 390. Each button is 44 px or more and shows no key letter. No button covers the skater buttons, the minimap, the full HUD column, the beat pulse (at 1.6 times its size), the goals or the touch controls. Screenshots: `e2e/__screenshots__/phone-buttons-*.png`.

## 2026-11-14: prop-perf waits for the NPC skater models (#281 follow-up)

`window.__atl.ready` is `true` at module load, so `scripts/prop-perf.mjs` could start a sample before the NPC skater models loaded. In `reports/prop-perf/281-far-trees-low.json`, one spawn run had 52 calls and 179,472 triangles, and the other runs had 50 or 51 calls and about 144k triangles. The prop count was the same.

- `__atl.skaters.settled` is `true` when each NPC skater model has loaded or failed (`loaded + failed === count`). The NPC skater view does not change.
- `scripts/prop-perf.mjs` waits for the NPC skaters before a sample. When `__atl.skaters` is `null`, the script does not wait. An old build has no `settled`, so for that build the script compares `loaded + failed` with `count`. (`?npcs=0` removes only the crowd, which loads no models.)
- Since `757d07c`, the NPC skaters are off by default and `?skaters=1` turns them on. Thus a default run has no NPC skaters, and the wait applies only with `--extra '&skaters=1'`.
- Check, with `node scripts/prop-perf.mjs --quality low --repeat 3 --cams spawn` on one build. Each set of 3 runs gave the same calls and triangles in each run:
  - The #284 build (NPC skaters on by default): 50 calls and 143,680 triangles.
  - `main` after the city-look merge (#304), default (NPC skaters off): 85 calls and 252,910 triangles.
  - The same build with `--extra '&skaters=1'`: 91 calls and 270,892 triangles (`reports/prop-perf/skaters-settled-spawn-low.json`).
  - A before/after run with `&skaters=1` and a `before` build with no `settled` (`53784e1`) sampled both builds, with no timeout.

## 2026-11-23 — Intro and title screen before the first ride (#301)

Code: `src/ui/intro.js` (pure: the plan, the phases intro → title → play, the camera flight and the title camera; Vitest `src/ui/intro.test.js`), `src/ui/front-screen.js` (DOM), and the wiring in `src/main.js`. Playwright: `e2e/intro.spec.js`.

- **Where the page starts.** `introPlan()` decides. `?intro=0` and `?autopilot=1` go to the game. `?intro=1` plays the intro. `?intro=title` shows the title screen. Without a flag: a first visit plays the intro; a return visit (`localStorage` key `atl.intro.v1` is `"1"`) shows the title screen. The key is set when the title screen shows.
- **WebDriver goes to the game.** A browser with `navigator.webdriver` (Playwright: the e2e suite, the playtests, the autopilot, the perf runs) starts in the game without a flag, the same as `factsMode()` does for the fact cards. Reason: about 60 spec files and 5 scripts start a run at once; a flag in each is easy to forget, and a missed flag makes a test wait on a title screen. `?intro=0` still works and is the documented flag for a real browser. `?intro=1` turns the intro on under WebDriver (the intro spec uses it).
- **No added load time.** The intro starts at the first game frame, when the loader hides. Before that frame the game loads the level and the physics, as before. The skater GLB, the cars, the people, the landmark GLBs and the other late loads (#187) arrive during the intro and the title screen. The first frame mark (`atl:first-frame`) does not move.
- **The intro.** The logo (`assets/brand/logo/skate-atl-logo.svg`, PR #306) fades in over a 9 s camera flight along the longest trail strip of the level: on BeltLine Eastside, the Eastside Trail from the north end to the south, 16 m over the trail, 6 m to the side, at 14 m/s. The flight is the real level, not a video. Any key, click, tap or pad button skips to the title screen.
- **The title screen.** The camera circles the skater at the spawn at 0.12 rad/s, so the skater select shows the choice. "Press any key" (keyboard) or "Tap to start" (touch screen), the existing skater select (`#skater-select` moves into the title screen and back to `body` at play), and a SETTINGS button that opens the settings menu. The O key opens the settings menu too; modifier keys, Tab, Escape and held keys do not start the game. A click on a button does not start the game. The digit keys 1 and 2 select a skater from the keyboard (`aria-keyshortcuts` on each skater button). During the intro every new key skips, but only the keys that start the game lose their browser action, so F5 and Ctrl+R still reload. The shadow box follows the target of the intro camera.
- **The world during the front screens.** The crowd, the walkers and the traffic move. The skater gets no input. The goals, the timer, the lessons (#76) and the landmarks (#219) wait. The key handler takes the keys in the capture phase, so the game input, photo mode and the map do not see them. The music starts at the first gesture (browser audio rule); the count-in starts at play. At play the run resets (`resetSkater()`), so the timer starts at the first game frame.
- **Reduced motion.** With `prefers-reduced-motion` (or the Reduce motion setting) the flight does not play: the plan starts on the title screen, the title camera does not turn, the logo shows at once and the prompt does not pulse.
- **The game UI hides** under the front screens with one CSS rule on `body.front-open`. The ODbL attribution stays on screen.
- **Not done:** no person played the intro; no real phone or GPU; the pad press is a poll of `navigator.getGamepads()` with no test (no pad in the container). The intro has no music cue of its own.

## 2026-11-23: Calm traffic with no collision (#261)

Owner decision (William, 2026-11-23, on #261): calm traffic with no collision. This entry replaces the traffic policy of two older entries: the "no traffic" rule of "The first real block from geodata (M1-03)" (2026-11-01), and "traffic lane following (IDM)" (2026-11-05). It also replaces the "Collision" rule of "Parked cars and calm traffic (#132)" for moving cars.

**Rule.**
- Cars still move on the main streets (the IDM traffic in `src/sim/cars.js` and `src/sim/traffic/traffic.js`).
- A car slows and stops for the skater in its lane ahead or on a crosswalk ahead. It waits, and then goes on. No car move brings a car body nearer than 2 m to her (as before).
- A contact with a moving car never knocks the skater down (no bail) and never stops her (no bonk). A car never pins her (#285, as before).
- Parked cars do not change: they are solid, as a wall or a planter.
- AGENTS.md states the rule.

**How.**
- `carGroundSampler()` marks a moving car sample `soft: true`. Parked car samples do not change.
- The skater controller (`src/sim/skate/controller.js`) finds the wall as before. When the wall is soft, `softSlideVelocity()` replaces the bonk: she glances off along the car face. On a graze she keeps all her speed. On a head-on hit she keeps `SKATE.softWallKeep` (0.5) of it. If the first way along the face is blocked, she tries the other way. If both ways are blocked (a car corner, or a passage that the car closes), `softCandidates()` tries ways out away from the car: 30 and 60 degrees off the face on each side, then straight back, with `softWallKeep` of her speed. When the nearest wall is a hard wall and its slide is blocked, a moving car in reach is the soft wall. When no way out is clear in a tick, she holds her place with no bonk, and the car crawls away from her (#285). A moving car never gives a bonk. The same rule applies in the air (review fix, 2026-11-23).
- `stepSkater()` counts `stats.bonks` and `stats.slides`, so a test can see each contact.
- We did not make the cars "not solid". A skater who goes through a car body looks broken (#285).

**Tests.**
- Vitest, `src/sim/traffic/traffic.test.js`, "calm traffic with no collision (#261)": a car yields to (and stops for) a skater who rides into the street ahead of it, and she crosses with no bonk and no fall; head-on into the side of a sedan, a van and a bus: no bonk, no fall, at least `softWallKeep` of her speed kept, body out of the car; a jump into the side of a car: an air glance and a rolling landing; a moving car sample is soft, a parked one is not. "a moving car never stops the skater (#261 review)": a roll at a sedan corner from 12 angles (10 to 80 degrees) gives no bonk; a 0.64 m slot between two walls that ends at a car side gives no bonk, and she goes back up the slot; a parked car still bonks. The parked-car bonk test and the #285 pin tests still pass.
- Playwright, `e2e/traffic-calm.spec.js` (BeltLine level, headless Chromium): the skater starts 45 m ahead of a sedan in its lane and pushes toward it for 14 s. Measured: the car yields and stops at tick 180, she touches its front at tick 190 (nearest gap 0.48 m) at 11.9 m/s, glances off at 6.3 m/s or more, and is out of the 2 m circle at tick 215. Bonks in the contact 0, falls 0, bails 0. Screenshots: `reports/traffic-calm-261/1-car-stops.png`, `2-contact.png` (the game paused on the contact tick), `3-after-contact.png`.

**Limits.**
- Past the car the skater can still bonk on a level wall (in the Playwright ride she glances to the sidewalk and stops at a tree trunk). Walls are not part of this rule.
- A head-on glance halves her speed and turns her along the car face. Real skaters must review this feel before release (AGENTS.md).

## 2026-11-23: Two playtest toggles in the trick input prototype (#326)

The automated playtest 1 of `prototypes/trick-input/` found two risks (`prototypes/trick-input/REPORT.md`): carves on A/D leak into Left/Right tricks (11.3% on the keyboard, target under 5%), and short phone flicks under 24 px resolve as taps (82.8% tricks as wanted on the phone). The owner chose:

- **Carve guard as a toggle, then test.** Key 6 (or `?carveGuard`): a left or right that is still held and started more than 100 ms before the press does not count. It is off by default; the GDD rule (R3) does not change. In the synthetic model it lowers the keyboard leak only to 9.5% and drops the tricks as wanted to 82.5%. The human playtest tries both settings and the data decides.
- **Keep `flickMin` 24 px, add 16 px as a toggle.** Key 5 (or `?shortFlick`). In the model, 16 px gives 92.9% tricks as wanted on the phone. The human playtest tries both on a real phone.

Correction (PR 351 review): the bots counted a phone grind flick that resolves after the snap as a miss. With the fix, the phone gives 90.3% tricks as wanted at 24 px and 95.9% at 16 px. The two toggles stay as the owner chose.

Neither toggle goes into `src/` before the playtest verdict.

## 2026-11-23: Content checklist by an agent, real skater review for Version 1 (#22)

- Owner decision on #22: for the City pitch, an agent fills `docs/review/content-checklist.md` against the 5 political rules in `AGENTS.md`, and the owner reviews it. The real skater review (`docs/review/skater-review.md`) stays open for v1.0.0.
- Result on `main` at `82b84e1`: 24 checks, 20 pass, 3 flagged, 1 open. Flags: #353 (the first load can show a dark, rainy night; the clock uses the device time zone), #354 (the New Realm Brewing card names beer and spirits), #261 (traffic, open before; owner decision 2026-11-23: calm traffic with no collision, changed in another PR).
- This review changes no code.

## 2026-11-23: Test scope for a PR and for main

**Decision (owner, 2026-11-23).** A PR runs the full Vitest suite and only the Playwright specs that it adds or touches. The full Playwright suite (about 290 tests) runs once on `main` after a group of merges, before an Autopilot playtest. Two full Playwright suites never run at the same time.

**Why.** On 2026-11-23, 4 ship-it agents each started the full suite at the same time. The load average went to 100 and more, the runs did not finish in 2 hours, and most failures were timeouts from the load. The Playwright suite is the regression gate. The Autopilot playtest is an AI agent that plays the game and finds play problems that no test predicts. The two checks do not replace each other.

## 2026-11-24: The first load is a clear afternoon in Atlanta (#353)

**Decision (owner, 2026-11-24).** With no `?time` and no `?weather` in the URL, the level loads in clear weather at 14:00, on today's date in Atlanta. Every first load at the City pitch shows the city at its best, with the same look on each computer.

- The rule is in `weatherClock()` (`src/render/weather-view.js`, `FIRST_LOAD = { hour: 14, weather: "clear" }`).
- The real clock stays as an option: `?time=now` uses the Atlanta time (America/New_York, `atlantaTime()` in `src/sim/weather.js`), not the time zone of the device. The date is the Atlanta date too.
- The seasonal weather draw stays as an option: `?weather=auto`.
- `?date`, `?time=HH.HH`, `?weather=clear|clouds|rain|storm` and `?timescale` do not change.
- At 14:00 the sun is more than 20 degrees up on every day of the year in Atlanta (Vitest).

**Tests.** Vitest `src/render/weather-view.test.js`: the Atlanta date and hour for the #353 case (19:50 UTC is 14:50 in Atlanta), daylight saving, the first load on 3 dates, the sun, rain and wet street on 53 days of the year, `?time=now&weather=auto`, and a bad `?time`. Playwright `e2e/first-load.spec.js`: a load of `/` with no parameters gives `clear`, hour 14, sun elevation more than 20 degrees, no rain, a dry street. Screenshot: `e2e/__screenshots__/first-load-default.png`.

**Rejected.** The real Atlanta time with clear weather and only daylight hours (a night demo still needs a clamp, and the look changes with the hour of the pitch); the real Atlanta time with night allowed (the toon look reads near-black at night, 2026-11-04).

## 2026-11-24: Story cards name no alcohol (#354)

**Decision (owner, 2026-11-24).** A landmark story card does not name alcohol. This is the same rule as the shop signs (`NAME_DENY` in `src/level/geo/shop-signs.js`), for the all-ages audience of an official City game.

- New Realm Brewing, fact 3, is now: "New Realm has a full food menu and hosts trivia, vintage market pop-ups and live music four days a week." The source does not change (Atlanta BeltLine, Inc., https://beltline.org/blog/the-beltline-from-above/). The quote in `docs/research/2026-11-10-landmark-facts.md` leaves out the first clause, which names alcohol.
- The landmark name "New Realm Brewing" stays. It is the real name of the place.
- Only the card text and data change. The card component does not change (#220 changes it).

**Tests.** `npm run validate:landmarks` passes. Playwright `e2e/first-load.spec.js` claims the spot, opens its card on the full map, and checks the new text and that no fact of the spot names beer, spirits, wine, liquor or a cocktail. Screenshot: `e2e/__screenshots__/first-load-new-realm-card.png`.

**Rejected.** The shorter text "New Realm hosts trivia, vintage market pop-ups and live music." (it drops the food menu, a neutral fact from the same quote); keeping "beer and spirits".

## 2026-11-24 — Claim targets: the grind curb, the goal line, the skatepark pad (#264, #365)

**#365, owner decision (AskUserQuestion, 2026-11-24): the skatepark combo zone is the whole pad plus 2 m, and the game draws it.** Before, the zone was a 10 m circle at (272.3, -1.5), the east half of the pad, and nothing showed it. A 5,034 point combo that ended at the west end of the rail lane banked but did not claim (Autopilot run 20261124-094156). Options that the owner did not choose: keep the 10 m circle and show it; one 17 m circle over the pad (it runs off the pad onto the paths).

- Data: a combo zone can name an area of the spot's footprint: `"zone": { "x", "z", "r", "area": "skatepark:h4w-skatepark", "margin": 2 }`. The zone is the area outline plus `margin` m (`inZone` in `src/sim/landmarks.js`). `x`, `z` stay the target point of the guide line (the pad center), and `r` (19) the reach of the zone. The validator accepts an area zone for a skate spot only, the area must be in its footprint, the margin 0 to 4 m, and `r` must reach every corner plus the margin.
- Render: the ring of an area zone is a rounded rectangle on the zone edge (the corner radius is the margin), with the inner line 1 m inside: the double ring of a combo, in the same instanced mesh and draw call (`src/render/landmark-rings.js`, `rectPoint`).

**#264: the grind target.** Near a Found grind claim (in a mode with claims, within zone r + 30 m of its zone), a gold tube with an ink shell lies on the part of the named rail or curb that counts (within zone r + meters of the zone center), with a 1.4 m post at each end. It is brighter and does not pulse while the skater grinds that feature. 2 draw calls while it shows (1 in the pbr look, no ink), 0 otherwise. `src/render/claim-target-math.js` (pure), `src/render/claim-target.js`.

**#264: the goal line follows the challenge in progress.** `landmarkView` gives each spot `active` (a line attempt, a grind on its feature, the air of a gap from its zone, an open combo with its last link in its zone) and `grindMeters`. `goalLine` puts an active spot before the nearer ones, and a grind adds "Grind 6 of 15 m".

**#264: a dance that does not count says why.** A new dance press that starts no dance sets `skater.refused = { reason, seq }` (`air`, `grind`, `slow`). The HUD shows a short line in the move name place for 1.4 s: "Dance on the ground, not in the air", "Dance after the grind", "Roll faster to dance".

## 2026-11-24: Landmark story cards, results row and Reset progress (#220)

The story card of a landmark is one markup for the full map and the results screen: the full map panel of `src/ui/landmark-guide.js` with the class `is-story`. The model is `storyCardModel()` in `src/landmarks/story-card.js` (pure, Vitest). The look is `src/ui/story-card.css`.

- **Card art.** Each spot has an in-game render, 640 x 360 JPEG, in `public/landmark-cards/`. The cameras are data in `src/landmarks/card-art.js` (a rule for each kind, and tuned changes for some spots). `scripts/card-art.mjs` makes all the renders again from a running dev server, in the day pbr look (June 21, 13:30, clear, high tier, no challenge rings, no governor). It writes `provenance.json` with the commit, the cameras and the date. A Vitest test fails when the cameras in the provenance are not the cameras of the module, so the shipped renders always come from the script. The `/ux-design` skill was not available to this session; the layout follows the GDD "Story card" section.
- **"NEW" stamp.** A card has the stamp when this run claimed the spot for the first time in the save (the run record, `run.claimed[].first`). This is true on the results screen and on the full map. After the next run starts, the stamp goes.
- **Results row.** The row lists only the spots that this run claimed, in claim order. An edge marker that this run found is not in the row, because a find is not a claim. A tap, a click, Enter or Space opens the card in a view over the results. Escape, the close button or a tap outside closes it. Enter does not start a new run while the card is open.
- **Foil edge.** A hard spot gets a moving gradient border. It stops with `prefers-reduced-motion` and with the "Reduce motion" choice of the settings menu.
- **Short screens.** At a height of 500 px or less (a phone in landscape), the card turns on its side: the art at the left and the facts at the right. A 3:4 card in that height is too small to read.
- **Reset progress.** The settings menu has a "Progress" group with "Reset progress". A second modal dialog asks first, with the focus on Cancel. Cancel or Escape changes nothing. Reset clears the found and claimed spots of every level in the save and keeps the unlocked outfits (the existing `resetLandmarkSave()`). When the storage does not keep the progress, the group shows "Progress is not saved in this browser."

## 2026-11-24: Coast to push fade is 0.15 s; the Autopilot can open the intro (#363, #364)

**#363.** The coast -> push fade changes from 0.12 s to 0.15 s (`src/render/skater-anim.js`, `FADES`).

- Cause. Marcus's push clip starts at a pose far from his coast pose. At push time 0, his left knee (`mixamorigLeftLeg`) is 0.56 to 0.68 rad from every coast pose. Nia's left knee is 0.11 to 0.13 rad from hers. The fade is a smoothstep: its largest weight step in one frame is 1.5 x (1/60) / fade. With a 0.12 s fade that step is 0.21, so the fade turns Marcus's knee 0.12 to 0.14 rad in one frame, and the push clip adds its own knee turn. The measured worst frame was 0.151 to 0.170 rad. Marcus's push clip by itself turns 0.148 rad per frame.
- The coast plays in phase with the beat clock, so the turn depends on the time of the press. The contact sheets before `popCheck()` set that time, so `e2e/skater-blend.spec.js` failed on each run (0.1653 rad), while `popCheck()` alone passed (0.1518 rad).
- The limit of the test (0.1601 rad) was not the cause. It comes from Marcus's idle clip (a right forearm turn of 0.1525 rad x 1.05). The pop is real: the fade turned the knee faster than the push clip does.
- Other fixes that were tried: a later push start time (0.27 s to 1.13 s) makes the arms pop more (to 0.23 rad). A rebuild of Marcus's push clip needs Blender and an art review; this session has no Blender.
- Result with 0.15 s, at all coast phases: Marcus 0.135 rad, Nia 0.101 rad (was 0.126 rad). Both are less than the push clip by itself. The push shows 30 ms later. The game sim (speed, push impulse) does not change.
- `popCheck()` in `src/viewer/anim-lab.js` now checks the coast -> push changes at 8 phases of the coast loop, so the result does not depend on the earlier sheets. With the fix the spec measures Marcus 0.137 rad and Nia 0.110 rad.
- The 8-phase sweep also found an older pop: Marcus's idle clip has a fast right forearm turn, and at some phases the idle -> coast fade gives 0.170 rad. Owner decision (2026-11-24): `popCheck()` checks idle -> coast at one phase, as before, and #369 rebuilds Marcus's idle clip.

**#364.** `introPlan()` (`src/ui/intro.js`) reads `?intro=1` and `?intro=title` before `?autopilot=1`. `?autopilot=1` alone still starts in play. `?intro=0`, reduced motion, a non-geodata level, and a non-follow view still apply.

## 2026-11-24: City pitch update, one-pager and demo script (#258)

Owner decisions on 2026-11-24 (AskUserQuestion):

- **PR 45.** A new PR to `main` adds the pitch document of PR 45 in `docs/pitch/` and updates it. The PR 45 branch has no merge base with `main`. After the merge, the owner closes PR 45 as superseded. The first commit adds the PR 45 text without changes, so the diff of the update is easy to read.
- **First reader.** The Mayor's Office of Technology and Innovation (OTI). The one-pager and the demo script have the OTI tone: youth esports labs, open data, no data risk.
- **The "first" claim.** Public text says "We found no other US city with an official video game." The claim stays in the "Not verified" list.
- **Demo device.** A laptop on the projector, and a phone for a 30 s touch demo at the end.

Files: `docs/pitch/2026-11-01-official-game-of-atlanta.md` (new section 1.1 "What a person can play today", section 4.0 with the 13 spots and the 3 open data cards of the Eastside level, updated sections 6 to 10, new section 11 with the screenshots), `docs/pitch/one-pager.md`, `docs/pitch/demo-script.md`, `docs/pitch/screenshots/`.

- The screenshots come from the production URL with headless Chromium on SwiftShader, with `weather=clear&time=14` (the #353 default now) and `teach=0`. They were taken before #220 merged, so they show no story card art.
- The demo URL uses `travel=1` for one fast travel from the full map. Fast travel is off in a normal production visit.
- Before the demo, "Reset progress" in the settings menu (#220) clears the spots that a rehearsal found or claimed, so the Found and Claimed banners show again.
- A story card shows only after a claim. If the skatepark combo does not land, the demo opens the Freedom Parkway Bridge card (claimed in the first stop).
- Nobody was contacted. Contact with a City office waits for the owner's approval.

## 2026-11-24: Deploy smoke test, and no route from agenticatl.ai (#23)

**Decision (owner, 2026-11-24).** Skate ATL and agenticatl.ai (the open-data-atl site) are separate products. The site does not host the game at a route, and the game and the site do not link to each other. The "link from the site" item of #23 is cancelled.

- The fact cards linked to agenticatl.ai dataset pages and called its API. #372 removed this on 2026-11-25 (see the 2026-11-03 fact card entry).
- The static Open Graph card (#303) closes the share card item of #23. The per-run card with the score and the neighborhood moves to #373.
- `e2e-smoke/production.spec.js` checks a deployed build: the headers, the Open Graph card (the tags, the public 1200x630 image, a rendered preview), and that the game draws frames with no page error. It runs with `playwright.smoke.config.js` against `SMOKE_URL` (default `https://skate-atl.vercel.app`), not against the dev server, so the default Playwright suite does not include it.
- The `smoke` job of the deploy workflow runs it after each deploy against the new URL. A preview with Vercel Deployment Protection (HTTP 401 or 403, or a 302 or 307 redirect to the Vercel login) skips the test with a note; production must answer 200.

## 2026-11-24: Landmark claim effects (#221)

The claim effects are in `src/landmarks/claim-fx.js` (pure, Vitest) and `src/render/landmark-rim.js`. The burst and the petals are particles of the #113 effects layer (`effects.burst()`); their tier rows `claim` and `petals` are in `EFFECT_TIERS` (`src/render/effects/fx.js`), so `prefers-reduced-motion`, the "Reduce motion" setting and `?fx=0` turn them off with every other effect.

- **Burst.** A ring decal (1.6 m) and a star decal (1.0 m) flat on the ground at the feet, 0.4 s, in the district accent of the effects layer. High: star and ring, and only the star core is over the day bloom threshold. Phone: the ring only, no core.
- **Low tier.** The GDD says "Phone: ring only. Low: no bloom." Art direction section 11 and the effects layer keep every effect off on the low tier, and their tests check it. So the burst and the petals are off on low too. On low the challenge ring still turns gold and fades on a claim (#219), so the claim keeps a visible moment. The owner confirmed this choice on 2026-11-24.
- **Petals.** 16 on high, 8 on phone, none on low. Billboards in dogwood pink `#c98fa6`, scaled to the body emissive (0.8, under the 0.92 night bloom threshold), start 2.2 to 3 m over the skater and fall for 1 s. The same claim tick gives the same petals.
- **Rim.** High tier only, and not with `?fx=0`. Reduced motion keeps it, because it does not move (GDD R-1 does not list it). It shows on a building spot that is Found and not yet Claimed: it points the player to a spot to claim, and it goes when the spot is claimed. It is an additive fresnel band 0.15 m outside the walls of the OSM footprint, opacity 0.35 at most, warm `#ffb36b` at the body emissive. It fades in from a sun elevation of -1 to 3 degrees and out from 10 to 16 degrees. One merged mesh: 1 draw call while it shows, 0 otherwise.
- **Reduced motion.** No burst, no petals, no icon pulse. The challenge ring fades in 0.3 s in place of the burst (#219, `claimFade()`).
- **Map pulse.** The pulse of a newly claimed icon on the minimap and the full map shipped with #218 (`pulseAt()`); this change does not touch it.

## 2026-11-24: Marcus's idle drum hits are slower; the pop check samples all idle phases (#369)

- Cause. Marcus's idle (the drum count in `scripts/blender/skater_anim_v3.py`) sprang back after each hit in 4 clip frames, and the second hit of beat 4 swung down in 4 clip frames. In the game the right forearm turned up to 0.153 rad in one frame. The idle -> coast fade added the pose gap on top: 0.170 to 0.174 rad at some beat phases, over the 0.160 rad limit of the pop check.
- Fix. The spring back takes 7 frames, and the second hit of beat 4 comes at frame 20 of the beat (was 16), from a rest at 0.2 of a hit. The hits stay on the beat. The fastest bone turn is now 0.076 rad per frame. Only the idle clip of `skater.glb` and `skater-1024.glb` changed (rebuilt with Blender 5.2.3 in the cloud container from `assets/skaters/marcus/source/marcus-forward.blend`, then grafted).
- A longer idle fade was not used: 0.6 s was necessary, and a start from a stop is slower for both skaters.
- Owner art review (2026-11-24): approved. The other options were a 6-frame spring back (sharper) or an 8-frame spring back (softer, but the toe-stop tap lets go in 4 frames).
- `popCheck()` (`src/viewer/anim-lab.js`) now runs the whole script in 48 passes, at equal steps of the idle loop (and 24 steps of the coast loop). With 16 passes (9-frame steps) the check missed the old pop. Before the fix, Marcus failed at 0.173 rad. After it, the worst change is the push at 0.137 rad.
- Evidence: `docs/characters/idle-369/`. Tool: `scripts/assets/clip-speed.mjs` measures the fastest bone turns of a clip in rad per game frame.

## 2026-11-24: Content checklist updated to main for v0.9.0 (#22)

An agent updated `docs/review/content-checklist.md` to `main` at `087a8a8`. The checklist still waits for the owner review. The agent does not give the owner verdict.

- The 3 flags of 2026-11-23 are fixed. The agent checked the code and the data on `main`: #353 (PR 366, `FIRST_LOAD` in `src/render/weather-view.js`, a load gave clear weather at hour 14), #354 (PR 366, New Realm fact 3 names no alcohol), #261 (PR 360, a moving car is a soft wall in `src/sim/skate/controller.js`).
- 14 new rows check the content of PRs 350, 358, 359, 367, 368, 371, 376 and 378. Counts: 38 rows, 37 pass, 0 flagged, 1 open (the real skater review, Version 1).
- All 65 story card facts and all 3 open data fact cards have a source. 28 of 29 source URLs return HTTP 200; `poncecitymarket.com/history/` returns 403 to a script.
- 5 new notes for the owner (N5 to N9): the "Stone Mountain Trail Bridge Hop" gap label, the New Realm source page that names beer and spirits, a change note in the pitch that names beer and spirits, 2 Freedom Parkway Bridge facts with a park conservancy source, and the old counts in the pitch docs.
- `docs/review/screenshots/capture.cjs` takes the port from `PORT`, logs the weather of the load, and adds the results row, 2 story cards, Tour mode and the title screen. `night-default.jpg` is removed, because the first load is no longer a night.

## 2026-11-25: Trick input prototype: the axis rule is the default (#326)

- Problem. The automated playtest of the trick input prototype missed 2 keyboard targets: tricks as wanted 88.8% (target 90% or more) and unwanted Left/Right from carves 11.3% (target under 5%). The gamepad carve leak was 6.4%.
- Cause. 2 causes in the R3 rule. (1) A player who presses a direction 150 to 300 ms before TRICK and holds it gets the neutral trick, because the start is older than `dirBefore`. (2) R3 uses only the newest start event, so a carve (A or D) that starts after an intended up or down takes the trick.
- The carve guard (toggle 6) does not fix it. A sweep of its threshold: 0.05 s gives keyboard 70.9% as wanted and 7.8% leak; 0.10 s gives 82.5% and 9.5%; 0.15 s and more does nothing (the same as `dirBefore`). Gamepad: 0.10 s gives 84.9% and 6.4%. The guard also blocks intended left and right that the player holds early.
- Fix. The axis rule (GDD R3a): an up or down still held at the press counts up to `udHold` (0.3 s), and an up or down beats a left or right when both are fresh. The input keeps a short history of start events (`dirHist`). Left and right keep the R3 window.
- Result (seed 11, mean of 5 synthetic players). Keyboard: 88.8% to 90.7% as wanted, unwanted Up 2.9% to 3.5%, carve leak 11.3% to 7.1%. Gamepad: 92.1% to 93.1%, carve leak 6.4% to 5.3%. On 20 more seeds: keyboard 90.2% to 91.4%, leak 9.1% to 6.0%.
- Not met. The carve leak target (under 5%) is still missed on the keyboard and the gamepad. In the bot model a carve and an intended left or right differ only in their timing spread, so a timing window cannot separate them. A narrower left/right window meets the leak target but drops the tricks as wanted under 90% (for example `dirBefore` 0.20, `lrBefore` 0.13, `lrAfter` 0.05: keyboard 88.0%, Up 6.2%, leak 4.9%).
- Owner choice (2026-11-25): make the axis rule the default for the human playtest, with toggle 7 (`?gddRule`) to turn it off. The human playtest measures both rules. The verdict stays pending.

## 2026-11-25: Trick input prototype: an Autopilot playtest as extra evidence (#326)

- Owner choice (2026-11-25): run an Autopilot playtest of the trick input prototype now. It is extra evidence only. The human playtest (5 or more players) stays the gate for PROCEED, PIVOT, or KILL, and #327 to #344 still wait for it.
- The prototype gets its own copy of the Autopilot bridge (`prototypes/trick-input/src/autopilot/`), because a prototype never imports `src/`. As in the game, it connects only in the dev server and only with `?autopilot=1`.
- An intent log (`prototypes/trick-input/src/intent.js`) lets the agent say the trick it wants before each press. The page pairs it with the result and gives the 3 metrics with the same definitions as the synthetic players, so the numbers of the bots, Autopilot, and the humans can be compared.
- A cloud session cannot run Autopilot (no Jev decision model key and no Anthropic API key). The owner runs it on their computer with `AUTOPILOT_SHARE=0`. The steps and the request text are in `prototypes/trick-input/REPORT.md`, "Autopilot playtest kit".


## 2026-11-25: Autopilot bridge: 6 review fixes from the fork, and the rc export rule (#386)

Both bridge copies (`src/autopilot/autopilot-bridge.js` and `prototypes/trick-input/src/autopilot/autopilot-bridge.js`) are now the fork file `plugin/threejs/autopilot-bridge.js` at commit `53e31d1` (`William-Hill/autopilot`, the squash merge of William-Hill/autopilot#4). The fork commit fixes the 6 CodeRabbit findings of PR 385. The copies differ only in their headers.

- Remote calls (`rc`). A path goes through own properties only. A path with `__proto__`, `prototype`, or `constructor` fails, and an inherited name fails (status 403). A call calls an own function of the object only. A write needs the game export in the new `rcWritable` hook, as `"object.property"`. The default is no write.
- The answer to a request goes only to the socket that sent the request. A late close of an old socket does not change the new socket.
- A tap in flight is an input owner, so `release_all`, a lost agent, and `close()` release it.
- A press of a virtual stick stays until the game reads the pad once (or for 1 s). Holds and releases do not change.
- When one owner of a pad button or stick lets go and another owner remains, the pad takes the value of the newest remaining owner (a Codex review finding on William-Hill/autopilot#4).
- A physical key has a set of owners. It goes up only when its last owner lets go (for example, a hold of `steerLeft` and a tap of `A` on `KeyA`).
- `close()` rejects the operations that still wait (a `watch`, a tap, a hook frame). An operation that ended before the close keeps its result.
- The fork now also has the change of `aa58a905` (a failed connect keeps the holds of a running move hook). Before, only the copy here had it.
- The registered objects do not change: the game registers `atl`, and the prototype registers `playtest`. Neither writes through `rc`, so neither sets `rcWritable`. The calls `playtest.intend`, `playtest.metrics`, and `playtest.rows(offset, limit)` are own functions, so they work.
- Evidence: the fork Node tests (48 pass, 6 new), the root Vitest suite, the prototype Vitest suite, and `e2e/autopilot-agent.spec.js`. That spec connects the bridge to a small local WebSocket server (`e2e/ws-agent.js`) and checks the hello frame and the `rc` paths on both pages.

## 2026-11-26: Autopilot bridge: 8 more review fixes from the fork (#388)

Both bridge copies are the fork file `plugin/threejs/autopilot-bridge.js` at `d62ed02` (the squash merge of William-Hill/autopilot#5), with the fixes for the 8 CodeRabbit findings of PR 387. The fork has a test for each fix. The `rc` uses of the game (`atl`) and of the trick input prototype (`playtest`) do not change.

- `connect()` keeps a socket that is open or opening. A new socket comes only after the old socket closes, so `close()` always closes the live socket.
- A `move` without a move hook holds its keys as its own owner. Two such moves that hold W at the same time each let go of their own hold only.
- A `move` checks every `moveKeys` name before a key goes down, and lets go of its keys if it fails.
- `close()` ends a `move` without a move hook that still waits, with the error 410.
- `watch` compares a turn by the short way: 179.8 to -179.8 degrees is a turn of 0.4 degrees.
- An `rc` path with `__proto__`, `prototype`, or `constructor` fails with 403 before any lookup, also after a missing part.
- An `rc` write never writes a property name with `.` or `:`.
- `record` start checks the picture canvas before the recording starts.

## 2026-11-26: Autopilot bridge: keySpec reads own entries only (#391)

Both bridge copies are the fork file `plugin/threejs/autopilot-bridge.js` at `4153ef7` (the squash merge of William-Hill/autopilot#6), with one more fix from the review of PR 389. `keySpec()` and `legacyKeyCode()` read their key tables through own entries only. An inherited name such as `constructor` or `toString` is no key, so a `move` with that name in `moveKeys` and an agent `key` request with that name fail before any input goes out. The fork has a test for it.

## 2026-11-26: Trick input: PROCEED on the Autopilot evidence; the human playtest is deferred (#326)

- Owner choice (2026-11-26): defer the human playtest and use the Autopilot runs of 2026-11-26 as the gate for #326. The verdict is PROCEED. This replaces the gate rule of the 2026-11-25 entry ("an Autopilot playtest as extra evidence").
- Evidence: Autopilot met the 3 input targets with both rules (axis rule 99.0% as wanted, 0.0% Up from push, 1.1% L/R from carves; GDD rule 99.6%, 0.0%, 0.9%). See `prototypes/trick-input/REPORT.md`, "Autopilot playtest kit".
- Open risk: the agent plays with fixed timing, not human timing. The synthetic players predict a 7.1% carve leak on the keyboard with the axis rule, over the 5% target. No run measured the time of a new player to the first 3-link combo. The human playtest must measure both before release.
- #327 to #344 can start. The human playtest stays on the checklist in `prototypes/trick-input/REPORT.md`, for a later date.

## 2026-11-26: Trick HUD UX spec (#330)

- The UX spec for the trick HUD is `docs/ux/trick-hud.md`. Wave 2 (#335, #336, #337, #338, #342, then #331) builds the HUD from it. The `/ux-design` skill is not installed in the cloud session, so the spec follows the sections of that skill.
- The trick line keeps the place of the present combo line (`#hud-combo`, top left). The live trick, the landing tags (PERFECT, GOOD, WOBBLE), and the "BUSY" cue use the place of the present move flash (`#hud-tag`).
- The fold of older links is "+2" at the start of the line (GDD). It replaces the "… a + b (4)" form of #269. The multiplier moves to the end of the trick line; the pending line shows the points only.
- The manual bar zones get a pattern each (solid, horizontal lines, hatching). The prototype grayscale screenshot shows the safe and warning zones with almost the same gray. The marker pulse is 2 Hz (the prototype blinks at 4 Hz, over the 3 flashes per second limit). With reduced motion the bar stays at a fixed place and does not pulse.
- The phone flick ring keeps the 4 arrows at the button. The trick names go in a flick card away from the thumb: above the buttons in portrait, to their left in landscape (above them it would cover the landscape minimap).
- The game has no pause menu, so the trick list is its own dialog (key T, a TRICKS button, a button in the settings dialog). It pauses the game as the settings dialog does.
- The open questions (the gamepad button for the trick list, a GDD conflict on directions in one-button mode, the grind balance place, and more) are in section 12 of the spec.
- Owner choices (2026-11-26, all the recommended option): the gamepad View/Back button (standard button 8) opens the trick list; the trick list is its own dialog; in one-button mode the direction is not read (GDD R12.1 fixed to agree with the Edge Cases and the criteria); the flick card shows the names away from the thumb.
- Review fix (PR #395, Codex): the "BUSY" cue replaces the dance chip for 600 ms. Before, the rule that a trick in progress keeps E2 blocked the cue, because the ignored press always comes during a dance.

## 2026-11-26: Trick input: the air turn rate is 6 rad/s, so that spins can pay (#344, Q5)

- Owner choice (2026-11-26): raise `SKATE.airTurnRate` from 3 to 6 rad/s (the knob maximum). The spin points of F3 stay.
- Data. Playtest 1 (#326) has no air time or turn data: the prototype has its own greybox skater, and the Autopilot runs did not log the air. So the sim measured the production controller in the Eastside skatepark (`src/sim/skate/air-turn-344.test.js`). Air times: a hop on flat ground 0.5 s; the kicker 0.38 s at 8 m/s, 0.48 s at 10 m/s, 0.55 s at 11 m/s, 0.60 s at 12 m/s; the vert quarter pipe 0.18 s at 9 m/s, 0.38 s at 10 m/s, 0.53 s at 11 m/s, 0.67 s at 12 m/s. The 0.9 s vert air of the GDD is not in the present park.
- At 3 rad/s a half turn needs 1.05 s of air, so no air in the park paid a spin. At 6 rad/s a half turn needs 0.52 s. A kicker or a vert air at 11 m/s or more, with steer held for the whole air, turns one half turn (40 points). A hop on flat ground turns about 172 degrees, so it does not pay. Two half turns (1.05 s) stay out of reach in the present park.
- Effect on the feel: the air turn changes the skater yaw only. The landing sets the yaw to the travel direction (`stepAir` in `controller.js`), so the rate does not change the path. The air spin looks two times faster.
- The GDD (R4, F3, Q5) has the new values. The practical maximum of F3 is now 200 + 120 + 90 + 40 = 450 (vert air, direction grab, full hold, one half turn).

## 2026-11-26: Trick input: the fresh direction rule in the production input (#341)

- The input frame has the direction contract of `docs/gdd/trick-input.md` (Interactions): `t`, `dir`, `lastDir`, `lastDirAt`, `lastDirHeld`, `dirHist`, and `balance`. `src/input/direction.js` has the contract and the rule. The sim (lane A) calls `resolvePress(t, dirHist, knobs)` at the press frame and `resolvePending()` on the next frames.
- The rule reads `dirHist`, not only `lastDir` and `lastDirAt`: the axis rule (R3a) needs the release times. With the R3 rule only (toggle 7, `trickKnobs({ r3Only: true })`) the rule uses the newest start event only, which is the same as a rule on `lastDir` and `lastDirAt`.
- The knobs of the input (`dirBefore`, `dirAfter`, `udHold`, `udFirst`, `stickThreshold`, `flickMin`, `flickMaxMs`) are in `src/input/trick-constants.js`, not in `src/sim/skate/constants.js` as the GDD Tuning Knobs say. Reason: the input owns the rule, and lane A owns the sim constants. `RELAXED` also has `landingGrace` 0.2 s for the sim.
- Clock: `input.sample(t)` takes the sim time of the step that reads the frame (`run.time + dt` in `src/main.js`). A key event gets the time of the first sample after it, so the times are whole frames, as the GDD acceptance criteria say. When the sim clock goes back (a new run), the old start events stop being fresh.
- In the same frame after the press, an up or down beats a left or right with the axis rule on (the same as R3a.2 before the press).

## 2026-11-26 — Trick input clips: hand keys, the clip table, and the toe roll pitch (#329)

The 10 trick clips (Nia and Marcus: `air_rocket`, `air_tuckknee`, `grind_makio`, `grind_royale`, `manual_toe`) and a stumble landing (`land_stumble`) are hand keys, as the dances of #293. No Meshy text-to-motion ran (0 credits). Marcus's air and grind clips and his `land_stumble` are the mirror of Nia's; his `manual_toe` has its own source. Evidence: `docs/characters/trick-clips/README.md`.

- The renderer plays `state.trick.clip` when the clip is in the group of the state, else the base clip (`jump`, `grind_frontside`, `manual`). The `AIR_TRICKS` and `GRINDS` cycles and the variant counters are removed. A ramp air with no grab plays `jump`.
- A landing plays `land_stumble` when `state.landing` (a string, or `{ result }`) is `"stumble"`. The GDD does not name this field; #327 must use it or change the renderer.
- The toe roll pitches the boots 8 degrees, not 15 to 20 (GDD). On both skate meshes the toe stop is 5 to 14 mm above the ground, and at 14 degrees a toe stop touches the ground. A larger pitch needs higher toe stops on the mesh.
- The physics pass has two-hand grabs, a toe region of the skate box, and a shin target (the art-director risk 1 of the GDD). `graft-clips.mjs --prune-rest` drops the channels that stay at rest, so the Marcus phone GLB stays under 3 MB (3,094,444 bytes).
- Owner choices (2026-11-26, on PR #400): keep the toe roll pitch at 8 degrees (the GDD row now says so), and accept Marcus's `air_rocket` (knees 50 to 64 degrees after the grab IK) for the skater review.

## 2026-11-26: Trick input: touch flick, one-button mode, Relaxed timing, and the Controls screen (#328, #340)

- Touch (R6, R11): `src/input/flick.js` is the pure flick and touch trick state. TRICK and SPIN press at the resolve frame (a tap is a press of one frame; a flick or a timeout holds the press to the lift). GRIND presses at the touch-down. The frame gives `flick: { style1, style2, grind }` (the direction on the resolve frame) and `grindFlick` (true while a GRIND touch is down and not resolved). A flick that is not neutral is also a start event in `dirHist`. `resolveFramePress(frame, button)` in `src/input/direction.js` gives the flick direction at once (no R3 window, no `dirAfter` wait) and else the R3 rule.
- The pointer events of the flick buttons wait for the next sample, which gives them its time. `flickMaxMs` rounds to the nearest whole frame: 120 ms resolves at frame 7.
- The touch label GROOVE is now TRICK. The touch layout keeps 5 buttons. The flick ring is a sibling element of the button with no pointer events, so the #245 layout and the button hit areas do not change.
- One-button mode (R12.1): `src/input/one-button.js` gives the intent (`grind`, `manual`, `start`) from the sim context (`state`, `railInRange`, `skater`). The sim (lane A) must give the context and apply the intent. The input frame gives `oneButton` and `relaxed`.
- Remap (R12.2): `src/input/remap.js` refuses two actions of one group on one key or pad button. A bind replaces the keys of the action. The direction source is a choice (keyboard: both, W A S D, arrows; gamepad: both, stick, d-pad). The Controls screen is `src/ui/remap-screen.js`; the settings menu opens it with "Keys, buttons, and tricks". The choice saves in `localStorage` key `atl.controls.v1`.
- The Controls screen does not take Escape, O, P, M, or H (the menu keys).
- Playwright on the software renderer: a touch move comes about 1 s of wall time after the touch-down, more than `flickMaxMs` of sim time. The touch tests pause the sim (`renderPaused`) while the gesture goes in. The events then wait for the next sample, as on a phone between 2 frames.
- One-button mode, a hold that leaves the ground (owner choice 2026-11-26, review of #397): a manual starts only when the skater is on the ground at `oneButtonHold`. A hold that is in the air at that time starts nothing, and its release starts no dance. The GDD (R12.1) did not define this case. A short tap that releases in the air still starts the next dance; this case stays open for the owner.

## 2026-11-26: Trick input: the sim and the combo rules (#327, #334, #339)

The sim part of `docs/gdd/trick-input.md` is in `src/sim/skate/` (`direction.js`, `tricks.js`, `manual.js`, `trick-step.js`, and changes in `skater.js`, `run.js`, `combo.js`, `constants.js`). The reference was `prototypes/trick-input/src/`; no prototype code is imported.

- **A switch for the trick rules.** The trick rules play when `skaterEnv.tricks` is on (`true`, or `{ oneButton, relaxed, k }`). Off, the old rules play: Q and E start the next dance of a list, and the air has no grab. The game does not set the switch yet, because the input does not send the direction fields yet (#328, #341). The wiring turns it on.
- **The sim clock.** `skater.time` (s) counts the sim steps; it is equal to `run.time` and goes on after a teleport. The input must send `lastDirAt` and the `dirHist` times on this clock.
- **R3 in the sim.** `direction.js` applies R3 and the axis rule (R3a) to the input fields `dirHist` (or `lastDir`, `lastDirAt`, `dir`) and `flick`. A flick wins. The input (#328) owns the key and stick trackers, the stick threshold, and the flick timing.
- **The manual is not a new controller state.** `state` stays `"rolling"` and `skater.manual` holds the manual (`{ balance, side, meters, toe, pressT, capped, link }`). So the renderer, the camera, and the goals that read `"rolling"` do not change. `state.trick` has `kind: "manual"`.
- **Rules that change for all play, also with the switch off:** a bail banks 25% of the pending points (`COMBO.bailBank`, F7), reported in `run.bailBanked` (not in `run.banked`, so a bail shows no combo callout and claims no combo challenge); a PERFECT beat pays 1.75 (`COMBO.beatPerfectBonus`, F6); a stumble pays `stumbleKeep` and drops the style meter `stumbleStyleLoss` (only the trick rules make stumbles); `beats` and `points` are per dance in `STYLE.moves`, and "Crisscross" is "Cross Step" (R7). With the switch off, a grind is still judged at its exit; with it on, at the snap (F6).
- **One-button mode in this change: the air only** (the grab set, and a held grab is a clean landing, #334). The ground and rail rows of the R12 table are #336.
- **ATL Rydin** (8 beats, 600 points) plays the `dance_sitspin` clip until `dance_atlrydin` exists (#329). The new grab, stance, and manual clips (`air_rocket`, `air_tuckknee`, `grind_makio`, `grind_royale`, `manual_toe`) are names only; the renderer must map them to present clips until #329.
- **Cost.** The trick rules add about 1.7 microseconds per sim step on the cloud container (3.2 against 1.5). `npm run perf:check` did not run.

## 2026-11-26 — The trick rules play in the game (#328, #340, #343, #337)

- `src/main.js` sets `skaterEnv.tricks` from the saved controls (`simTricks()` in `src/input/trick-constants.js`). The sim reads the direction fields of the input frame (`dir`, `lastDir`, `lastDirAt`, `lastDirHeld`, `dirHist`, `flick`). The input samples on `run.time + dt`, which is the same clock as `skater.time`.
- The axis rule (R3a) is the default. `?gddRule` (toggle 7) sets the R3 rule only in the input and in the sim (`k: { axisRule: false, udFirst: false }`). Relaxed timing goes to the sim with `relaxed`. A change on the Controls screen gives the sim a new `tricks` object.
- One-button mode (R12.1): the game loop calls `oneButtonFrame()` (`src/input/one-button.js`) on each frame with the sim context from `oneButtonContext()` (`src/sim/skate/skater.js`). The rail search runs only while TRICK is down or was down on the frame before. The intent goes on the frame: `grind` (OR with the real GRIND) and `ob: { manual, start }`. The sim starts the grab and the dance of `ob.start` by name, and holds a manual while `ob.manual` is true. A manual that ended needs a new TRICK hold. In one-button mode a TRICK held at the end of a dance does not repeat the dance, because the next dance starts at the release. A grab of the set that comes before `grabMinAir` uses its item and starts no grab. The ground and rail sets, `takeStance()`, and the neutral SPIN with no direction are #336.
- The NPC skaters keep the old trick rules (`tricks: null` in `src/sim/npc/skaters.js`): their scripts send no direction fields.
- Marcus's neutral TRICK dance is now Swag Surf (GDD R7), not Jam Groove. `e2e/skater-moves.spec.js` does not count the 3 page frames after a dance: they blend out of the dance pose (Swag Surf sways the hips 32 degrees).

## 2026-11-26: HUD short form of the grind names (#335)

- The full grind name order [Long] [edge] [stance] Grind comes from `grindName` in `src/sim/skate/tricks.js` (#327, PR #399). #335 does not change it, so the two branches do not conflict.
- The HUD short form is a pure function, `hudShortName()` in `src/ui/trick-names.js`. A grind with a direction stance drops the final word "Grind" ("Long Ledge Makio", 16 characters). The neutral stance keeps "Grind" ("Long Ledge Grind"). Every other name stays as it is. `HUD_NAME_MAX` is 18.
- The combo line of the HUD (`src/ui/hud.js`) shows the short form now. The move flash keeps the full name until the trick chip of #330 (`docs/ux/trick-hud.md`, section 6).
- Browser check: `e2e/trick-names.spec.js` (Pixel 7, real touches) rides the greybox rail, flicks GRIND up after the snap (Makio), and jumps off. The combo line shows "Rail Makio", not "Rail Makio Grind". The test jumps off at once: a ride to the rail end with no steer can tip the grind balance over, and the fall ends the Makio grind with no link.

## 2026-11-27: One-button sets, the SPIN rule, the goal reachability test, and the banned word list (#336, #342)

- In one-button mode the sim reads no direction (owner choice 2026-11-26, #330). `stepTricks` gives the direction rule an input with no direction and no flick, and `dirAfter` 0 (`kd` in `trickOptions`). SPIN plays its neutral slot, Cross Step, at the press frame. A GRIND press snaps in the neutral stance, and a GRIND hold starts a plain manual (no Toe Roll).
- A snap that the TRICK intent causes takes the next stance of the one-button grind set: "(edge) Grind", Soul, Unity, Makio, Royale (GDD R12.1). The input keeps the count in `next.grind`, as for the grabs and the dances, so a reset keeps it (`releaseOneButton` in `src/main.js`). `oneButtonFrame` sends `ob.stance` while the intent holds GRIND and the real GRIND is up; the set moves on the frame after the snap. The stance stays sent for `ONE_BUTTON_BUFFER` after the intent ends, because the sim can still snap with its grind buffer after a short tap (Codex review on PR #403).
- The air snap is "buffered as `GRIND.buffer`" (R12.1). Before, a TRICK press in the air just before the rail came in range started a grab, and the rail could not take the input. Now a rail that comes in range in `ONE_BUTTON_BUFFER` (0.15 s, the same value as `GRIND.buffer`) after the air press takes the input, and the snap ends the grab. The goal test found this: the skatepark combo line could not jump from the flat bar to the ledge.
- The goal reachability test (`src/sim/skate/one-button-goals-336.test.js`) plans each run in a closed loop with the real controller on the game level (Beltline Eastside), with one-button mode on. The device frames hold only steer, push, brake, JUMP, and TRICK. Every goal of `levels/beltline-eastside/goals.json` completes in one run (score, combo, 3 fact cards by a route on the strip network, 2 gaps), and every landmark challenge claims with no bail. The greybox is the debug level and has no fact cards, so it is not in the test. The planner helpers have a one-button option: `stepperFor()` in `e2e/skatepark-ride.js`, `planRide(id, { oneButton })` and `replay(..., { oneButton })` in `e2e/landmark-rides.js`, and the route helper `e2e/route-ride.js`.
- The neutral stance name is "(edge) Grind": "Rail Grind" or "Ledge Grind" in the game, "(edge) Grind" in the one-button set. The clip id `grind_frontside` stays (the player does not see it). A test checks that no trick name, HUD short name, or tutorial line says "Frontside".
- The banned word list is `src/content/banned-words.js`: 7 groups (crime, police, violence, weapons, drugs, decline, failure), whole words in any case. It holds every word of the old landmark list, and `src/landmarks/validate.js` now uses it. "High" is not on the list (the High Museum of Art). The list holds the chip words of the trick HUD (`CHIP_BANNED`, #330), and the HUD chip and dance origin tests now also check the full list. A Vitest test checks every trick and dance name (grabs, grinds with each edge, stance, and length, HUD short names, manuals, air links, dances, one-button sets) against it.

## 2026-11-27 — The trick HUD in the game (#330) and the PERFECT hit stop (#338)

Design: `docs/ux/trick-hud.md` (PR #395). Rendering stays out of the sim: the text, the zones, and the places are pure modules with Vitest tests; the DOM modules only draw them.

- **E1, the trick line.** `trickLine()` in `src/ui/trick-hud-text.js` replaces `comboLine()` on the HUD. Each link shows the arrow of its direction, the HUD short form of #335 (`hudShortName()`), and the glyph of its tag (`★` PERFECT, `✓` GOOD, `~` stumble). The older links fold into `+N` at the start. The multiplier ` xM` is at the end, in bold. The pending line shows the points only. Budgets: 3 links, 64 characters on a desktop, 30 on a compact screen. `comboLine()` stays in `src/sim/skate/combo.js` for `e2e/phone-layout.spec.js`.
- **The link direction comes from the sim.** `comboMove()` and the run moves get `dir` (`"n" | "l" | "r" | "u" | "d" | null`): the grab direction, the grind stance, `u` for the Toe Roll and `n` for the Manual, the dance slot. An air with no grab, the old rules, and one-button mode give `null`, so no arrow shows.
- **E2, the chip.** `stepChip()` is a pure state machine with the rules of section 6.1 (a result wins over an older trick, a new trick wins over a result, Busy for 600 ms, a refusal only on a hidden chip). Each state has its own border (solid, none, 2 px, 3 px bold, dotted). `#hud-tag` keeps `data-beat` and `data-refused` for the older specs.
- **Busy.** The sim sets `skater.ignored = { name, seq }` when TRICK or SPIN is pressed while a dance runs (not in one-button mode). The press still starts nothing.
- **E3.** The hold bar uses `skater.grab.hold` and `TRICK.holdCap`. The beat pips use the beats of the dance (`danceNamed()`).
- **E4, the manual bar.** `src/ui/manual-bar-math.js` (pure) and `src/ui/manual-bar.js`. The blockers (`#hud`, `.touch-buttons`, `.touch-stick-base`, `#minimap`) are read at the manual start and after a resize. When the place at the skater height hits a blocker, the bar moves up or down in 8 px steps.
- **E5.** The ring chips are 22 px at 40 px from the button center; the lit chip shows from `flickMin` (24 px), not 6 px as before. A neutral dot lights on a tap. The ring stays 150 ms after the lift. One-button mode hides the ring (`#touch-controls[data-one-button="1"]`). The flick card (`src/ui/flick-card.js`) is 4 rows (up; left and right; the tap; down), not a 3 x 3 grid: 3 names in one row are wider than the 220 px limit.
- **E6, the trick list.** Its own `<dialog>` (`src/ui/trick-list.js`), with T, the TRICKS button, the "Trick list" button in the settings, and the gamepad View/Back button. `KeyT` is now a reserved key in the remap screen. The dance origins are in `src/content/dance-origins.js`; every entry has `lyricCheck: "open"` and names no song.
- **The banned words.** `src/content/banned-words.js` belongs to #342 (a parallel lane). Until it merges, the chip test checks the 4 words that the spec names (`CHIP_BANNED`). After #342 merges, the test must import the full list.
- **#338, `perfectHitStopMs`.** `COMBO.perfectHitStopMs` is 60 ms (min 0 / typical 60 / max 100). `src/sim/skate/hit-stop.js` is pure: a PERFECT link that is not a stumble starts the hit stop; the frame loop gives the sim only the wall time after the hit stop, and the skater view gets a step of 0. The HUD times use the wall clock, so a tag does not show longer or shorter. `?hitstop=<ms>` sets the knob for a test. `stumbleStyleLoss` (0.25) was already in `COMBO`; a new Vitest test checks that a stumble drops the style meter by it at 0, 0.25, and 0.5.
- **Cost and `npm run perf:check`.** The trick HUD adds about 35 KB to the main JS chunk (1.218 MB to 1.252 MB, not compressed). `npm run perf:check` (SwiftShader, 2026-11-27) is over the budget on 1 metric only: `firstDownloadMB` on the pbr look is 4.95 (cap 4.8, low), 4.52 (cap 4.3, phone), and 5.16 (cap 5.0, high). Without this change it is still over the caps by about 0.08 to 0.19 MB: the first download grew on `main` after the #190 run (4.33, 3.90, 4.54 MB). The other caps pass. This PR does not change the caps; a cap change is an owner decision.

## 2026-11-27: MetaHuman spike for Nia (research only, no change to the shipped Nia)

- A MetaHuman bake-down fits the browser high tier: 3.64 MB, 42,132 triangles, 79 bones, 4 weights per vertex, 52 ARKit morphs. The BeltLine high tier stayed at 60 FPS (vsync); with vsync off the frame went from 5.4 ms to 6.3 ms. The numbers come from a topology proxy (the conformed Crossroads Duke). Report: `docs/research/2026-11-27-metahuman-nia-spike.md`.
- The raw Tripo Nia is not a conform target (clothes, skates, hair, T-pose). A conform needs a new bare A-pose source and an Epic sign-in. That is an owner decision; nothing is decided here.
- MetaHuman characters can ship in a non-Unreal game with no royalty (Non-Engine Products). A developer above USD 1 million of annual gross revenue needs an Unreal Engine seat. No AI training on MetaHuman data. Source: https://www.metahuman.com/license.

## 2026-11-27: Teach prompts for the trick input (#331)

- The teach prompts (#76, `src/ui/teach-steps.js`) get 3 steps after the grind: "grab" (a grab with a direction), "stance" (a grind with a direction stance), and "link" (the manual link). The order is push, steer, jump, dance, grind, grab, stance, link, then the combo tip. The step count shows "N of 8".
- Owner choice (2026-11-27): the link step ends with a grind, then a manual in the same combo, then an air straight out of the manual, from a JUMP or a kicker. A roll off an edge does not count. Reason: every ramp of the Eastside skatepark except the kicker has a grind edge, so a held GRIND snaps to it, and the street levels have few kickers.
- One-button mode (R12.1): the 3 steps show TRICK only. Any grab and any snap count, because the game does not read the direction in this mode.
- The stance and the link steps show the rail pin of the grind step.
- The grind that finishes the grind step does not also finish the stance step, so the player sees the stance prompt first.
- The saved value after all the steps is now "done-v2". A player with the old value "done" (the first 5 moves) sees only the 3 new steps. `?teach=<step>` starts at a step (for the tests).
- Owner choice (2026-11-27): #331 closes when its code criteria are met. The review of the prompt words by real skaters goes to a new issue.
- Perf (2026-11-27, `npm run perf:check` on this branch): the draw calls, triangles, geometries, textures, and heap are in the budget on every tier. `firstDownloadMB` is over the cap on low/pbr (4.95 > 4.8), phone/pbr (4.52 > 4.3), and high/pbr (5.16 > 5.0). This branch adds 2.2 KB of JavaScript (main bundle 1,254,381 bytes on `main`, 1,256,630 bytes here), so the overage was already on `main`. This PR does not change the caps. The teach steps add no draw call (plain DOM).

## 2026-11-27: Building heights from the USGS 3DEP LiDAR

Research: `docs/research/2026-11-27-lidar-heights-spike.md`.

- The 2018 Georgia statewide LiDAR is a height source. The order in `buildingHeight()` (`scripts/build-block.mjs`) is now: `heights.json` override, OSM `height` tag, **LiDAR**, OSM `building:levels`, Overture, Overture floors, the type default.
- The LiDAR goes before the levels tag, because a measured roof beats floors x 3.2 m. Example: 725 Ponce has 12 office floors, which the rule makes 39.4 m. The LiDAR measures 56 m.
- The OSM `height` tag stays first, because a mapper measured it. Ponce City Market keeps its 50 m: the LiDAR p50 is 35 m and the p99 is 62 m (the tower), and one box cannot show both.
- The roof points are class 6 points with one return. On houses under trees, 23% to 76% of the class 6 points had more than one return, which is canopy.
- The height is p90 of the roof points over the ground when p90 − p50 ≤ 3 m, else p50. A record needs 50 roof points and 30 m².
- The LiDAR height is capped by `OVERTURE_CAP` for the building type (12 m for a house), as Overture is. Dense canopy can still give one return. Such a height has the source `lidar-capped` and the confidence `low`. A `lidar` height has the confidence `high`.
- The flights are from 2018. A newer building has no roof points or a construction site (Signal House reads 23 m). The `heights.json` overrides win for them. A year-built source is a follow-up.
- Result on `beltline-eastside`: 697 `lidar` and 27 `lidar-capped` heights. The 14 `levels` heights are all replaced. Overture keeps 169 heights and 51 capped heights.
- `scripts/lidar-heights.py` measures the footprints of the committed `level.json`. The heights do not change a footprint, so a rebuild with the new heights gives the same footprints.
- `level.stats.buildingHeights` now lists only the sources in use.
- Two tests that hold data counts changed: the street awning vertices (6,368 to 6,288, because some styles depend on the height), and the brick-loft lab test now names its building (`w270469054`), because the lab order changed.
- Not done: the isometric full map (`assets/map/beltline-eastside/`) is a baked render. It still shows the old heights until `scripts/bake-iso-map.mjs` runs again.

## 2026-11-28: Do not read more Overture building fields (#409)

- Count in the BeltLine Eastside bbox, Overture 2026-10-21.0 (1,077 buildings): `class` 76.3%, `subtype` 76.9%, `roof_shape` 0.2%, `roof_material` 0.1%, `roof_color`, `facade_color` and `facade_material` 0%. Release 2026-11-18.0 gives the same counts. Table: `docs/research/2026-11-28-overture-building-fields.md`.
- `class` is a copy of the OSM `building` tag (same on 1,013 of 1,014 OSM rows), and `build-block.mjs` already carries that tag as `type`. `subtype` adds data on 6 buildings only. Total new data: 7 buildings (0.6%).
- Owner choice (2026-11-28): no field is read. `scripts/overture-heights.py` and `scripts/build-block.mjs` do not change. #409 closes with the research doc.

## 2026-11-28 — The Victorian house style and the historic district mix (#407)

- New style `victorian-house` (`src/level/geo/styles.js`), at the end of `STYLES`, so the shader index of each other style does not change. It is in `HOUSE_STYLES`. The kit (`src/level/geo/facade-kit.js`) gives it a steep hip roof with a front gable (`victorianRoof()`), an 8-sided corner turret on about half of the houses (`victorianTurret()`), and a wrap porch on turned posts (`victorianPorch()`). A craftsman or shotgun house keeps its kit with no change. Sources: `docs/research/2026-11-28-inman-park-victorian.md`.
- The district boundaries come from the City of Atlanta "Historic District - Open Data" layer (`scripts/historic-districts.mjs`, `levels/beltline-eastside/historic-districts.json`). No license is stated; the game cites the City, as for the other City layers. `level.json` does not change: `withHistoricDistricts()` (`src/level/geo/historic-districts.js`) tags each building with `historicDistrict` at load time (`src/level/levels.js`).
- The hook is small and separate, because #406 also edits `chooseStyle()`: `chooseStyle()` is now `districtStyleMix(b, baseStyle(b, level))`, and `baseStyle()` is the old body with no change. `districtStyleMix()` changes only a house pick (craftsman or shotgun) of a building in a district with a mix (`HISTORIC_MIX`). The tag is on the building, so the calls with no level (the porch fronts, the lab, the props) see the same mix.
- Inman Park mix: 70 % Victorian, 22 % craftsman, 8 % shotgun. On the BeltLine level, 185 of the 265 Inman Park houses (70 %) are Victorian. The MLK Jr. Landmark District mix keeps more shotgun houses (50 %).
- Triangle budget (kit triangles for each house, the BeltLine level, `src/level/geo/victorian.test.js`): craftsman mean 759 (median 730, max 2976); shotgun mean 1040 (median 816, max 3430); Victorian mean 1046 (median 1007, max 2319). Rule: each Victorian house stays under the largest current house, and the Victorian mean stays within 10 % of the larger current mean.
- Known, not changed here: the anchor district mix in `baseStyle()` acts only when the level is given, so a few buildings get a different style with and without the level (for example, a roof with no porch). This was so before #407.

## 2026-11-28: Building styles from the Fulton County structure footprints (#406)

- Source: Fulton County GIS, "Structure Footprints" (`https://services1.arcgis.com/AQDHTHDrZzfsFsB5/arcgis/rest/services/Structure_Footprints/FeatureServer/0`). It has the year built, the stories, and the parcel land use code (LUC) for each structure. The layer states no license. Owner choice (2026-11-28): use it and cite "Fulton County GIS" in the level attribution, as for the City of Atlanta layers with no stated license. Research: `docs/research/2026-11-28-fulton-parcel-data.md`. Row in `docs/sources.md`.
- Not used: the Fulton County "Tax Parcels" layer. It is CC BY-SA (share-alike, no version) and has no year built and no stories. Owner choice (2026-11-28): no CC BY-SA data in the ODbL `level.json`. The layer would add the land use of only 46 buildings.
- Pipeline: `scripts/fulton-structures.mjs` writes `levels/beltline-eastside/raw/fulton-structures.json` (fetched once, 1,251 structures). `scripts/build-block.mjs` joins it with the pure `scripts/parcel-join.mjs` (point in polygon, both ways) and writes `parcel: { landUse, yearBuilt, stories }` on each joined building, and `stats.parcels`. The parcel id and the structure form stay in the raw file, to keep the first download small (`level.json` +3.7 KB gzip).
- Coverage: 988 of 1,042 buildings join; 988 get a land use, 960 a year built, 814 a story count.
- Style: `styleFromParcel(b, area)` in the new pure module `src/level/geo/parcel-style.js`. `chooseStyle()` calls it after the name, the OSM type, and the OSM material, and before the hash, with no other change, so #407 (the Victorian style) can merge next to it. Rules: a house before 1910 gets `shotgun-house` (a Victorian style can replace it after #407), other houses `craftsman-house`, a house parcel with 4 stories or 14 m gets `stucco-apartment`; townhouses `stucco-apartment`; apartments and condos by era (from 1990 `modern-apartment`); lofts, offices, warehouses, and industry before 1960 get the brick styles; retail `storefront`; churches `church`; parking decks `parking-deck`. A footprint under 40 m² keeps the size rule (`garage`). Vacant land and common areas give no style.
- Hash-decided buildings (`scripts/style-coverage.mjs`, the style changes with the id): 191 before, 23 after.
- The parcel style comes before the district mix: the mix is a guess, the parcel data is not.
- The lab reference building changes: `w270469054` (brick-loft pick 0 of the art loop) is a 2014 condo in the county data, so it now gets `modern-apartment`. `LAB_KIND=brick-loft LAB_PICK=0` now shows another building. The tests that used it as a brick loft now use it with the brick-loft style given in the test.
- Not changed: the OSM `building=house` buildings (764) keep `craftsman-house` from `BY_TYPE`, so their year built does not change their style yet. The story count is not used for the floor count (`floorCount()` uses the OSM levels).

## 2026-11-28: Wall labels from Mapillary street images (#408)

- **Status: decided.** The owner accepted the proposal on 2026-11-28 (PR #420). The owner treats Skate ATL as a commercial use under Mapillary terms section 12, so the section 12 safeguards apply.
- Research: `docs/research/2026-11-27-mapillary-facade-labels.md` (Mapillary Terms of Use of 2024-02-15, CC BY-SA 4.0 legal code, CC FAQ; fetched 2026-11-28). Not legal advice; a lawyer has not read it.
- Decision: an agent may read Mapillary images (CC BY-SA 4.0, Mapillary terms section 3) through the published API with a registered app (section 11), and record 4 labels for each street-facing building: wall material, main wall color, floor count, style. The labels are facts, so CC BY-SA most probably does not control them (legal code section 2(a)(2); CC FAQ, data). No pixel goes into the game.
- Precaution for database rights (legal code section 4): the labels go in a separate file, `levels/beltline-eastside/facades.json`, under CC BY-SA 4.0. They do not go into the ODbL `level.json`. Share-alike does not apply to the game or its code (legal code section 3(b); CC FAQ, collections).
- Attribution: the Mapillary logo and a link to `https://www.mapillary.com` (terms section 11), "Wall colors and materials: labels from Mapillary street images, CC BY-SA 4.0" in the credits and the level attribution, and for each building the image id, the image link, the creator username, and the capture date in `facades.json`. A new row in `docs/sources.md`.
- People and cars: no image is stored in the repository; the cache is deleted after use; the label schema has no free-text field; an image with a face or plate that is not blurred is skipped and flagged to Mapillary (terms sections 5 and 6). No re-identification.
- Commercial use (owner choice): the section 12 safeguards apply. The written process: no image file in the repository, no image in a log, the cache is deleted after the labels are made, and no attempt to unblur or re-identify.
- Next step: the owner registers a Mapillary app and saves its client token for `graph.mapillary.com`. Then an agent counts the coverage of the BeltLine Eastside bbox before the 50-building pilot. The count was not done: the API returned "Invalid OAuth 2.0 Access Token" (code 190) with no token.
- Not done: a lawyer has not read the research note.
- Alternative: contribute the checked labels to OpenStreetMap as `building:colour` and `building:material` (terms section 13), after a review of the OSM automated edit rules.

## 2026-11-28: The parcel year built for the OSM house types (#406 follow-up)

- Before: an OSM `building=house`, `detached`, `semidetached_house`, or `terrace` got its style from `BY_TYPE` before the Fulton County data, so its year built did nothing.
- Now: `houseEraStyle(b, area)` in `src/level/geo/parcel-style.js` runs for these types and in the parcel house rule. A house parcel (land use group "house") built before 1910 gets `victorian-house`, or `shotgun-house` when it has one story (or no story count) and a footprint of 120 m² (`SHOTGUN_AREA`) or less. From 1910 on, or with no year, the OSM type keeps its style: the kit has no house style newer than the craftsman house. A footprint under 40 m² is an outbuilding and keeps its style.
- The historic district mix (#407) does not change a house that the year decides. Owner choice (2026-11-28): the mix still changes the houses built 1910 to 1944. The assessor years near 1910 to 1925 are often estimates for older houses.
- Effect in the BeltLine Eastside level (with the historic districts, `chooseStyle(b, level)` before and after, 17 buildings change):
  - Out of the districts: 4 craftsman houses built before 1910 become Victorian houses.
  - In Inman Park, the pre-1910 houses now follow the year, not the mix: 6 craftsman and 3 shotgun houses become Victorian houses, 2 Victorian houses and 1 shotgun house become craftsman houses (outbuildings of 25 to 27 m² that keep the OSM type), and 1 Victorian house becomes a shotgun house (one story, 55 m²).
  - Totals: victorian-house 155 to 165, craftsman-house 602 to 595, shotgun-house 32 to 29. The hash count does not change (23).
- A Victorian house can now be out of a historic district, but only from the year built (the #407 test checks this).

## 2026-11-28: Iso map re-bake after the LiDAR heights

- `assets/map/beltline-eastside/` is baked again (153 tiles, Apple M4 Max GPU, `BAKE_GPU=1`), so the full map shows the LiDAR heights of #423 and the house styles of #406 (parcel year built). The provenance lists "USGS 3DEP LiDAR 2018 (heights)".
- The bake query now has `skydome=0`, a new switch in `src/main.js` that hides only the sky dome. With the dome, the orthographic camera saw a different part of it from each tile, so each tile had its own sky color and the map showed seams. The sky still sets the light, the env map, and the fog color, as in the game. A first try with `sky=0` made the middle tile about 7% darker than the game (mean RGB 79/98/67 against 86/104/71); with `skydome=0` it is 85/104/71.
- The bake query now has `districtgrade=0`, a new switch in `src/main.js`. The pbr look tints the grade by the district at the camera, so each tile had the grade of its district. With the switch, the trail grade applies everywhere. The game is not changed when the switch is absent.
- The sky of the bake is now (205, 228, 246), the same in all 153 tiles. `ISO_BACKGROUND` in `src/ui/fullmap.js` and `BACKGROUND` in `scripts/iso-pyramid.py` are now `#cde4f6`, so the fill past the grid matches the tiles.
- The ground still shows small steps at some tile edges (the edge-to-inside ratio of the pixel jumps is 1.15 on columns and 1.27 on rows; it was 1.08 and 1.25 before). This was there before the re-bake and is not fixed.
- The new map is brighter than the 2026-11-06 bake, because the game look changed after that bake.

## 2026-11-28 — No wall AC unit on a house porch wall

- Problem: the GLB facade kit (`facadeKitPlacements()`, `src/level/geo/facade-kit-glb.js`) gave `facadePlacements()` only the shop fronts (`frontEdges()`). A house is not in that map, so its porch wall counted as a side wall, and a wall AC unit could go next to the porch door. On the BeltLine level, 329 of 3692 wall AC units were on a porch wall.
- Fix: a house (a house style with the level) gets its porch wall from `houseFronts()` as its front, as `facadeKit()` does (`houseFront()`). The side wall of a Victorian wrap porch is a wrap wall. For a house style, the front changes only the AC rule: the random draws, the windows, and every other module stay the same (`src/level/geo/porch-ac.test.js`).
- Result: 0 AC units on porch walls; 3363 wall AC units. Lab captures: `reports/lab/craftsman-house-98-pbr-porch-ac-before/` and `-after/`.

## 2026-11-28 — chooseStyle() gives the same style with and without the level

- Problem: the anchor district mix in `baseStyle()` (`src/level/geo/styles.js`) acted only when the caller gave the level. The mesh build gives the level. The porch fronts (`houseFronts()`), the lab, the props, the shop signs, and the aprons do not. On the BeltLine level, 16 of 1042 buildings got two different styles (for example, a house roof with no porch, or a porch front on an apartment).
- Fix: `withStyleDistricts(level)` (pure, `styles.js`) writes `styleDistrict` on each building at load time (`src/level/levels.js`): the anchor district id, or null. `baseStyle()` reads the tag first, and uses the level only when the tag is not there. The style of the call with the level does not change, so the mesh build does not change.
- Result: 0 buildings get two styles (`src/level/geo/style-districts.test.js`). Two shotgun houses get their porch (`w211061957`, `w973976329`), and one storefront (`w182544491`) gets its shop parts in every call. Lab captures: `reports/lab/shotgun-house-7-pbr-level-tag/`, `reports/lab/storefront-8-pbr-level-tag/`.
- Known, not changed here: the wall module placement (`scripts/assets/facade-kit-placement.js`) can put an AC unit next to a house door on the porch.

## 2026-11-28: No LiDAR height for a building from after the 2018 flights (#406 follow-up)

- `buildingHeight()` (`scripts/build-block.mjs`) gets the Fulton County year built (#406). A building with a year built after `LIDAR_YEAR` (2018) skips the LiDAR and falls to the next source (the OSM levels tag, then Overture).
- Reason: the points of such a building show the site before it. Iris O4W (2022) read 7.4 m and Fourth Ward Offices Tower Two (2023) read 4.71 m.
- A building from 2018 keeps the LiDAR: 725 Ponce (2018) reads 56 m, so the flights saw the 2018 buildings.
- `scripts/building-sources.mjs` now gives its level the Fulton County structures, and takes the year of each building from its joined parcel. The build with no source file joins each footprint before its height (`parcelIndex()` in `scripts/parcel-join.mjs`).
- Result on `beltline-eastside`: 17 buildings move off LiDAR (`lidar` 697 to 681, `lidar-capped` 27 to 26). Overture gives 15 of them, capped Overture 1, and the type default 1. Iris O4W is now 9.9 m and Tower Two 10.9 m. Overture may also predate these buildings, so these two are probably still too low; a `heights.json` override with a source is the fix.
- Not done: the isometric full map is not baked again for these 17 heights (all under 7 m of change, on small buildings). A re-bake also rewrites most tiles from frame noise, so it waits for a larger change.

## 2026-11-28: The brick-loft lab reference moves to w211061298

- Since #406, `w270469054` (the brick-loft lab building of art-loop rounds 0 to 3) gets `modern-apartment`: the Fulton County data shows a 2014 condo. `LAB_KIND=brick-loft LAB_PICK=0` now gives `w211061298`, a 1952 brick building (land use 106, 1 story in the county data, 9.2 m tall), with or without the historic districts.
- The two level tests that named `w270469054` as the lab building now use `w211061298` with its own style (brick-loft): the front wall test in `src/level/geo/facade-kit.test.js` (front on open ground, a 46 m wall that faces north) and the roof props test in `src/level/geo/props.test.js` (a water tower and 5 roof units). The synthetic 27.1 m x 8.7 m test ring keeps the old shape.
- `docs/art-loop/README.md` names the new reference. The judge reports of rounds 0 to 3 stay as they are: they are the history of the old building.

## 2026-11-28: Height overrides for Iris O4W and the Fourth Ward office towers

- The 2018 LiDAR predates these buildings, and Overture had them too low. `levels/beltline-eastside/heights.json` gets 3 overrides (stories x 3.2 m + 1 m, the rule of the file):
  - Fourth Ward Offices Tower One (`w1139043888`): 11 stories, 36.2 m (was 23.16 m, Overture).
  - Fourth Ward Offices Tower Two (`w1139043887`): 11 stories, 36.2 m (was 10.9 m, Overture).
  - Iris O4W (`r15445924`): 6 stories, 20.2 m (was 9.9 m, Overture).
- Sources for the towers: Metropolis (2024) calls the building "a 1.1 million-square-foot, 11-story commercial high rise"; Urbanize (2021) names "the first two 11-story office towers". Office floors are often taller than 3.2 m, so 36.2 m can be low.
- Iris O4W: CBRE (2024) says only "mid-rise". The 6 stories come from listing sites in a web search; those pages refused a direct read. Owner choice (2026-11-28): use 6 stories with the confidence `low`.
- `heights.json` entries can now carry `confidence`. `scripts/building-sources.mjs` uses it for an override height; with no value, an override stays `medium`.
- The isometric full map is baked again (153 tiles), so it shows the three new heights. The sky is still one color in all tiles.

## 2026-11-28: Landmark templates load by distance; the vsToon textureMB cap is 1.85x (#431)

Owner decisions. The toon `jsMB` was 1.01 MB (cap 1.0) because both landmark templates (190 kB of gzip JS) loaded in every run, and both models stand past the camera far plane from the BeltLine Eastside spawn (941 m and 1075 m). A template now loads when the camera comes within the far plane + 150 m of its model; `?landmarkload=all` loads every template (tests and card art). The toon `jsMB` is now 0.81 MB. The change lowers the texture memory of both looks, but the toon run more, so the phone/pbr vsToon textureMB ratio went from 1.58x to 1.77x; the owner raised that cap from 1.65x to 1.85x. Details: `docs/perf/431/README.md`.

## 2026-11-28: The pbr first download is under the caps again; no cap change (#413)

The owner decided on 2026-11-27 to find the cause and not raise the caps. The cause was the skater GLB: the #313 and #329 clip passes gave each joint channel its own key-time accessor, and the JSON chunk grew from 236 kB to 681 kB (Nia). `scripts/assets/glb-anim-dedup.js` now makes the samplers with the same bytes share one accessor. It changes only the JSON chunk: every clip track, the mesh, and the textures are the same. `graft-clips.mjs` runs it after each graft. The landmark view (`createLandmarksView`) also waits for the first frame, as the landmark GLBs do (#190). `firstDownloadMB` is now 4.62 / 4.19 / 4.83 MB on low, phone, and high pbr (caps 4.8 / 4.3 / 5.0). The toon `jsMB` cap (1.01 MB against 1.0) also fails on `main`; #431 tracks it. Details: `docs/perf/413/README.md`.

## 2026-11-29: Blind clip scorecard method and baseline (#451)

- The trick, grind, manual and dance clips get a 10-point rubric (5 criteria, 0 to 2) in place of the combat rubric of the MengTo/Skills polish skill (MIT, pin `93b6c196`, used as text only). Effects and target reactions get no score.
- Film: `scripts/skater-clip-frames.mjs` on a stepped clock, two views: `skater.html` (fixed) and the game play camera through the new test hook `__atl.skaterModel.filmClip`. The hook draws only while the render is paused; it changes no game behavior.
- Judges: 2 fresh subagents for each set, neutral ids, the lower score kept, no rounding up. One old clip (Nia `air_mute` from `4082430`) is in every set; its range (1 point over 14 judges) is the judge spread.
- Every fault is checked on the full-size frame. The "no spin" fault of Toe Spin and Sit Spin is false: the game turns the skater in code, and the film shows the clip only.
- Baseline: 45 clips, scores 1 to 7 (lowest: the two Toe Spins and the two Rocket Grabs). Owner decision (2026-11-29): the bar is 5 of 10, the lower judge score. 26 clips are below it; each gets its own follow-up issue. The drafts are in `docs/characters/clip-scorecard/README.md`.
- AI judges do not replace the review by real skaters, and cannot confirm that a dance is true to Atlanta (#22, #116).

## 2026-11-29: Wet streets get puddles from a street depth map (#450)

- In rain, the high tier of the pbr ground no longer has one wetness. Water collects in the gutters, in the wheel tracks, and in low spots. The raised aggregate stays out of the water and stays rougher. Standing water is darker, almost a mirror, and has a flat normal.
- The gutters and the wheel tracks come from a new R8 map over the level: the depth from each texel into the street, to the nearest street edge (`src/render/wet-map.js`). It is baked from the street strips at the first rain only, so a dry load does not pay for it. On BeltLine Eastside it is about 1.9 MB of GPU memory at 1 m per texel. The low spots come from world noise in the shader.
- Why a map and not a vertex attribute: the street joint disks overlap the street quads at each bend. A per-vertex value would differ between the two and flicker at a low angle. A world map gives one value at each point.
- No new draw call, no new pass, no geometry change, and no physics change. With `uWet` at 0 the shader skips all the water work.
- The phone and low tiers keep the uniform wetness. `?groundcuts=noPuddles` gives the uniform wetness on the high tier too (a before and after check in one build).

## 2026-11-29: "What is new" and one version source (#453)

- `src/content/changelog.js` is the one version source: one entry for each player release, newest first, with the version, date, title, player notes, source revision, and a pending mark. The version on screen is the newest released entry. `vite.config.js` reads it at build time into `__GAME_VERSION__`, so the first download holds only the version text.
- The settings menu has an "About" group with a version button ("Version 0.9.0"). It opens "What is new", a native dialog over the settings, as the "Reset progress" confirm. `src/ui/whats-new.js` and the list load with a dynamic import on the first open (a 4.5 kB chunk, 2 kB gzip). The close button, Back, and Escape use one close path: the list closes, the settings stay open, and the focus goes back to the version button. O in the list does nothing.
- A pending entry stays off the screen and does not give the version. Vitest checks unique versions, newest first, valid dates, non-empty notes, the banned words, no team words (issue numbers, commit ids, file names, code words), and that the shown version is the newest released entry.
- Backfill: v0.9.0 only (released 2026-11-25, revision `d855dc03`, the commit the release notes tested). The notes say again, for the player, the game changes of the GitHub release notes; the pitch, deploy, and test items are left out. There were no older releases. "Zoom punch" is "a zoom": "punch" is a banned word.
- Kept: the milestone versions (v0.9.0, v1.0.0, v1.1.0), with no patch bump for each deploy. The `package.json` version (0.0.1) does not change: the build does not use it. A release stays the owner's decision. The release steps are in `README.md`, "Release" (there was no release routine document before).

## 2026-11-29 — Skin stretch and crush limits for all clips (#447)

- Tool: `scripts/blender/skater_rig_audit.py --check-deformation` now selects regions by skin weight (shoulder, upper arm, forearm, hand, thigh, shin; each side). It checks every frame of every clip, reads the clip count from the file, and collects all failures before it stops. Math: `scripts/blender/skin_strain.py`, unit tests in `test_skin_strain.py`. `--self-test` passes the rest pose and fails a broken weight and a crushed shoulder.
- Limits: p99 edge ratio (stretch) at most 2.0; p01 edge ratio (crush) at least 0.333. Source: MengTo/Skills game-dev-combat-animation rule 19 (MIT, pin `93b6c196a1c0511128a82be7d23ed25f0e7a1d6b`), used as text only. Marcus's shorts, boot cuffs, and ankles keep p99 at most 1.25, and leg twist at most 20 degrees (now `--marcus-parts`). The 105 degree arm raise limit is not used: the grabs and dances raise the arms.
- Result on the shipped GLBs (Blender 5.2.4): Nia 29 of 32 clips and Marcus 35 of 35 clips are over a limit. The over-limit edges are at cloth creases; the renders show no clear tear. Report, frame images, and baselines: `docs/characters/skin-strain/`.
- Exception (owner choice, 2026-11-29): the shipped values are the ceiling. With `--baseline`, a clip may reach its baseline worst p99 + 0.05 and p01 − 0.05, never less strict than the limits. A new clip or region gets the limits. Leg twist may reach the baseline + 1 degree. The limits stay the target for new or rebuilt clips. Two follow-up drafts (Nia, Marcus) are in the report; the owner chooses whether to file them.

## 2026-12-01: Facade rule file: type, height, and use select the style (#318)

- Each level can have `levels/<level>/facade-rules.json`. It has `rules` (a list) and `overrides` (an object by the level building id, the OSM id such as `w496236697`). The pure module is `src/level/geo/facade-rules.js` (Vitest `facade-rules.test.js`); the format is in its header comment.
- Order: an override by id, then the first rule in file order whose `match` fits, then the old `chooseStyle()` (names, OSM type, material, parcel, size, district mix). The old logic is not changed and stays the default.
- `match` has up to three fields, all of which must fit: `type` (an OSM building type or a list; `*` is any; a missing type is `yes`), `height` (`[min, max]` in metres, `min <= h < max`, `null` is open), and `use` (`none`, `shop`, `amenity`, `shop=<value>`, `amenity=<value>`, or a list). A rule gives `style` (a `STYLES` id), and may give `roof` (`gable` or `flat`) and `pitch` (degrees, 15 to 50, for a gable). An override gives the same fields with no `match`. `id` and `note` are free text.
- The file is checked at load: an unknown key, style, roof, a pitch out of range, or a bad match throws, so a typo does not fall back to the default style without a word.
- At load, `withFacadeRules()` puts the result on each picked building as `facadeRule`; `chooseStyle()`, `roofForm()`, and the new `roofPitch()` read it first. With an empty file the level object is returned as it is, so the level renders as before (Playwright `e2e/facade-rules.spec.js`, a screenshot diff against `main`).
- The live BeltLine Eastside file is empty. `facade-rules.sample.json` is an example and the screenshot evidence: open the game with `?facaderules=sample`.
- `scripts/building-sources.mjs` reads the live file: a building with no OSM material whose facade comes from a rule gets a `facade` fact with source `facade-rule` and confidence `low` (a game style, not a surveyed material).
- For #435 (per-building style files for the hero streets): the override object is the place for a per-building entry, and new result fields (a kit or script) go next to `style`, `roof`, and `pitch` in the checked key list. #318 does not add them.
- Ideas only from the Pocket City skill (MIT, April Zhu and Tolga Cohce): rules by building attributes with first match wins. No code is copied.
- Update 2026-12-08: `withFacadeRules()` is the last step of the level load (`src/level/levels.js`), after the zone steps, so a rule matches the building types that the zones set.
- Update 2026-12-08 (review of #465): the roof props respect the roof form. `hasGableRoof()` in `facade-kit.js` is the one check for the kit and for `roofProps()`: a building with a gable roof (from a rule, or from the OSM roof shape) gets no roof units and no water tower at the wall top. No building of the live level changes (1066 roof props before and after).
- Update 2026-12-08: `e2e/facade-rules.spec.js` compares the default shots with a stored baseline from `main` on each run (`e2e/__screenshots__/facade-rules/<name>-default.webp`, lossless). The sample shots and the diffs are JPEG evidence. `FACADE_UPDATE=baseline` (in a checkout of `main`) and `FACADE_UPDATE=evidence` write them again. The baseline is from `main` at `b73dd0be`. The sky dome is off and the late art loads at once in the shots (`sky=0`, `lateload=0`), and a shot waits until 2 frames 2 s apart are the same: the clouds drift and the shadows settle late.
- Update 2026-12-08 (after the merge of #515): `baseLevel()` in `scripts/place-skate-objects.mjs` has the facade rule step. A rule can change the bay of a storefront, and thus the planters on its sidewalk, so the placement of the skate objects must read the same props as the game. With the empty rule file, `skate-objects.json` does not change.

## 2026-12-01 — The skater mesh stays out of trees, lamps, parked cars and walls (#286)

On the city level the skater stopped with her body capsule (0.3 m) on the solid, but the skinned mesh reaches further, and most colliders were smaller than the rendered shapes. Measured with `scripts/collider-fit.mjs` (GLBs and the procedural low tier, 0.1 to 1.9 m over the base) and in the browser (`__atl.skaterModel.bodyPoints()`, a recorded ride):

| Shape | Rendered radius / half width (m) | Old collider (m) |
|---|---|---|
| oak (variants 0/1/2) | 0.71 / 0.70 / 0.73 (GLB) | 0.35 |
| pine | 0.65 / 0.65 / 0.65 (GLB) | 0.30 |
| magnolia | 0.49 / 0.49 / 0.50 (GLB), 0.76 (procedural v2, low branch) | 0.30 |
| myrtle (leaning trunks) | 0.58 / 0.59 / 0.59 (GLB), 1.01 / 1.01 / 0.93 (procedural) | 0.35 |
| dogwood | 0.49 / 0.54 / 0.74 (GLB) | 0.35 |
| street | 0.39 / 0.39 / 0.39 (GLB) | 0.35 |
| lamp pole | 0.158 | 0.20 |
| sedan / hatchback / pickup / van / taxi / box truck / bus, half width with mirrors | 0.98 / 0.98 / 1.17 / 1.26 / 1.11 / 1.33 / 1.54 | 0.90 / 0.875 / 1.0 / 1.2 / 0.975 / 1.25 / 1.275 |
| skater mesh, side reach from the position (median / 95th pct / max) | Nia 0.44 / 0.71 / 0.74, Marcus 0.49 / 0.77 / 0.80 | capsule 0.3 |

Decisions:
- The body radius stays 0.3 m. A 0.45 m capsule broke the skatepark quarters and kickers, the bridge joints, the greybox stairs and the moving-car rules (the cars pinned her), so the capsule keeps its job in the grinds and ramps.
- Instead the solids the skater meets head on are wider in her ground by `BODY_REACH_PAD` = 0.15 m (`src/sim/skate/constants.js`): body radius + pad = 0.45 m, the median side reach. The arm swing past that (to 0.8 m) is a moment of the push, not the rest pose against a solid.
- A tree collider is its species variant trunk (`TREE_TRUNK_RADIUS`, the larger of the two tiers, so the low and high tier play the same) times the placement scale, plus the pad. A test keeps the procedural numbers in step with `trees.js`. The radius is the trunk only: see the 2026-12-08 update below.
- A lamp is 0.2 m + the pad (the pole is 0.158 m).
- Each building wall gets a skin of the pad + the facade relief (piers, sills: 0.16 m) as segment solids (`wallSkin()` in `geo-ground.js`).
- A parked car is its model half width (`CAR_MODEL_HALF_WIDTH`, with the mirrors) + the pad, solid as a wall. A moving car uses the model half width with no pad and stays a soft wall: it never knocks her down, stops or pins her (#261).
- Evidence: `e2e/city-clipping.spec.js` skates Nia and Marcus head on into a tree, a lamp, a parked car (side) and a wall near the spawn on the high tier. After the ride stops (speed under 1 m/s), it checks two things. First, the skater rests on the target she was aimed at: her distance to that collider is the body radius, within 0.08 m. Second, it reads every vertex of her skinned mesh once, in that final pose, between 0.1 and 1.9 m over the base of the shape. It checks these vertices against a proxy shape for each object, not against the object's rendered mesh: a circle of the measured trunk radius times the scale for the tree, a 0.158 m circle for the lamp pole, the model box (`CAR_MODEL_HALF_WIDTH` by the `CAR_SIZE` half length) for the car, and the footprint edge plus the 0.16 m facade relief for the wall. The deepest vertex, rounded to 1 mm, may be at most 0.01 m inside the circles or the wall band; any vertex inside the car box fails. The test does not check poses during the ride, angled or sliding contact, or the arm swing of a push.
- The same runs on `main` before the fix: the mesh was 0.52 m (Nia) and 0.59 m (Marcus) inside the myrtle trunks and 0.17 m and 0.23 m inside the wall relief; the lamp and the car side were already clear head on (0 m). Shots: `reports/city-clipping-286/`.

Update 2026-12-08 (review of #466):
- The tree radius in the table is the widest bark from 0.1 to 1.9 m: the root flare, the lean of the myrtle trunks and the low branches. As a collider it made the skater stop on air beside a thin trunk: of 5498 trees the median collider was 0.92 m, the largest 1.48 m, and 1091 were over 1 m.
- `TREE_TRUNK_RADIUS` is now the trunk in `TREE_TRUNK_BAND` = 0.3 to 1.0 m over the base (over the root flare, below the first branches). At scale 1: oak 0.53, pine 0.58 / 0.58 / 0.57, magnolia 0.35, myrtle 0.66 / 0.69 / 0.61, dogwood 0.19 / 0.21 / 0.2, street 0.27. On the level the median collider with the pad is at most 0.75 m and the largest is at most 1.05 m (tests in `trees.test.js` and `props.test.js`).
- The cost: the root flare (to 0.73 m, oak GLB), a head-high branch (dogwood GLB variant 2, magnolia procedural variant 2) and the top of the leaning low tier myrtle trunks (to 1.01 m) are not solid. The mesh can touch them.
- `CAR_MODEL_HALF_WIDTH` is correct for the vehicle GLBs of 2026-12-06: `scripts/collider-fit.mjs` gives the same half widths (0.984 / 0.978 / 1.168 / 1.255 / 1.111 / 1.326 / 1.541 m).
- `parkedCars()` gets the padded ground. With the trunk radius the level has the same parked cars as `main`: 450 after #511 (454 before it). The wide tree colliders removed 2. A test in `parking.test.js` holds the count range.
- The wall skin covers the center line of 22 strips. On 21 the covered part is the end of a strip at a wall (`w1409591701` ends at the wall of `w211747264`), or a stretch with 1.5 m or more of open width beside it (`w1118174884`, `w282324122`). Service street `w262895144` goes into the footprint of North Highland Steel (`r4314932`): on `main` its center line is inside the footprint from 10.04 m, and the skin moves the wall to 9.5 m. No route uses that way.
- A parked car collider is 0.21 m wider on each side than the `CAR_SIZE` box (a van). The Zone 6 route `trailToEast` cut across Montag Circle 0.50 m from the box of a parked van and stopped there. The route now follows the mapped footpath `w334597491` to its node with the Montag sidewalk `w1384938389`, then the sidewalk. The parked car stays. `scripts/zones/routes.test.js` builds every Zone 5 and Zone 6 route on the ground with the parked cars.
- Skate objects (#14, after the merge of #515): `createLevelEnv()` has a `reach` option. `scripts/place-skate-objects.mjs` uses `reach: false`, because the placement tests the footprint of a model against the props, not the skater. The tree colliders are the rendered trunks, so one trunk is wider than on `main`. The rules move `park-planter:w187954728:2` from 4.5 m to 5.5 m from the trail center line. `levels/beltline-eastside/skate-objects.json` is the new output. The scripted lap grinds the same 4 objects with no fall, no bonk, and no wall slide.

## 2026-11-30 — Capture mode and portrait framing for social video

Skate ATL appears as a short flash in vertical (9:16) social video for the Concept to Playable workshop. Main had the pieces (`?intro=`, `?date=`/`?time=`/`?weather=`, seeds, photo mode, `runScript`) but no clean, repeatable take: the HUD, touch hints, minimap and cards filled a 9:16 frame, and the frame clock ran on wall time, so a software GPU filmed a different, choppy ride.

- `?capture=1` (`src/ui/capture.js`): hides the DOM game UI (the ODbL credit stays on screen), and sets `intro=0`, `teach=0`, `mute=1`, `date=10-15`, `governor=0`, `quality=high`, `pedrigs=24` when the URL leaves them out. `quality=high` keeps the PBR look on a software GPU, which would otherwise film the low toon tier. `pedrigs=24` gives the 24 nearest walkers a rig with a smooth walk clip (the high tier has 8, often behind the camera). The other walkers step through 8 baked poses per stride (`CROWD_FRAMES`, about 7 a second), which films as stop motion. On SwiftShader a 3 s 540x960 ride took 422 s with 24 rigs and 425 s with 8.
- Held-clock stutter (`src/ui/capture.js`, `src/main.js`): the game steps the held clock by exactly `1 / fps` s, not by `now - last`. That difference rounds, and at 30 fps the 60 Hz sim ran 1 or 3 steps in about 1 frame in 100 instead of 2. The groove clips do not follow the beat clock while the held clock runs: the beat clock is on wall time, so the clips would jump between held frames. `npm run capture` writes `stepsPerFrame` (2 at 30 fps in every frame) to `run.json` and the skater and camera per frame to `motion.json`. Two cases run other counts, and `run.json` records them: a PERFECT hit stop (#338) slows the sim for its frames, and a frame with photo mode, the map or a menu open advances no sim time. A paused render (`__atl.renderPaused`) keeps the frame pending until it resumes.
- `__atl.capture.hold(fps)` / `step(n)` / `release()`: a held clock. Each frame waits for a step and advances the game clock exactly 1/fps s, so takes repeat frame for frame on any GPU. The rate is 12 to 240 fps: under 12 a frame needs more than the stepper's 5-step catch-up cap. A new `hold()` resolves the waiters of the old one with null.
- `npm run capture -- --shot intro|hero|ride` (`scripts/capture-clip.mjs`): films a shot frame by frame to PNG and MP4 (1080x1920 by default).
- Portrait framing (`framingFor` in `src/sim/camera.js`, `CAMERA.portrait`): under an aspect of 0.8 the follow camera comes closer and lower and aims higher (distance 5.6 to 4.5 m, height 2.8 to 2.2 m, look-at 1.0 to 1.5 m), so the skater is bigger and sits in the lower half and the city ahead fills the top, not the trail under the camera. The field of view stays 60 degrees. This also applies to phone play in portrait.
- Portrait values tuned again (2026-12-08): the first values (5.2 m, 2.3 m, 1.5 m) were set when the landscape distance was 6.5 m. Main changed the landscape distance to 5.6 m and the speed pullback to 0.17 (2026-12-03 entry). The portrait distance keeps the same ratio to the landscape distance (0.8), and the height drops to keep the same downward angle (about 9 degrees). On a 405x720 viewport the hips of the skater are at NDC y -0.26 at rest (-0.22 before) and -0.23 at speed. The first camera pose after a reset uses the tuning for the screen shape (`createFollowCamera`), so a tall screen does not start at the landscape pose.
- Capture mode shows the photo panel, the full map and an open menu dialog (`src/shell.css`). Before, a key opened them and the capture rule kept them invisible but active. Their buttons stay hidden.

## 2026-11-30 — Intro opens on the skater; title camera along the trail

The first 3 s of a vertical cut must show the skater. The intro was a 16 m high flight 270 m from the spawn, so she never showed, and the title orbit framed the grass bank at the side of the trail.

- Intro crane (`introPose` in `src/ui/intro.js`): the intro starts 5.2 m in front of the skater at her height, looking at her, and rises to the flight height in `INTRO.reveal` (2.5 s) while it pulls back along the trail at `INTRO.speed`. The look point moves 45 m past her, so she stays in the frame for the whole intro (9 s). On BeltLine Eastside she starts under the John Lewis Freedom Parkway bridge. `state.flight` still moves, so the flight e2e checks hold; a level without a skater keeps the plain flight.
- Title camera (`INTRO.titleStart`, `titleHeight`, `titleLook`): the orbit starts 0.15 rad from her heading (was 0.6), at 1.4 m (was 1.8), looking at 1.1 m (was 1.05), so the trail behind her and the bridge fill the frame, not the bank. The trail is in a cut, so no skyline shows from the spawn.
- `__atl.front.restart()`: the intro or the title screen again from its first frame. `npm run capture -- --shot intro` calls it after the load, because the page plays the intro while it loads.
- Crowd walk poses (`?crowdframes=<n>`, `createPedModels({ crowdFrames })`): capture mode bakes 16 walk poses per stride for the walkers without a rig (the game keeps `CROWD_FRAMES` = 8), so a far walker steps about 14 poses a second, not 7. On SwiftShader (beltline-eastside, high tier) the bake went from 305 ms to 464 ms at load and the baked vertices from 1.22 M to 2.11 M (+73%); `__atl.pedModels` reports `crowdFrames`, `crowdVerts` and `crowdBakeMs`, and `npm run capture` writes them to `run.json`. 16 in the game waits for a measurement on a phone.
- Wait for the skater model (2026-12-08, `frontHeld` in `src/ui/intro.js`): the intro and the title camera start 5.2 m from the skater, but the skater GLB arrived after the first frame. A browser run showed the capsule until intro time 2.0 s, then the change to the model. Now the load screen stays and the front clock does not run until the model is ready. A load error, `?skater=capsule`, or 6 s after the first frame (`INTRO.modelWait`) ends the wait. The first frame still starts the late loads. `__atl.front.held` gives the state.
- `?crowdframes` accepts a whole number from 1 to 64 (`crowdFramesFor` in `src/render/ped-crowd.js`). Other values give the game count (8): zero poses would leave a moving walker with no pose.

## 2026-12-03 — Ponce City Market Blender comparison

The Vite dev game accepts `?level=beltline&ponce=before` or `?level=beltline&ponce=after`. Both start on the same 100 m section of the Eastside Trail facing south. The in-game buttons and V switch the art in place. Restart stretch returns the player to the comparison start. The panel displays the median FPS and 95th-percentile frame time of the last sample window.

The Blender 5.2.4 bake places brick relief and multipane windows on the mapped east facade, rebuilds The Shed and timber approach from visual references, and drapes concrete slabs over the current terrain triangles. The GLB is 1,240,380 bytes with 57,354 triangles across 19 meshes. The approach dimensions and grade are approximate. Rapier and the skate controller use the original terrain and mapped paths. The asset is specific to the dev comparison and is omitted from the production build. [Bake script](../scripts/blender/ponce-trail.py), [asset provenance](../assets/landmarks/ponce-trial/provenance.json)

The Playwright comparison drove two 100.3 m rides per variant per tier, in Before/After/After/Before order. It verified the live switch while pushing, the restart control, matching end positions within 1 cm, and 249 colliders in every ride. Chromium 153 on an M4 Max with ANGLE Metal held 59.9 median FPS in every run. Desktop high-tier p95 was 16.7 ms before and 16.7–16.8 ms after. Phone-tier p95 was 16.8 ms in both modes. Median draw calls went from 268 to 322 on high and 59 to 71 on phone. The phone viewport and render tier ran on the Mac, so physical-phone frame time and cold-load impact remain unmeasured. [Comparison image](../reports/ponce-trial/before-after.jpg), [raw runs](../reports/ponce-trial/performance.json), [Playwright benchmark](../scripts/ponce-trial-check.mjs)

### Photo-referenced second pass

Trail-level photographs and the 2012 permit plan establish the long porch parallel to the trail and the crosswise Trestle behind it. The revision models the orange truss, suspended red letters, concrete stairs, timber screens, and rails, along with the planted verge and scored concrete. Footway and level coordinates locate the entrance. Heights, dimensions, and planting positions are approximations. The art uses photo-matched colors and bundled CC0 material scans. The first-pass performance figures above describe its smaller asset. The revised GLB is 3,005,432 bytes with 87,814 triangles across 27 meshes. [Photo and plan references](../assets/landmarks/ponce-trial/provenance.json), [original ride](../reports/ponce-trial/ponce-skate-before-after.mp4), [photo-referenced comparison](../reports/ponce-trial/ponce-skate-photo-before-after.mp4)

### 725 Ponce and the east trail edge

The next Blender pass adds the 725 Ponce frontage across from The Shed. Photographs inform the pale concrete bays, blue-gray windows, dark canopy, timber grocery porch, outdoor steel stair, and rust-colored planters. The frontage overlays the game's generic facade and its procedural mural on the study variant. The mapped access loop guides the planting island and gaps in the trail-edge grasses. The copy uses approximate dimensions and the level's existing collision. The combined Draco GLB is 3,734,392 bytes with 133,326 triangles across 51 meshes. [Photo references and credits](../assets/landmarks/ponce-trial/provenance.json)

The comparison uses the photo-referenced Shed pass on the left and the new combined pass on the right. Both sides replay the same 100.3 m line at the previous speed and share an identical camera turn toward 725 Ponce. Headless Chromium verified matching skater and camera positions across the 774 frames and 249 colliders in both runs. The 60 fps video is a fixed-timestep capture. [Side-by-side ride](../reports/ponce-trial/ponce-skate-725-ponce-comparison.mp4)

### Landscaping and trail surfaces

Trail-level Atlanta Beltline and Garey Gomez photographs informed the lawn by The Shed, the taller grasses and shrubs by 725 Ponce, and the concrete and gravel edges. The Blender bake follows the existing terrain triangles, uses subtle color changes between concrete pours, and blends the lawn into the underlying level. The dev comparison replaces 16 tree meshes at their existing trunk anchors in After and restores the original instances in Before. The tree forms and planting locations are visual estimates. The combined GLB is 6,166,956 bytes with 227,397 triangles across 62 meshes. [Photo references and material credits](../assets/landmarks/ponce-trial/provenance.json)

The recording pairs the previous Shed + 725 Ponce capture with the landscaping pass. Both rides cover 100.3 m with matching skater and camera positions at all 774 samples and 249 colliders. Chromium also verified the tree swap in both directions. [Landscaping comparison](../reports/ponce-trial/ponce-skate-landscaping-comparison.mp4)

### Ford Factory trail frontage

The Ford Factory pass follows the OpenStreetMap footprint and the recent exterior images in the property gallery. The trail wall gets red-brick piers, recessed factory sash, the shallow pale arch row and cornice, blue tile inserts, and the low shop awnings and stepped patios. The south return uses the light masonry visible in the aerial photograph. Window dimensions and patio grades are estimated from the photos. The terraces and facade are render geometry and the original level colliders continue to drive the skate run. The combined asset is 6,617,432 bytes with 262,537 triangles across 81 meshes. [Photo references](../assets/landmarks/ponce-trial/provenance.json)

The recording compares the landscaping pass with the Ford Factory addition. The original camera movement, skater positions, and 249-collider count match across the same 774-frame, 100.3 m run. The Ford frontage is most visible on the left side of each view in the first five seconds. [Ford Factory comparison](../reports/ponce-trial/ponce-skate-ford-factory-comparison.mp4)

### Signal House and the North Avenue bridge approach

The next section adds the glass and metal Signal House frontage, patio with curved paver courses and planted tree circles, and galvanized rails with wire infill near North Avenue. The photo-referenced apron and lawn tie into the previous pass. The concrete trail uses the existing terrain triangles and the level's bridge deck sampler at the run-on joint. Patio and architectural dimensions are estimates, and the prior level colliders still drive skating. The combined GLB is 7,446,008 bytes with 303,509 triangles across 104 meshes. [Photo references and material credits](../assets/landmarks/ponce-trial/provenance.json)

The 75.1 m comparison starts at skating speed where the previous 100.3 m recording ended and stops at the bridge approach. Both scenes use the same ride and brief look toward Signal House. Chromium checks the skater and camera at all 566 captured frames. [Signal House comparison](../reports/ponce-trial/ponce-skate-signal-house-comparison.mp4)

### North Avenue bridge and south landing

The next pass refines the steel mesh and deck joints on the North Avenue bridge and carries scored concrete, lawn and planted shoulders through the south landing. The mapped Excelsior Mill paths remain open. Concrete retaining walls and a low weathering-steel garden edge follow the landscape photographs. The visible facades take their materials and proportions from photos of Excelsior Mill, 755 North, and the North & Line corner. The visual overlay uses the existing terrain and bridge deck sampler. Facade dimensions and planting are estimates. The combined GLB is 8,314,484 bytes with 362,652 triangles across 139 meshes. [Photo references and material credits](../assets/landmarks/ponce-trial/provenance.json)

The comparison starts at the 175.4 m finish of the previous run and continues for another 75.0 m. Chromium compares camera and skater positions across 528 recorded frames with the existing 249 colliders. [South landing comparison](../reports/ponce-trial/ponce-skate-north-avenue-south-landing-comparison.mp4)

### North & Line trail frontage

The next 75.0 m carries the scored concrete south from the bridge landing and models the North & Line frontage, planted slope, terraced garden walls, and mapped side path. TSW and Smith Dalia photos guide the granite base, charcoal balconies, weathering-steel edges, and layered grasses and flowers. Eleven new tree meshes use the existing trunk anchors. The terrain and mapped paths guide the visual overlays. Facade dimensions, wall profiles, and planting are estimates. The combined Draco GLB is 9,484,820 bytes with 440,527 triangles across 148 meshes. [Photo references and material credits](../assets/landmarks/ponce-trial/provenance.json)

The comparison begins at the 250.4 m finish of the south landing ride. Chromium matched the skater and camera poses at all 565 recorded frames and counted 249 colliders in both runs. The 60 fps video is a fixed-timestep capture. [North & Line comparison](../reports/ponce-trial/ponce-skate-north-line-comparison.mp4)

### 755 North and the Angier Springs approach

The next 75.0 m continues beside the planted banks below 755 North toward the Angier Springs access point. Trail photos guide the scored concrete, longitudinal center seam, dark porous shoulders, and low-profile fixtures. The building and landscape photos guide the two flanking facades and the prairie grasses, shrubs, and occasional golden blooms. The Blender art reuses 15 tree anchors and four light locations, and the game still uses the same terrain and collision. Details and plant positions are photographic estimates. The dev comparison loads the existing Ponce GLB and a 4,902,240-byte Angier GLB containing 138,954 triangles across 38 meshes. The two files stay below the per-file asset limit. [Photo references and material credits](../assets/landmarks/ponce-trial/angier/provenance.json)

The 60 fps comparison begins at the 325.4 m finish of the North & Line ride and stops short of the access junction. Chromium matched all 564 skater and camera poses between passes, with 249 colliders in each. [Angier Springs approach comparison](../reports/ponce-trial/ponce-skate-angier-approach-comparison.mp4)

### Angier Springs junction

The next 75.0 m crosses the Angier Springs spur and continues to the next Fourth Ward access path. The Blender pass carries the scored concrete and porous shoulders through the junction, with breaks at the side paths. Atlanta Beltline photographs guide the park entrance's tactile strip, upper concrete deck, stair runnels, mesh railings, and glazed elevator tower. The adjacent facades use the office and brewery architecture photos. The park access structures are visual geometry, with estimated dimensions and the existing level colliders. The dev comparison loads the 4,564,480-byte junction GLB alongside the two earlier assets. The new file contains 136,900 triangles across 36 meshes. [Photo references and material credits](../assets/landmarks/ponce-trial/junction/provenance.json)

The comparison starts at the 400.4 m finish of the previous ride. Chromium matched the skater and camera poses at all 564 frames, counted 249 colliders in both runs, and verified the in-game switch restored the original props. [Angier Springs junction comparison](../reports/ponce-trial/ponce-skate-angier-junction-comparison.mp4)

### Common Ground and New Realm

The next 75.0 m passes the brewery and the warehouse veranda. The ai3 and New Realm photos guide the timber canopy, raised lettering, divided windows, and layered patio with concrete stairs, dark rails, planters, and picnic tables. Draped concrete slabs continue the trail through the two mapped access paths. Architectural dimensions are estimated, with the same level collision in both passes. The new Draco GLB is 4,379,760 bytes with 115,463 triangles across 41 meshes. [Photo references and material credits](../assets/landmarks/ponce-trial/common-ground/provenance.json)

The 60 fps comparison begins at the 475.4 m finish of the Angier Springs ride. Chromium matched all 564 frame poses and verified that the Before and After buttons swap the corresponding props. [Common Ground comparison](../reports/ponce-trial/ponce-skate-common-ground-comparison.mp4)

### South Common Ground and Telephone Factory Lofts

The following 75.0 m passes the south warehouse and reaches the Telephone Factory Lofts. Project photography and the factory aerial inform the dark steel warehouse canopy and divided glass, raised patio, buff brick factory walls, and long rows of steel sash. The Blender landscape follows the existing level grade and leaves room for both storefront approaches using the same walk geometry as the base view. Patio and facade dimensions are estimates. The Draco GLB is 4,635,056 bytes with 128,460 triangles across 38 meshes. [Photo and material credits](../assets/landmarks/ponce-trial/telephone-factory/provenance.json)

The 60 fps comparison starts at the 550.4 m finish of the Common Ground ride and uses that pass as its baseline. Each 564-frame run uses the same scripted input, camera movement, and 249 colliders. [Telephone Factory comparison](../reports/ponce-trial/ponce-skate-telephone-factory-comparison.mp4)

### Ralph McGill Boulevard bridge

The next 75.0 m continues past the Telephone Factory stair tower and onto the Ralph McGill Boulevard bridge. Real bridge photographs guide the concrete deck joints, dark wire guardrails, steel girders, and the adjacent timber railroad span with its retained rails. The approach follows the existing terrain and bridge deck sampler. The comparison swaps the bridge structure in the renderer and uses the same merged collision meshes in both modes. Deck details, rail geometry, and plant placement are photographic estimates. The art repositions three visual props clear of the railroad deck. The Draco GLB is 4,301,528 bytes with 130,915 triangles across 41 meshes. [Photo and material credits](../assets/landmarks/ponce-trial/ralph-mcgill/provenance.json)

The 60 fps ride begins at the 625.4 m finish of the Telephone Factory replay and ends on the bridge. Chromium matched the camera and skater at all 565 frames and counted 249 colliders in each pass. [Ralph McGill bridge comparison](../reports/ponce-trial/ponce-skate-ralph-mcgill-bridge-comparison.mp4)

## 2026-12-04 — Eastside Trail full-route baseline

Use the continuous 2.05 km Ponce-to-Krog District access replay to review the Eastside level across location packages. The first package starts at the 700.5 m Ralph McGill replay finish, crosses the south landing at 709.5 m, and ends at the Willoughby Way turn at 899.0 m with a short connector lead-in. The northbound replay and the connector ride check how the environment reads off the southbound comparison line. The playable-block skate-object issue remains open because the Ponce camera stretch still lacks nearby grindables and the level has no authored ramp. Local Chromium figures establish the comparison baseline. Physical-phone measurements are pending. [Route, ride, and measurements](../reports/eastside-baseline/README.md) · [World roadmap](games/2026-12-03-skate-atl-world-roadmap.md)

Use complete push strokes when planning new skate-camera replays. The original speed-threshold input caused 123 clip switches in the opening 13 seconds. Holding each stroke through its normal cadence reduced that to 26 at approximately the same distance. The option lives in the replay planner so older comparisons can reproduce their original routes. [Cadence comparison and replay evidence](../reports/eastside-baseline/README.md#nias-replay-cadence)

### Freedom Parkway spawn art

The trail-level Freedom Parkway photos establish the approach’s concrete joints, the repeating bridge girders and piers, and the Marketplace stalls and gravel apron on the west side. The Freedom Park Trail span and concrete surfaces follow the same existing deck and terrain heights. The comparison loads one 3.04 MB Draco GLB separately from the earlier Ponce art. Its dimensions and vegetation are approximate, with the base collision retained. Use `?level=beltline&freedom=after&skater=nia` for the dev comparison at the normal Eastside spawn. The paired 75.05 m ride begins at that spawn, turns the starting view south toward the bridges, and matches Nia’s complete push strokes and camera across 683 frames. [Photo references](../assets/landmarks/freedom-spawn/provenance.json) · [Ride and screenshots](../reports/freedom-spawn/README.md)

### PBR default and the next 75 m toward Bernina Avenue

The normal Eastside level now selects the tuned PBR sun, sky lighting, grade, and materials on all render tiers. Quality still controls shadows, post effects, and draw distances. Nia uses her native GLB PBR materials. The prior Freedom Parkway desktop comparison already used this PBR look. Its earlier emulated-phone run used the toon default in effect at the time.

The continuation keeps the Freedom Parkway asset on both sides and adds a separate 3.06 MB Draco GLB for the next 75.03 m. Trees Atlanta’s Succession Hill photos guide the grass, thicket, and small trees. Mapped access paths, concrete joints, and shoulders follow the level’s terrain. The new scanned materials carry base color, normals, and roughness. The same 683 lead-in ticks bring Nia to the exact prior finish before the matched 622-frame skate-camera recording. [PBR comparison and evidence](../reports/freedom-south/README.md) · [Photo sources](../assets/landmarks/freedom-south/provenance.json)

### Bernina Avenue access and PBR ambient occlusion

The desktop PBR ambient-occlusion pass was darkening the pavement in a speckled halo around the moving skater. On matching Freedom Parkway frames the halo disappeared with ambient occlusion disabled and remained with just the ink pass disabled. Keep the PBR pass at a 0.85 m radius and 0.4 m depth thickness for tighter contact shading. The same 12-sample pass and directional shadows remain in place. The toon look keeps its wider occlusion profile.

The Bernina access comparison continues the same ride through the mapped access at Elizabeth Street and past the Beech Circle area. Trees Atlanta and the Georgia Native Plant Society photos guide the woodland understory, pale pavement, granite edging, and central planting. The Blender GLB is 2.69 MB compressed and uses scanned PBR materials for the concrete, gravel, woodland ground, and granite. The circle dimensions, plant spacing, and wayfinding details are modeling estimates. The preview keeps the previous Freedom Parkway art loaded in both views and uses the existing collision. [Bernina ride and speck investigation](../reports/bernina-access/README.md) · [Photo and material credits](../assets/landmarks/bernina-access/provenance.json)

### Nia’s planted-skate coast and the North Highland Steel approach

The realistic PBR export on this branch used the earlier ATL Ryde coast. Its alternating drag step brought Nia’s ankles within 2 cm. Bring the planted stance from the v3 rink glide onto the realistic rig using the current leg IK. Keep a left-foot lead and a light weight shift with relaxed arms. The transfer replaces the coast in both shipped texture variants. The mesh, texture, and other clip payloads match the original files.

The next 75.10 m starts at the exact previous Bernina finish and continues alongside North Highland Steel past the mapped spur. Use photos and aerial imagery for the red-orange brick bays, ribbed metal between them, dark balcony rails, and the planted trail banks. Preserve the level building footprint and terrain. The new 2.39 MB Draco GLB is loaded by the local comparison, with the earlier corridor art and collision shared by both modes. The same 624 frames use the repaired coast and completed push strokes in each run. [Ride and animation evidence](../reports/highland-steel/README.md)

### Painted Park and the Inman Park Village street edges

The next 75.04 m begins at the exact North Highland Steel finish and passes Painted Park. Owner-supplied trail photos and a ground-level photograph inform the arch, hedge, circular courtyard, gazebo and glazed frontage. Aerial photography and the existing map place the service lanes and paths. Use mapped street junction patches, sidewalk cuts and curb ramp grades for the visual pavement, with unmarked asphalt for the local access lanes. The main streets retain the markings in the existing street layout. The grade-separated Highland Avenue crossing is farther south at 135.8 m from the handoff and is outside this pass.

Both art modes keep the same map and collision. Chromium checked eight positions on the trail, entrance footway, junction, roadway and sidewalks and skated along the access lane. The 60 fps comparison uses Nia’s restored coast and completed strokes on both sides. [Ride and street evidence](../reports/painted-park/README.md)

### Highland Avenue overpass and skater framing

The Highland Avenue comparison continues 75.07 m from the exact Painted Park handoff. The Eastside Trail runs underneath the north sidewalk at 48.8 m, the roadway at 60.7 m and the south sidewalk at 73.7 m. Use the mapped deck and approach profiles for the two sidewalks and the asphalt roadway. Keep the map’s lane markings and use the archived photographs to guide the exposed steel, concrete piers, masonry, outer parapets and light handrails. The underpass paint is original artwork. The local preview swaps the three bridge structures and hides canopy and lamps that intersect the span. [Replay and browser checks](../reports/highland-bridge/README.md)

The player and NPC clones use the same full-scale rigs. Measured GLB heights are about 1.70 m for Nia and 1.78 m for Marcus. The adult walker mesh measures 1.71 m. For readability, shorten the follow-camera distance from 6.5 m to 5.6 m at rest and reduce speed pullback from 0.22 to 0.17 m per m/s. On the same replay, a 1.70 m standing reference fills a median 17.2% of picture height, up from 15.0%. Both sides of the art comparison use the revised framing.

### Montag Circle access and relative scale

Continue 75.12 m from the Highland Avenue finish along Montag Circle and Mariposa Lofts. Both comparison views load the Highland bridge pass. The new Blender art follows the mapped 4.30 m trail, 3 m access spur and apartment-side sidewalk. Carry the visual approach to the roadway edge, using asphalt where the access lies across the street. Base collision and playable grade stay consistent between the two views.

The relative-scale audit checked characters against doors, a bench, lamps and nearby tree geometry. Keep the characters at their authored heights and use the closer chase camera. Check individual outliers against real site references. The map gave the small Mariposa poolside footprint a default 15 m apartment height. The new preview uses a 3.2 m single-story model estimated from aerial imagery. [Scale research](research/2026-12-04-skate-atl-relative-scale.md) · [PBR ride and street checks](../reports/montag-access/README.md)

### Highland connector and Inman Way

Keep Nia, Marcus and adult NPCs at their established world scale. Epic’s character and doorway guidelines provide comparison points for common props. On this stretch, follow the authored 2.10 m residential doors and 1.07 m trail rail tops, and keep the 4.30 m trail, 3 m connector, 8 m Inman Way centerline corridor and 2 m sidewalks tied to the playable map. Where the road and trail margins approach each other, keep the continuous trail paving and leave space clear of fences and foliage props.

The next 75.03 m continues from the exact Mariposa finish and passes the Highland connector at 18.18 m. The Blender asset adds the low boardwalk, granite drainage and two stair flights from the real connector photo. The modeled stair surfaces follow the playable slope. Add brick stoops, white cornices and iron handrails to the Inman Way house using the local photographs and mapped footprint. Both comparison modes retain the prior corridor overlays and the same playable ground. [PBR comparison and browser checks](../reports/inman-way/README.md) · [Relative scale audit](research/2026-12-04-skate-atl-relative-scale.md)

### Inman Lane junction and the Inman Village Curve

Continue 75.05 m from the Inman Way finish. Use exterior photos and aerial imagery for the curved brick townhomes, cream cornices, courtyard planting and paved edges. Keep the trail 4.30 m wide and use the existing furniture placements. The photo-referenced Blender art uses a 3.29 MB Draco GLB in the comparison. [Photo and material credits](../assets/landmarks/inman-curve/provenance.json)

Fit the road and sidewalk geometry together at the Inman Way and Inman Lane T-junction. The three approaches have estimated paved widths of 4.60, 5.20 and 4.65 m, with two continuous 1.50 m building-side sidewalks and two curb-ramped connections to the trail. Build crosswalks using the direction and width of each existing street arm. The BeltLine map, collision and Blender overlay share the corrected street layout, and both replay views use it. The overhead comparison shows the street correction directly. [Replay and junction checks](../reports/inman-curve/README.md)

### Ladybird Grove approach south of the Inman Village Curve

Continue 75.10 m from the exact Inman Village Curve finish, ending about 9 m short of the John Wesley Dobbs trail access. Aerial photography shows one continuous parking court with a planted island. Build that shape into the playable map, join its south driveway, and keep the 2 m sidewalk along the edge of the court and around the neighboring building. Use the observed parking-stripe directions and keep the trail clear of road paint. The two access paths remain on their mapped alignment. [Surface checks](../reports/inman-south/street-and-sidewalk-checks.json)

Use Ladybird's photographs as reference for the PBR timber deck, screened frontage, yellow umbrellas and railings. Both views keep the corrected road and sidewalk geometry. The new look is the After view of the local comparison. [Asset provenance](../assets/landmarks/inman-south/provenance.json) · [Replay and browser checks](../reports/inman-south/README.md)

### John Wesley Dobbs Avenue access and remodel coverage

Continue 75.02 m from the Ladybird finish, crossing the pedestrian connection at 8.98 m. Keep both 3 m connector paths and the 4.30 m trail connected. Set the terminal avenue approach to 5.40 m and carry the 2 m sidewalk along the Cotton Docks frontage to the west footway. Build the PBR overlays from the same street and sidewalk plan as the playable level. The trail junction is a pedestrian crossing with no street zebra. The new art models the Cotton Docks brick frontage and green loading canopy, and Rathbun's steel patio canopy, brick fireplace and corrugated upper volume from photographs. [Replay and browser checks](../reports/dobbs/README.md)

Count main-trail coverage along the 2.046 km Ponce-to-Krog baseline. After Dobbs, the photo-referenced spans total 1.526 km. The remaining trail is approximately 324 m between Ralph McGill and the Freedom Parkway spawn and 195 m farther south to Krog. For a separate full-map estimate, count each 10 × 10 m tile touched by a photo-referenced Blender triangle. Dobbs raises that footprint from 5.9% to 6.6% of the playable map. A touched tile can contain both remodeled and base art. [Full-map coverage](../reports/dobbs/whole-map-coverage.png) · [Measurement data](../reports/dobbs/whole-map-coverage.json)

### December 5, 2026 · McGruder walk and Bicycle Barn

Continue 75.09 m from the John Wesley Dobbs finish. The 3 m McGruder footway meets the trail at 43.29 m. Keep the west access drive, connect the Sampson sidewalk to the footway with a 1.65 m walk, and rebuild the paved court across the trail around its planted divider. The court connects to Krog Street via two driveways and remains separate from the BeltLine. The painted street crossings stay at Sampson and Krog, and the trail footway junction is unstriped. The parking envelope and sidewalk dimensions are photographic estimates.

Use the photo-referenced Bicycle Barn roofs and gravel yard, the south Cotton Docks frontage, and the painted panels and windows of 130 Krog in the After view. Both replay views use the corrected playable surfaces. Chromium replayed the same 623 frames with the closer camera, restored coast, and completed push strokes. After this pass, about 444 m of the main Ponce-to-Krog route remain. [Replay and crossing evidence](../reports/mcgruder/README.md) · [Parallel build plan](games/2026-12-03-skate-atl-world-roadmap.md#parallel-build-plan--december-5-2026)

### December 5, 2026 · North Avenue street-to-trail approach

Use the mapped east connection from North Avenue through Ford Place to the secondary BeltLine bridge. Continue the sidewalk to both ends of the driveway crossing so the same curb ramps serve the visible paving and skate controller. Use the existing bridge sampler for the graded access walk and preserve the west span's original profile while smoothing the road beneath the bridges. Both comparison views use the corrected playable surfaces.

The tuned PBR level loads the two portable zone assets near Ponce and retains the legacy landmark overlay. The new geometry follows the mapped widths and clips at `z = −670 m`. The original Ponce GLB continues into the next zone and its overlap stays on the integration handoff. [Source, playable route, and seam ownership](../reports/eastside-zone-1/README.md)

### December 5, 2026 · Integrate Eastside zones 1, 3 and 7

Load the three geographic packages in the normal PBR level by proximity. Preserve the current skatepark challenge pad and clip the added photo-referenced skate surfaces around it. Rebake the authored meshes against the current terrain and keep the original-source ground scans available for Blender. The application continues to use the packed PBR textures. The same fixed-step Ponce-to-Krog ride matched camera and skater on 6,953 video frames. [Integrated browser and replay evidence](../reports/eastside-three-zones/README.md)

### December 5, 2026 · Integrate Eastside zones 2, 4 and 5

Build on the PBR level deployed by PR #497. The Angier package connects the mapped BeltLine Gateway approaches and North Angier crossing to the Historic Fourth Ward Park lower loop. It preserves the elevations of the pond bridges and the prior Ponce and Ralph McGill packages. The Freedom Park and Highland package fits the bridge structure to the playable deck, carries the marked crossings to the curb cuts, and keeps the Alaska stairs distinct from the at-grade approaches. The Dobbs and McGruder west package follows the mapped sidewalks, fits the east Sampson landing, and ties into the existing Bicycle Barn and Krog connection.

Stream the photo-referenced models by proximity. Keep the procedural bridge structures and Cotton Docks buildings visible until their replacement assets have loaded. Use mapped structure IDs so the Highland and Ralph McGill replacements can load independently. In development, `eastside-wave2=before` leaves the deployed PBR art in view and omits the new zone overlays while keeping the integrated playable surfaces. The full Ponce-to-Krog capture compares the two compiled builds with the same fixed-step input and camera settings.

[Angier references and source](../assets/landmarks/eastside-zone-2/provenance.json) · [Highland references and source](../assets/landmarks/eastside-zone4/provenance.json) · [Dobbs and McGruder references and source](../assets/landmarks/eastside-zone-5/provenance.json)

### December 6, 2026 · High PBR frame pacing in populated scenes

High PBR keeps its full post chain while frame pacing holds. A measurement window with at least 15% of frames taking 40 ms or longer now also steps down the existing resolution ladder. The final rung uses the one-pass PBR grade already used on phones. It drops the additional ambient occlusion geometry pass and bloom while retaining the PBR materials and lighting. The scene still runs buildings, crowds, pedestrians, cars and optional animated NPC skaters. Use frame-time tails as well as the median when checking populated rides.

### December 6, 2026 · Triangle and transfer budgets for populated Eastside PBR

High PBR reconstructs ambient-occlusion normals from the main scene depth. The full PBR grade, sun shadows, bloom and material maps stay in the render chain. The toon outline pass still uses its separate geometric normals. Use frustum-sized sections for the edge fence so unseen posts and their shadows leave the draw list. Use the coarse surface meshes past 190 m in the normal high Eastside PBR view. The detailed terrain, painted crossings and playable collision surfaces remain in the near view.

Hold the photo-referenced Eastside model requests until the first rendered frame. Stream the Freedom South landscaping pack within 70 m. Repack the larger Blender models as Draco and WebP, locking the edges of static meshes during simplification. Use compact PBR textures for ground layers, traffic, walkers and the NPC skater model that differs from the selected player model. Keep the player's existing skater asset and keep the playable streets, prop placements, rigs and animations.

The populated high-PBR spawn benchmark reached 1.01 million triangles, 20.62 MB transferred and 4.97 MB before the first frame, all within the existing triangle and transfer limits. The benchmark still exceeds the geometry-count and JS heap limits. Compare continuous route peaks and network bytes separately from the spawn caps.

### December 8, 2026 · Ponce and Freedom Parkway frame pacing

Reuse the pedestrian place and obstacle indexes and the traffic lane network across run resets. Each run still starts with fresh actor state and the same seeded population. Use a conservative model-root sphere that covers the shipped pedestrian animations. Convert it to each skinned mesh's local space to account for the rig's units. A newly assigned walker can enter the camera or shadow frustum without computing a bound from tens of thousands of skinned vertices during the draw.

Prepare the streamed Ponce and Freedom Parkway art before swapping it into the scene. Spread texture uploads over multiple animation frames and start shader compilation against the live lighting with the appropriate output mode. Keep the procedural fallback visible while the replacement is prepared. The photo art, material maps and population limits are the same in both builds. Check the opening reset separately from the continuous populated laptop and phone replays.

### December 8, 2026 · Eastside zone 6: Inman Village and Lake Avenue east blocks

Zone 6 is the last zone of the parallel build plan: `z` from 470 m to 760 m, east of `x = -50 m` (#509). The normal PBR level now streams four Draco packages for it by proximity, 3.42 MB in total. No package loads at the normal spawn.

The earlier trail passes for Inman Way, the Inman Village Curve and Ladybird Grove ran only in the development comparison. Zone 6 rebuilds their photo-referenced buildings with the same Blender builders and puts them in the normal level. The 131.6 m of main trail between the Zone 4 line and the Zone 5 line uses the Zone 5 concrete recipe, so the two sides match at `x = -50 m`. The streets, sidewalks and curb ramps of the east blocks use the shared scanned asphalt and concrete. The ordinary buildings of the east blocks keep the shared PBR facade kit.

One owner for each feature on a zone line, by mapped feature ID. Zone 6 owns the Inman Way townhomes `w211062132`, the curve townhomes `w334597487` and Ladybird Grove `w211061638`. Ladybird Grove is west of `x = -50 m`, but Zone 5 did not replace it and the building stays whole. The Krog Street sidewalk `w742982447` stays with the McGruder package. Each street and sidewalk that crosses a line is split at the line.

A parked car stood on the mapped Lake Avenue crossing at Hale Street (`w1384831587`) and closed its curb ramps. A level can now mark a mapped crossing `keepClear`, and the parking pass keeps a car 1.5 m clear of a marked crossing. Zone 6 marks its 12 mapped crossings. Each other parked car keeps its place, kind and color.

In development, `?zone6=before` shows the level without the Zone 6 packages for a matched comparison. [Evidence and handoff](../reports/eastside-zone-6/README.md) · [Photo and material credits](../assets/landmarks/eastside-zone-6/provenance.json)

## 2026-12-08: Joint limits and a gate for the skater clips in Blender (#504, #317)

Why: the Cascadeur test of 2026-12-01 to 2026-12-03 moved the arms past their limits and had a 175 degree ankle flip in the push clip. The Blender physics pass had only the 13 Crossroads checks, and all shipped clips pass them.

Decision:
- One data file has the rotation limit of each joint: `scripts/blender/skater_joint_limits.json`. It has 18 profiles for the 65 joints of the Mixamo rig. Each profile and each value has a source or a reason. The 13 Crossroads values (`LIMITS`, `IMPOSSIBLE`) are in the same file; `skater_joint_limits.py` reads them from it.
- The limit rule: normal range of motion (the AAOS table, as given in Norkin and White) plus 25%, rounded up to 5 degrees. A value over a limit is a FAIL. There is no WARN level for the new limits.
- Exceptions, each with its reason in the file: the knee and the elbow are hinges (bend, hyperextension, and the angle off the hinge axis); ankle dorsiflexion uses the weight-bearing value (40 degrees, the lunge test), not the 20 degrees of the table; the knee pole angle of the rigs (23 to 24 degrees, #170) is added to the knee off-hinge limit and to the foot toe-out limit; the toe bone is in a rigid skate (30 degrees up, 10 degrees in the other directions); the end markers of the rig must stay at rest; the root has no limit.
- The measure does not use the bone rolls: the rotation of a joint is read in the axes of the armature, relative to the rest pose, as a swing and a twist. The upper arm is read from the arm at the side of the body, not from the T-pose. A right joint is mirrored, so one profile applies to both sides. `scripts/blender/joint_gate.py` has the full text.
- Ankle flip: the foot turns more than 45 degrees between 2 frames, relative to the shin (1350 degrees per second at 30 frames per second; the fastest ankle motion of an athlete is about 1000). Wheel flip: the foot bone or the toe bone turns more than 90 degrees between 2 frames in armature space. Ground: the lowest skate vertex is more than 5 mm below z = 0.
- `npm run gate:skaters` runs the gate headless on all clips of Nia and Marcus and writes `docs/characters/joint-gate/` (`README.md`, `nia.json`, `marcus.json`). It exits with code 1 when a clip fails. Set `BLENDER` to the Blender program when `blender` is not on the path. `npm run gate:skaters:self-test` is the control.
- `skater_physics_pass.py` runs the gate on each clip that it makes. When a clip fails, the run exits with code 1 and the GLB gets the name `<name>-physics.rejected.glb`, so the graft step does not find it. `graft-clips.mjs` did not change.
- This change does not change a GLB. The clip fixes belong to #510.

Result on `main` (Blender 5.2.5 LTS, 30 frames per second): 28 PASS and 39 FAIL of 67 clips (Nia 17 PASS and 15 FAIL of 32; Marcus 11 PASS and 24 FAIL of 35). No clip has a wheel flip. One clip has an ankle flip (Marcus `air_rocket`, 45.1 degrees). Four clips have a skate in the ground (`grind_soul` and `grind_unity` of both skaters, 10 to 24 mm). Most failures are the foot: dorsiflexion of more than 50 and up to 123 degrees in the jumps, the landings, the air tricks, and the bail, and a foot twist of up to 179 degrees in the Marcus air tricks and `dance_sitspin` (with a thigh twist of 178 degrees: the leg is turned one half turn and the foot turns it back). The report has the worst frame of each clip.

Limits of this decision:
- The ranges in the data file are the standard values of the AAOS table and of Neumann, written from memory. Nobody compared them with the books in this session. An owner or a physical therapist can correct a value in the one file.
- A swing reading is exact for a motion in one plane and approximate for a mixed motion. The shoulder is the weakest reading.
- The 25% margin and the two flip limits are choices. Before the knee pole angle went into the toe-out limit, 54 of 67 clips failed on a trait of the rig, not on a fault of a clip.
- The rail of a grind is not in the clip, so the gate reads a skate on a rail against z = 0. #510 must decide: move the skates up in the 4 clips, or give the grinds a written exception.
- A FAIL is a number. A person did not look at the failed frames.

The follow-ups of #317 (review of #313), in `skater_physics_pass.py`:
1. The wheel step is computed before the support polygon (`wheel_lift`). A dragging skate that the step puts on the ground is in the polygon, also when its sampled lowest point is above `CONTACT`.
2. The `A_UP` bound is applied again to the vertical target after the recoil and the drive load. The report has the final vertical acceleration of the keyed clip (`vertical_final`); a value out of range prints a WARN and does not stop the run.
3. `reach_ok` takes the leg lengths from the original matrices and the ankle positions from the targets. A frame that stays out of reach loses its hips shift, and then its wheel step; the report lists the frames (`reach`).
4. `spine_check` measures the spine bend and twist of the final pose on every frame, before the keys, against `spine_bend_max_deg` and `spine_twist_max_deg`. A frame over a limit gets its source spine rotation back.
5. Reports: `docs/characters/physics-pass/*-clip-probe-after.json` and `*-joint-limits.json` are new, from the shipped GLBs and the present code. `*-metrics-shipped.json` (new, `--measure`) has the metrics of the shipped `push`, `coast`, and carve clips. `*-metrics.json` (before and after of the run of 2026-11-21) is not regenerated: that needs a new pass on the clips from before the pass and a new graft, which is the work of #510.

The pass ran in a scratch directory on both skaters with these changes, and the output was not grafted. In that run the new repair paths did nothing: the vertical target was in range, no frame was out of reach, and the spine was at 25 degrees or less. The paths have no test with a clip that needs them.

### December 8, 2026 · Grind sparks, carve sparks and skate trails (#501)

Add 3 skate effects to the effect layer, in the style of Jet Set Radio and Hi-Fi Rush. Grind sparks are quads stretched along their travel; they leave the contact skate backward along the rail. Carve sparks leave the wheels of the outer skate, outward. Skate trails are one flat ribbon behind each skate, in the district accent with a pale center line.

Limits. Carve sparks need a bank angle of 0.9 rad or more and a speed of 6 m/s or more. The bank angle is `atan(speed × yaw rate / g)`, from two controller ticks. A full keyboard carve gets there at 5.2 m/s; a half stick carve at 10 m/s. Trails start at 8.5 m/s and stop under 7.5 m/s. Grind sparks need 2 m/s. Real skaters must review these values.

Pool and budget (#492). The effects live in one pool of typed arrays (`src/render/effects/skate-fx.js`): 32 spark slots and 20 ribbon quads, made once. A spawn takes the oldest slot. A tick and a frame change the arrays in place and make no object. The instances draw in the burst mesh, as 2 new shapes, so the effects add no mesh and no draw call. The older bursts draw first; the skate instances take the room that is left in `FX.burst.max` (96), and the layer counts each instance that it cuts. The older burst list of `fx.js` (dust, wall sparks, stars, petals) keeps its copy-on-step design: #492 asks for a change there only when a profile shows a problem, and the stress run shows none.

Tiers. Off on the low tier, with `prefers-reduced-motion`, and with `?fx=0`. The phone tier makes 24 grind sparks and 16 carve sparks per second and keeps 5 trail samples per skate. The high tier makes 60 and 40 per second and keeps 10.

Emissive. The spark colors are 0.91 and 0.90 and the trail is 0.8, all under the 0.92 night bloom threshold. No skate effect blooms.

The skate positions come from the controller state (a stance of 0.30 m on the ground, in line on a rail), not from the model bones. This keeps the module pure and keeps `src/main.js` out of the foot IK. The cost: a ribbon can start a few centimeters from a wheel in a wide pose.

Size. The follow camera is about 8 m from the skater, so a real spark size does not show. A spark is a wedge 0.12 m wide and 0.3 to 0.8 m long; a ribbon is 0.17 m wide at the skate. The grind sparks fan up and to the side, because the camera looks along the rail.

Positive light. The effects show speed and style. They do not show fire, smoke, damage, or a hazard, and no effect starts from a contact with a car or a person.

Overdraw on the phone tier (#495), measured in headless Chromium (SwiftShader, 1280 × 720, device pixel ratio 1). A test hook draws each effect quad into an offscreen target with additive blending, with no depth test and no discard, and counts the fragments. The result is the upper limit of the transparent pixel work.

| Effect alone | Phone: part of the screen | High: part of the screen |
| --- | --- | --- |
| Grind sparks | 0.32 % | 0.91 % |
| Carve sparks | 0.25 % | 0.76 % |
| Skate trails | 0.38 % | 0.90 % |
| Speed lines | 0.25 % | 0.45 % |
| Wall-slide sparks (#105) | 2.66 % | 3.81 % |
| Landing dust (#105) | 5.08 % | 8.98 % |

The 3 new effects together are 0.95 % of the screen on the phone tier (2.57 % on the high tier), so they get no further cap. The Playwright spec fails above 1.5 % on the phone tier. The highest cost is the landing dust of #105, then the wall-slide sparks; a cap of those effects stays with #495. [Overdraw data](../reports/fx/skate-fx-overdraw.json) · [Stress run data](../reports/fx/skate-fx-stress.json)

Stress run (#492), phone tier: 40 rounds of every emitter made 384 grind sparks, 256 carve sparks and 640 trail samples. The most instances in one frame were 47 of 96, and the layer cut 0. After `clear()` the pool was empty, and the next trigger used it again. With `prefers-reduced-motion` the same run made 0 particles. Each of the 80 frames took 50 ms or more with the effects and also without them (median 133 ms in both cases), so the software GPU of the test container sets the frame time, not the effects.

### December 8, 2026 · Skate object placement on mapped features (#14)

Place the skate objects of a block with a script and a set of rules. Each object is tied to one OpenStreetMap feature id. A bicycle parking node is a flat bar rail. Steps with a handrail are a round rail, and steps with no handrail are a ledge. A sidewalk by the trail is a curb ledge. A building wall that faces the trail is a dock ledge. A park along the trail gets one planter ledge for each 60 m. A footway mapped as a ramp is a kicker.

A solver takes the first candidate position that has flat open ground, an 8 m run-up lane, an 8 m roll-out lane, and no contact with a trail, a path, a sidewalk, or a street. No person edits a position. A test fails when the output file is not the output of the rules. A rail at a bicycle parking node replaces the rack prop of that node.

The first Ponce block has 6 grindable objects and 1 ramp. The scripted lap reads the grind edges from the level and grinds 4 of the objects. The objects use the existing skate feature models and one more draw call.

The raw OpenStreetMap files do not have railings, planters, or loading docks. Thus the sidewalk, wall, and park rules use the nearest mapped feature class. No photo was compared with the object positions. The recorded input list of the December 4 baseline does not replay on the current ground at the Ponce start, with or without the objects. The route test plans the ride again on each ground. [Placement rules](skate-object-placement.md) · [Objects](../levels/beltline-eastside/skate-objects.json)

### December 8, 2026 · Zone decal depth order and box view test (#484, #490)

Set the depth order of the zone ground decals from their geometry. A decal is a joint, saw cut, scoring, crossing paint or tactile mesh of a zone model. The loader measures each decal against the pavement of its model when the model loads (`src/render/overlay-depth.js`). A decal with a median position below the pavement gets a constant polygon offset of +2 units, away from the camera. A decal above the pavement gets -2 units, toward the camera. The pavement, the geodata ground and all other meshes keep their depth. The collision does not use these materials, so the collision does not change.

The cause: the camera has a near plane of 0.1 m and a 24-bit depth buffer. One depth step is approximately d² / (0.1 × 2²⁴) meters at a distance d. The saw cut and joint meshes of zones 3, 4, 5 and 7 are dark sheets that lie 5 mm to 11 mm below the pavement. At a steep or far view that gap is smaller than the depth steps that the interpolation of two different triangle sets needs, and the sheet shows through as dark specks that change with each camera move. `scripts/zones/decal-gaps.mjs` measures each decal in each package; the table is `reports/zone-seams/decal-gaps.json`.

Rejected alternatives, each measured in the browser:

- A slope-scaled offset (`polygonOffsetFactor`). The draped triangles of the decal and the pavement have different tilts. The slope term made the flicker at grazing views larger.
- An offset on the pavement, or a rank offset for each layer (ground, pavement, decal). The art pavement lies only 15 mm to 30 mm above the geodata ground. At a distance the offset was larger than the true gap, and the geodata ground showed through the art.
- A forward offset on all decals. The saw cut sheets cover an area near that of the slab. Pulled forward, they showed as large dark patches.
- A larger near plane. It changes the close camera in tricks and wall rides. It is outside this area.

The offset does not repair an art fault. Some sheets have a part of their triangles above the pavement (for example 2702 of 6425 for `Trail_Highland sawcuts`, 260 of 10052 for `Trail_Zone3 sawcut`). Those triangles show as dark marks at all distances. The repair is a new bake with the sheets fully below the slab, or with true groove geometry. `scripts/blender/` owns that work.

The Ralph McGill swap logic did not change. The checks in `e2e/zone-seams.spec.js` show that it is correct: with the art files held back, the geodata bridge and trail stay in view; when the files arrive, the base bridge structure and the older deck paving go out of view in the frame that shows the art; 15 ground and collider samples are equal before, during and after the swap; a failed load keeps the geodata bridge.

Add a box view test for static ground meshes (`src/render/ground-cull.js`). Three.js tests the bounding sphere of a mesh against the view. A long merged strip (a surface tile, a zone pavement run) has a sphere much larger than its box, so the renderer draws the strip when the camera looks away from it. The new test compares the world box of each mesh with the view of `view-cull.js` and sets the render layers of the mesh: mask 1 in the view, mask 0 out of the view. It registers only plain meshes that cast no shadow, because the shadow camera uses the same layers and a shadow caster out of the view can put a shadow into the view. It does not change `visible`, so the zone swap logic and the tests that read `visible` are not affected. `?groundcull=0` turns it off for a comparison.

The audit for #490 found no bound that hides an object in the view at the Ralph McGill bridge, the connector, or through the look-back turn. The loose bounds were the long strips given above. The far tree batch and the shop name batch have `frustumCulled = false` by design; the far tree coverage belongs to #288. The numbers are in `reports/zone-seams/README.md`.

Not verified: a hardware GPU and a phone. The depth step of a hardware GPU is the same for a 24-bit buffer, but the driver chooses the size of one polygon offset unit. The count of changed pixels from a 1 mm camera move is not a pass limit, because on the software GPU it changes by some hundreds from run to run.

### December 9, 2026 · npm test runs on every pull request (#526)
Before, the only workflow on a pull request was `deploy-vercel.yml` (the Vercel deploy and the `e2e-smoke/` checks), so a Vitest failure could reach `main`. The owner chose a separate workflow, `.github/workflows/test.yml`. It runs `npm ci` and `npm test` on Node 24 for each pull request and for each push to `main`. It needs no secrets. `deploy-vercel.yml` is not changed. Playwright is not in this workflow: the specs need a GPU or long SwiftShader timeouts (#519).

### December 9, 2026 · A 30 s Vitest test limit (#529)

Set `test.testTimeout` in `vite.config.js` to 30000 ms. The default is 5000 ms. On the GitHub runner of the `vitest` job (#526), more than 10 simulation tests take 2.5 s to 4.7 s, and one (the intersection test in `traffic.test.js`) took 5097 ms on PR #528 and failed with no code change. Their time depends on the speed of the machine, not on a fault. 30000 ms is the limit that the slowest tests already set for themselves. A test that hangs still fails.

### December 9, 2026 · Zone 7 route crossingMarketSouth stops before the edge fence (#522)
`scripts/zone7/routes.mjs` exited 1 on `main`. The last point of `crossingMarketSouth` was `[-95.16, 972.96]`, on the level bound. The edge fence (`src/level/edge-fence.js`) has its inner face 3 m inside the bound, at z 969.96, so the skater stopped at z 969.654, 2.1 m before the target. The route now ends at `[-95.54, 969.2]`. The plan reaches 241.78 m of its target, and the route still rides `w742982445` and `w742982435`, the two surfaces that `scripts/zone7/verify.mjs` asserts. The stored replay `reports/zone7/replay.json` did not change.

### December 9, 2026 · Playwright specs that expect the toon look on the Eastside (#519)
The cause of the 15 failures of #519 is not the load average of the Mac and not the GPU. Commit `a97d72a1` (#497, 2026-12-05) made the pbr look the default on the Eastside on every quality tier (before, only the high tier). In the pbr look, `claimLandmarkModels()` gives the Ponce City Market footprint to the Blender GLB: the tower template and its rooftop sign do not load. `__atl.level.landmarks` stays at `towers: 1, signs: 0, loading: 0, failed: 0, loaded: true`, so a wait for `towers >= 2` never ends. A measurement on the T4 (ANGLE Vulkan) and on SwiftShader gave the same counts for 124 s. In the pbr look, an NPC skater has no ink hull, so `skaters.drawCalls` is equal to `skaters.drawn`, not two times it.

Corrections:
- `e2e/beltline.spec.js` waits for `landmarks.loaded` and expects the counts of the look on the page (`__atl.look`): pbr 1 tower and 0 signs, toon 2 towers and 1 sign. Its draw call limit comes from `docs/perf/budget.json` for the tier and look on the page; the old fixed limit of 120 failed at 212 on the T4 in the pbr look (budget `high/pbr` 420).
- `e2e/beltline.spec.js`, `e2e/npcs.spec.js`, `e2e/npc-skaters.spec.js`, `e2e/landmark-signs.spec.js`, and `e2e/landmark-load.spec.js` use `?look=toon`. In SwiftShader the pbr look draws about 1 frame a second, too slow for these tests. The two landmark specs also test the toon templates, their load distance (#431), and the Ponce City Market rooftop sign, which only the toon look has.
- `e2e/npc-skaters.spec.js` expects 1 draw call for each drawn NPC skater in the pbr look and 2 in the toon look.
- The runScript tests `e2e/beltline.spec.js` ("Nia skates north") and `e2e/npcs.spec.js:30`, and `e2e/landmark-load.spec.js`, get a 120 s test timeout. The page plays a 600-frame script at its frame rate after a load with 60 s waits, so the default 30 s is too short on a busy or software GPU. `e2e/npcs.spec.js:30` passed in 26.9 s on the idle T4 (load average under 4); on the Mac at a load average of 8 to 18 it timed out. That was a time-out from the load, not a fault.

The Playwright config keeps SwiftShader. The T4 run used a local config with `--use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist --enable-gpu`; it is not committed.

### December 9, 2026 · Coyote time and the jump buffer stay at 120 ms and 100 ms (#472)
No behavior changed. `SKATE.coyoteTime` stays 0.12 s and `SKATE.jumpBuffer` stays 0.1 s. The measurement found no fault, and the two human playtests (#468, #470) did not run, so there is no evidence that a window is wrong.

Measured limits at 60 simulation ticks a second (`src/sim/skate/jump-windows-472.test.js`, 19 tests):

| Window | Constant | Accepted press | First refused press | One press, one jump |
|---|---|---|---|---|
| Coyote time | 0.12 s | tick 1 to tick 8 after the first air tick (17 ms to 133 ms) | tick 9 (150 ms) | Yes. A second press, a third press, and a held key give no second jump. |
| Jump buffer | 0.1 s | 0 to 5 ticks before the landing tick (17 ms to 100 ms before the jump tick) | 6 ticks before (117 ms) | Yes. The jump clears the buffer. A held key and two presses give one jump. |

- Coyote time applies only to a roll off an edge (`airFrom` "edge"). It does not apply after a jump, a ramp launch, or a grind exit. The jump has the full jump speed; the fall speed is not kept.
- The coyote limit is 133 ms, not 120 ms, because the check reads the air time before the step adds to it, and 0.12 s is between tick 7 and tick 8.
- The buffered jump is on the first ground tick after the landing tick. The limit of 100 ms is exact because `0.1 - 6 / 60` is 2e-17 in binary floating point, not 0. The values 0.05, 0.15, 0.2 and 0.25 s have the same property. The tune lane (#478, #480) must test the limit tick again if it changes the constant.

Browser (`e2e/jump-windows.spec.js`, toon look, SwiftShader, `?hitstop=0`). The place is the walk curb of the first Ponce block (`walk-curb:w1118174884`, drop 0.40 m at its low end). The input device is the keyboard: Playwright sends Space key events to headless Chromium, and the page reads the real keyboard after a lead script.

- Held clock at 60 frames a second, 10 rides: the jump ticks, the landing ticks, and the skater position of each tick (to 1e-6 m) are those of the pure simulation.
- The fall from the curb is 12 ticks (200 ms). The two windows together cover 13 ticks, so no press in the fall is lost: tick 1 to 8 is a coyote jump in the air, and tick 9 to 12 is a buffered jump on the tick after the landing.
- Held clock at 12 frames a second (5 ticks for each frame) and real time (median frame 67 ms to 83 ms): the page gives the ticks of the key events, and the pure simulation with those ticks gives the same jumps. A key held for 950 ms gives one jump.

Evidence: `reports/jump-windows-472/timing.json` (the press tick, the press time, and the jump path of each ride), two clips at half speed (`coyote-accepted-half-speed.mp4`, `buffer-accepted-half-speed.mp4`), and `e2e/__screenshots__/jump-windows-*.jpg`. There are no before and after clips of a change, because nothing changed.

Found, not changed (not in this lane): `src/input/input.js` reads the key state one time for each simulation tick. From a reading of the code, a key that goes down and up between two frames gives no input. At 60 frames a second that is a tap shorter than 17 ms. At 12 frames a second it is a tap shorter than 83 ms. This was not measured in the browser.

Not verified: no person played, so there is no data on how the windows feel. No physical keyboard, gamepad, or phone: the gamepad and the touch JUMP button were not measured. No hardware GPU and no display at a true 60 Hz. The PERFECT hit stop was off in the browser runs; a buffered jump after a PERFECT landing waits for the hit stop to end, and that case was not measured. The quarter pipe and the skatepark edges were not ridden for this ticket.

### December 9, 2026 · Zone seam flicker limits on a hardware GPU (#484)

Measure the #484 flicker on a hardware GPU and give it pass limits in `e2e/zone-seams.spec.js`. The run used a Tesla T4 through ANGLE on Vulkan (`reports/gpu-preflight/README.md`).

The old count (the art ground pixels that change when the camera moves by 1 mm) was mostly not depth flicker. On the T4, a map of the changed pixels showed them on grass blade edges (the old mask took all `Trail_` meshes, plants too), on the idle skater, and on the cloud edges, because the cloud clock runs between shots. Most of the art pavement had no changed pixel.

The new count:

- The page holds still: the skater is hidden and the sky gets a fixed time. Changes in shadows can also change the brightness count. Switch off shadow casting for the measurement and restore it for the report captures.
- The art ground is only the pavement and the decals (`isPavement` and `userData.groundDecal`), and a pixel counts only when it is art ground at all three camera places. A leaf or a post that moves in front of the ground does not count. The mask comes from two shots with the geodata ground hidden, so a frame where the geodata ground wins the depth test does not remove a pixel.
- Two counts: ground flips (the brightness changes by more than 20) and decal flips (a decal shows at some camera places and not at others).
- A ride of 7 camera places, 4 m apart, from the north approach over the bridge deck.

Limits, as a part of the art ground pixels: at most 2 % decal flips and 2.5 % ground flips at each view and ride place, and at the steep view the decal flips with the offset are at most 0.6 of the flips without it. With the new mask, the T4 gave at most 1.14 % decal and 1.55 % ground flips, both at 12 m. At the steep view, the offset cut decal flips from 735 to 171. The spec writes new captures and reports to the Playwright output directory.

On the software GPU (SwiftShader) one count takes about 15 minutes, so the spec makes only the captures there and adds a "skip" note to the test.

The gray wedge at the north approach is not a depth fault. The spec samples the heights on a 1 m grid: the zone 2 `Trail_Angier_Concrete` lies a median 192 mm (at most 272 mm) under the geodata ground at all 96 points, so the geodata trail covers it. The zone 3 corridor concrete lies 16 mm to 33 mm above the geodata ground. No depth offset can repair a gap of that size. The repair is in the art (a new bake with the trail at the geodata height), so the spec records these heights with no pass limit, and #484 stays open for that work.
### December 9, 2026 · The zone 6 keep-clear guard applies to each crossing (#514)

`withEastsideZone6` skipped all marks when any crossing of the level already had `keepClear`. So a keep-clear mark from another zone would stop zone 6 from marking its own crossings, and parked cars could stand on them again. The guard now applies to each crossing: a crossing that is already marked, or that has no point in the zone, stays as it is. The function still returns the same level object when no crossing changes, so a second call does nothing. The new Vitest test marks one crossing outside the zone first; it fails on the old code.

### December 9, 2026 · The Lake Avenue sign moves off the curb ramp (#514)

The street sign at Lake Avenue NE and West Ashland Avenue NE (intersection 101.8, 723.8) took its first corner spot, (110.16, 725.1). That spot is on the cross ramp of the Lake Avenue sidewalk (w742982443), in the line of a skater who rolls up from the crossing. `withEastsideZone6` now gives the sign a `streetSignAnchors` spot at (112.15, 723.59): 2.5 m farther along the sidewalk, away from the intersection, with no curb ramp within 1 m of the pole. Zones 3 and 4 move signs the same way.

The move also changes one more prop of 8081: the spot that the sign left is now free, so the prop pass puts a lamp at (111.84, 726.78) where a round tree stood at (113.81, 727.61). `node scripts/place-skate-objects.mjs --check` passes. A T4 screenshot from the crossing shows the sign beside the sidewalk, past the ramp.
### December 9, 2026 · Zone 5 and zone 6 prepare their art before it shows (#514)

`src/render/eastside-zone-5.js` and `src/render/eastside-zone-6.js` now give each loaded package to `prepareTrailArt` (`src/render/prepare-trail-art.js`, PR #500) before `scene.add`, as zones 1 and 3 do: one texture upload a frame, then `compileAsync`. Before, the first draw of `inman-village.glb` (40 materials, 25 textures) uploaded all its textures and linked its shaders in one frame.

`scripts/zones/eastside-zone-6/boundary-frames.mjs --gpu` records the frames from a camera jump next to the Inman Village and Lake Avenue mid packages until both are ready, plus 2 s. Cloud T4, high tier, pbr look, 5 runs each, load average under 2.2:

| | Frames over 50 ms (5 runs) | Worst frame | p99 of each run | Time to ready |
| --- | ---: | ---: | --- | ---: |
| Before | 11 | 100 ms | 50 to 83 ms | 289 to 468 ms |
| After | 6 | 83 ms | 33 to 83 ms | 844 to 1066 ms |

- The art now shows about 0.6 s later, after the uploads. The packages load 80 m to 105 m ahead of the view, so a skater does not see the delay.
- Frames of 83 ms are still there in 4 of 5 runs. The prewarm does not remove them; their cause (the GLB decode, or the city that the jump shows) is not found.
- Headless Chromium draws at 60 Hz, so the median is 16.7 ms in every run.

### December 9, 2026 · The skate-object and city-clipping screenshots again, on the cloud T4 (#518)

The stored screenshots now show the Ponce block after the #541 planting-bed fix. The cloud Tesla T4 run at `8dfd3842` captured 17 views at skate height, including the two footway ledges. `e2e/skate-objects.spec.js` and `e2e/city-clipping.spec.js` passed on both runs (3 tests each). The Ponce block had seven grindable objects and one ramp. The scripted lap ground three different objects.

In `reports/city-clipping-286/<skater>-before-after.jpg`, the left column shows the old code before #286. The right column shows the new T4 run. At all eight stops, the skater mesh has a depth of 0 cm inside the collision test shapes. The test measures the trunk, pole, car body, and wall proxy shapes from 0.1 m to 1.9 m over the base. The tree proxy omits root flare and branches. The gap from each collider is 0.292 m to 0.355 m (`nia.json`, `marcus.json`).


### December 9, 2026 · The facade-rules baseline comes from the cloud T4 (#520)

The owner chose the cloud Tesla T4 as the machine for the stored screenshots. The 4 baselines in `e2e/__screenshots__/facade-rules/*-default.webp` now come from the T4 at `main` `c66ded43`, and `baseline.json` records the WebGL renderer of the baseline: `ANGLE (NVIDIA, Vulkan 1.4.312 (NVIDIA Tesla T4 (0x00001EB8)), NVIDIA)`. `e2e/facade-rules.spec.js` skips the baseline check when the browser has a different renderer, because two GPUs draw different pixels. The sample test still runs on all renderers.

- Before the change, the T4 shot of `venkmans-street` changed by 5.5 % from the old baseline (limit 0.1 %). On SwiftShader at `main`, the test failed before the check: the facade kit GLB did not load in 120 s in 3 tries.
- On the T4 with the new baseline, the empty rule file changes at most 0.004 % of a shot. The sample rule file changes 4.6 % (`venkmans-street`) to 51 % (`overline-mid`), about the same as before (`sample.json`).
- To make the baseline again, run the spec on the T4 with `FACADE_UPDATE=baseline` and the hardware GPU flags of `reports/gpu-preflight/README.md`.
### December 9, 2026 · The 55 FPS gate on a hardware GPU (#157)

`npm run playtest:beltline -- --gpu` passes the 55 FPS gate on the cloud Tesla T4 (ANGLE, Vulkan), on the high tier with the pbr look. This is the first run of the gate on a hardware GPU.

| Run | Median FPS | Average FPS | p5 FPS | Frames |
| --- | ---: | ---: | ---: | ---: |
| 16:58 | 59.9 | 51.6 | 29.9 | 2100 |
| 16:59 | 59.9 | 51.5 | 30.0 | 2103 |
| 17:00 | 59.9 | 52.0 | 30.0 | 2104 |

The load average was 0.16 at the start. There were no console errors. Reports: `reports/playtest-beltline-eastside-2026-12-09-*.json`.

The new `--gpu` flag of `scripts/playtest.mjs` starts Chromium with the hardware GPU flags of `reports/gpu-preflight/README.md`. Without it, the harness uses SwiftShader as before. Each session now records the renderer string, the quality tier and the look, so a report shows which GPU made it.

Limits of this result:

- Headless Chromium draws at most 60 frames a second, so 59.9 is the cap. The run does not show how much time is left in each frame.
- The p5 of 30 FPS means that at least 5 % of the frames took 33 ms, two display frames. The average of 52 FPS comes from those frames. This run does not find their cause.
- A cloud GPU is not a phone. The phone tier needs a physical phone.
### December 9, 2026 · Mariposa Lofts stream as a fifth zone 6 package (#514)
Before, the Mariposa Lofts art (`assets/landmarks/montag-access/montag-access-pbr.glb`, 3.3 MB, 22 textures) showed only in the dev trial `?montag=after`. That file covers x 69 to 168 m and z 386 to 573 m, and it also has the trail slabs, the trail shoulders and the Montag access spur. Zone 4 (`south-trail.glb`) already draws those, and the zone 6 `village` and `mid` packages draw the ground south of z = 470 m. The owner chose a new package with that ground cut out, streamed by zone 6.

`scripts/zones/eastside-zone-6/bake.py` now builds `assets/landmarks/eastside-zone-6/mariposa.glb` (`-- assets/landmarks/eastside-zone-6 mariposa` rebuilds only this package). It uses the builders of the Montag pass (`scripts/blender/montag-access.py`, `scripts/montag-access-geometry.mjs`) and keeps:
- the two street walls of Mariposa Lofts and the pool house (`w270469210`, which the package replaces when it is ready);
- the trail edge fence, the planted verge with grass and ground cover;
- the Montag Circle asphalt, sidewalk and curb ramps near the trail (z under 458 m, so zone 6 does not draw them).

It leaves out the trail slabs, the seam, the saw cuts, the shoulders, the access spur, and the trail trees; the trees stay the tree props of the level, as in the other zone 6 packages.

The level building stands on its highest ground (`buildingSpan`), so its roof is at 47.97 m, 20.9 m over the low corner of the street walls. The trial art stopped at 16.86 m over the low corner, and the facade kit of the level building showed over it. In the package (`mariposa(..., parapet=True)`), the brick and the bays go up to the stucco band under that roof. The trial file is not changed.

The package is 2.29 MB with 18 textures, under the 10 MB limit; 1 texture (87 KB) is also in another zone 6 package. Zone 6 starts the load 80 m from its box. On the T4 at high/pbr (`scripts/perf.mjs --gpu` with ANGLE Vulkan), the spawn still downloads 4.88 MB before the first frame (cap 5.0 MB), and the package does not load in the 15 s ride. T4 screenshots (ANGLE Vulkan) of the normal level, with and without the package, are in the pull request.

Not done: the level trees along the walls stand 2.4 to 3.1 m from the wall line, so some crowns touch the balconies, as they touch the level building.

### December 9, 2026 · The zone 6 packages keep their own copies of shared textures (#514)
With `mariposa.glb`, the 5 zone 6 packages are 5.71 MB. 10 textures are in more than one package (2 to 4 copies each): 8 normal and roughness maps of the shared PBR kit, and the `Trail_Zone6 cast sidewalk` and `Trail_Zone6 neutral asphalt` color maps. The extra copies are 612,801 bytes, about 11 % of the zone 6 art. The owner chose to keep them. A skater downloads them only near zone 6, after the first frame, so the 5.0 MB first-frame cap does not change (4.88 MB on the T4 at high/pbr). Separate texture files or a shared texture package would remove the copies, but each package would then need another download before it can show. Measure again when a package is added or the kit changes.

### December 9, 2026 · WCAG 2.1 AA check and the accessible text page (#259)

Add an automated WCAG 2.1 AA check, `e2e/a11y.spec.js`. It runs axe-core 4.14.1 (`@axe-core/playwright` 4.14.1, a dev dependency) with the rule tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa` on these screens, on a 1280 x 720 desktop and on a 390 x 844 touch phone: the start screen, the settings menu (with the reset confirm and "What is new" on the desktop), the map, the Guide tab, a story card on the map, the plain card of a Found spot, a fact card, the results screen, and a story card on the results screen. It also runs on the text page. The result is 0 violations of any impact on each screen.

Add an accessible text page, `facts.html`. It holds the 3 fact cards and the 15 landmark story cards (65 facts) of the Eastside level, each with its source link. The page is static HTML with no script: `tools/vite/text-page.js` makes it from the level files when Vite serves or builds the page. It has no second copy of a fact. A fact card is `fixtureFacts()` on `levels/<level>/facts.json` and the recorded fixture, as in the game. A story card is the `card` list of `landmarks.json`. `src/ui/text-page.test.js` compares each text and each source on the page with those files. The start screen has a link to the page, "Facts and stories (text page)".

Findings of the first run, and the correction of each:

| Finding | Rule | Correction |
|---|---|---|
| The SETTINGS, PHOTO and TRICKS buttons had an `aria-label` that did not hold the text on the button | WCAG 2.5.3, axe `label-content-name-mismatch` (serious) | The name is the word on the button. The key letter is hidden from screen readers; `aria-keyshortcuts` and the title give it |
| The same for the 2D or 3D button of the map, the Guide rows, the story card buttons of the results row, and the OK button of the turn hint | 2.5.3 | The label starts with the text on the button, or the name comes from the text and the action is the description |
| The version button named a dialog that did not exist before its first open | axe `aria-valid-attr-value` (needs review) | `aria-controls` is set after the dialog loads |
| The buttons of the start screen dropped the focus at once, so Tab did not show them | 2.1.1, 2.4.7 | A tap or a click drops the focus, as on the minimap. A Tab focus stays, and Enter or Space presses the button |
| Tab left the open map and went to buttons that the map covers | 2.4.3 | Tab goes around the buttons of the map |
| The PHOTO button and a scroll container (the settings dialog) had only the 1 px focus ring of the browser | 2.4.7 | A default ring of 3 px in `src/shell.css` for each item with no ring of its own |
| "Press any key", the help text, the selected skater name and the key letters did not have 4.5:1 over a bright scene | 1.4.3 | Each text sits on the dark pill of the HUD. The pink text is `#ff80c4`. The pulse of "Press any key" moves a ring, not the opacity of the text |
| The game input cancelled Space on a button of the start screen (Space is the jump), so Space did not open the settings | 2.1.1 | The start screen stops Enter and Space on its buttons and its link before the game input. The keyboard test presses Space on the Settings button |
| The "NEW" stamp of a results card had a translucent background; over a dark picture it measured 4.08:1 in one run | 1.4.3 | The stamp background is opaque paper (6.6:1) |

Text contrast: axe-core cannot measure text over the 3D view or over a translucent panel (it reports "needs review"). `contrastReport()` in `e2e/a11y-helpers.js` measures it in the browser. It blends the layers under each text. Where the last layer is the 3D view, a map canvas or a picture, it computes the contrast over black and over white and keeps the lower value. The spec fails under 4.5:1, for large text too. It measures the 6 screen groups of the ticket and the text page, not the full HUD and not the touch controls; #302 extends it to each screen of `src/ui/`.

Keyboard: one test uses only the keyboard on the desktop (the test hooks only set the landmark claims and end the timer). It goes through the start screen, the settings menu, the Controls, "What is new" and Trick list dialogs, the map, the Guide tab, a story card, the results screen and its story card, and "Skate again". Each focus stop must show an outline of 2 px or more.

Reduced motion (#97): with `prefers-reduced-motion: reduce`, `?intro=1` shows the title screen with no intro flight, the prompt has no pulse, the "Reduce motion" check box is on and says that it follows the device, the camera effects report `reduced`, the foil edge of a hard story card does not move, and no CSS animation or transition longer than 200 ms runs on the start screen, the settings menu, the story card and the results screen. A second test shows that the same check finds the pulse with no reduced motion.

Verified: `npm test`, `npm run build` (the built `facts.html` has no script), and `e2e/a11y.spec.js` (6 tests) in headless Chromium on SwiftShader with `?look=toon`. Screenshots: `e2e/__screenshots__/a11y-*.jpg`.

Not verified, and not corrected here:

- No screen reader user and no person tested the game or the page. No screen reader ran. No physical phone and no browser other than Chromium was used. The text page was checked at a text size of 200 % and at a width of 320 px; the game menus were not checked with zoom.
- axe-core finds only a part of the WCAG failures. A pass is not a statement of conformance, and a lawyer must confirm which rule applies (the ticket).
- A fact card pop-up shows for 2 s (`FACT_CARDS.showSeconds` in `src/sim/fact-cards.js`), which is short for a slow reader (WCAG 2.2.1). The text page is the alternative. The time is simulation data, outside this lane.
- The text that a canvas draws (the map and the minimap) is not measured. The Guide tab gives the same spots as DOM text.
- The results screen and the photo panel do not keep Tab inside them. On the results screen, Tab also reaches the buttons beside the panel, and each one shows a ring.
- The 3D game itself has no audio description and no screen reader mode. The text page gives the educational content only.
- The PBR look was not run (it is very slow on the software renderer); the menus are DOM and do not change with the look.

### December 9, 2026 · The follow camera leads to the next skate feature (#474)
The problem, reproduced in the pure simulation and in the browser: on a straight approach the skater is between the camera and the rail, and her body covers the rail from 8.2 m (16:9) or 10.9 m (393 x 852) to the snap. On a tall screen a carve also puts the rail out of the frame for a short time.

The change is in `src/render/follow-camera.js`. The camera turns a small angle around the skater (the lead: 0.42 rad at most, 0.7 rad/s at most) to show the next rail, ledge or ramp at one side of her, or to bring it back into the frame. The lead is an orbit offset, as the wall swing is. The math is in pure functions with Vitest tests: `skateFeatures`, `pickFeature`, `coverDistance`, `sideAngle`, `leadTarget`, `stepLead`, `screenPoint`, `featureView`. The constants are `FEATURE_VIEW` in the same file. The features are the placed skate objects (`:object:` grind edges and ramps), not each curb of the city. The lead tests the wall ray, the edge fence and the tree volumes at its target; it uses the other side of the skater, or no lead, when the target is blocked. The wall clip of each frame did not change. The lead is 0 with reduced motion (the settings menu, the system setting, `?camfx=0`), on vert, while the player turns the camera, and while a wall swings the camera. `?camlead=0` turns it off. The camera effects of #253 did not change.

A camera deadzone was not added. A small steer (0.25, a period of 0.5 s) did not move the rail out of the frame on the two screen shapes; the cause of the hidden rail was the body of the skater, and the lead corrects that.

The hook in `src/main.js` is 6 lines: the import of `skateFeatures`, the `features` and `lead` options of `createFollowCamera`, and the `__atl.cameraFeature` getter for the tests. The simulation does not read the camera.

Verified: `npm test` (2,941 tests) and `npm run build`. `e2e/ponce-camera.spec.js` in headless Chromium (SwiftShader, toon look), on the desktop tier (960 x 540, `quality=high`) and the phone tier (iPhone 15 emulation, `quality=phone`): six rides (approach, carve, ramp, slow turn, reverse, turn back), each before (`?camlead=0`), with the lead, and with reduced motion. Share of the approach frames with the rail clear of the skater on the straight approach: 63% to 100% (desktop) and 51% to 97% (phone); for the ramp 49% to 100% and 31% to 100%. The camera was not past a wall, the fence or a tree volume on any frame. With reduced motion the lead was 0 on each frame. The end position, the events, the counts and the combo of each ride were equal for the three variants. The pictures and the numbers are in `reports/ponce-camera-474/`.

Not verified: a physical phone, a person at the controls, a hardware GPU, and the pbr look. With reduced motion the skater still covers a rail on a straight approach (the rail is in the frame), because that setting permits no new camera motion. On the phone tier the turn back ride has 75%: after a U-turn the rail goes behind the skater for a short time. A finding outside this ticket: on the page the speed on the rack rail is 0.14 m/s less than in the pure simulation of `e2e/skate-objects-ride.js`, with and without the lead.

### December 9, 2026 · Event order of grind, air, landing and style across render rates (#479)

The frame loop runs whole 60 Hz simulation steps, and a script gives one input for each step. Thus the render rate can change only the count of steps in a frame, not their order. The work was to prove this, and to find order faults in the simulation itself.

What was done:
- `src/sim/skate/event-trace.js` (pure). `tickEvents()` gives the events of one tick in the order of the page event list (`events` in `src/main.js`). `transitionOf()` gives the state change. `orderFaults()` checks one tick against 22 order rules. `replayAtCadence()` plays a script through `advance()` of `src/sim/fixed-step.js` with a list of frame times.
- A random input run found 2 faults. Each fix is in the state path that owns the fault.
  - A jump press on the tick of a snap. `stepSkate()` started the jump, then the snap put the skater on the rail. The tick had a `jump` event with no air, and the teach prompt counted a jump. Before: 159 such ticks in 2 160 000 random ticks. The snap path of `stepSkater()` (`skater.js`) now clears `justJumped`, as it clears `bonked`. The rail wins (GDD R12).
  - A TRICK press in the air after a grind balance out. The fall is the bail, and the bail resets the combo. But the press started a grab, and the landing added a link to the reset combo ("Mute Grab", 88 points, on a rail 3 m above the ground). `startGrab()` (`trick-step.js`) now starts no grab when `airFrom` is `"fall"`. On the grind edges of the first Ponce block (0.33 m to 0.5 m high) the fall is too short for this fault: 154 tries, 0 links, before and after the change.
- Not a fault, kept: a touchdown and a snap can be on one tick. The landing is first, its air link is before the grind link, and each is there one time. A test holds this order.

Verified:
- Vitest `event-order-479.test.js`. The greybox line (push, grind, hop off, land, dance) gives `snap, grind link, exit, air link, land, style link, bank` with 3 links. The bail branch gives `jump, air link, land, snap, bail, fall, land`, banks 25 % of the pending points, and leaves the combo reset. The trace is equal at 60, 30, 20 and 12 frames a second and through a stall of 0.4 s (the stall frame runs 5 steps and drops the other time). 216 000 random ticks (old rules, trick input, one-button mode) give no order fault. The tests of the 2 faults fail on the code before the change.
- Playwright `e2e/event-order.spec.js`, toon look, software GPU. The line and the bail branch ride the rack rail of the first Ponce block (`e2e/event-order-ride.js` plans them from the level data). On the held clock at 60, 30, 20 and 12 frames a second each frame ran 1, 2, 3 and 5 steps. In real time the median frame was 83 ms (3 to 5 steps), with one stall of 483 ms in the grind. Each of the 10 replays gave the event list of the pure simulation, and on the held clock the skater of each frame was at the position of the pure simulation at that tick.
- Evidence: `reports/event-order/trace.json` (the replay input, the matched trace, the steps of each frame), `reports/event-order/line-30fps.mp4`, and `e2e/__screenshots__/event-order-*.jpg`. `EVIDENCE=1` writes the report again.

Not verified: no person played; no physical phone, no hardware GPU, no display at a true 60 Hz. The input of a keyboard, a gamepad or a touch screen was not in the test: the scripts give the input by tick, as the ticket says. The beat clock was off, so no PERFECT hit stop ran in the browser replays. The Ponce line has no carve.

### December 9, 2026 · Rail and ramp contacts at high speed (#471)

The question: does a fast skater go past a rail, a narrow solid or a ramp transition between two 60 Hz samples.

Rails: the probes cover the route. No change.
- `findSnap()` tests the skater of each tick: 1.2 m horizontal radius, a height window of 1.25 m (`snapBelow` 0.35 m, `snapAbove` 0.9 m) and the heading gate (`minAlongDot` 0.5, 60 degrees). At the top speed (Nia 11.8 m/s, Marcus 12.4 m/s) one tick is 0.2 m. A line through the snap zone has 12 ticks or more in it.
- Pure sweep on the grind edges of the first Ponce block, GRIND held: 1496 approaches at each speed (11 angles, 4 places of the tick samples, 2 directions). At 6, 9, 12 and 12.5 m/s, 0 approaches had a snap position between two ticks that the ticks did not find. The first such cases came at 16 m/s (2), at lines that only touch the corner of the snap zone.
- Vitest `contacts-471.test.js`: 560 aligned lines on a flat bar snap (4 m/s to 16 m/s, both directions, to 55 degrees off the bar, 8 places of the tick samples); a pass across the bar at 65 degrees to 115 degrees leaves the skater free; a parallel line 1.0 m to the side snaps and 1.4 m does not; 1600 lines have no snap between two ticks that the ticks did not find. The height gate, the nearer of two rails, the first rail of the list at an equal distance, the near edge of a ledge, and the snap again after a jump (only after `resnapCooldown`, only inside the height gate) are held by tests.

Solids: the probes cover the route. No change. A wall 0.10 m thick stops the skater at each speed to 24 m/s and each place of the tick samples. A wall 0.08 m thick let her through in 2 of 600 lines at 12 m/s. The thinnest solid of the skate feature set is 0.12 m (the back of the trail bench). Seen, not changed: a skater who goes up in a jump can be up to `maxStep` (0.25 m) inside the top of a planter cap for one tick, because a rise under `maxStep` is a step and not a wall. That is the step rule, not a sample fault (#286 has the solid clipping).

Ramp exit: a repeatable fault from the samples between ticks. Fixed.
- The launch off the end of a kicker used the surface tangent of the last tick sample, up to one step (0.2 m) before the lip. The face of the kicker is a curve of 14 flat pieces, steeper at the lip. Thus the launch went up and down with the place of the last sample: at 12 m/s on the Ponce kicker, 6.32 m/s to 7.17 m/s upward (13 %), 0.68 s to 0.78 s of air.
- `lipTangent()` in `controller.js` finds the last point on the ramp face along the step of the launch tick (8 bisection steps) and uses its tangent. It runs only on the tick of a launch off a ramp end. After: 7.11 m/s to 7.25 m/s (2 %), 0.77 s to 0.78 s. The launch angle is 39.7 degrees at each place of the tick samples (before: 34 degrees to 40 degrees). The spread that stays is from the slope gravity, which acts for whole ticks.
- The launch of a quarter pipe (`launchVert`) and a roll off a flat edge do not change. The ramp entry had no fault: 0 bonks at the foot of the kicker at 6 m/s to 16 m/s. From the side the kicker is a wall. The mean launch of a curved kicker is now higher (it is the launch of the lip): the feel tune (#478, #480) starts from this.

Browser (Playwright `e2e/contacts.spec.js`, toon look, software GPU), 9 rides planned from the level data by `e2e/contacts-ride.js`: the front edge of planter 1 at 11.7 m/s in both directions, to the end of the edge, into the air and back to a roll; a pass across the rack rail with GRIND down (free, 18 ticks in the snap radius); a parallel line 1.6 m to the side (free); a jump off the dock ledge with GRIND down (the snap again after 0.42 s); the kicker at 11.5 m/s from 4 start points 5 cm apart. Each ride ran in real time (median frame 83 ms, 3 to 5 steps for each frame) and on the held clock at 20 frames a second (3 steps for each frame). Each replay gave the events of the pure simulation, and on the held clock the skater of each frame was at the position of the pure simulation.

| Kicker ride (start point) | Before: angle, upward speed, air | After |
|---|---|---|
| 0 cm | 36.7 degrees, 6.90 m/s, 0.75 s | 39.7 degrees, 7.37 m/s, 0.78 s |
| 5 cm | 39.7 degrees, 7.36 m/s, 0.80 s | the same |
| 10 cm | 39.7 degrees, 7.36 m/s, 0.80 s | the same |
| 15 cm | 36.7 degrees, 6.90 m/s, 0.75 s | 39.7 degrees, 7.37 m/s, 0.78 s |

Evidence: `reports/contacts-471/ticks-before.json` and `ticks-after.json` (the replay input, the events, the steps of each frame, the launch on the page), 4 clips (`fast-forward-*.mp4`, `ramp-0-*.mp4`), and `e2e/__screenshots__/contacts-*.jpg`.

Cases that would justify a swept snap query or a spatial index: a top speed over 16 m/s; a snap radius under 0.3 m; a simulation step longer than 1/60 s; a solid thinner than 0.10 m; more grind edges than the box test of `findSnap()` can skip in the time budget (the block has 260 edges now).

Not verified: no person played; no physical phone, no hardware GPU, no display at a true 60 Hz. The quarter pipe, the bank and the pyramid were not in the sweep (the first Ponce block has one kicker). The skatepark features were not ridden in the browser for this ticket.

### December 9, 2026 · Clean landings, hard landings and bails read differently (#481)

Train 2, lane L4. Feedback only: `src/sim/skate/` and `src/main.js` did not change.

What changed:
- `src/render/effects/landing-read.js` (pure) reads the controller flags and gives one of three kinds. Clean: a touchdown. Hard: a touchdown after 0.9 s of air or a fall of 7 m/s (the limits of the impact frame), or a stumble. Bail: a fall off a grind or a respawn, and the touchdown that ends that fall.
- Each kind has its own sound shape (`src/audio/sfx-math.js` `landingCue()`, `src/audio/sfx.js`). Clean: two bright wheel clacks 60 ms apart on a soft thud. Hard: one low, long thud with a dull noise and no clack. Bail: no hit; a noise band and a tone that fall for 0.34 s, then a soft thud at the touchdown. Before, a bail had no sound, and its touchdown had the sound of a clean landing.
- Each kind has its own particles. Clean: the dust of #105. Hard: that dust, the impact frame, and a flat ring on the ground. Bail: a skid, a line of low dust puffs behind the skater. The particles use `addBurst()` and the pool of `FX.burst.max`. The tier rows `landRing` and `skid` in `EFFECT_TIERS`: off on low, 1 ring and 3 puffs on phone, 1 ring and 6 puffs on high. Reduced motion and `?fx=0` turn them off.
- A bail shows dust and a falling tone only. There is no blood and no injury.

The cue that a player can tell apart: the sound. It stays with reduced motion, on the low tier and with `?fx=0`. With the effects, the particles are a second cue. With reduced motion and no sound, the clean landing and the hard landing show the same `land` pose; the bail has the `bail` pose and the bank number on the HUD. Clip note for #107: give the hard landing a deeper leg compression and a slower extension than `land`.

Verified:
- Vitest: `landing-read.test.js`, `sfx.test.js` (the three kinds, the tier rows, the pool limit, and a run with the readers that is equal to a run with none).
- Playwright `e2e/landing-reads.spec.js` (SwiftShader, high tier, toon look): three matched cases at one place (a hop, a drop from 3 m, a grind with no balance input), camera 0.35 m above the ground. Three runs (effects on, prefers-reduced-motion, `?fx=0`) have equal ticks, positions, events and scores. The game played each sound on the audio context after a key press. An offline render of each sound gave the numbers in `reports/landing-reads/sounds.json` (clacks 2, 1, 1; bright part 0.16, 0.006, 0.21; the pitch of the bail falls).
- Pictures: `e2e/__screenshots__/landing-reads-*.jpg`. Report: `reports/landing-reads/README.md`.

Not verified: no person heard the sounds; no person played; no physical phone; the pbr look and the phone tier did not run in the spec; real skaters did not review the tuning.

### December 9, 2026 · One sheet of style tokens for the menus and the HUD (#302)

Add `src/ui/tokens.css`: one sheet of CSS custom properties for the menus and the HUD. It holds the colors, the type scale (the font families, 9 text sizes, 5 weights, the display sizes of the callouts), the shapes (7 radii, the panel, the button, the 44 px touch target) and the states of a control (hover, pressed, disabled, selected, focus). `src/shell.css` and `src/ui/text-page.css` import it. `src/shell.css`, each sheet in `src/ui/` and each style string of a module in `src/ui/` now use only these names. `src/ui/tokens.test.js` reads those sources and fails on a raw color, font size, font weight, font family, radius or focus ring, and on a name that the sheet does not define.

What changed on the screen:

- The type scale has 9 sizes: 11, 12, 13, 14, 15, 16, 18, 22 and 28 px. Text of 10 px is now 11 px, 17 px is 18 px, 20 and 24 px are 22 px, 26 and 30 px are 28 px.
- The radii are 2, 4, 6, 8 and 12 px, a pill and a circle.
- Pink text uses the text pink `#ff80c4`. The brand pink `#ff5fb2` stays for fills and borders. The dark pills of the HUD have one opacity (0.82).
- One default focus ring for each control: 3 px gold with an ink edge. The rules of each screen for the ring are gone. A story card keeps an ink ring on its paper.
- One default hover state, pressed state and disabled state for each button, with no weight (`:where()`), so a rule of a screen wins.
- The key letter of a HUD button uses the muted text color, not an opacity. The title of the photo panel uses the text pink. These 2 texts were under 4.5:1.
- The name of a dance button in the trick list is the text on the button (axe `label-content-name-mismatch`, serious; the check of #259 did not open this list on each view).

Verified in headless Chromium on SwiftShader with `?look=toon`:

- `e2e/style-pass.spec.js` takes a picture of 12 screens on 3 views: the high tier at 1280 x 720, a phone in portrait (390 x 844) and a phone in landscape (844 x 390). The screens are the start screen, the settings menu, the Controls screen, the HUD with the Found banner, the HUD, the HUD with a fact card, the trick list, the photo panel, the Guide tab of the map, a story card, the results screen and its story card. `STYLE_SHOTS=before` made the 36 pictures `style-before-*.jpg` at the commit of #259. The default run made the 36 pictures `style-after-*.jpg`.
- In the default run, each screen has 0 axe-core violations (WCAG 2.1 A and AA tags) and each measured text has 4.5:1 or more over any scene, large text too. This includes the HUD, the touch buttons, the goal chips and the banner, which the check of #259 did not measure.
- No overlap regression (#245, #277): the spec compares the boxes of 21 HUD items. The lists are the same before and after the pass. `e2e/a11y.spec.js`, `e2e/phone-layout.spec.js` and `e2e/phone-polish.spec.js` ran on the branch; the pull request gives the result.
- `npm test` and `npm run build`.

Findings that the style pass did not change (they are the same at the commit before it):

- On a phone in portrait, the fact card covers the TRICKS, SETTINGS, PHOTO and FULL SCREEN buttons while it shows (2 s). This is a layout finding.
- The box of the beat pulse touches a skater button on a beat.

Not verified:

- No person and no designer compared the pictures. No physical phone, no screen reader, no browser other than Chromium. The PBR look did not run; the menus and the HUD are DOM and do not change with the look.
- The contrast check does not measure the callouts (their text has an ink outline, which the check cannot model) and the text that a canvas draws. The colors that a script draws (`src/ui/fullmap.js`, `src/ui/minimap.js`, `src/ui/landmark-icons.js`, the accent of `src/ui/landmark-banner.js`) do not use the tokens: a canvas does not read a CSS custom property without more code.
- The hover state and the pressed state were not captured in a picture.

### December 9, 2026 · Skate objects stay out of the planting beds (#518)

Problem: `walk-curb:w1118174884` and `park-planter:w187954728:2` stood in the sedge beds of the trail art. The solver read the collision ground only, and the art GLB has no collider.

Decisions:
- **Keep-out input.** `scripts/place-skate-objects.mjs` reads the bed meshes of `scripts/ponce-trial-geometry.mjs` (the input of the art bake) and writes their outlines to `levels/beltline-eastside/planting-beds.json` (26 rings). The solver keeps each object 0.3 m from a ring and keeps each lane out of a ring. The file is an output: `--check` and a Vitest test compare it with the art source. The other choice was a mask picture of the art GLB. The source data is exact and needs no render.
- **Prop circles.** The solver tests each prop collider circle against the lane rectangles. A tree or a lamp gets the reach pad of the skater (0.15 m). The lane step stays 0.5 m. The review of #466 said that a step of 0.1 m also moves the access ramp and planter 3, and concluded that `main` had the same sample gap there. That is not the cause: a smaller step makes the rise test (0.12 m between two samples) less strict, so an earlier candidate passes. The two old positions have no prop in a lane.
- **Gap at a prop.** An object is 1.2 m or more from each prop collider (`propGap`). Planter 1 was 0.33 m from an oak trunk; it is now 1.34 m from the nearest trunk.
- **More mapped features.** The new rule `path-ledge` puts a 3 m concrete seat wall at the edge of a mapped footpath that goes to the trail. It gives 2 objects (ways `w431795702` and `w310394974`). The rule is first, because a path has few clear positions; the rack rail is now 3.6 m from its node (3.0 m before). The `walk-curb` rule also tries the far edge of a sidewalk. The block has 8 objects on 6 mapped features: 7 grindable objects on 5 features, and 1 ramp. The park way has 3 of the 7 (3 of 6 before). The raw OpenStreetMap files have no more feature classes in reach of this block.
- **A rule that did not stay.** A solver rule for a clear straight line from the trail to each lane removed the ramp and the rack rail, so it is not in the solver.
- **Minimum counts.** A block has `least: { grindable: 6, ramp: 1 }`. `--check` exits 1 under these counts, and when an object stands in a bed.
- **Lap.** The lap planner (`src/playtest/skate-lap.js`) goes by the trail center when the direct line between two objects is not clear, and it continues straight after an edge (to 15 m) when a prop is in the way back. The lap grinds the rack rail, planter 2, and planter 3.
- **Trim textures.** `createSkateparkView()` has a `shared` option. The view of the skate objects uses the material of the skatepark view, so the 3 trim textures load one time. The edit in `src/main.js` is lines 541 to 545.
- **Zone 6 route.** `trailToEast` had the point (81.32, 522.06) two times. It has it one time now. The plan result is the same: 162.53 m, 1766 frames, the same end position.
- **Triangles.** From `assets/skate-features/features.json`: the 3 planters are 11,868 triangles on the high tier (LOD 0) and 4,605 on the phone and low tiers (LOD 1). All 8 objects are 12,140 and 4,877.

Verified:
- Vitest, full suite: 217 files, 2,937 tests pass. New tests: the keep-out rings, a thin trunk between two lane samples, the gap at a prop, the `path-ledge` rule, the bed file against the art source, no object and no lane in a bed, the faults that `--check` reports, the prop circles on the real level, and the triangle cost.
- `node scripts/place-skate-objects.mjs --check` passes. With `least` set to 8 and 2 for a test, it printed the two count faults and gave exit code 1.
- `npm run build` passes.
- Playwright, `e2e/skate-objects.spec.js` only, headless Chromium on SwiftShader, `quality=high&look=pbr`, 960 x 540: pass in 22 minutes with no console error. The page grinds the 3 lap objects and ends at the position of the pure simulation; a short ride gets to each of the other 5 objects. `sharedMaterial` is true for the skate object view, and the page loads each of the 3 trim textures one time. The 17 pictures from skate height are in `reports/skate-objects-518/`.
- Phone tier in the browser (`quality=phone&look=pbr`): the skate object view reports 4,877 triangles in 1 draw call, equal to the number from the manifest.

Not verified:
- No person and no real skater looked at the positions. No photo was compared with them.
- No hardware GPU and no physical phone. The stored pictures `e2e/__screenshots__/skate-objects-*.jpg` are not made again: they show the old positions, and the two `walk-curb` pictures show an object that is gone.
- The full Playwright suite did not run.
- The keep-out covers the planting beds of `ponce-trail.glb` only. Other art solids have no collider and are not in the input. One example is in the pictures: one lane of `path-ledge:w310394974` ends on the timber steps of the art at Ford Factory Lofts (`reports/skate-objects-518/skate-objects-path-ledge-w310394974.jpg`).
- The solver tests the trunk of a tree, not its crown. The crown of a low tree hangs in front of planter 1 (`skate-objects-park-planter-w187954728-1.jpg`).
- The lap planner does not read the beds: the guide line can cross a bed between the trail and an object.
- The drop simulation of the #466 review (108 of 1,780 drops pinned at planter 1) was not run again. The gap rule replaces it: 1.34 m at planter 1.

### December 9, 2026 · Stepped effect time at 12 fps and a cosmetic hit stop (#502)

Train 2, lane L4.

What changed:
- `src/render/effects/effect-clock.js` (pure, new) gives the effects layer its time. Smooth: the frame time. Stepped: `floor(t * 12) / 12`, so the particles, the trails and the speed lines hold each picture for 1/12 s. No time is lost: a step gives the effects the full 1/12 s.
- The setting: the URL parameter `?fxtime=smooth|stepped`, the saved key `fxTime` and `effects.setTime()`. The owner chose smooth as the default (2026-12-09). The URL parameter wins over the saved key. `normalizeSettings()` in `src/ui/settings.js` keeps `fxTime` when it is `"smooth"` or `"stepped"`; each other value is smooth. This is the only edit in `src/ui/`, which belongs to lane L6 in this train. There is no row in the settings menu, so a player cannot set the key there. A save from the menu keeps the key.
- The stepped time holds the age of each effect: the place of a particle, the fade of a trail, the speed lines. A new spark comes from the simulation tick: it shows at once and then holds its place to the next step.
- The skate trails take their samples on the simulation tick (`sampleTrails()`), but the ribbons that draw are a copy (`latchTrails()` in `skate-fx.js`). The effects layer makes the copy only on a frame where the effect time moves. Thus a ribbon holds each picture for 1/12 s with the stepped time, and for the time of a cosmetic hit stop with each time mode. Between two copies the tip of a ribbon is up to one step behind the skates (0.9 m at 11 m/s).
- `src/sim/skate/hit-stop.js` `cosmeticHitStopFor()`: 50 ms on a grind start and 80 ms on a hard landing (0.9 s of air or a fall of 7 m/s, the limits of the impact frame). The touchdown of a fall off a rail starts none. For that time the effect time and the pose of the skater hold. The fixed simulation, the skate input and the camera go on. This is not the PERFECT hit stop of #338, which stops the sim.
- With prefers-reduced-motion (or the reduced motion setting) the time is smooth and no hit stop starts. `?fx=0` also starts no hit stop. The low tier keeps the hit stop: it has no render cost.
- From the review of PR #516: no skate trail in the air; `resetSkater` calls `effects.clear()`; index loops in place of `for...of` and array destructuring in the tick and frame functions of `skate-fx.js`; the comment on a ribbon break now says what the code does (the old part goes at once).

Hooks in `src/main.js` (5 lines): the `time` option of `createEffects`, `params.get("fxtime") || savedSettings.fxTime` (line 938), `effects.clear()` in `resetSkater` (lines 1382 to 1383), and the pose hold in the `skaterView.sync` call (lines 1732 to 1733).

Verified:
- Vitest: `effect-clock.test.js`, `hit-stop.test.js`, `effects-view.test.js`, `skate-fx.test.js`, `settings.test.js`. The trail tests: with the stepped time, 60 frames at 60 a second show 12 ribbon pictures, each for 5 frames; a hit stop of 80 ms holds the ribbons for 4 frames with the smooth time. These tests fail on the code before the copy. The setting tests: the saved key comes back from storage, a bad value is smooth, and a save from the menu keeps the key.
- Playwright `e2e/effect-clock.spec.js` (SwiftShader, high tier, toon look): with `?fxtime=stepped` the shown time is on the steps of 1/12 s; a grind start and a hard landing hold the effect time while the skater moves on each tick; with prefers-reduced-motion the time is smooth and no hit stop starts; the saved key `fxTime: "stepped"` selects the stepped time, and `?fxtime=smooth` wins over it.
- A ride with held keys through the Autopilot bridge has the same falls (1, at tick 184), the same movement and the same event ticks with smooth time, with stepped time and with `?fx=0`. Report: `reports/effect-clock/README.md`.

Not verified: the hold of the skate trails ran in Vitest only, not in a browser (the rides of the spec do not get to the trail speed of 8.5 m/s); the Autopilot agent service did not run (the ride used the bridge ops in the page); the points of that ride are not compared, because the beat bonus comes from the audio clock; no person looked at the stepped time or the hit stop in motion; no physical phone; the pbr look and the phone tier did not run in the spec; `e2e/skate-fx.spec.js` and `e2e/effects.spec.js` did not run again.

Not done from the review of PR #516: the small gaps at the joints of a ribbon in a tight carve (`burstVertex`), and a fade for the old part of a ribbon after a break.

### December 10, 2026 · Grind taps and rail re-entry on Ponce (#478)

One fault was found and fixed. A held GRIND at the end of an edge snapped again at the end that the skater rode off. This occurred after each `GRIND.resnapCooldown` (0.4 s), for a grind of 0 m. The fault occurred at low speed, near the `GRIND.minSpeed` floor (2.5 m/s). At that speed the skater is still in the snap radius (1.2 m) when the cooldown ends. With GRIND held, the snaps repeat until she moves away.

- Fix: `findSnap()` in `src/sim/skate/grind.js` skips an edge with less than `GRIND.minAhead` (0.3 m, new) ahead of the skater in her direction. `grind.js` is a lane L1 file. The owner told this session to make the edit.
- Evidence: each grind edge of the Ponce level data (262 edges), in both directions, with Nia, a run-up to 2, 3, 4 and 6 m/s, and GRIND held through the ride. Before: 69 to 153 of about 385 rides had a stray snap at the end. After: 0 of about 392 rides. The data is in `reports/feel-478-480/held-grind-sweep.txt`.
- The other windows had no fault. No value changed:

| Case | Measured at 60 Hz (`src/sim/skate/grind-windows-478.test.js`) |
|---|---|
| Early tap (`GRIND.buffer` 0.15 s) | A tap 0 to 9 ticks (0 ms to 150 ms) before the first tick in range snaps on that tick. A tap 10 ticks before does not snap. The same result at 3, 6 and 12 m/s. The 9-tick limit is exact only because `0.15 - 9 / 60` is 2e-17 in binary floating point, not 0. |
| Consumed buffer | A tap, a grind to the end, and no press after it: one snap. The snap clears the buffer. |
| Held press | One snap for each edge at 2.5, 3, 4, 6 and 12 m/s (after the fix). |
| Crosswise pass | No snap with GRIND held across the rail at 4, 6 and 12 m/s (the heading gate). |
| Intentional re-entry | A jump off the middle of the rail with GRIND held snaps again 25 ticks (417 ms) after the exit. `0.4 - 24 / 60` is 1e-16, not 0, so tick 24 is still in the cooldown. |
| Keyboard (KeyF) and touch (GRIND button) through `createInput()` | The same snap tick as the sim input. A press 9 ticks early snaps, 10 ticks early does not, and a held press gives one snap. The touch press is at the touch-down. The stance at the flick resolve is held by `touch-grind-340.test.js` (#340). |

Browser: `e2e/contacts.spec.js` on the first Ponce block passed after the change: 9 rides in real time and on the held clock at 20 frames a second, including the snap again after a jump off the dock ledge.

Not verified: no person played. No physical keyboard, gamepad or phone. The Autopilot playtests (#468, #470) run later on the merged `main`.

### December 10, 2026 · The push stroke clock runs only while push is held (#480)

One fault was found and fixed. Nia did not move with one short push press for each stroke. The stroke clock (`pushCooldown`) also ran after a release. Thus each short press got only the start of a stroke, where the half-sine thrust is near 0. Then the roll friction and the stop snap removed that speed.

- Fix (owner choice, 2026-12-10): in `stepSkate()` (`src/sim/skate/controller.js`, a lane L1 file) the stroke clock runs only while push is held. A press goes on with the stroke where the last press stopped. The thrust thus depends only on the held time. A release still stops the thrust at once (the rule of 2026-10-31 stays). No value in `constants.js` changed for this ticket.
- A held push does not change: Nia reaches 6.38 m/s in 1 s and 11.07 m/s in 2 s, before and after.

Nia on flat ground, speed after 4 s (m/s). The cadence is the press time and the period:

| Cadence | Before | After |
|---|---|---|
| Held | 11.57 | 11.57 |
| 100 ms every 400 ms | 0 | 2.82 |
| 100 ms every 500 ms | 0 | 1.62 |
| 200 ms every 400 ms | 7.72 | 7.95 |
| 300 ms every 500 ms | 10.70 | 9.53 |

The 300 ms cadence is slower after the change. The old rule restarted the stroke at each press, so a 300 ms press always got the strong middle of a stroke. Now a press can start near the end of a stroke.

Coast and brake (no change, measured for the record). From 11.8 m/s: half speed in 1.87 s and 15.8 m, a stop in 5.85 s and 26.4 m, a brake stop in 1.1 s and 6.1 m. From 4 m/s: a stop in 2.95 s and 5.7 m. The roll friction stays as the decision of 2026-10-31 set it.

Ramp carry on the kicker of the feature set (`ramp_kicker`, flat ground), Nia, push to a target speed and release 3 m before the foot:

| Push to | Speed at the foot | Launch (up, along) | Landing | 5 m later | Roll-out to a stop |
|---|---|---|---|---|---|
| 5 m/s | 4.07 m/s | none: she rolls back | - | - | - |
| 6 m/s | 5.20 m/s | 1.63, 1.97 m/s | 1.97 m/s | - | 1.5 m |
| 10 m/s | 9.14 m/s | 5.02, 6.06 m/s | 6.06 m/s | 4.17 m/s | 11.2 m |
| Held to the lip | 11.60 m/s | 6.66, 8.03 m/s | 8.03 m/s | 6.22 m/s | 16.7 m |

The held-push line is the same before and after. A 300 ms press every 500 ms still clears the kicker (9.65 m/s at the foot, 6.58 m/s at the landing). A 100 ms press every 400 ms reaches the foot at 4.31 m/s and does not clear it. Before, that cadence did not reach the foot. The keyboard (KeyW) and the touch stick (up) through the input layer give the speed of the sim input at each cadence (`src/sim/skate/momentum-480.test.js`).

Evidence: `reports/feel-478-480/push-cadence-and-kicker.txt`. Browser: `e2e/contacts.spec.js` on the first Ponce block passed after the change, including the kicker at top speed from 4 start points.

Not verified: no person played, so there is no data on how the new cadence feels. The browser run used scripted held pushes, not a tap cadence from a real keyboard or a real touch screen. No physical phone. The Autopilot playtests (#468, #470) run later on the merged `main`.

### December 10, 2026 · Train 2 gate: Ponce playtests #468 and #470 on merged `main` (PROCEED after the fixes)

Verdict: **PROCEED** when PR #549 merges. The first verdict was **FIX FIRST**; the update of December 12 below gives the fixes. Build: `main` at `18d9f553`. Player: Autopilot (agent and Jev), keyboard. No person played. Report: `reports/autopilot/ponce-gate-2026-12-10/README.md`.

- Browser specs of train 2 on `main` (headless, 42.1 min): 9 tests pass, 3 tests fail. Pass: `event-order` (#479), `contacts` (#471), `landing-reads` (#481), `effect-clock` (#502), `skate-objects` (#518). Fail: `jump-windows` (#472) and `ponce-camera` (#474, desktop and phone).
- Cause of the 2 failures: the #518 placement (`a25180dc`) merged after #472 and #474. It removed `walk-curb:w1118174884`, the only Ponce curb of the jump-windows ride. It also blocks the 15 m approach line of the camera rides `approach`, `carve` and `reverse` to the rack rail (283 bonks, no snap, no picture tick). Hosted CI does not run these specs.
- Fix before the tickets close: plan the jump-windows curb case on an edge that `main` has, and plan the camera rides again on the `main` placement. Then run the 2 specs again.
- The line (push, grind, hop off, land, dance) on `main`: `ledge:object:path-ledge:w431795702:front`, snap tick 89, exit 111, land 145, style 232, bank 279 with 1128 points and 3 links. 0 falls, 0 respawns.
- Autopilot (run 1 with the agent, $1.71; runs 2 and 3 are replays of its harness with Jev only): 218 s of active play. First grind 3.4 s to 3.8 s. First 3-link combo 5.32 s, in run 1 only. GRIND presses 14, snaps 14, missed 0. Rail falls 2: 0.55 a minute (run 1 episode 1 alone: 1.0 a minute). The hypothesis (3 links within 3 minutes, fewer than 1 rail fall a minute) is met on this small sample.
- Open risks: every rail and ledge of the block stands beside the trail, so the trail never leads into a rail (line readability). A hit on a picnic table at 7.8 m/s stops the skater within 1 s with no slide. The replay harness did not turn away from the table or start again after a fall; this is a harness fault, not a pin (push with a steer key moves her in the pure simulation).
- Verified: the 7 specs above on `main`; Vitest 3077 of 3077 pass; 3 Autopilot runs with real key events in a headless browser.
- Not verified: the curb late jump and the jump buffer on `main`; the camera approach and carve on `main`; a real touch entry in Playwright; 10 minutes of play (the headless game ran at about 0.25 of real time); a new player (the harness read the grind edges from the codex); smooth against stepped effect time as a controlled pair (#502); a physical phone, the 15-minute session with sound, and the local skater (pending human coverage).
- Update, December 12, 2026: PR #549 fixes the 2 failed specs. The rides of `jump-windows` and `ponce-camera` find their objects from the level data (`fba0a27f`). On `main` the curb case uses `path-ledge:w431795702`, and the rail rides use a 12 m line from the north end of `rack-rail:n10226559258`.
- Game code change (`3208b634`, `src/render/follow-camera.js`): on the phone tier the lead for `park-planter:w187954728:1` carried its side to the rack rail dead ahead, so the lead crossed behind the skater and her body hid the rail (0.644 of the approach frames clear). For a feature dead ahead the camera now keeps the side where the current lead shows it. Phone approach and reverse: 0.683 to 1.000 in a deterministic replay, 0.644 to 1 in the browser. Every other ride and tier, and every ride on the old placement, gives the same value with the old and the new code in the replay. Reduced motion keeps 0 lead; the wall and fence checks do not change. A new Vitest test fails on the old code.
- Spec race fix (`30193673`): `e2e/ponce-camera.spec.js` read the ride events after the page ran a few more ticks, so a `bank@268` event after the 265-tick ramp script came in some variants only. The spec now cuts the events at the script end.
- Results after the fixes: the 7 train 2 specs gave 10 passes and the 2 `ponce-camera` fails of the race; after `30193673` the `ponce-camera` spec passes 2 of 2. Vitest 3079 of 3079 pass. Not verified: the 7 specs together after `30193673`. The open risks and the pending human coverage above stay open.

## December 12, 2026 — Marcus player detail and compact variants

Use the reviewed Marcus model for the full-size player. The 6,827,812-byte GLB has 197,867 triangles across 14 material primitives, a 65-joint skin and 35 clips. Cap this player at 200,000 triangles in the asset checks, counting every primitive. His face and jacket use the exported shape keys, and the final wheel contact pass runs in the render layer with foot IK.

Keep the 39,074-triangle body for phones and NPCs. The phone GLB stays below 3 MB, and the existing distant mesh matches the NPC body. Cache by variant so a previously loaded NPC cannot supply the player during a character switch. The compact variants retain the earlier art and animation. The reviewed player exceeds the original 20,000-triangle target. Physical phone performance and real-skater review remain open.

## 2026-12-12 — Playable Nia for desktop

The desktop player and skater viewer use the reviewed Nia export in `assets/skaters/nia/hero/`. The file has 65 joints, 32 clips, 12 facial shapes and two baked cloth shapes. It weighs 7,288,512 bytes. The desktop test flags growth to 200,000 triangles for this 196,206-triangle model while we evaluate performance. The previous viewer counted only the first material primitive. Across all primitives, the compact Nia has 23,472 triangles and Marcus has 39,074.

The phone keeps Nia's compact 1024 px model, earlier motion and painted expressions. NPCs use the compact wardrobe and matching far LOD. Cache parses by download or URL so a prior NPC load cannot determine the player's mesh. The detailed model exceeds the compact goals of 20,000 triangles and 3 MB. Physical device profiling and an optimized art pass remain open.

The desktop export starts all tracks at frame 1. Three.js held that pose for an extra frame per loop, putting Idle and Coast one beat behind after 24 repeats. Shift the shared start time to zero when parsing and recalculate clip lengths. This preserves the reviewed GLB and restores the original timing across all 32 clips.

The renderer maps existing face states to shape keys, blends the jacket hem and corrects wheel support after foot IK. An expanded static outline crossed the moving eyes and mouth in the toon look, so morphing parts use the toon ramp and rim alone. All 32 clips passed the Blender joint gate. A scripted Eastside ride with reduced traffic and crowds measured a maximum support error below 1 mm across 298 rolling frames. Real skaters still need to judge the grips and revised poses. Check the Countess bind-pose reference's distribution terms before release.

[Repeatable character workflow](characters/playable-skater-workflow.md)

## 2026-12-12 — Eastside follow camera and frame pacing

The Game Studio ride exposed two problems that affect both skaters. For camera clearance, use the wider of the leaning procedural trunk and the measured bark radius, plus the skater's body radius. A pivot under low branches can still see a trunk between it and the camera. On gentle grades, friction holds a stopped skater until gravity along the slope exceeds rolling resistance. This prevents a 180° turn after a slow landing while allowing rollback on ramps.

Inside the camera clearance margin, test the measured bark so the camera can swing to a clear side. A crowd skater can now stop at the braking gap before reaching contact range. When the lane is blocked and both the speed limit and actual speed fall below 0.3 m/s, start the existing one-second turnaround timer. Let the skater finish that turn before timing another.

In unrecorded High/PBR rides on a Tesla T4, the first draws of street signs, skate trim and a bridge fence each waited about 150–175 ms for a shader. Queue these materials through the existing Eastside art preparation after the first frame as their models become available. The test measures frame gaps on this route. Device performance and recording overhead need separate measurements.

## 2026-12-12: The build-in on level load (MANIFEST method)

When a geodata level loads, its buildings land one by one, the nearest to the spawn first. Each building drops 18 m and grows from 15% to its full size in 0.7 s. The first landing is at 0.9 s and the last at 4.1 s. A counter at the top center shows the landed buildings (Eastside: 1,042).

- The geometry does not change. Each building and mural vertex gets one `buildIn` attribute (the building base and the landing second), and the vertex shader moves it from one time uniform. After the last landing the shader does nothing, so the final frame is the same as without the build-in.
- The building of each vertex comes from the source: `mergeMeshes()` keeps owner ranges, and `buildGeoMeshes()` and `facadeKit()` write them. All parts of one building grow about one base, so the facade kit stays on its building. The GLB facade kit parts of a building stay hidden until that building lands.
- It is on for players. It is off in an automated browser, in an art trial, and with a fixed camera. `?buildin=1` turns it on and `?buildin=0` turns it off. `__atl.holdBuildIn(seconds)` holds the clock for a test. The clock starts when the load screen goes away.
- An opening camera flies down in one smooth move from 150 m back and 110 m up to the follow camera, from 1.0 s to 4.6 s. A key, a click, or a touch makes the flight 0.8 s. It runs only when the page starts in the game: the intro and the title screen (#301) keep their own camera.
- During the flight, a cone around the line from the camera to the skater dissolves the props (a dither cut, 14 m wide at the camera and 2.5 m at the skater). The cut also goes on the GTAO normal pass, and it fades out in 0.8 s after the flight. Without it, the tree canopy hid the skater.
- Landmark models, props, and shop signs do not take part yet.

Source: docs/research/2026-12-12-manifest-build-films.md. Evidence: docs/art-loop/reports/2026-12-12-build-in/.

## 2026-12-13 — Nia's portrait and rolling motion

Keep the fitted cornrows, left-foot lead, corrected lids and 32-clip set from the desktop Nia release. Fit corrective expression offsets to her existing sculpt and share the gaze calculation with Marcus. Bake the garment response and four rolling clips offline. Rotate wheel artwork in the shader so the contact mesh stays stable. The detailed player has 196,206 triangles and an 8,274,896-byte GLB, below the repository's 10 MB file limit. Load an additional 279,360 bytes of head-bound fibers only at portrait distance. Phones and NPCs use the compact family. [Rebuild and validation workflow](characters/playable-skater-workflow.md#8-polish-an-approved-player)

## 2026-12-13 — Bake Nia's MetaHuman performance and skating offline

Use Unreal Sequencer to sample Nia V3's facial motion and Unreal two-bone IK to solve Push, Coast, both carves and Land around the existing boot paths. Transfer the results to the fitted face and 65-joint rig so Three.js can play the 32 clips directly. Share portrait lighting between Nia and Marcus to judge eye and skin changes under consistent exposure. The desktop GLB now uses 172,904 triangles and 7,718,852 bytes. The populated ride still has long frames, and the standard High/PBR route exceeds the geometry, heap and download caps. [Authoring and validation](characters/playable-skater-workflow.md#9-bake-an-unreal-performance-into-the-desktop-player)

## 2026-12-12 — Marcus portrait and facial performance

Keep the approved Marcus sculpt and transfer the fitted head's corrective motion offline. The template fit smoothed away his hair and brow detail. Three.js drives four corrections, procedural gaze, skin response and close-up curls on the full player. The viewer has a portrait light rig and the game uses neighborhood lighting. Phone and NPC models stay on their existing asset paths. See the [fit, export and review workflow](characters/marcus-portrait.md).

## 2026-12-12 — Bake Marcus's jacket motion and animate the skate graphics

Bake two MeshTailor simulations into the existing jacket controls so speed and landings can drive the fabric within the desktop budget. Use AC9's UV panels and OmniFabric's gap mask offline. Scroll the wheel artwork by travel distance to preserve the rigid ground contacts. The [clothing workflow](characters/marcus-portrait.md#jacket-and-quad-skates) covers the editable master and verification.

## 2026-12-12 — Bake Marcus's weight transfer and close-up curls

Round the jacket over the existing collarbone joints and preserve the broad frame. Use AnyHair flow to orient the crown tufts offline and bake their shading into the desktop texture. Load the lit strands only for close cameras. Solve Push, Coast and both carves around the existing skate paths in Blender to preserve the 65-joint player rig and clip timing. Drive the face from the game's turn and expression state so pauses and held poses follow the same clock. See the [rebuild and review steps](characters/marcus-portrait.md#crown-skating-and-facial-timing).

## 2026-12-13 — The lead picks the side that a tree leaves clear (#474)

After #550, the trunk volume of a tree is the bark radius plus the skater body radius. On the Ponce desktop approach, a tree beside the line refused the lead to the rack rail from 4.4 m. The lead then went to 0, and the skater covered the rail (`e2e/ponce-camera.spec.js` desktop: 0.875, target 0.9). Near the rail, the lead on that side needs a camera ray through the real bark, so a thinner pad does not help.

- For a rail dead ahead with no side yet, the follow camera now tests the lead at 3 points nearer the rail, on each side. It takes the side where the lead is clear at more points. On a tie, the old default stays.
- The tree clearance of #550, the wall and fence checks, the 90% target, and reduced motion do not change.
- Browser, lead variant, desktop: approach 0.875 → 1.000, reverse 0.867 → 1.000, other rides the same. The phone tier passes before and after (approach 1.000).

## 2026-12-13 — Keep Nia’s eye fill aligned with gaze

Use the same virtual-globe coordinates for the iris color and its emissive fill. The stationary fill left a second iris edge visible when the gaze moved. Keep the socket shadow fixed to the lids. Bake cap depth, facial shading normals and regional pigment into the desktop model to soften the nose highlight while retaining the original cheek and jaw positions. Use the matched viewer light and Eastside daylight to review the result.

## 2026-12-13 — Follow Nia’s expression shapes in close-up

Load the modeled lids, grouped lashes, brow hairs and temple strands alongside the optional braid fibers inside 1.85 m. The wet lower rim needs cheek lift as well as blink to stay seated during a grin. Share the download and geometry across players and copy each player’s own weights at render time. Fade regional skin roughness with screen size. Bake a gentler lip curve into both smile targets so the center draws back as the corners spread. Use a smaller smile for cruising and a slight delay on the right.

## 2026-12-13 — Solve Marcus's skating offline in Unreal

Use UE 5.9 Control Rig and Full Body IK to bring the hips closer to the supporting skate and let the shoulders follow through the existing jacket weights. The first pass was hard to see from behind, so Marcus now dips deeper before pushing and reaches farther into turns. Distribute the bend up his back to keep the hem clear of his thighs. Bake four loops to the 65-joint GLB so the Three.js mixer can blend them with the other 31 clips and apply terrain IK. Use MetaHuman Animator's bundled test footage for the timing of one mouth opening, mapped to Marcus's cheer. The game clock drives the face, with turn focus and landing recovery still hand-timed. See the [rebuild and checks](characters/marcus-portrait.md#unreal-skating-and-metahuman-cheer).

## 2026-12-13 — Let Marcus's high tops bend with his shins

A rigid cuff exaggerated the bend above the skate, and the knees twisted abruptly during crossovers. Smooth the knee plane and shin twist in the four rolling loops and let the lifted skate follow the shin. Drive the leather and calf together from the final ankle rotation so blended poses and uneven ground get the same response. The sole and wheels stay rigid for the terrain probes. See [knee tracking and boot flex](characters/marcus-portrait.md#knee-tracking-and-boot-flex).

## 2026-12-13 — Scale Marcus's detail to the follow camera

Marcus leads each carve with his head and uses separate clean and off-balance landing poses. Drive sleeve and shorts folds with the final joint bend and place one soft shadow under each wheel in a single draw. The follow camera switches to 79,702 triangles using alternate indices over the same skinned vertices. The first simplification crossed UV seams and lightened his curls. Preserve those seams and spend more of the chase budget on his head. See [turns, landings and chase detail](characters/marcus-portrait.md#turn-lead-landing-recovery-and-chase-detail).

## 2026-12-13 — Carry Nia’s skin texture across the neckline

Sample pigment and pore relief in the desktop player’s bind pose so the face, untextured neck strip and chest share one pattern across their separate UVs. Match the neck’s specular response at the join. Use the body atlas’s warm skin tones to keep the effect off the tank and joggers. Fade the smallest features first as the camera pulls back. In shade, use a cool fill on skin, a sky reflection on the cornea and the braids’ own texture to separate the rows. Review the neck in the PBR viewer, then check the portrait under a moving key light and in Eastside shade.

## 2026-12-13 — Keep the steps readable at game tempo

Keep the 100 BPM clock and existing scoring windows. Spread Marcus’s fastest gestures across more of each beat and close all 12 desktop dance loops in the offline bake. At game tempo, peak wrist speed in Swag Surf fell from 14.29 to 4.58 m/s and in Walk It Out from 10.12 to 2.69 m/s. See the [dance workflow](characters/marcus-portrait.md#dance-rhythm-at-100-bpm).

Both players can select Cross Step and Smooth Quad with the Spin button. Use the clip’s entry in the move table to decide body rotation so the footwork stays visible. Toe Spin and Sit Spin turn once, including when Sit Spin stands in for ATL Rydin.

## 2026-12-13 — Smooth Nia’s weight transfer and gather the bomber at each elbow

Filter the support signal across each loop before solving the legs in Unreal, with one frame of anticipation. Preserve each skate’s keyed path and let the chest and neck settle after the hips. Bake the result into Push, Coast, both carves and Land. In Three.js, measure each forearm against its bind axis after pose mixing and IK. The pushed-up sleeves compress over a smaller range of bend than Marcus’s. Keep the spring-driven hem independent. Vary roughness over the peach nylon folds and drop empty morph layers on each chase mesh to limit GPU allocations.

Ease Nia’s mesh onto the rail over up to 120 ms of simulation time. Shorten that interval to fit the remaining rail and clear the offset on exit. During the last 160 ms of a descending hop, blend toward the first landing pose based on the height above the sampled floor and fall speed. Start playback of Land at touchdown. At path edges, check the rim of each wheel that crosses surfaces so a raised edge can support the skate before the wheel center crosses it.

## 2026-12-13 — Carry Nia’s push through the first dance step (#583)

Start the desktop dance action as soon as the controller selects it. While Push still contributes to the pose, keep the stroke moving for half a beat when the left skate is lower and 0.45 beats when the right is lower. This gives the right skate time to take weight before Nia leads with the left. Enter Cross Step three authored frames into its opening and The Prep nine frames in. Keep Smooth Quad at frame zero. Held repeats run continuously across scoring windows.

Join Smooth Quad across its wrap with a twelve-frame cubic Hermite segment matching the adjacent tangents. Normalize the interpolated rotations and copy the wrap key to both ends. In the shared renderer, ignore prop tops above the ankle or wheel probe so a skate reaching into a padded tree collider leaves the other skate supporting the body.

## 2026-12-13 — Carry Marcus’s weight through dance entries and rail balance

Store two Unreal Full Body IK poses per entry on the hips of both Marcus player rigs. From Push or Coast, select the lower skate and use proximity to the hips for near ties. Start the dance clock immediately and ease through the pose over 260 ms. Apply rail drift in the view with a hip shift, upper-body counter-rotation and a two-bone solve back to each stance’s ankle targets. The simulation owns the balance meter and scoring.

Resolve ATL Rydin by skater for directional and one-button input. Marcus rolls forward for eight beats and 600 points. Nia uses her Sit Spin clip. The stride follows the rink brief and awaits local skater review. Use the existing MetaHuman take to time Marcus’s brow, lids and smile through the face controller. See the [rebuild and review steps](characters/marcus-portrait.md#support-changes-atl-rydin-and-reactions).

## 2026-12-13 — Relax Marcus’s shoulders through ATL Rydin (#590)

Give the stride its own upper-arm goals in Unreal Full Body IK. The hand targets alone lifted the clavicles as much as 42° above the line perpendicular to the spine, even though each joint passed the rotation checks. Check shoulder span and slope on both playable rigs through all eight beats.

Start the stride on input. Ease the outgoing Push at half rate over 0.8 beats, including any Push still fading into Coast. Use half a beat from a settled Coast. On compact Marcus, cache rigid skate points in foot space at load time. While rolling, adjust the rendered height against the controller floor in proportion to the Push, Coast and ATL Rydin weights.

## 2026-12-13 — Flex Nia’s boot cuffs and gather her joggers (#584)

Measure each shin in its boot’s bind axes after foot placement for both desktop skaters. Use signed pitch and side tilt for the high tops. For Nia, use the magnitude of that tilt to stack the joggers above the boot and the knee bend to gather fabric behind the pad. Carry the matching normal deltas through chase geometry compaction. The shapes fade out at the pad webbing, the Tuck Knee grip and the rigid skate hardware. The upper eyelets share a material with the wheel hubs, so only the upper vertices receive cuff deltas. The compact rigs use their existing skinning.

## 2026-12-13 — Roll each skate from the final foot pose

Project each planted skate’s travel along its own forward axis. Divide by the 29 mm wheel radius to turn the print on all four wheels together. Use signed riding speed on first contact and let the bearings coast during lifts, jumps and grinds. Nia’s circular print and Marcus’s wrapped print each use their own shader. The rigid wheel vertices still drive the terrain probes.

At Freedom the streamed concrete sits about 30 mm above the collision surface. Sample visible pavement triangles within 60 mm above the ground for player foot placement and wheel shadows. Keep the controller and scoring on the level sampler.

## 2026-12-13 — The beltline and NPC skater specs run the default pbr look (#519)

The review findings of PR #525 that stayed open: the specs forced `?look=toon`, so the default look (pbr since #497) had no browser coverage, and the draw call cap of the fixed view went from 120 to 185 with evidence from another look, tier and GPU.

Measurement: `main` `1517d59c`, this repository's Playwright config (headless Chromium, SwiftShader), 4 CPU cores, load average under 2.5. Fixed view of `e2e/beltline.spec.js` (`view=fixed&landmarkload=all`), 1280 x 720, after the landmarks and the street kit loaded.

| Tier / look | Draw calls | Frames in 10 s |
|---|---|---|
| low / toon | 93 | 57 to 58 |
| low / pbr | 120 | 9 |
| high / toon (`?quality=high`) | 322 | 6 |
| high / pbr (`?quality=high`) | 235 | 3 |

With `?skaters=1` in the pbr look, 900 simulation ticks took 234 s (about 25 s in toon). The simulation steps only on drawn frames.

Decisions:
- `e2e/beltline.spec.js`: with no `look` option, `open()` loads the page with no `?look` flag and checks that `__atl.look` is `pbr`. The collider, landmark and draw call test runs in both looks. The sampler, the 7 views of the real block, the bench and the attribution tests run in the default look. The 3 `runScript()` rides stay in toon: a 600-frame script in pbr takes about 11 minutes in SwiftShader, and the controller does not depend on the look. The file timeout is 120 s.
- The draw call test sets `?quality=low`, so the tier does not depend on the GPU (on the low tier the governor is off). The caps are about 10 % over the measured run: pbr 132 (measured 120), toon 120 (measured 93; the cap from before #525). The test no longer reads `docs/perf/budget.json`, because those caps are for the end of a 15 s ride (`scripts/perf.mjs`), not for this view.
- `e2e/npc-skaters.spec.js`: a new test loads the NPC skaters in the default look and checks 1 draw call for each drawn NPC skater, a clip, and the two models in different outfits. The two 15 s ride tests stay in toon (2 draw calls for each skater). The two `?skaters` flag tests run in the default look.
- The stored screenshots under `e2e/__screenshots__/` do not change in this PR: the owner chose the cloud T4 for them.

Not verified: a run on a hardware GPU. This cloud container has no GPU. On the T4 the default tier is high, but the draw call test sets the low tier, so its caps apply there too.

## 2026-12-13 — Carry the supporting skate through Marcus’s dance set (#591)

Start the dance on input and ease out of Push, Coast or another dance over 0.8 beats. Use 0.55 beats for Sit Spin so Marcus reaches the low seat before the turn finishes. Hold the loaded ankle in skater space and release it on the transfer clock, even if the player returns to rolling early. Keep the extra Unreal poses for Cross Step, The Prep and Jam Step. On a jump or manual, settle a partial turn along the shorter arc at the spin rate.

Use the desktop dance loops on both players. On compact, include dance and manual weights when settling the lowest wheel. During the deep Sit Spin blend the extended skate can dip 23 cm, so allow up to 30 cm of upward correction while that clip has weight. See the [measurements and rebuild](characters/marcus-portrait.md#dance-transfers).

## 2026-12-13 — Balance over the skate plate on a grind (#585)

Nia leads left and Marcus leads right. On narrow bars, align the underside between the trucks on the crosswise skate, or both skates for Frontside and Unity. Use the opposite skate on Royale. Measure the compact boots separately because the simplified trucks sit at different heights. Preserve the authored height on wider surfaces. Shift the hips toward the indicated side, solve the legs back to their targets and counterrotate the upper body. Fade the last correction through the exit.

Time the approach and pose from the simulation tick so a late snap can reach the rail during hit stop. Cap entry at the remaining ride time and finish an interrupted approach in the air. Give Makio and Unity another 20 ms to lift or cross the skates. On descent, ease toward the paused first landing pose over 160 ms for Nia and 180 ms for Marcus. The landing result starts the clean or stumble action at impact. Keep the controller, scoring clock and landing locks in the simulation and existing clip table.

## 2026-12-13 — Keep both Marcus push cycles on the same supporting foot (#592)

The renderer splits the existing Push weight between two aligned 44-frame performances. Smooth the mix from 3 to 9 m/s and advance a single clock at 0.76–1.08×. Keep the half-speed exit into dances. Let the stroke run through the 340 ms fade into a glide, hold its phase once both pushes reach zero weight and resume from there. Respawn starts a fresh cycle.

For Marcus, use the carve torso above the beat-matched Coast legs. Bank the whole player through a push and apply the additive lean in proportion to Coast. Keep wheel settling active through a carve on compact and allow the extra lift needed during a banked release. The [stride measurements](characters/marcus-portrait.md#relaxed-push-and-power-stroke) include both players and 44 release timings.

## 2026-12-13 — Share the ATL Rydin clock and vary the lead skate (#586)

SPIN up and the ninth ground tap select `dance_atlrydin` for both players. Nia glides on the left skate first and Marcus on the right. Each model supplies its own eight-beat clip. Start the weight transfer over 0.8 beats and bring both skates onto the pavement as the blend finishes. Use the controller’s time tolerance at the dance boundary so 288 steps at 60 Hz complete the 4.8-second move. Play each stride facing forward and let the animation loop on a held repeat. SPIN down selects Sit Spin. See the [beat sheet, sources and rebuild](characters/atl-dance-references.md#playable-variations-and-rebuild).

**Review follow-up (2026-12-14, #595).** Use [Marcus’s playable eight counts](review/marcus-atl-rydin.md) as the comparison for the rink session. The stills informed posture. Record the skater’s own timing and credit under their written agreement before using their take to revise the editable stride.

## 2026-12-14 — Match Marcus’s rail transfer and recovery to contact (#593)

Give Marcus up to 80 ms more to reach a high or distant bar, capped by the remaining ride time. Blend out of the grind over 240 ms (260 ms for Makio and Unity). During descent, use the floor under the player and vertical velocity to estimate time to contact. Start releasing a held grab up to 50 ms earlier so the skates can unfold.

At contact, use the controller’s `landFall` speed into the surface. Map the landing puff’s 2.5–9 m/s range to a 240–420 ms visual recovery, plus 100 ms for a stumble. Scale the action clock with that interval. Lower the hips around the existing ankle targets and fade the compression with the landing action. Carry the landing result through the current render frame so both simulation ticks at 30 fps can trigger the right pose. See the [contact measurements](characters/marcus-portrait.md#rail-approach-and-landing-recovery).

## 2026-12-13 — One approach loader retries a failed or stalled zone package (#475)

The seven Eastside zone views (zones 1 to 7) each had a copy of the proximity load, and a failed package stayed failed for the session. They now share `src/render/approach-loader.js` (pure, Vitest) and `src/render/approach-art.js` (the GLB download and decode).

- A package that fails waits and tries again while the view is near: 2 s, 5 s, 15 s, 30 s, and 5 attempts in all. Then the geodata fallback stays. The fallback ground, buildings and colliders do not change, so the skater never loses the surface.
- The timeout measures a stalled download (60 s with no bytes), not the full load. A slow download that still gets bytes, and the Draco decode on a slow device, have no limit. A first test with a full-load timeout of 4 s retried healthy packages on a software GPU.
- A retry after a stall asks for `<file>.glb?retry=N`, because the Three.js file loader joins a second request for a URL that is still in flight. The first copy to arrive goes into the scene; a later copy is freed. A retry after a plain failure keeps the URL.
- A failure is a console warning, not an error.
- `e2e/approach-load.spec.js` blocks the zone 3 corridor package, stalls the Ralph McGill bridge package, and rides the trail from the spawn onto the bridge. Each sampled frame has ground under the skater.

## 2026-12-13 — The Playwright dev server does not reload the page during a run (#562)

Cause of the fail of `e2e/jump-windows.spec.js` in the train 2 run of the 7 specs (`page.evaluate: Execution context was destroyed`, at `e2e/jump-windows.spec.js:89`): Vite reloaded the page. `playwright.config.js` started the normal dev server, which watches the checkout and sends a full page reload when a module of the page changes. The app has no HMR boundaries, so any change to a module of the page reloads it. The run took 43.4 min in the same checkout as the work on PR #549, which had two merges of `main` (`b32801c8`, `3c7357f9`) that changed `src/main.js` and 17 more modules. The run logs of that session are not kept, so the change that started it is not known. On `main` `1517d59c` an edit of `src/render/look-down.js` 75 s into the spec gives the same fail at the same line, and the dev server writes `[vite] (client) page reload src/render/look-down.js`.

Decision:
- `playwright.config.js` starts Vite with `e2e/vite-e2e.config.js`: the game config (`vite.config.js`) with `server.watch: null` and `server.hmr: false`. The scripts that start their own Vite server (`scripts/bake-iso-map.mjs`, `scripts/canopy-fit.mjs`) already use `hmr: false`. With the same edit at the same time, the spec passes.
- Without the watch, a run uses each module as it was when the server first sent it. Do not change the checkout during a run. To test a change, start a new run.
- `e2e/jump-windows.spec.js` records each page load after the first one (`domcontentloaded`), writes its address as a warning, and fails at the end if there is one.

Time of the spec alone, on the same machine (this cloud container, 4 cores, SwiftShader, load average about 1, one run each):

| Commit | Spec time |
|---|---|
| `0575e8bc` (#549 before the merges of `main`) | 2.0 min |
| `b32801c8` (first merge: #550 Nia, #551 Marcus) | 3.7 min |
| `3c7357f9` (second merge: #552 build-in) | 3.6 min |
| `main` `1517d59c` with this change (#560, #565 added) | 4.2 min |

Each held frame of the spec took 54.1 ms at `0575e8bc` and 115.2 ms at `main` (120 steps at the curb view). With `?skater=capsule` it took 35.5 ms and 37.3 ms. The skater models of #550, #551, #560 and #565 cause the code part of the growth: the view has 207,447 triangles at `0575e8bc` and 330,839 at `main`, with the same draw calls (79). The step from 2.5 min to 16.7 min on the machine of the train 2 run is 6.7 times; on an idle machine the code gives about 2 times. The remainder was the load of that machine (a second suite on port 5180 ran at the same time, `E2E_PORT=5182` in the report of #549).

## 2026-12-13 — Playwright stays out of hosted CI; full runs on the cloud T4 (#519, #562)

Decision: no hosted Playwright job on pull requests. The hosted checks on a pull request stay `test.yml` (Vitest, about 1 min of tests) and `deploy-vercel.yml` (the Vercel preview and the `e2e-smoke/` checks on the deployed build).

- Each lane runs the Playwright specs that its PR adds or touches before it pushes, and puts the output in the PR body (`AGENTS.md`).
- The full Playwright suite runs once on `main` after a group of merges (a train), before the Autopilot gate, on the cloud T4 with the hardware GPU flags of `reports/gpu-preflight/README.md`. The coordinator records the pass count in the train issue.
- Never two full suites on one machine at the same time.

Reasons:
- The hosted GitHub runner has no GPU, so Chromium draws with SwiftShader. In SwiftShader the default pbr look draws about 1 frame a second (#519), and the spec times are long: the beltline and NPC skater specs take 8.6 min, the jump-windows spec 4.2 min, the 7 train 2 specs about 43 min on a busy machine. The 96 spec files would take hours and pass the 6 h limit of a hosted job, and the stored screenshots and the facade baseline need the T4 renderer.
- The repository is public, so hosted minutes cost no money. The cost is time: a long job on each push gives late results and blocks no merge that the coordinator does not already check.
- The specs that need frames time out on a slow or busy machine, so a hosted suite would give fails that are not faults.

Rejected by the owner (2026-12-13): a hosted job on `workflow_dispatch` and once a night on `main`, with a short SwiftShader set of specs (`e2e/beltline.spec.js` and `e2e/npc-skaters.spec.js`, 8.6 min in SwiftShader, 0 USD on a public repository). The owner chose the cloud T4 runs only.

## 2026-12-13 — Share reaction timing between Nia and Marcus (#587)

Use the 30 Hz MetaHuman Animator Color take already sampled for Marcus. The source and zero-based frame indices are in [Marcus's provenance](../assets/skaters/marcus/provenance.json) under the Unreal face entry. The [portrait notes](characters/marcus-portrait.md) describe the solve. Average paired controls, normalize each channel independently and interpolate linearly in `stepFace`. Each character keeps their own mesh, materials, asymmetry and easing.

- Pending trick input or takeoff steadies the eyes and adds up to 0.82 mm of downward aim. Brow down (frames 15–39, stride 3) peaks 180 ms into a 240 ms effort.
- The stumble uses inner squint (47–65, stride 2) over 360 ms, peaking at 200 ms. Blend the stronger of the squint and a blink already in progress. A clean landing uses the authored lid compression for roughly 180 ms and a 700 ms half-sine for relief.
- A bank raises the gaze by up to 0.65 mm. Sample frames 30, 34, 38, 42, 45, 47, 48, 49, 50, 51, 52, 54 and 57 at 100 ms intervals. The jaw, upper lip and cheek targets peak at 500, 800 and 1200 ms. Nia caps the jaw target at 0.32 and Marcus at 0.67. Mouth corner pull (53–69, stride 2) then shapes a 620 ms grin.
- A fresh effort, impact or bail cuts off the previous celebration. The game passes zero elapsed time on pause and hit stop. Respawn resets gaze, expression and blink timing. Compact Nia uses the nearest painted eye and mouth poses. Compact Marcus has a painted face without expression targets.

To compare, run the Eastside sequence in `e2e/skater-face.spec.js` at 60 Hz with clear afternoon light. Hold TRICK through the first landing and release it before the second. Replay the same clip changes, pending inputs and bank in the PBR model viewer with the body still, from the front and 38 degrees off-axis. Check the lashes against both lids, the teeth as the lips close, and the hairline as the brows move.

## 2026-12-13 — The crowd reads Nia's motion and clears her line (#483)

On the 3 m west Freedom connector, the crowd overlapped Nia 3 to 5 times in each pass, and the NPC skaters braked hard in front of her on the Eastside Trail.

- Each walk line (sidewalk or path) gets the width of its own strips, at most 3.5 m. Before, every walk line got the width of the narrowest path of the level (1.8 m). Walkers keep right at a quarter of the width, at least 0.45 m.
- The crowd gives way when Nia's line will come within the two radii plus 0.4 m in the next 3 s (or within 9 m for a slow approach). The NPC goes to the side of its line away from her line and keeps that side until she has passed. It crosses her line only when it can get there first. It does not slow down for a Nia who has passed. The rule is `src/sim/npc/give-way.js`. The crowd and the NPC skaters read her motion from her last position.
- When Nia moves more across the line of a crowd NPC than along it (she turns at a junction), the NPC holds its place and slows down. It does not try to step out of her way, because the step can go into her new line.
- An NPC skater sees a moving Nia at the point where she will meet it, on its route at her offset. It steers clear early and does not brake for her. Her line comes first: its lane stays on its own side of her line and never crosses it. A Nia who stands still is an obstacle at her position, as before.
- A crowd NPC does not step sideways toward an NPC beside it, or toward a faster NPC that comes by from behind (found by the line check after the review fixes).
- The crowd stands on the ground. Before, each crowd NPC stood at the flat height of its line (0.05 m to 0.15 m), but the Eastside ground near the spawn is about 24 m high, so the crowd was under the ground and not visible. Now each line has a height profile from the level ground sampler. `src/main.js` passes the sampler to `createCrowd` (a one-line hook in two places).
- Evidence: 3 seeds, 2 lines, both directions, with a 3 s crowd warm-up and with none. Overlaps 23 → 0, NPC skater brakes near Nia 36 → 12, stuck turns 1 → 0. Browser rides show the crowd on the path. [Report](../reports/crowd-line-483/README.md)

### 2026-12-15 follow-up to #483 after the continuity audit (#615)

The steering replay rounds corners that a constant-speed ride on the polyline misses. Wide groups use the outside of a bend when they have time to cross. Joggers allow time to slow at a junction, and NPC skaters hold their side until the rider clears their flank. Walkers in the camera pool also read overtakes, including a wait before crossing the trail to a bench.

The line profile selects the deck. A sample at the feet follows the slope across that deck. A reset reuses the initial seeded crowd and profiles built with the level sampler before the cars are added. Each simulation step copies the NPCs.

## 2026-12-14 — Prepare near NPC outfits before the first close-up (#489)

Compile both skater detail levels against the scene pass's render target. Three selects a different program when drawing straight to the canvas, so repeat the warm-up if the governor drops post-processing. Feed the renderer one shared near-model texture per frame after the NPCs settle.

The [five-approach T4 comparison](perf/489/README.md) traced the long pauses to first use of the near outfits at Freedom. Ralph McGill already spreads texture uploads over nine frames and its longest measured attachment took 0.2 ms or less. Keep the current approach loader and geodata collision path.

On Phone/PBR, the first street sign still linked its shader about 10.7 seconds into the ride. Use High's existing first-frame preparation for the shared sign material on Phone too.

## 2026-12-14 — Reduce Marcus’s Phone/PBR download (#605)

Start loading Marcus with the level so a slow connection gets the player model as early as possible. Fit the 4.3 MiB first-frame budget by resizing five roughness/metalness maps on his jacket, shorts and skates to 384 × 384. At close range this softens some highlights. His painted face, all base colors and normal maps, the mesh and all 37 clips retain their original bytes.

For a rebuild, run `node scripts/assets/marcus-phone.mjs` after the [ATL Rydin export](characters/atl-dance-references.md#playable-variations-and-rebuild) in a scratch checkout. The input also ships in `4c372157`. Check the result against `phone_variant.sha256` in Marcus’s provenance. The compact GLB went from 2,738,952 to 2,464,888 bytes.

After `npm run build`, the [#573 probe](https://github.com/William-Hill/atl-arcade/pull/573) measured 4.47 → 4.21 MiB on the local Brotli preview. Run `node scripts/first-frame-bytes.mjs --preview --paths phone-marcus-free --budget docs/perf/budget.json` with the probe and its helper from `a2d3a56e`. For the deployed check, replace `--preview` with `--base <deployment URL>`. Include all three geometry workers.

## 2026-12-12 · Ralph McGill north approach height (#484)

Rebuild the bridge art from the current Eastside Trail terrain. The old Angier concrete lies a median of 192 mm below the geodata ground, which shows as a gray wedge. The rebuilt concrete is a median of 19 mm above the ground and clears it at all 96 points on the 1 m sample grid. The rebuilt bank and porous shoulder clear the ground at all 375 sample points. Matched views on the Tesla T4 show the approach pavement where the wedge was.

All 272 collision shapes and the surface, height, and normal at 16 sample points match before and after detail activation. The compressed asset is 3,091,684 bytes, down from 3,150,808 bytes. The [asset provenance](../assets/landmarks/ponce-trial/ralph-mcgill/provenance.json) has the rebuild command and credits.

## 2026-12-12 · Separate the Highland saw cuts from the recessed joints (#484)

Use separate Highland meshes for the center saw cut and the recessed joints. The loader assigns the forward depth offset to the center cut and the rearward offset to the joints. The height audit found 2,702 center-cut samples above the pavement and 3,723 joint samples below it, with none on the opposite side. It found no pavement beneath 11 other triangle centers.

Use 20-bit Draco position quantization when repacking the north and Ponce approaches and the Irwin crossing. The 14-bit positions moved millimeter-scale details across the pavement. The bridge joints now follow the exported deck triangles, and the Irwin plates clear the crossing table and sidewalk landings. All 4,864 north samples, all 1,276 Ponce samples, and all six Irwin samples are above their pavement. [Decal measurements](../reports/zone-seams/decal-gaps.json)

The north and Ponce approach files increase by 67,280 and 41,940 bytes. The Irwin file increases by 395,252 bytes. Highland decreases by 15,432 bytes. The largest file is 1.89 MB.

## 2026-12-14 · Ralph McGill fallback and corridor depth (#484)

The Beltline Access Line (OSM way 496238155) joins the centerline of the Eastside Trail (way 83294499) for routing. Space the 40 stairs along that line up to the shoulder at the mapped landing elevation. The top tread and rails now clear the 2.15 m half-width of the trail by at least 35 cm even when the bridge art is unavailable.

Build the corridor's recessed sheet as adjacent quads along the trail, sharing the miter points before terrain clipping. A single long polygon left 16 duplicate faces after the first precision rebuild. The final GLB has zero duplicate faces in the Zone 3 check. All 1,828 sampled sawcut triangle centers over pavement sit 4.9–9.2 mm below it. The 20-bit file adds 90,640 bytes over the old corridor.

Use the December 9 hardware limits for four views and seven positions from each approach. Disable shadow casting only during pixel counts and restore it for the captures. Read the game canvas in the frame callback to exclude the HUD. Test against a known defect by moving the recessed sheet up 9 mm with its offset disabled. On a Tesla T4 through ANGLE D3D11, that control produced 7,844 overhead decal flips against a limit of 673. The repaired surface produced 387. With the repaired geometry alone, disabling the offset gave 406. Both directions stayed below 0.27% decal flips and 0.69% ground flips in motion.

Keep captures and JSON in the Playwright output directory. Reject buried approach concrete, a missing pavement sample group, wrong decal offset signs, and either Irwin tactile plate disappearing at 30 m or 110 m. The Zone 3 grade finding F1 is present with both the base and detailed surfaces. Preserve the existing collision profile through the swap.

## 2026-12-14 — Draw the detailed desktop skater on the opening frame (#561)

Repack the current Nia hero and Marcus exports with #567's packer and start parsing the chosen download during level construction. The player reuses that parse. One Vite module supplies all four desktop mesh workers. The compact player keeps its original Draco path. #573 (a2d3a56e) saves the most bytes before the mark by starting the GLB just afterwards, but the detailed skater appears later. Early decoding moves shader work into the first frame. Free skate shows the loader longer, then opens on the chosen skater.

Run `node scripts/assets/pack-skater-transfer.mjs` after changing either export and update the input and output hashes in its provenance. The packed GLBs use Meshopt, 14-bit positions and selected WebP re-encodes. Restore bind-space metres for the face, clothes and wheels. Remap Marcus's chase indices with the reordered vertices. All 58,812 alternate triangles matched within 0.113 mm. Both rigs kept 65 joints, Nia's 33 and Marcus's 37 clips kept all 79,532 key times, and the largest translation and rotation differences were 0.73 mm and 0.0052 degrees.

Eastside PBR with `mute=1` and either `run=free` or `intro=1`. Local Vite builds on 4c372157, Brotli quality 4, one fresh Chrome 156 process per cell, cache disabled, 1280×720, ANGLE D3D11 on a Tesla T4. #567 here uses the current exports with the original parse order. Each cell gives MiB / HTTP requests started before `atl:first-frame`. CDP encoded bytes include late completions. For worker requests missing completion events, add each compressed body from the server log (Chrome NetLog on production). Four separate worker transfers became one. The production column is the old build at skate-atl.vercel.app in fresh contexts. Deployed limits still need checking on the new build.

| Path | Production | Main | #573 | #567 | Early decode | Cap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High Nia free | 8.143 / 64 | 8.007 / 64 | 2.592 / 63 | 4.794 / 65 | 4.662 / 62 | 5.0 |
| High Marcus free | 8.875 / 64 | 8.794 / 64 | 2.592 / 63 | 4.997 / 65 | 4.865 / 62 | 5.0 |
| High Nia intro | 8.145 / 65 | 8.008 / 65 | 2.593 / 64 | 4.795 / 66 | 4.663 / 63 | 5.0 |
| High Marcus intro | 8.876 / 65 | 8.795 / 65 | 2.593 / 64 | 4.998 / 66 | 4.866 / 63 | 5.0 |
| Low Nia free | 7.981 / 63 | 7.846 / 63 | 2.363 / 60 | 4.565 / 62 | 4.433 / 59 | 4.8 |
| Low Marcus free | 8.712 / 63 | 8.634 / 63 | 2.363 / 60 | 4.768 / 62 | 4.636 / 59 | 4.8 |
| Low Nia intro | — | 7.848 / 64 | 2.365 / 61 | 4.567 / 63 | 4.434 / 60 | 4.8 |
| Low Marcus intro | — | 8.635 / 64 | 2.365 / 61 | 4.770 / 63 | 4.637 / 60 | 4.8 |

Local GLB encoded bytes fell from 5,678,211 to 2,301,262 for Nia and 6,503,491 to 2,514,176 for Marcus. Pixel 7 emulation still requested the same compact GLBs, 62 requests including three workers, with 329 extra shared JS bytes. Nia measured 3.883 MiB locally and 3.910 on production. Marcus measured 4.467 and 4.494 respectively (#605).

Seconds from navigation, local only. Columns give first frame / loader fade start / first drawn frame with the model as the loader hides or later / first movement over 1 mm. Press Space on intro and title once the model shows, then hold W in play. Each run used a fresh profile to avoid sharing shader compilation. Small differences are sensitive to run order and machine load.

| Path | Main | #573 | #567 | Early decode |
| --- | --- | --- | --- | --- |
| High Nia free | 16.84 / 16.84 / 25.93 / 26.13 | 16.55 / 16.55 / 27.20 / 27.41 | 16.54 / 16.54 / 26.28 / 26.50 | 24.42 / 24.42 / 24.42 / 24.93 |
| High Marcus free | 17.24 / 17.24 / 25.04 / 25.34 | 16.79 / 16.79 / 26.04 / 26.29 | 16.61 / 16.61 / 24.55 / 24.75 | 22.79 / 22.79 / 22.79 / 23.28 |
| High Nia intro | 17.09 / 17.62 / 26.23 / 27.23 | 16.70 / 16.95 / 27.40 / 28.28 | 16.98 / 17.54 / 26.20 / 27.07 | 24.19 / 24.19 / 24.19 / 25.23 |
| High Marcus intro | 17.41 / 17.69 / 25.39 / 26.80 | 17.22 / 17.51 / 27.06 / 29.28 | 17.32 / 17.60 / 25.47 / 26.54 | 23.22 / 23.22 / 23.22 / 24.23 |
| Low Nia free | 9.38 / 9.38 / 15.43 / 15.66 | 8.98 / 8.98 / 18.19 / 18.29 | 9.22 / 9.22 / 15.34 / 15.46 | 15.04 / 15.04 / 15.04 / 15.19 |
| Low Marcus free | 9.28 / 9.28 / 13.99 / 14.24 | 9.00 / 9.00 / 16.12 / 17.06 | 8.97 / 8.97 / 13.81 / 13.97 | 13.75 / 13.75 / 13.75 / 13.92 |
| Low Nia intro | 9.73 / 15.84 / 15.84 / 17.62 | 9.44 / 17.74 / 17.74 / 19.27 | 9.56 / 15.95 / 15.95 / 16.91 | 15.36 / 15.36 / 15.36 / 16.10 |
| Low Marcus intro | 9.57 / 14.49 / 14.49 / 16.21 | 9.40 / 16.92 / 16.92 / 17.90 | 9.55 / 14.24 / 14.24 / 15.13 | 13.91 / 13.91 / 13.91 / 14.72 |

### Opening strokes on High Eastside PBR (#561)

The timings above include input during the loader fade. For the follow-up, wait for DOM removal and a Chrome presentation of the detailed player drawn without the overlay, then hold W. Match draws to AnimationFrame::Presentation by frame ID. Compare 10c2eb1 with early prop shader submission in three alternating pairs per skater, each in a fresh T4 Chrome process under the same local Brotli conditions. Times are medians in ms. Movement starts at more than 1 mm of displacement.

| Skater / submission | Navigation to movement | W to movement | Frame 8 gap | Worst first second | Worst 1–6 s | Worst 6–16 s | Gaps over 1 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia on first use | 22207 | 106 | 1116 | 1116 | 1283 | 100 | 3 |
| Nia early | 22073 | 104 | 366 | 500 | 1351 | 100 | 2 |
| Marcus on first use | 20800 | 109 | 1167 | 1167 | 1283 | 50 | 3 |
| Marcus early | 20860 | 100 | 401 | 583 | 1284 | 34 | 2 |

Submit the atlas, leaf shadow and batched prop shaders during existing level construction when parallel shader compilation is available. Match the per-instance tint, LOD dither, material grade and Three's effective PCF shadow filter. Keep the downloads, atlas bake and batch assembly after frame one. In separate diagnostic runs the three program queries together took 804 → 8 ms for Nia and 748 → 8 ms for Marcus. The 1024² atlas pixels matched before and after. All eight desktop paths drew the player on frame one, peaking at 4.8664 MiB High and 4.6376 MiB Low. Shared JS grew by 379 compressed bytes.

The first Push pose (~5 cm) still catches the prop work when it falls on frame eight. It fell there in four of six early-submission rides and on frame seven in every baseline ride. Median W to Push rose from 270 to 438 ms for Nia and 229 to 469 ms for Marcus. With W aligned to put Push on frame eight in one additional pair each, it fell from 1189 to 493 ms and 1234 to 449 ms. The other two long gaps come from landmark and pedestrian materials on both builds. Both 28-second populated #609 routes finished with zero frames above 100 ms.

## 2026-12-14 · Measure the whole Eastside ride separately from capture (#477, #564)

Use the [baseline stations](../reports/eastside-baseline/replay.json) for both directions and the actual follow camera at high PBR. Replay the same inputs with location GLBs blocked to check ground and camera continuity. Keep the original Willoughby entrance and downhill Ralph turn alongside the lines that complete them.

Score desktop FPS on the unstepped Tesla T4 run and count cold encoded bytes from navigation through Krog, including spawn, actors and streamed packages. The stepped video and 75 m screenshots have readback and encoding costs. The [audit](../reports/eastside-continuity/README.md) records 58.8 median FPS both ways and follow-up findings for the location and gameplay owners. Physical-phone timing belongs to #469 and five-person validation to #266.

Use public CDP transfer for the 25 MB gate. The same bundle serves Brotli GLBs and WASM in production. The final public run measured 48,465,069 bytes including response overhead, compared with 60,757,411 on loopback. Check the inventory against browser encoded body sizes (48,408,663 bytes) and wait for all requests plus a fresh second of quiet after each ride.

## 2026-12-15 — Prepare the Krog sign before it enters view at Highland Steel

The [Eastside audit](../reports/eastside-continuity/README.md) found a southbound freeze at 1,307 m. On `806756eb` it took 416.2 ms for Nia and 399.3 ms for Marcus. The distant Krog Street Market sign enters the camera frustum there. Separate WebGL traces on the 1,160 m approach linked three synchronous program queries to meshes under `landmark-krog-street-market`. The opaque MARKET card appeared first, then Three drew the transparent KROG STREET card in back and front passes.

On Eastside High PBR, queue each landmark template for trail-art preparation as it joins the scene. The 150 m load margin gives the shaders time to link. Waiting for every template could leave Krog cold when the camera never visits Ponce. Use the same queue for Zone 4 before attaching each chunk. The Highland bridge's first visible draw still coincided with a 119.5 ms gap after warming only the sign. Preparing textures a frame at a time keeps the fallback in place while they upload.

| Player | MARKET / back / front waits before (ms) | After (ms) |
| --- | --- | --- |
| Nia | 164.8 / 172.4 / 190.9 | 1.0 / 0.9 / 0.8 |
| Marcus | 167.8 / 171.8 / 206.3 | 0.8 / 0.6 / 0.6 |

The diagnostic rides timed `getProgramInfoLog` with the active mesh and material. Both retained 21 visible meshes and 67,658 triangles in the Steel group, 7,932 prop instances, eight landmark GLBs and the eight-pose crowd bake. Score the uninstrumented full rides separately with the [continuity benchmark](../scripts/zones/continuity.mjs).

## 2026-12-14 — Stream the Eastside opening ride in small pieces (#613)

In separate instrumented T4 runs the frames introducing landmark and pedestrian draws spent 1,363 and 1,152 ms (Nia) and 1,235 and 1,033 ms (Marcus) in slow `getProgramInfoLog` calls. The landmark frame also introduced skatepark and prop programs. Resolving links alone left tree atlas readback, model assembly, pose baking and texture uploads competing for the first few frames. On High PBR with parallel compile, submit representative Three programs during level construction and exercise the walker and sign layouts offscreen. Keep downloads behind the existing first-frame gate. Budget GLTF parsing, shared texture uploads and prop assembly across frames, read the tree atlas asynchronously where supported, and draw each baked walker kind as it becomes available. Reserve the audio context during construction and start playback on the gesture.

Use a fresh headless Chrome process per ride, ANGLE D3D11 on Tesla T4 at 1280×720 DPR 1, local production builds with Brotli quality 4 and HTTP cache disabled. Open `?level=beltline-eastside&look=pbr&quality=high&run=free&mute=1&skater=nia` or `marcus` with the follow camera and governor defaults. Mark game draws and match Chrome AnimationFrame IDs to AnimationFrame::Presentation. Request W 180 ms after the first draw with detail and no loader node, hold for 16.5 s past displacement and verify the key timestamp followed compositor presentation in every trace. Group presentation gaps by start relative to W. Each cell below gives the highest per-ride nearest-rank p95, worst gap in ms and total count strictly over 100 ms.

| Skater | d4d94e2b 0–6 s (one ride) | 0–6 s (three rides) | 6–16 s (three rides) |
| --- | ---: | ---: | ---: |
| Nia | 1166.07 / 1432.95 / 12 | 50.05 / 99.94 / 0 | 33.00 / 67.22 / 0 |
| Marcus | 1217.26 / 1433.01 / 13 | 50.45 / 83.93 / 0 | 33.06 / 49.98 / 0 |

Navigation times in ms show the control → median. Scenery uses the first presented frame with evidence of a mesh draw in the corresponding group. Movement is displacement over 1 mm.

| Skater | Loader removed | Detailed without loader | Movement | Props | Landmark | Crowd |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia | 24828 → 19992 | 25105 → 20072 | 25389 → 20389 | 26072 → 21106 | 29155 → 21922 | 30489 → 23039 |
| Marcus | 23647 → 19245 | 23879 → 19279 | 24162 → 19646 | 24862 → 20312 | 28179 → 21063 | 29463 → 22401 |

The largest gap through the loader transition was 133.91 ms and the largest starting after clear presentation before W was 83.49 ms. W to movement was 103 → 98 ms for Nia and 116 → 174 ms for Marcus. W to Push was 253 → 188 and 233 → 191 ms respectively. First props relative to W took 787 → 814 and 816 → 840 ms. Both players drew on frame one. All six rides kept full post, 7,932 prop placements with templates and eight landmarks.

First-frame transfers peaked at 4.8685 / 4.6397 / 4.2090 MiB on High / Low / Phone across intro and free skate, charging the HTTP body for each requested mesh worker even when Chrome reused a response (one desktop, three Phone). Desktop had the chosen skater on frame one. Compact detail arrived later. These are local compressed builds. The #612 deployed peaks were 4.9045 / 4.6727 / 4.2349 MiB.

The separate #489 populated route runs for 28 s with seed 1, five skaters and governor off. Using the harness's five-frame trim, Nia’s p95 / worst was 34.0 / 83.8 ms on the control and 34.1 / 83.4 ms here. Marcus had 34.0 / 100.1 ms on the control, 38.1 / 116.0 ms here with three frames above 100 ms, and 34.1 / 99.9 ms on a repeat. This route measures animation frames after loading. The opening numbers above use compositor presentations from cold starts.

## 2026-12-12 · Optional held keys and beat retiming for Nia (#505)

Keep linear interpolation as the default. For experiments, `skater_reclip.py --on-twos` keys every second source frame and holds each pose. It also keys the last frame. For a single clip, `--beat HIT_FRAME TIME_SECONDS` moves the source pose to a time measured from the start of the clip. It scales the time on each side of the hit and keeps the total duration. With held keys, it adds the hit pose when it falls between the regular keys.

Both versions of `air_liukang` (0.8 s) and `manual` (1.0 s) pass the joint gate. The held `air_liukang` export also retains its 0.8 s duration with source frame 11 moved to 0.467 s. Chromium on the Tesla T4 recorded both timing variants in the viewer and at the game camera.

Two blind judges scored the still frames from each capture. Both gave Side Grab 5/10, Manual 4/10, and the reference Mute Grab 3/10. Smooth and stepped variants tied on all five criteria. Side Grab lacks a visible release in the captured poses. Manual still shows the leading skate pitched toward the toe stop. Keep smooth timing for the game clips. The optional bake settings can support a later motion review. [Raw judge scores](characters/clip-scorecard/stepped-comparison.json)

## 2026-12-15 — Evaluate Marcus’s stride corrections offline

Run `npm run eval:stride` with Node 24, Playwright Chromium and Python 3 with NumPy. The command uses the game controller, the two shipped Marcus rigs and their usual ground contact passes on a flat surface at 60 Hz. It writes the fitted coefficients and measurements to `reports/capture/stride/eval.json`. Run `node scripts/stride/video.mjs` afterward with FFmpeg including drawtext to render the three-way carve replay at normal and half speed. Only the replay supplies the optional pose layer to the skater view.

The hand pass shifts weight toward the lower skate, smooths the hips, counterbalances the upper body and steers each skate along its recent path. A simple hip filter beat a learned hip offset on development runs. The model therefore learns just the remaining skate heading error. On nine desktop runs (1,845 ticks), ridge regression fits 11 coefficients shared between feet. Its target uses the direction of the truck path two ticks either side of contact after the hand pass. Inference uses the current and previous poses. Both corrected versions limit ankle rotation and cap the rate of heading change after a quick release produced a spike.

The command scores four held-out runs and six earlier regression runs separately on each rig. For each pair of ticks with wheel clearance at most 5 mm, slip is the absolute truck velocity perpendicular to its mean rolling axis. Report it in m/s on both the original contacts and each variant’s own contacts. Hip acceleration uses lateral displacement relative to the controller in m/s². Swivel uses world heading in rad/s. The check requires at least 10% less mean slip than hand corrections and 25% less than the original, with guards for the tail, contact, hip motion, heading spikes and CPU time. A failed check exits nonzero. The 0.5 ms p95 budget measures just the correction callback in Chromium.

On the four held-out runs, mean slip went from 0.501 to 0.079 to 0.049 m/s on desktop and 0.332 to 0.062 to 0.036 m/s on the phone rig. Hand corrections reduced p95 hip acceleration by 27% on both. These simulated measurements cover forward rolling on flat ground. Visual preference, variable frame rates, uneven terrain and real device costs still need evaluation before enabling this in gameplay.

## 2026-12-15 — Compare Marcus’s Snap Lean wrist accent with a fixed bend

Use the fixed bend for visual review. Both corrections stay in the offline replay. Run `npm run eval:dance` with the stride dependencies for `reports/capture/stride/dance.json` and `node scripts/stride/video.mjs --dance` for the synchronized 90 BPM front and rear views. The outer columns show current gameplay and fixed bend plus ML. The middle column shows the fixed bend.

A hand pass tilts the chest and raises the opposite arm with the existing lean. The artistic target places the raised wrist 10 cm above the head joint for 100 ms around each hip dip after entry. Fit one extra elbow bend (0.42 rad at full lift) and a five-coefficient regression for the remaining angle on the same 105 desktop poses at 85, 110 and 135 BPM. Bound the learned adjustment smoothly to ±0.15 rad to avoid abrupt changes outside the training poses.

At 90, 115 and 130 BPM on both Marcus rigs, the fixed treatment raised the wrist 26.8 cm on average at the dip. The model cut mean absolute target error by 3.7–7.2 mm. The fixed wrist peak was closer to the dip, with mean absolute offsets of 10–17 ms versus 33–43 ms. The eval checks the error ordering, timing, peak wrist speed and acceleration, and skate position and heading through entry and exit. These tests cover one two-beat clip at new tempos on flat ground. Dance style and player preference still need human review.

## 2026-12-15 — Rock side to side under Marcus’s double-time Bankhead Bounce

The first experiment crossed the arms. The second kept them apart but moved the wrist midpoint only 0.4 cm side to side at 90 BPM. Use [Kia Barnes’s loop](https://tenor.com/view/bankhead-bounce-kia-barnes-its-a404thing-dancing-grooving-gif-19095592) for the torso rock and paired hand sweep, and the dancer in white at [0:28 in Diamond ft. D-Roc’s video](https://www.youtube.com/watch?v=4qXcDfmjLIY&t=28s) for the low elbows. Run `npm run eval:dance -- --bankhead` for `reports/capture/stride/bankhead.json`, then `node scripts/stride/video.mjs --bankhead` for synchronized 90 BPM front and rear views.

Author one change of side and two shoulder pulses per beat. For Marcus, target a 6 cm hand sweep to either side of the chest, trailing the torso by 0.08 beats, with 31 cm between wrists. These are artistic choices. Fit a constant inward turn (0.095 rad) and a five-coefficient residual on 814 desktop arm samples at 85, 110 and 135 BPM. On each of four alternating accents require the shoulder midpoint to move over 5 cm from the hips and each wrist to move over 3 cm from its average position relative to the chest in the same direction. Check every elbow and wrist against the moving shoulder midpoint through entry and exit.

At 90, 115 and 130 BPM on both rigs the shoulder midpoint traveled about 14 cm laterally and bounced 6.2–6.3 cm per half beat relative to the hips. The wrist midpoint traveled about 24 cm with a fixed turn and 26 cm with ML. Mean absolute wrist spacing error fell from about 10 mm to 2.6 mm. Both treatments kept the arms apart and preserved skate positions, contact gaps and headings. Favor the fixed version for visual review. The score measures adherence to the authored pose.

The reference shows closed fists. The clip already curls the fingers, but Marcus’s desktop mesh assigns the fingers to the wrist. In the corrected desktop takes, split rigid wrist weights along the five finger chains on a private geometry copy. The phone rig already has finger weights. Guide both thumbs toward the outside of the curled index fingers on both rigs. Sample a skin vertex near each fingertip in the bind pose and track it through the two middle loops. Require each non-thumb tip to curl behind its knuckle along the wrist-to-knuckle axis and each thumb tip to stay within 3 cm of the index finger’s last joint. The minimum curl was 1.59 cm on desktop and 1.72 cm on the phone rig. The largest thumb gap was 1.83 cm.

## 2026-12-15 — Give Marcus one rounded rise per Bankhead sweep

On a second look at [Kia Barnes’s loop](https://tenor.com/view/bankhead-bounce-kia-barnes-its-a404thing-dancing-grooving-gif-19095592), the shoulders and fists rise through center and settle at each side. The previous replay lifted twice during that sweep. Use one rise per beat, let the fists follow the shoulders, and absorb the extra knee bounce across three spine joints. Measure heights from the ankles because the wheel solver moves the entire rig after the correction.

For each sweep require the shoulder midpoint and each wrist to drop over 4 cm from center to side. Check the shoulder drop relative to the hips too. Bound RMS vertical acceleration in metres per beat squared to compare the same movement at different tempos. At 90 BPM on desktop the fixed correction reduced that value from 5.28 to 1.10 at the shoulder midpoint and from 7.66 to 1.48 at the more abrupt wrist. The hands still traveled about 24 cm side to side. Across both rigs and all three held-out tempos, the refitted model reduced wrist spacing error from about 9 mm to 2.6 mm. The hand-authored motion supplies the rhythm.

## 2026-12-15 — Add a lighter second lift to the Bankhead sweep

For a rhythm between the double bounce and the single rise, keep the head and torso on the smoother arc and let the shoulders rebound when the fists turn back. Keep the main rise through center. The second lift is an artistic adjustment to the reference. Measure it from the higher of the two neighboring low points and require 2–4 cm on each sweep.

At 90 BPM on desktop, RMS vertical acceleration at the shoulder midpoint was 5.28 for the double bounce, 3.22 for this version and 1.10 for the single rise, in metres per beat squared. The corresponding wrist values were 7.66, 4.20 and 1.48. Cap the shoulder and wrist values at 3.8 and 5 respectively to catch a return to the abrupt double bounce. Across both rigs and three held-out tempos the secondary lift measured 3.17–3.24 cm.

## 2026-12-15 — Rock forward and back during the Bankhead sweep

Use [Link’s side view at 0:41](https://www.youtube.com/watch?v=D_kJjBnDMuo&t=41s) for the chest pulling back on the rise and folding forward on the dip. Keep the motion compact for Marcus. Rotate the spine above the hips and let the forearms reach a little farther forward after the chest moves. The profile replay shows the rock while the front view shows the paired sweep.

At 90 BPM on desktop the hand correction increased front-to-back travel relative to the hips from 3.1 to 13.9 cm at the shoulder midpoint and from 2.5 to 16.0 cm at the wrist midpoint. Lateral hand travel stayed near 24 cm. Require the shoulder midpoint and each wrist to be over 10 cm farther forward at each side than at both adjacent center rises. This is a replay target chosen for Marcus. The reference provides timing and direction.

## 2026-12-15 — Preview a four-count A-Town Stomp on Marcus

Use [Ceech Hsu’s counts](https://dancewithceech.com/blog/mastering-the-atl-stomp-rhythm-of-the-south) for two diagonal kicks on 1-and, a lateral hop landing on 2 and a mirrored repeat on 3-and-4. Use the arm spread and folded catch from [PSK Studios](https://www.youtube.com/watch?v=IgOApAXrRpA&t=22s). Give Marcus 38 cm of lateral travel and room between the skates at touchdown.

ATL Rydin is a rolling stride. The Stomp needs a planted support skate and a moment with both feet off the floor. Author a new clip in memory and play it directly in the offline mixer on both rigs. Run `npm run eval:stomp -- --video` for the two views at 100 BPM and the 60 Hz contact and timing checks at 90, 100, 115 and 130 BPM. Check the first frame on or after each landing, including the loop boundary. At 130 BPM the nearest sample to beat two is still in flight.

## 2026-12-15 — Lead the A-Town Stomp hop with the hips

Settle over the supporting skate on the first kick. Start traveling toward the landing during the second, lower kick. Continue that motion through touchdown as the knees absorb the hop. Let the elbows lead the hands back toward the chest.

At 100 BPM on desktop, lateral hip travel between kicks rose from 0.6 to 11.7 cm. The second truck position reached another 9.4 cm forward and 8.4 cm outward. Peak wrist speed fell from 6.49 to 3.39 metres per beat. The stronger second kick is an artistic choice for Marcus. Guard it on both sides along with the hip shift and peak lateral hip and wrist speeds, including the loop boundary.

## 2026-12-15 — Play Marcus’s three reviewed dances through the game mixer

Use the fixed versions of Bankhead Bounce and Snap Lean. Sample the accents in local space once per player asset so they follow Marcus through turns and crossfades. The learned residuals stay in the offline evaluation, which can load the original GLB tracks for comparison. Give each desktop player private finger weights so the Bankhead curls show up in the mesh.

Add A-Town Stomp after Snap Lean in Marcus’s one-button set and at the end of his legacy groove cycle. The ten directional slots are full. Score the four counts at 75 points per beat. Keep the hop in the pose and carry its height through both wheel solvers. The controller still treats it as a rolling dance.

## 2026-12-15 — Off-centre shoulder passes (#483)

Keep the trail shoulder minimum for ordinary passing. A pedestrian yielding to a rider can use the inside lane and leave a conversation or group to get there. At speed allow a longer look and a brisk step. For opposing NPC skaters compare encounter times before reacting to a projected player position, leaving time for the final sidestep. On the seed-1 Eastside regressions the walker's closest distance rose from 0.55 to 1.40 m and the minimum opposing skater distance across the two fast shoulder passes rose from 0.16 to 0.87 m.

## 2026-12-15 — Detailed trail crowd on High PBR (#483)

Use the pedestrian pool's decoded people, outfit textures, animations and dog, and clone the city bike that the prop layer already loads. Fit the hoodie rig to the crank and grips or to a quad skate stride. This avoids requesting a separate cyclist at startup. Prepare the 40 actors nearest first through the stream budget. Draw the rigs inside 75 m and keep the instanced figures for the distance, missing assets, loading and other presets.

## 2026-12-15 — Closely spaced trail overtakes (#483)

Keep a moving rider in the lane plan when the pilot can stay on its own side. For a shoulder crossing, wait only if the time after the last upcoming opposing pass covers both the crossing and the rider clearance at the pilot's lateral speed. Apply the contact limit to the NPC during turns and tricks.

## 2026-12-15 — Cyclist grip and contact (#483)

The shared pedestrian has wrist joints and fixed fingers. Shape a cyclist-only copy of each LOD in bind pose and align both palms with the swept grips. Reuse the ride clip with shorter crank arms, level treads and separate sole heights so the seated rider can reach the pedals through a revolution.

## 2026-12-15 — Share repeated Eastside maps between ride packages (#477)

Keep the landmark exports as the source for art review. Run `npm i --no-save sharp@0.35.5` and `node scripts/assets/pack-eastside.mjs` to rebuild the 35 ride packages, including five accessed off the main line. Exact source image matches share a WebP download. Each GLTFLoader parse gets its own object URLs and textures so discarding a late retry is safe. The approach loader tracks progress through the last map and waits for a stream turn before decoding. All prefetch distances still come from the zone definitions.

The ride uses the source texture dimensions, material slots and 2,286,541 triangles across the full set. Ponce and Ralph retain their original Draco streams. For the JPEG packages we keep a new stream only when it saves bytes and preserves the index count. The 30 main-route packages and 41 shared maps cost 18.69 MB together on local Brotli quality 4, down from 30.51 MB for those packages at 806756eb. The remaining route assets cost another 17.72 MB with Nia. The 25 MB budget stays open.

For independent cold loads, run `node scripts/zones/continuity.mjs bench nia` or `bench marcus` with `EASTSIDE_URL` pointing to the production build, `CONTINUITY_LEG` set to `south` or `north`, and a separate `CONTINUITY_OUT` directory per leg. Both builds need the same server and content encoding. The recorded public 48.47 MB baseline uses another host.

## 2026-12-15 — Step into the Swag Surf wave on both player rigs (#626)

The first take copied the linked Atlanta Hawks crowd and held the elbows near shoulder height. Owner feedback called for an arm wave. Use the [free-arm references](characters/atl-dance-references.md#6-swag-surf-dance) to lift both hands, dip through center and rise on the opposite side. Give the full cycle four beats so a held move flows back across the body. Each sweep still scores 150 points over two beats.

The planted version still looked stiff. On each repeat, lift the leading skate about 12 cm, step 27 cm toward the lean and roll back in through the dip. Both skates settle before the arms crest. The hips travel 51 cm across the simulated path and drop 26 cm through center. This is a visual step within the dance. The controller continues along the player's path.

Bake the pose once per player asset with the Stomp sampler. Stagger finger extension from index to pinky. Desktop Nia’s hand mesh had rigid wrist weights. Reuse Marcus’s private finger weights so her skin follows the keyed fingers, including existing poses in other clips. Blend in over 0.45 beats for both skaters. Allow 0.24 seconds for the arms to fold on a jump. Maintain compact wheel support through takeoff and stops.

The first stepping take lifted the elbows ahead of the hands. Lead with the fingertips on both arms, roll each forearm as the fingers tip down and delay the elbow at the crest. The replay checks the mean height of four visible fingertips per hand against the wrist and elbow. Wrist-relative motion alone could pass with the wave traveling in reverse.

The first fingertip-led take used one timing curve for the knees and torso. At 90 BPM the shoulders bottomed out one frame before the hips. Sit back earlier, let the knees track closer to the skates and keep moving across center. Delay the forward fold so the hips start back up as the shoulders sink. On desktop at 90 BPM, hips, shoulders and wrists reach their low points at 1.625, 1.725 and 1.825 beats. Shoulder travel down through the dip increased from 22 to 30 cm on Nia and 23 to 32 cm on Marcus.

The two high sweeps obscured the face from the front. Lower the opening reach and open the trailing arm out to the side. At 100 BPM the higher hand’s mean fingertip peak fell from 161 to 148 cm for desktop Nia and from 190 to 175 cm for Marcus. Keep the higher crest on the return. Key the neck turn and head nod separately. At 100 BPM the head leans farthest a quarter beat after the chest.

Drive the smile from the playing clip’s beat so a held dance stays in sync across score windows. Both full portraits ease through the jaw, lip, cheek and gaze controls. Compact Nia switches mouth decals. Compact Marcus has painted lips, so lift the corners with one relative shape on the portrait mesh.

Run `npm run eval:surf` on flat ground to check the stepping side, rolling support, fingertip travel, head follow-through, expression and dip at 90, 115 and 130 BPM. At 90 BPM on desktop the wrist midpoint drops 73 cm on the opening sweep and 79 cm on the return for Nia, and 83 and 89 cm for Marcus. The original readability scores in #510 are 4/10 and 6/10. Use the #451 rubric for independent rescoring and include the move in Atlanta skater review before release.

## 2026-12-17 — Measure the first-frame download per request and fail a run over its cap (#561)

#612 brought the desktop first-frame download under the caps: the packed `skater-transfer.glb` loads during the level load, so the detailed skater is on the first frame. An earlier version of #573 delayed the skater download to the first frame instead (2.55 MiB, but a capsule on the first frame). Owner decision 2026-12-17: keep the #612 load order. #573 keeps only the tools.

- `npm run perf:first-frame` (`scripts/first-frame-bytes.mjs --preview --budget docs/perf/budget.json`) gives the encoded bytes of each request that starts before `atl:first-frame`. It fails a path over its cap, a path with no cap, and a run that is not complete. `--base URL` measures a deployment.
- Local Brotli build after the merge of `main` at 79a060d3: high/pbr 4.68 MiB (Nia) and 4.88 MiB (Marcus), low/pbr 4.45 and 4.65, phone/pbr 3.90 and 4.22. Every path is under its cap. Production at 932b70b, before #612: 8.12, 8.85, 7.96, 8.69, 3.93 and 4.52.
- `e2e/first-frame-skater.spec.js` fails when the desktop player asks for the unpacked hero export or the phone file.
- Details and per-request tables: [docs/perf/561/README.md](perf/561/README.md).

## 2026-12-13 — Trace the approach art activation by stage; no further spread (#489)

`src/render/activation-trace.js` (pure, Vitest) keeps the wall time and the longest synchronous call of each stage of a zone package: fetch, decode, upload, compile and attach. The art adds no collider. `e2e/activation-trace.spec.js` rides 5 approaches to the Ralph McGill bridge and writes `docs/perf/489/runs/before.json`. On the software GPU, no measured call block takes more than 8 ms; the decode work in later promise continuations is not in a call block. Its frames are far over a 16.7 ms budget, so the frame test cannot be applied there; the worst main-thread gap in the activation window was at most 13 ms longer than in the base window, so no increase in the worst observed gap was as large as a frame. The probe measures the total gap, not the activation work inside it, so a stall inside a gap is not excluded. So this change spreads no stage further. The T4 comparison of PR #609 used the same trace (see 2026-12-14, "Prepare near NPC outfits before the first close-up (#489)"). The software GPU report is `docs/perf/489/software-gpu.md`; `docs/perf/489/README.md` is the T4 report.

## 2026-12-17 — Train 3 gate pre-check: Autopilot and deployed bytes; the T4 suite and the gate run are still open (#564)

Build: `main` at `ee094b19`. Player: Autopilot (agent and Jev), keyboard, the same block, prompt and page script as the train 2 gate. No person played. Report: `reports/autopilot/eastside-gate-2026-12-17/README.md`.

- Autopilot ($1.45, own keys): 472.5 s of active play in 6 episodes. First grind 3.63 s, first 3-link combo 5.22 s, 9 banks of 3 links or more. GRIND presses 16, grinds 14, missed 2 (one during a grind, one 2.59 m beside a ledge). Rail falls 0. The hypothesis (3 links within 3 minutes, fewer than 1 rail fall a minute) is met.
- Finding: the skater stopped dead 19 times on solid objects 3 m to 9 m beside the trail, once for 45 s. The colliders are not identified yet. Planter ledge 3 is 0.98 m above the approach, over the +0.9 m rolling snap limit.
- First-frame bytes on `https://skate-atl.vercel.app` (Mac, one run for each path): high/PBR 4.72 MiB (Nia) and 4.92 MiB (Marcus) against 5.0 MiB; low/PBR 4.49 and 4.69 MiB against 4.8 MiB; phone/PBR 3.93 and 4.25 MiB against 4.3 MiB. Every path passes the download cap. But in all 8 runs the skater model became ready 3.7 s to 20.3 s after the first frame (high/PBR 17.2 s to 20.3 s). This does not support "the detailed skater is on the first frame" in the #561 entry above, so #561 stays open.

Verdict: **pending**. The full Playwright suite on the cloud T4 (#519) did not run, and `AGENTS.md` puts it before the Autopilot playtest. Owner decision 2026-12-17: run the T4 suite first, then run the Autopilot gate again on the checked build in every case; that run gives the verdict. The run above is a pre-check only.

## 2026-12-17 — Deployed first-frame table for all 12 paths; the skater flag is true at the first-frame mark (#561)

Measure only: no game code changed. Build: `https://skate-atl.vercel.app` at `main` `ee094b19`, with `index.html` and `main.js` byte-identical to a local build of that commit. The pinned train 3 revision `79a060d3` was not measured: the deploy of `133877b6` replaced it before the first probe. Owner decision 2026-12-17: measure the live build and leave the pinned row empty. Report, script, run files and captures: [docs/perf/561/deployed-2026-12-17/README.md](perf/561/deployed-2026-12-17/README.md).

- Cold cache, headless Chromium with SwiftShader, one run for each path. High/PBR: 4.741 MiB (Nia free), 4.743 (Nia intro), 4.943 (Marcus free), 4.945 (Marcus intro), cap 5.0. Low/PBR: 4.508, 4.510, 4.710, 4.712, cap 4.8. Phone/PBR: 3.950, 3.952, 4.273, 4.275, cap 4.3. Every path is under its cap. `scripts/first-frame-bytes.mjs --base … --budget docs/perf/budget.json` passed on its 8 paths and agrees to 0.01 MiB.
- The smallest margins are Marcus: 26 KiB on phone and 56 KiB on high.
- In all 8 desktop runs `__atl.skaterModel.loaded` was `true` inside the call that made `atl:first-frame`. The "ready 3.7 s to 20.3 s after the first frame" of the #564 pre-check entry above is the return time of a poll on a busy main thread, not the time of the flag. `scripts/first-frame-bytes.mjs` has the same poll; its "skater in" time is an upper limit only.
- The load screen starts to hide at the first frame on desktop (8.3 s to 14.2 s here) and leaves the page 2.5 s to 7.8 s later. The times are relative only.
- Worker traffic: desktop loads `geo-mesh-worker.js` once (47,958 bytes); phone loads it 3 times (about 142 kB).

NOT verified: the pinned `79a060d3` on a deployment; a real GPU, the T4 or a real phone; more than one run for each path; a face seen from the front (the face states are read from the game state); why the held face states do not read back for Marcus on phone. `npm test` and `npm run build` ran; no Playwright spec ran (this change adds and touches none).

## 2026-12-17 — Train 3 pre-check, run 2: the combo target is not met in this run; no gate verdict (#564, #692)

Build: `main` at `8f43eb86`. Player: Autopilot (agent and Jev), keyboard, the train 3 prompt without change. No person played. Report: `reports/autopilot/eastside-precheck-2026-12-17-run2/README.md`.

- Autopilot ($1.36, own keys): 426.3 s of active play in 5 episodes. First grind 140.93 s, first 3-link combo 251.32 s (target 180 s), 1 bank of 3 links or more. GRIND presses 6, grinds 2, missed 4. Rail falls 1 (0.14 a minute; target fewer than 1).
- The agent reports that harness faults lost about 135 s in episodes 1 and 2. This is not verified.
- Findings: head-on stops at the same places as run 1 (#692) and past the south end of the block; path ledge `w310394974` is 61 to 76 degrees across the trail, over the 60 degree snap limit; a missed GRIND press near a rail becomes a manual that loses speed and counts as a combo link.
- Autopilot read its code index from an old worktree (`5a147bcc`), not from the build under test.

Verdict: none. The owner chose this run as evidence only (2026-12-17). The gate verdict stays pending the full Playwright suite on the cloud T4 (#519).

## 2026-12-18 — A head-on hit of a street prop is a glance, not a dead stop; planter ledge 3 stays (#692)

The colliders at the stop places of the two Autopilot pre-checks of 2026-12-17 are street props that the player can see, and one curb. The positions are from the level as the page loads it.

| Stop place | Collider (kind, center [x, z], distance from the stop place) |
|---|---|
| Stations 146 to 150, about (-75, -750) | food_cart (-75.96, -750.28), 1.0 m; lamp (-74.1, -752.46), 2.6 m; picnic_table (-74.71, -746.9), 3.1 m |
| Stations 28 to 30, (-111, -864) | tree_round (-110.84, -863.99), 0.2 m; planter ledge 1 (-113.09, -862.8) |
| Stations 28 to 30, (-101, -865) | bench (-101.23, -864.08), 0.9 m; bin (-100.69, -861.64), 3.4 m; lamp (-102.8, -868.85), 4.3 m |
| (-103.4, -844.8) | lamp (-103.16, -844.18), 0.7 m; tree_round (-104.87, -840.73), 4.3 m |
| Lawn next to planter 2, (-94.4, -804.4) | bench_painted (-93.64, -803.87), 0.9 m; tree_round (-95.87, -805.55), 1.9 m; bin (-92.77, -801.52), 3.3 m; planter ledge 2 (-96.36, -802.15) |
| Past the south end, (-76.08, -718.38) | the 0.15 m curb of sidewalk `w741961718` on a grade; tree_round (-75.25, -716.85), 1.7 m |

Cause 1: a head-on hit (more than `wallBonkAngle` from the face) set the speed to 0. At rest the skater turns at 0.72 rad/s, so she stood at the prop until the player turned her about 30 degrees. In the pure simulation, with the push and the steer held, she was 2 m from the prop after 1.2 s to 3.4 s. With the push alone she stayed at the prop.

Cause 2: the body ring compared the height of each probe with the height of the feet. On a grade the probe one body radius uphill is higher; with a 0.15 m curb the rise went over `maxStep` (0.25 m), and the ring read the curb as a wall. The skater went between a slide and a bonk at about 0.2 m/s.

Decisions:

- A street prop (`propObstacles()`, every kind in `PROP_SOLID`) is a `glance` obstacle. A shallow hit slides as on a wall. On a head-on hit the skater goes off along the side of the prop and keeps `propGlanceKeep` (0.5) of her speed; a hit a little off the center keeps more. The tick has `glanced: true` and no bonk. When no way round is clear, the hit is a bonk as before.
- A building wall, a bridge parapet, the edge fence, a parked car and a skate object (a planter ledge) stay hard walls: a head-on hit is a bonk. This keeps the 2026-11-23 decision for walls (#261).
- The ledge catch (#262) also starts on a head-on glance, so a GRIND press just after a hit of a bench still catches with the speed from before the hit.
- The body ring uses the plane of a probe sample on every grade, not only on a ramp steeper than normal y 0.9 (`faceHeight()`).
- Planter ledge 3 (`park-planter:w187954728:3`) stays. Its top is 15.06 m. The ground 1.2 m from its edges (the snap radius) is 0.33 m to 0.57 m below the top, under `snapAbove` (0.9 m). The 0.98 m of the pre-check is the height from the trail side, 2.5 m to 3 m away, down a bank. In the pure simulation 66 of 72 approaches (24 directions, 3 offsets, GRIND held) snapped to it; planter 1 had 65 of 72 and planter 2 had 58 of 71.

Checks: `src/sim/skate/props-692.test.js` rides into every solid prop within 9 m of each stop place (4 directions, 3 offsets, push held, no steer) and finds no stop longer than 1 s at a prop; it also rides the curb. `e2e/props-692.spec.js` plays one tree ride and the curb ride in the page. Full Vitest suite: 3,306 tests pass.

NOT verified: a new Autopilot run with the train 3 prompt (the last acceptance item of #692); the feel of the glance with a person at the controls; the bonk sound and camera shake do not play on a glance (no new effect was added).

## 2026-12-19 — The rail snap search needs no locality index; each grindable has a ground box (#486)

Measure first. The level is the full `beltline-eastside` as `LEVELS["beltline-eastside"]()` loads it in Vitest: 262 grindables (199 curb ledges, 22 bench ledges, 22 skatepark edges, 19 skate object edges) with 5,799 points. The input script is 163,056 fixed approaches: 28,995 beside each point of each grindable (3 heights, 5 headings), 15,720 at the snap radius from each ground box (the places where the candidate test changes its answer), and 118,341 on a 4 m grid of the full level (most are misses). A candidate is a grindable that gets the search along its polyline.

| | Before (`main` at `15a3891`) | After |
|---|---|---|
| Grindables with no ground box | 1 (the level object `zone3:skatepark`) | 0 |
| Candidates for one query: p50 / p95 / max | 1 / 2 / 5 | 0 / 1 / 4 |
| Candidates for one query: mean | 1.34 | 0.34 |
| Polyline segments for one query: max | 197 | 196 |
| Time of one query, p50 | 4.9 µs to 5.1 µs | 1.6 µs |
| Time of one query, p95 | 17.4 µs to 19.6 µs | 12.9 µs to 14.1 µs |
| Time of one query, p99 | 28.3 µs to 31.4 µs | 21.1 µs to 23.9 µs |
| Time of one query, mean | 7.1 µs to 7.5 µs | 3.6 µs to 3.9 µs |

The times are from 3 runs on a cloud machine (Intel Xeon 2.1 GHz, 4 cores, Node 22.23), not from a phone. Each time is the mean of 20 calls. The maximum of one query was 124 µs to 129 µs before and 90 µs to 213 µs after; it changes from run to run, so it is noise of the machine and not a property of the search.

Decisions:

- No x/z locality index (grid). The existing box filter already keeps the polyline search to 4 grindables at most. The scan of 262 boxes, with no candidate, is the 1.6 µs of the median query. A frame at 60 Hz is 16,667 µs, and a frame makes a small number of queries (the player, the one-button context, the NPC skaters). An index can save 1 µs to 2 µs for each query at most. This is not a measured cost, so the issue does not ask for the index.
- `prepareGrindables()` gives each level object grindable a ground box. Before, such a grindable was a candidate for every query on the level: `zone3:skatepark` cost 16 segments in each query, and that was about two thirds of the median time.
- The candidate test is the exported `isSnapCandidate()` in `src/sim/skate/grind.js`. `findSnap()` calls it. The snap angle rules, the height rules and the level data have no change.
- `src/sim/skate/snap-candidates-486.test.js` holds the limits: 6 candidates and 330 polyline segments for one query (measured maximum 4 and 196), and no grindable with no box. If denser rail data goes over a limit, measure again before a new limit or an index.

Checks: the same file compares `findSnap()` with a copy of the search of `main` at `15a3891` on all 163,056 approaches (the test asserts more than 5,000 snaps and more than 5,000 misses), again with the wider catch angle (#262), and with a search that has no box test at all on a smaller part of the same approaches. Grindable, position on the edge, direction and distance are equal in each case. `SNAP_PROFILE=1 npx vitest run src/sim/skate/snap-candidates-486.test.js --disable-console-intercept` prints the table numbers.

NOT verified: the time on a phone or in a browser; the count of `findSnap()` calls in one frame of real play; a ride in the page (no Playwright spec ran, because this change adds and touches none); the separate "Ponce line" input of the issue text (the grid and the near set cover the full level, the Ponce trial line included, but no recorded ride was replayed).

## 2026-12-19 — A SPIN press in the last 0.1 s of an air starts its dance on the roll-out; TRICK at the landing does not change (#482)

Measure first. `src/sim/skate/style-landing-482.test.js` does one hop on flat ground at 6 m/s (the touchdown is 30 ticks after the jump press) and presses TRICK or SPIN on each tick from 14 ticks before the touchdown tick to 8 ticks after it. Offset 0 is the touchdown tick. One tick is 1/60 s. A press "with a direction" has a fresh direction at the press; a neutral press waits `dirAfter` (4 ticks) for one.

Measured before (`main` at `15a3891`):

| Press | Offsets with a result | Offsets with no result | Offsets with a penalty |
|---|---|---|---|
| SPIN, tap or hold | 0 and later: a dance | -14 to -1: the "air" message, no dance | none |
| TRICK tap, with a direction | -14 to -6: a grab. 0 and later: a dance | -5 to -1: the grab is void (`landingGrace`) | none |
| TRICK tap, neutral | -14 to -10: a grab. 0 and later: a dance | -9 to -1 | none |
| TRICK hold, with a direction | 0 and later: a dance | -5 to -1 | -14 to -6: a stumble (GDD R10) |
| TRICK hold, neutral | 0 and later: a dance | -9 to -1 | -14 to -10: a stumble (GDD R10) |

- The accepted window for a dance started at the touchdown tick and had no early side. A SPIN press 1 tick (17 ms) before the touchdown was dropped. The jump has 6 ticks for the same press (`SKATE.jumpBuffer`) and the grind has 9 (`GRIND.buffer`).
- No press from 5 ticks before the touchdown is punished. The only penalty is the stumble of a grab that is 6 ticks old or more and still held at the touchdown. That is the rule of R10, not a timing fault.

Decisions:

- SPIN gets a one-shot buffer, `TRICK.spinBuffer` = 0.1 s (6 ticks; min 0 / typical 0.1 / max 0.15; 0 turns it off). SPIN has no function in the air, so a SPIN press there can only be for the ground. The dance starts on the touchdown tick. A neutral press keeps its 4 ticks of direction time from the press, not from the touchdown.
- The buffer ends with no dance after 0.1 s in the air, on a rail, at a stumble, in the air after a grind balance out (the bail air) and at a respawn. A roll-out under `STYLE.minSpeed` starts no dance and shows the "slow" message.
- The "air" message for a SPIN press in the air now comes when the buffer ends (6 ticks later), not at the press, so a press that becomes a dance shows no refusal.
- Owner decision 2026-12-19: the buffer stays on (0.1 s) in this change, before the player test that the issue names. The sweep is the evidence. `TRICK.spinBuffer` 0 turns it off.
- TRICK does not change. A TRICK press in the air is a grab (R4), and #334 decided that a late grab gives no result. A buffer there needs a guess about what the player wanted. This stays open for the player test that the issue names.

Measured after:

| Press | Offsets with a result | Offsets with no result |
|---|---|---|
| SPIN, tap or hold, with a direction | -6 to -1: a dance at offset 0. 0 and later: a dance at the press | -14 to -7: the "air" message |
| SPIN, tap or hold, neutral | -6 to -4: a dance at offset 0. -3 and later: a dance 4 ticks after the press | -14 to -7: the "air" message |
| TRICK (all 4 rows) | no change | no change |

Combo and beat, on a 100 BPM clock on the sim time: a SPIN press at each offset from -6 to -1 gives the same links as a press at offset 0 (Hop, then Toe Spin 36 ticks later, 160 points), with the same earned points, beat tag, beat offset, combo state and bank. One tap gives one dance and one link.

Checks: full Vitest suite after the merge of `main` on 2026-12-19, 243 files, 3,341 tests pass and 1 is skipped (the sweep has 30 tests). No Playwright spec ran: this change adds and touches none.

NOT verified: no human player checked the feel. The issue asks for a count of early style presses in a player test at Ponce; no such test ran, so the number of players who press SPIN early is not known. Not measured: a landing from a ramp, a drop or a grind exit in the sweep (the buffer has one unit test from a grind exit air); the touch layer and the gamepad in a browser; the HUD with the later "air" message; the one-button input layer (the test sends SPIN directly to the simulation).

## 2026-12-19 — A GRIND hold near a rail with no snap starts no manual (#694)

Source: `reports/autopilot/eastside-precheck-2026-12-17-run2/README.md`, finding 3. The distances in that report (0.56 m, 1.16 m, 3.85 m) are not verified.

Cause: the manual rule of the trick input (GDD R8, `stepTricks()` in `src/sim/skate/trick-step.js`) read only one fact: no snap came in `manualDelay` (0.15 s) of the GRIND press. It did not read the distance to a rail. Thus a press for a rail that did not snap became a manual.

Measured in the pure simulation before the fix (a roll at 9.3 m/s along a straight ledge, 1.7 m to its side, which is 0.5 m outside `snapRadius`; push and GRIND held):

| Time after the press | With the GRIND hold | With push only |
|---|---|---|
| 0.15 s | The state is manual ("Manual"); push and brake go off | 10.5 m/s |
| 1.33 s | 8.5 m/s, still in the manual | 11.9 m/s |
| 1.43 s | The balance runs out: a stumble, 5.9 m/s, and 1 "Manual" link in the combo | 11.9 m/s |

The result was the same at 2.05 m and 2.4 m to the side, and with no rail in the level.

Decision (option 3 of the issue: no manual inside a set distance of a grind target):

- At the tick where a GRIND hold would start a manual, the sim looks for a rail or a ledge near the skater (`nearRail()`). With one near, no manual starts. Push and brake stay on, the combo gets no link, and the skater loses no speed.
- Near is the snap search with a wider range: `GRIND.nearRadius` (2.5 m) to the side in place of `snapRadius` (1.2 m), the same 1.3 m added to the height band, and any angle. The search runs at the skater and along the next `GRIND.nearAhead` (0.5 s) of travel, so a press on the approach counts. The edge must have `minAhead` m ahead, so an edge that the skater left behind does not count.
- The missed hold is spent for a manual: a manual needs a new GRIND press. The hold still snaps if the rail comes in snap range.
- The tick of the miss has `grindMissed: { id }` on the skater state, for a cue. No cue is drawn yet.
- Not changed: the snap range and the snap angle; a manual far from every rail; the grind-to-manual link at a touchdown; a manual that is already in progress when a rail comes near; the one-button manual (a TRICK hold, which is not a GRIND press).
- Option 1 (a larger snap range) was not used: it moves the limit but keeps the manual just outside it, and it changes every grind. Option 2 (a cue only) keeps the speed loss.

Cost: a manual cannot start next to a rail or a ledge. On the Eastside level, 11.6% of the sample points on the streets and the trail (2 m apart, at the center and 1.5 m to each side) are inside 2.5 m of a grindable at any angle; 9.4% are inside the 1.2 m snap radius at any angle. On the center line of the trail the figure is 0%. The 0.5 s of travel ahead adds to this at speed and is not in the figure.

Checks: `src/sim/skate/missed-grind-694.test.js` (13 tests; 8 fail without the fix): a hold 0.5 m, 0.85 m and 1.2 m outside the snap range, a press 4 m before a ledge, a rail inside the radius at a 65 degree angle, the later snap, the spent hold, and the manual with no rail, with a rail 2.6 m or 30 m to the side, 30 m ahead, and behind. `e2e/missed-grind-694.spec.js` plays one ride beside the dock ledge (`dock-ledge:w741961703`, 2 m to the side) and one manual on the trail in the page. Full Vitest suite: 3,319 tests pass.

NOT verified: a new Autopilot run; the feel with a person at the controls; that the three misses of the report were of this kind (the 3.85 m miss is outside `nearRadius` unless it was on the approach); `nearRadius` and `nearAhead` are first values with no playtest; the full Playwright suite did not run.

Owner choice (2026-12-19): keep option 3.

## 2026-12-19 — The browser tests follow the glance and the missed GRIND press; a key after the trick list close is not lost (#692, #694)

Scope: 8 browser tests that failed on `main` at `d6fa54c4`, and one fault of the game. Hosted CI does not run these specs.

Causes and decisions:

- `e2e/city-clipping.spec.js` (2 tests): the test expected a stop at the tree and the lamp. Since #692 the skater glances off a street prop. The test now plays these two rides tick by tick with the held clock (`__atl.capture.hold(60)`). It expects one glance, no bonk, the speed of `propGlanceKeep`, and the body radius to the collider at the nearest point. The car and the wall still stop her.
- The mesh rule of that test is less strict at the contact. The arm of Marcus goes into the oak trunk for at most 5 ticks and 0.16 m, in the `carve_right` clip of the glance response (#107). Measured for 12 phases of his clip: 9 phases have a contact. Before #692 his arm also went in, 0.02 m at most. The test permits 0.2 m until 6 ticks after the contact, and 0.01 m after that. The arm is a fault of the picture, not of the test, and it stays open.
- `e2e/trick-hud.spec.js` (4 tests): the manual rides started at [0, 0, 0] and held GRIND beside the kinked rail. Since #694 that hold starts no manual. The rides now start at [-24, 0, 4], far from each rail.
- `e2e/nia.spec.js` (1 test): the test made its list of pavement panels when only the `freedom` package was ready. When the `corridor` package came later, the wheels stood correctly on its concrete, and the test measured them against the ground 0.029 m below. The test now waits for the `freedom`, `corridor` and `skatepark` packages. On the software renderer the 3 packages need 135 s, and the test of `main` also went over its limit of 240 s there. The limits of this test are now 400 s for the packages and 1500 s in total. This race is older than #692: it also fails at `caddbfc4`.
- `e2e/trick-hud.spec.js` (1 test) and `src/ui/trick-list.js`: the focus stays in a closed dialog until the next rendered frame. The closed trick list still stopped each key in that time, so the press of O after the B button was lost. The list now ignores keys when it is closed, and the key goes to the page. A new test closes the list and sends the key in the same task; it failed before the fix.

## 2026-12-19 — Path ledge `w310394974` is out of the first Ponce block (#695)

Measure, from the level data on `main` at `15a3891`: the two grind edges of `path-ledge:w310394974` were 75.9 degrees from the trail direction at their station (88.0 m, 6.1 m east of the trail center). The snap limit is 60 degrees (`GRIND.minAlongDot`, 0.5). The 61 to 76 degrees of the Autopilot report is thus correct at its upper value.

Cause: the `path-ledge` rule puts the seat wall along the path, at the path point nearest to the trail. Way `w310394974` is a loop of 5 points, and it meets the trail almost square at that point. This is a fault of the placement, not of the snap rules.

Positions that were tested for a move, with the clearance checks of the solver:

| Position | Result |
|---|---|
| Along the path, where the path is 37 degrees or less from the trail | One clear position: station 81.3 m, 17.4 m east, 16.3 degrees from the trail. The scripted lap ground it in the pure simulation. In the page (Playwright, software GPU) the position is in the timber porch of the trail art at Ford Factory Lofts. The art has no collider, so the solver cannot see it. Rejected. |
| Along the trail, at each path point 10 m or less from the trail | No clear position. This rule also moved `path-ledge:w431795702` and the rack rail, and planter 1 had no position. Rejected. |
| Along the trail, each 1 m of stations 66 to 112, 3 m to 14 m east | No clear position: planting beds, the path, and ground that is not flat (a bank). |
| 20 to 45 degrees from the trail, stations 60 to 115, 3 m to 16 m east | Clear positions only 7.8 m or more from the path (near station 97, 12 m east), or 15 m from the trail by the porch. Not at the mapped path. The art there was not checked. |

Decisions (the owner chose them on 2026-12-19, from 3 options each):

- `path-ledge:w310394974` is out of the block. It is not an object and not a grind target. `BLOCKS[0].without` in `scripts/place-skate-objects.mjs` names it with its reason, and the solver writes it to the `skipped` list of `skate-objects.json`. No other object moved.
- The block now has 6 grindable objects (1 rail and 5 ledges) and 1 ramp, on 5 mapped features. This is the minimum of `least`.
- The variety check of #518 is relaxed: 4 or more mapped features for the grindable objects (5 before), and the park way has no more than half of them (less than half before). The park way has 3 of 6. This gives back a part of the gain of #518.
- The snap rules do not change. `src/sim/skate/grind.js` has no edit.
- `path-ledge:w431795702` stays, 89.0 degrees across the trail. A rider gets to it from its path, and the Playwright rides of `jump-windows` and `ponce-camera` use it as a curb. It is not in the scope of #695.
- The scripted lap does not change: the rack rail, planter 2, and planter 3.

Checks: `src/playtest/path-ledge-695.test.js` measures the 75.9 degrees from the level data (the rule with no `without` list), finds no object and no grind target for the way in the level, and rides from the trail center at station 76 through the old position with GRIND held: no snap, no bonk, no fall. The 3 tests fail with the level data of `main`. `src/level/skate-placement.test.js` has a test of the `without` list. `node scripts/place-skate-objects.mjs --check` passes. Full Vitest suite: 3,315 tests pass, 1 skipped. The two stored pictures of the ledge in `e2e/__screenshots__/` are deleted.

NOT verified: no Playwright spec ran on the final state (no spec changed; `e2e/skate-objects.spec.js` reads the placements from the file and was not run again); no page picture shows the lawn with no ledge; no new Autopilot run; no person played; the pictures and the table of `reports/skate-objects-518/` still show the ledge (a record of #518); a new feature for the block, to get back to 7 grindable objects on 6 features, is not found.

## 2026-12-19 — One seed module and a replay record: the crowd, the props and the skate replays repeat by seed (#485)

Audit: the simulation under `src/sim/` and the placement under `src/level/` had no `Math.random` and no clock. Each system had a seeded generator already, but there were three copies of it (`styles.js`, `crowd.js`, `weather.js`), two URL seeds with no common value (`?npcseed`, `?carseed`), and no record to compare two runs. Two inputs of the page did not come from a seed or from the script:

| Input | Where it reached the simulation | Effect on a replay |
|---|---|---|
| The camera position | `focus` of `stepCrowd()`, `stepTraffic()`, `stepPeds()` and `stepNpcSkaters()` in `src/main.js` | The far-step stride of an agent and the center of the walker pool change with the camera, and the camera moves with the render frames and the mouse. |
| The audio beat clock | `stepRun()` (the on-beat bonus) and `stepNpcSkaters()` (the dance start) | The score and the move tags change with wall time when the beat runs. |

`Math.random` stays in the audio noise buffers and in the rain streak offsets (`src/audio/`, `src/render/rain.js`). They do not reach the simulation.

Decisions:

- `src/sim/seed.js` holds the one generator: `seededRandom()` (mulberry32) and `hash32()` (FNV-1a). `styles.js` and `crowd.js` export the same functions again, and `weather.js` uses it, so no draw of a shipped system changed.
- One world seed. `worldSeeds(seed, over)` gives `{ seed, crowd, peds, traffic, props }`. The crowd, the walkers and the traffic take the world seed, and a caller can set one apart. The page reads `?seed=<n>`; `?npcseed` and `?carseed` stay and set one system apart. Seed 1 is the world that the game ships.
- The prop seed is apart and its default is 0. `streetProps()`, `levelProps()` and `createLevelEnv({ propSeed })` receive it as a parameter. Seed 0 adds no text to the hash keys, so the shipped placement keeps its draws. The world seed does not change the props: the skate objects (`skate-objects.json`), the planting bed rings and the approach art were made for the placement of seed 0. The page always uses prop seed 0; another prop seed is for the pure replay and for tests only.
- `src/sim/replay.js` is the pure replay. `createReplayWorld(level, { seed, seeds })` makes the systems as `src/main.js` makes them, and `runReplay(world, { script, start })` returns the record: `{ v, build, location, seed, dt, start, initial, trace, events, final, digest }`. A snapshot has the skater, the crowd, the cars (parked and moving), the walkers and the props, with values to 1 mm. Each thing has a stable id: the crowd index, `car:<n>` and `parked:<n>`, the walker index, and `<kind>@<x>,<z>` for a prop. `replayDiff(a, b)` lists the parts that differ.
- In a replay the skater position is the one viewer (`focus`) and there is no beat. `window.__atl.runScript(script, { position, yaw, seed, location })` does the same in the page when `seed` is given, and `__atl.replay` then gives the record. With no `seed`, `runScript()` works as before, so the specs of the other sessions do not change. `seed` must be the page seed: the crowd view and the car view are made at load for that world, so another seed is refused with a message that names `?seed=<n>`.
- `src/playtest/replay-cases.js` has the two named cases on the Eastside Trail: `ponce` (south from Ponce City Market, 900 ticks) and `ralph-mcgill` (north over the bridge `w83291376`, 1200 ticks). Each is a start and a fixed input script with three jumps.

Checks: `src/sim/replay.test.js` (18 tests) plays each case two times with seed 1 and gets the same snapshots, events, digest and full skater state. Seed 2 gives another crowd, other cars and other walkers with the same props. Crowd seed 77 alone gives another crowd, and the ride has no fall, no bonk and no respawn and ends on the ground; the skater part is the same, because the crowd gives way and does not push her. Prop seed 7 gives other props, the same each time. `e2e/replay-seed.spec.js` plays 480 ticks of the Ponce case two times in the page with `?seed=3`, with a camera drag (which also starts the beat) between the runs, and gets the same digest. Full Vitest suite: 3,324 tests pass.

Remaining variation:

- A `runScript()` with no `seed` still reads the camera and the beat clock, as before.
- A snapshot value has 1 mm steps. The simulation uses `Math.sin`, `Math.atan2` and `Math.hypot`; another JavaScript engine can round them in a different way, and a long ride can then differ.
- The record of the page and the record of the pure replay are not the same record: the page has the walker count of its quality tier, the fact cards, the goals and the trick set of its controls.
- The NPC skaters (`?skaters=1`) have no seed (fixed specs) and are not in the snapshot or in the pure replay, and the crowd and the walkers look ahead at them. So a seeded `runScript()` is refused on a page with `?skaters=1` (the default is off). The weather seed is not part of the world seed.

NOT verified: a record made on one computer against a record made on another computer or in another browser (one container, Node and headless Chromium with SwiftShader); a compare of the page record with the pure record; the full Playwright suite did not run (only `e2e/replay-seed.spec.js`); no person looked at a replay.

## 2026-12-19 — The 7-day rule applies to packages only

Owner decision 2026-12-19: the 7-day wait applies to the npm and pip packages that we install. It does not apply to art, animation files, agent skills or desktop tools.

- Origin: an agent wrote the rule in the first agent guide of `open-data-atl` (2026-10-27, commit `461e02d`), and a Claude session copied it into this repository (2026-10-30). The owner did not ask for it. The old text said "dependency versions", and the tool sweeps also applied it to tools, skills and asset files.
- Reason to keep it for packages: a harmful package version is often found and removed in its first days.
- A tool repository can bring npm or pip packages of its own. Install them from its lockfile, and the rule applies to those versions.
- Effect on the tickets: #685, #689 and #690 can start now. #688 can start now, with the package check above. #687 keeps its date of 2026-12-21, because `kimodo-mlx` is a pip package. License, size and `provenance.json` rules do not change.
- The "Earliest use" dates in the sweep reports of 2026-12-12, 2026-12-17 and 2026-12-19 used the wide rule. They stay as a record.

## 2026-12-19 — Skater responses for the wall slide, the bonk, the glance and the hard landing (#107)

Scope: the code part of the remaining scope of #107. No new clip, no GLB change, no art tool. The sim modules under `src/sim/skate/` have no edit, and `src/main.js` has no edit.

Audit, on `main` at `2e244e7`. "Before" is the clip that the clip choice (`src/render/skater-anim.js`) gave for the state or event. Both rigs (Nia and Marcus) use the same clip choice, and each clip of the table is in each GLB of each rig.

| State or event | Sim flag | Before | Now |
|---|---|---|---|
| Wall slide, on the ground | `wallSlide` | No response. The slide turned the heading in one tick, so a carve clip came for one frame. With the steer held into the wall, the clip changed between `carve_left`, `carve_right` and `coast`. | The carve clip of the side away from the wall, for the slide and for 0.25 s after the last slide tick. It replaces `coast`, `push` and the carves only. |
| Wall slide, with the brake, in the backward ride, or in a manual | `wallSlide` | `brake`, `ride_back`, `manual` | No change. |
| Wall slide, in the air | `wallSlide` | `jump` or the grab | No change. |
| Glance off a street prop (#692) | `glanced` | No response (as the wall slide) | The carve clip of the side of the turn, for 0.4 s. |
| Bonk on the ground, 3 m/s or faster | `bonked` | `idle`, with a fade of 0.4 s | `land_stumble`: the deep hit and the arm wave. It holds 0.4 s. |
| Bonk on the ground, 1.5 m/s to 3 m/s | `bonked` | `idle` | `land`: the knee bend. It holds 0.3 s. |
| Bonk on the ground, slower than 1.5 m/s | `bonked` | `idle` | No change. A walk into a wall is not an impact. |
| Bonk in the air, in the backward ride, or in a dance | `bonked` | `jump`, `idle`, the dance | No change. |
| Stumble landing | `landing.result` | `land_stumble` | No change. |
| Hard landing (air time 0.9 s or more, or fall speed 7 m/s or more) | `landing.airTime`, `landFall` | `land`, the same as a clean landing. Marcus only: a knee compression and a longer hold from the fall speed (`rail-motion.js`). | `land`, played 1.4 times slower and held 1.4 times longer, for both rigs. The stretch of Marcus stays and multiplies. |
| Bail | `airFrom: "fall"` | `bail`, held 0.9 s through the touchdown | No change. |
| Missed GRIND press (#694) | `grindMissed` | No response | The focus face of a trick input (the brow of `face-anim.js`) for 0.24 s. No body clip. |

Decisions:

- The responses are in a new pure module, `src/render/skater-response.js`. `stepAnim()` calls it. The view (`skater-view.js`) has two edits: the stretch of a hard landing, and the focus face.
- The side of a wall comes from the turn of the heading on the first slide tick. The sim state has no wall normal, and the sim does not change in this task. A slide with no turn (a graze, exactly parallel) shows no lean.
- A render frame can hold two sim ticks, and the flag of the first tick is then gone. The module also reads the counters `stats.bonks`, `stats.slides` and `stats.glances`. `grindMissed` has no counter, so a miss on the first of two ticks in one frame shows no face.
- The bonk uses the landing clips because the issue asks for an audit against the stumble and the impact recovery. The limits are those of the feedback that exists: 1.5 m/s (`FEEL.shake.minSpeed`) and 3 m/s (`FX.impact.bonkSpeed`). The stumble clip at a bonk changes no score.
- The limits of a hard landing are those of the cosmetic hit stop (#502) and of the landing reads (#481).
- A missed GRIND press gets no body clip. A manual clip, a grind clip or a stumble clip would each show a thing that did not occur (#708: a missed press starts no manual).

Rejected: the `brake` clip for a bonk (it reads as a stop on purpose, not as an impact); a longer lock in `CLIPS` for the carve clips (a normal carve would hold too); a wall normal on the sim state (an edit of `src/sim/skate/`).

Responses that still need a new clip (a later task, with a human review, #116):

- Wall slide: a clip with a hand toward the wall or a foot drag. The carve clip leans away, and the arms do not react to the wall.
- Wall slide and bonk in the air: no response.
- Wall slide and bonk in the backward ride and in a manual: no response.
- Bonk: a clip with the hands up to the wall and a push back. The landing clips come from a vertical impact.
- Glance: a quick step round the prop.
- Hard landing: a deeper clip (a hand to the ground, a longer roll out). Nia has no knee compression as Marcus has.
- Missed GRIND press: a body response (a look to the rail, a reach).

Checks: Vitest `src/render/skater-response.test.js` (65 tests: each row of the table for both rigs, with the clip in each GLB; rides of the pure sim at the north wall of the greybox level and at a post). Playwright `e2e/skater-responses.spec.js` (2 tests, headless, software GPU): the pure sim drives each skater in `anim-lab.html?skater=<name>`, and the spec saves `e2e/__screenshots__/anim-107-nia-responses.png` and `anim-107-marcus-responses.png`. Measured hold of the land clip on a coast: Nia 20 frames clean and 27 frames hard; Marcus 19 and 37.

Seen in the pictures: the lean away from the wall and round the post shows for both rigs. The bonk shows a crouch with the hands toward the wall. The clean landing and the hard landing look almost the same at 0.10 s; at 0.35 s the clean landing rolls and the hard landing still holds the crouch. The focus face of the missed GRIND press is not clear at the size of the sheet (the measured brow value is 0.62). On the greybox level an arm goes into the wall during a slide. A picture with the lean off shows the same, so this is not new.

NOT verified: no real skater saw the responses (#116); no person played; the motion at full speed (the sheets are still frames); a real phone and the phone tier; the game page with a real key press (the lab drives the view, not `src/main.js`); a BeltLine level and its real props; a moving car as the wall; the stumble, the bail and the missed GRIND press come from a state with the flag added, not from a ride; `e2e/skater-blend.spec.js` uses the same lab page and did not run again; the full Playwright suite did not run.

## 2026-12-19 — The burst particles live in a fixed pool; the cap stays at 96 (#492)

Measure first. `scripts/fx-stress.mjs` drives the effects layer (`src/render/effects/effects-view.js`) in Node with controller states that it makes: grinds with a start burst and a fall, wall slides, hard landings, on-beat moves and landmark claims. One rendered frame follows each simulation tick of 1/60 s. The sampling heap profiler of V8 gives the heap bytes that one tick and one frame make, and the functions that make them. No browser and no GPU are in this measurement, and no phone gave a number. The cloud machine has no real GPU.

The result before the change. The grind sparks, the carve sparks and the skate trails already live in a pool of typed arrays (#501) and made almost no garbage. The other particles did: the dust of a landing, the sparks of a wall slide, the ground ring, the skid, the stars, the rings and the petals. They were a list of objects in the effect state of `fx.js`. Each rendered frame made a new list, with a new object and 2 new arrays for each live particle, and each spawn made a copy of the list. A wall slide that does not stop made 28.4 kB on each tick on the high tier, 22 times the 1.3 kB of a roll with no effect. `stepFx()` made 17.9 kB of that and `addBurst()` 3.3 kB. At 60 ticks in a second this is 1.66 MB of garbage in each second of a wall slide.

The decision. The particles of that list now live in a pool of typed arrays, `src/render/effects/burst-pool.js`, made once. A spawn takes a free slot and writes each field of the slot, so a slot keeps nothing of the particle before. When no slot is free, the oldest particle goes. A step changes the arrays in place. `fx.js` has no `addBurst()` and no `bursts` list now. The cap does not change: at most `FX.burst.max` (96) live burst particles, and at most 96 instances in the burst mesh with the skate effects. The emitters, the spawn counts, the tiers and the look of each particle do not change.

Heap bytes for each tick and frame, before → after (Node, no GPU). The spawn counts and the live counts are the same before and after.

| Scenario (ticks) | Tier | Burst spawns | Most live bursts | Most instances | Instances cut | Bytes for each tick | kB for each second at 60 Hz |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Roll, no effect (600) | phone | 0 | 0 | 0 | 0 | 1 999 → 1 822 | 117 → 107 |
| Roll, no effect (600) | high | 0 | 0 | 0 | 0 | 1 306 → 1 242 | 77 → 73 |
| Wall slide (600) | phone | 1 200 | 38 | 48 | 0 | 17 967 → 3 946 | 1 053 → 231 |
| Wall slide (600) | high | 1 800 | 54 | 72 | 0 | 28 399 → 3 336 | 1 664 → 195 |
| Hard landing each 20 ticks (600) | phone | 150 | 16 | 24 | 0 | 10 358 → 2 417 | 607 → 142 |
| Hard landing each 20 ticks (600) | high | 240 | 25 | 37 | 0 | 15 096 → 2 984 | 885 → 175 |
| Grind, fall, roll (600) | phone | 40 | 4 | 23 | 0 | 5 074 → 1 783 | 297 → 104 |
| Grind, fall, roll (600) | high | 80 | 8 | 50 | 0 | 7 863 → 2 506 | 461 → 147 |
| Mixed (1 200) | phone | 1 800 | 58 | 67 | 0 | 24 575 → 5 361 | 1 440 → 314 |
| Mixed (1 200) | high | 2 790 | 90 | 96 | 429 | 38 558 → 7 152 | 2 259 → 419 |
| Flood (600) | phone | 6 835 | 96 | 96 | 7 351 | 93 254 → 17 521 | 5 464 → 1 027 |
| Flood (600) | high | 13 265 | 96 | 96 | 13 943 | 124 369 → 16 914 | 7 287 → 991 |

The mixed scenario is a grind at 11 m/s, a fall into a wall slide, a hard landing, an on-beat move each 30 ticks and a landmark claim each 120 ticks. The flood has an on-beat move and a claim on each tick: a game cannot ask for it, and it is there to show the cap. In the flood the pool gave the slot of a live particle to a new one 6 739 times on the phone tier and 13 169 times on the high tier, and never had more than 96 live. In the other scenarios no particle lost its slot.

The grind sparks and the trail samples: the grind scenario made 160 sparks and 400 trail samples on the phone tier, and 400 and 400 on the high tier. `Math.hypot()` with 3 values made heap numbers there (0.7 kB to 1.2 kB on each tick), so `skate-fx.js` now uses a square root.

Reduced motion, the low tier and `?fx=0`: 0 spawns, 0 live particles and 0 instances in each scenario, before and after. The layer makes 0.16 kB to 0.9 kB on each tick there (the effect clock). A change to reduced motion in a wall slide empties the pool at once.

Not changed, with the reasons:

- The cap of 96 and the draw order (the burst particles first, then the skate effects). In the mixed scenario on the high tier the layer cut 429 skate instances in 1 200 ticks, before and after: the wall sparks, the petals and the skid fill the mesh while the trails run. A higher cap or a share for the trails changes the pixel cost and the look, and #495 owns the pixel cost.
- The spec objects of a spawn (`sparkSpecs()`, `dustSpecs()`, `landingSpecs()`, `petalSpecs()`). They are the largest part that stays: 1.1 kB on each tick of a wall slide.
- The speed lines. `speedLineSegments()` makes 3.2 kB on each frame on the high tier (1.7 kB on the phone tier) above 9.5 m/s. This is the largest allocation of the layer in a fast roll now. It is not a rail or a landing emitter, so it is not in #492.
- The effect state object of `stepFx()` and the effect clock: about 0.4 kB on each frame.

A change of the look that is possible: the burst particles now draw in slot order, not in the order of their age. The particles do not write depth, so the blend of two particles that overlap can change by a small amount.

Checks. `src/render/effects/burst-pool.test.js` asserts the cap (101 spawns leave 96 live, and the 5 oldest go), that a slot used again has the default of each field and no velocity of the particle before, that the same slot gives the same instance values in 200 uses, and that a stress run through the effects layer stays at 96 or less and draws the live count. It asserts 0 spawns on the low tier, with `?fx=0`, and with reduced motion. `npx vitest run`, after the merge of `main`: 247 files, 3 389 tests passed, 1 skipped.

Browser check: the stress test of `e2e/skate-fx.spec.js` only, in headless Chromium (SwiftShader, 1280 × 720, the phone tier). The cloud machine has no real GPU. 40 rounds made 1 000 burst particles, 384 grind sparks, 256 carve sparks and 640 trail samples. The most live burst particles were 23 of 96, the most instances of one frame were 47 of 96, and the layer cut 0. After `clear()` the pool was empty, and the next landing dust used 4 slots again. With `prefers-reduced-motion` the same run made 0 particles. 79 of the 80 frames took 50 ms or more, with the effects and also with reduced motion, so the software GPU sets the frame time and this run gives no frame rate for the effects. The picture `e2e/__screenshots__/skate-fx-stress-bursts-phone-toon.png` shows the ground ring, the dust and the wall sparks at the feet, from slots that the run used before.

NOT verified: no phone and no real GPU gave a number; no collection pause in the browser was measured (the page has no heap counter in this Chromium, `heapDelta` is 0); the other tests of `e2e/skate-fx.spec.js` and the other effect specs (`landing-reads`, `game-feel`, `claim`) did not run, and no full Playwright suite ran; no picture was compared with a picture of `main` for the slot draw order; no person played.

[Stress data before](../reports/fx/emitter-stress-before.json) · [Stress data after](../reports/fx/emitter-stress.json)

## 2026-12-19 — Distant NPC decisions: measured, no time-slice added (#496)

Question of #496: do the decisions of distant NPCs cost enough to stagger them? Answer: no. The decision work is 4 to 6 % of the crowd step and 16 to 23 % of the walker step, about 20 microseconds for each tick on the phone tier. No step logic changed. The far-step of #189 stays as it is and now has an explicit baseline and tests.

A cloud machine gave all the times (4 CPUs, Node v22.23.5, load average under 1), not a phone. The phone profile of #476 is deferred. `docs/perf/baseline.md` puts a mid-range phone at 2 to 4 times slower for each core.

How the times were made:

- `src/sim/phase-cost.js` (pure, the clock is a parameter): a probe with `begin()` and `mark(phase)`. `stepCrowd()` and `stepPeds()` take an optional `probe` and call `mark()` after each piece of work. With no probe they read no clock. The phases: `decide` (give way, the lane, the speed, a talk, a goal, a pause), `proximity` (the neighbor search, the overlap tests, the contact with Nia), `move` (the new position on the line, the ground height, the grid), `other` (the far-step test, the state copy, a walker that spawns again).
- `node scripts/crowd-phase-bench.mjs` (`npm run perf:crowd-phases`) plays the two replay cases of #485 (`ponce`, 900 ticks; `ralph-mcgill`, 1200 ticks) with `runReplay()`, seed 1, 7 runs for each row, the first 120 ticks left out. Each number is the median over the runs. Each row gave the same replay digest in all its runs (14 replays), so each run was the same world. `Total` comes from a run with two clock reads a step. The phase columns come from a second run with the phase probe; its clock reads add a few microseconds, so the phases sum to a little more than `Total`.
- `runReplay()` takes `probes`, `far` (other far-step bands; an empty list turns the far-step off) and `afterStep`. `stepCrowd()` and `stepPeds()` take `far`. The page does not pass them, so `src/main.js` has no change.

Microseconds for each tick, mean (95th percentile). "Far-step on" is the game. "Far-step off" is the baseline of #189: each agent steps on each tick.

| Tier | Case | System | Agents | Far-step | Total | Decide | Proximity | Move | Other | Decide share |
|---|---|---|---|---|---|---|---|---|---|---|
| all | ponce | crowd | 40 | on | 39.2 (65.6) | 1.6 (2.1) | 7.6 (8.5) | 23.3 (33.4) | 11.4 (11.9) | 4 % |
| all | ponce | crowd | 40 | off | 103.1 (136.4) | 6.0 (6.8) | 26.1 (31.3) | 79.7 (109.6) | 11.3 (12.2) | 5 % |
| all | ralph-mcgill | crowd | 40 | on | 44.2 (72.2) | 2.9 (3.3) | 8.5 (9.9) | 29.0 (41.8) | 10.1 (11.7) | 6 % |
| all | ralph-mcgill | crowd | 40 | off | 110.2 (144.4) | 7.6 (9.1) | 27.5 (33.9) | 87.8 (118.6) | 12.0 (13.1) | 6 % |
| phone | ponce | walkers | 45 | on | 70.6 (112.0) | 18.2 (24.0) | 30.4 (48.1) | 18.3 (37.4) | 14.2 (34.7) | 22 % |
| phone | ponce | walkers | 45 | off | 90.9 (141.0) | 25.9 (33.7) | 48.1 (71.7) | 28.7 (47.4) | 10.6 (25.1) | 23 % |
| phone | ralph-mcgill | walkers | 45 | on | 82.7 (125.5) | 17.5 (23.4) | 40.2 (69.5) | 25.4 (46.1) | 14.9 (13.7) | 18 % |
| phone | ralph-mcgill | walkers | 45 | off | 112.7 (168.1) | 28.6 (33.9) | 60.8 (92.9) | 38.4 (67.7) | 10.4 (10.5) | 21 % |
| low | ponce | walkers | 60 | on | 71.1 (112.1) | 16.0 (18.3) | 31.3 (41.2) | 18.8 (32.1) | 14.2 (23.9) | 20 % |
| low | ponce | walkers | 60 | off | 107.3 (151.3) | 29.6 (36.0) | 58.9 (87.6) | 34.0 (57.9) | 11.7 (21.2) | 22 % |
| low | ralph-mcgill | walkers | 60 | on | 77.2 (118.1) | 17.3 (20.5) | 40.6 (68.8) | 23.1 (37.3) | 11.5 (12.1) | 19 % |
| low | ralph-mcgill | walkers | 60 | off | 118.5 (166.2) | 32.9 (37.1) | 68.4 (101.1) | 39.8 (68.2) | 10.7 (10.6) | 22 % |
| high | ponce | walkers | 90 | on | 96.6 (147.7) | 17.6 (23.6) | 41.9 (75.0) | 30.4 (60.7) | 23.0 (30.5) | 16 % |
| high | ponce | walkers | 90 | off | 150.2 (212.4) | 39.2 (65.3) | 87.9 (125.1) | 51.9 (94.7) | 19.7 (28.4) | 20 % |
| high | ralph-mcgill | walkers | 90 | on | 137.4 (200.4) | 29.4 (39.0) | 65.2 (101.8) | 39.8 (68.4) | 25.1 (36.4) | 18 % |
| high | ralph-mcgill | walkers | 90 | off | 249.8 (461.6) | 63.0 (92.7) | 132.6 (179.4) | 78.6 (122.4) | 20.3 (30.1) | 21 % |

Before and after this change: the step logic is the same, so the "far-step on" rows are the cost before and after. `npm run perf:sim -- --peds 45` (the perf ride with the NPC skaters and the traffic, 3 runs each, ms for each step): crowd 0.108, 0.110, 0.109 before and 0.100, 0.113, 0.102 after; walkers 0.132, 0.135, 0.149 before and 0.111, 0.145, 0.124 after. The difference is inside the noise of the machine: the probe that is off has no cost that this bench can see.

What the numbers say:

- Phone tier, the game path: the crowd and the walkers together take 0.11 to 0.13 ms for each tick, and 0.18 to 0.20 ms at the 95th percentile. `docs/perf/baseline.md` gives all the sim steps together 2 ms on this machine, so the two systems use about 6 % of it. On a phone at 4 times slower that is about 0.5 ms of a 16.7 ms frame. They are not over the budget.
- The decisions take about 20 microseconds of that (1.6 to 2.9 for the crowd, 17.5 to 18.2 for the walkers). A stagger of the decisions of distant agents can save only a part of 20 microseconds, because the far-step of #189 already makes a distant agent do all its work (the decision also) on 1 tick of 2, 4 or 6.
- The larger parts are the proximity checks of the walkers and the movement of the crowd (`place()` samples the ground two times). They are also small.
- The far-step of #189 saves 60 to 62 % of the crowd step and 22 to 45 % of the walker step on these rides.
- Slow frames: the 95th percentile is in the table. A frame time needs the page and a device; this entry has none.

Decision: no time-slice of decisions. Open #496 again only if a profile on a phone (#476) shows the crowd or the walkers over their part of the frame.

Baseline of #189, now explicit in `src/sim/far-step-replay.test.js` (5 tests, on the two replay cases, seed 1):

- Near the player the far-step changes no decision. The same world state gets one step with the far-step and one step with no far-step, and each agent near the player (crowd: 40 m, walkers: 25 m) has the same lane offset, speed, give-way side, bump, pause, talk, goal and position. The crowd check runs on each tick (217 and 1098 agent steps, 204 with a give-way). The walker check runs on each 20th tick, because the walker state changes in place and has no copy. The test fails with a larger near circle (120 m and 70 m), so it can fail.
- The first far-step band (crowd 80 m, walkers 40 m) is past the near circle plus the look-ahead and the give-way reach of an agent. A test holds this.
- No jump: on each tick, an agent moves at most the distance of one tick at its top speed times its stride, and inside the first band at most the distance of one tick, also on the tick that it comes into range. One exception is not from the far-step: a walker that is 0.12 m (`ACT.arrive`) from a place takes that place.
- Two full runs with and without the far-step are not the same record (the digests differ). A far agent takes longer steps on other ticks, so it is at a slightly different place when it comes near. That is a property of #189.

NOT verified: a time on a phone or in a browser (Node only); the page with the chase camera as a second viewer (the replay has the skater as the one viewer); the NPC skaters as `others` of the crowd and the walkers (they are not in the pure replay); the traffic step; a crowd or a walker count higher than the shipped counts; the walkers on the ticks between each 20th tick; the look of a far agent in the view (the render was not run, so "smooth" here means the simulation position only); a far agent that changes band can take a long step and then a short step on the next ticks, and its effect was not measured; the Playwright suite did not run (this change adds or touches no spec); no person looked at the game.

## 2026-12-19 — Reduced motion gets a slow camera lead; a tree volume at the skater does not pull the camera on her; the turn-back fix of #636 comes to `main` (#474)

The open part of #474 on `main`, measured with a 60 Hz replay of the six Ponce rides through the follow camera (`src/render/follow-camera-ponce.test.js`: the level, the Rapier walls, the trees and the fence of the page, no browser):

- Reduced motion. The lead was 0 (decision of 2026-12-09). On a straight approach the skater covered the rack rail: the rail was clear in 25% of the approach frames on the desktop tier and in 0% on the phone tier. Owner decision (2026-12-19): with reduced motion the lead stays on, at 0.25 rad/s (normal: 0.7 rad/s) and with a softer start (smoothing 3 1/s, normal 6). The targets, the 0.42 rad limit and the blocker checks do not change. `FEATURE_VIEW.reducedRate` and `reducedSmoothing` hold the values; `leadTuning()` is the pure function. `?camlead=0` still turns the lead off. `?camfx=0` gives the slow lead also, because it uses the reduced camera path.
- Reason: the chase camera already turns with the skater at up to 3 rad/s with reduced motion. A lead at 0.25 rad/s is small next to that, and the player must see the rail before the skater is on it.
- Turn back. After a U-turn on the phone tier, the lead went back behind the skater: the rail was clear in 43% of the frames, with a gap of 56 ticks. #636 fixed this on `codex/eastside-integration` (PR #643). This change brings the same lines to `main`, with no edit, so the two branches merge clean.

- Low crown. `e2e/ponce-camera.spec.js` failed on `main` at `15a3891` on the two tiers, also with `?camlead=0`: "frames with the skater off the screen". The carve ride ends below a tree at x −102.88, z −878.00 whose crown volume starts 0.87 m over the ground. When the skater comes out from below the crown, the ray from the pivot to the camera goes into the crown volume 0.08 m from the pivot. The clip then put the camera on the skater: she was off the screen for 6 frames (desktop) and 7 frames (phone) at 60 Hz. Fix: a tree volume nearer to the pivot than `canopyNear()` (1.2 m on a wide screen, 2 m on a tall screen) does not stop the camera; only the bark of its trunk does (`canopyDistance(..., near)` in `src/sim/camera.js`). The exception is for that tree only: each other tree on the ray keeps its crown and its trunk clearance. The camera is then in a tree volume for a short time: 0 frames on desktop and 13 frames in total on phone, in 12 replays of the six rides. A value of 1.2 m on a tall screen left 26 off-screen frames in the frame-rate sweep (1 to 12 ticks for each frame), 1.6 m left 5, and 2 m left 0. The #550 trunk clearance and the crown clip do not change for a volume farther away.

Replay, share of the approach frames with the rail or ramp clear (before → after):

| Ride | Desktop, normal | Phone, normal | Desktop, reduced | Phone, reduced |
|---|---|---|---|---|
| approach | 0.924 → 0.924 | 0.949 → 0.949 | 0.253 → 0.709 | 0.000 → 1.000 |
| carve | 0.811 → 0.811 | 0.676 → 0.676 | 0.324 → 0.270 | 0.297 → 0.784 |
| ramp | 1.000 → 1.000 | 1.000 → 1.000 | 0.543 → 0.957 | 0.340 → 0.932 |
| slowTurn | 1.000 → 1.000 | 0.918 → 0.918 | 1.000 → 1.000 | 0.913 → 0.923 |
| turnBack | 0.880 → 1.000 | 0.432 → 0.784 | 0.712 → 1.000 | 0.312 → 0.720 |

Findings with no code change:

- The gaps that stay (phone turn back 15 ticks, phone slow turn 16 ticks, carve 7 ticks, approach 4 to 6 ticks) have one cause: the lead speed limit. The target is 0.2 to 0.3 rad from the lead when the object becomes the next feature, and the lead closes that at 0.7 rad/s. A higher speed is a feel change, so it waits for a person at the controls.
- A second framing rule (lead to the middle of a rail that is partly out of the frame) did not change these gaps in the replay. It is not in the code.
- Trees and the rail: with the lead, no tree volume is between the camera and the next feature on any approach frame of the six rides, on the two tiers. This is the tree data of `main`.
- The desktop carve with reduced motion is the one case that is lower (0.324 → 0.270): the slow lead does not follow the S carve.
- The camera was not past a wall, the fence or a tree volume on any frame. The end position and the counts of each ride are equal with no lead, with the lead and with reduced motion.

Browser: `e2e/ponce-camera.spec.js`, headless Chromium (SwiftShader, toon look), 2 passed in 27.2 min on the merge with `main` at `f0f7ef2`. Straight approach, rail clear, no lead → lead → reduced motion: desktop 38% → 100% → 94%, phone 0% → 100% → 100%. Phone turn back: 36% → 85% → 81%. Carve: desktop 69% → 81% → 69%, phone 47% → 47% → 33% (15 samples; the slow lead is 2 samples lower than no lead there). No frame with the camera past a blocker, and no frame with the skater off the screen. The spec now counts each tick one time: while the page held the frame of the picture, the watch loop read that tick 5 or 6 times, and one frame was one quarter of a carve window. With that error the carve check ("the lead does not make a ride worse") failed, with and without the lines of #636. The pictures and the numbers are in `reports/ponce-camera-474/`.

NOT verified: a person with motion sensitivity did not review the slow lead; a physical phone; a person at the controls; the tree and skater models of `codex/eastside-integration` (the "low Ponce oak" of the #474 scope is on that branch); the second skater (Marcus), because the rides of the replay use Nia.

## 2026-12-19 — The speed lines and the impact spikes write into buffers made one time (#720)

Finding from the stress run of #492 (PR #718, `scripts/fx-stress.mjs`). `speedLineSegments()` in `src/render/effects/fx.js` made a new array and one new object for each streak on each rendered frame when the skater speed was above 9.5 m/s. `impactSpikes()` did the same for the 2 or 3 frames of an impact. `anchorIn()` made one more array for each call. This was out of the scope of #492.

The decision. `createSegmentBuffer(max)` in `fx.js` makes a buffer: a `Float64Array` with 5 numbers for each segment (ax, ay, bx, by, alpha) and a `count`. `speedLineSegments()` and `impactSpikes()` take an optional last argument `out`. With `out`, the function writes the numbers into the buffer, sets `count`, makes no object and returns `out`. With no `out`, the function returns the list of objects as before, from the same code, so the tests of the layout do not change. The effects layer (`effects-view.js`) makes 2 buffers of 40 segments when it starts, and `writeSegments()` copies the numbers from a buffer into the instance arrays of the screen mesh. The look, the streak count of each tier (18 on high, 10 on phone) and the reduced-motion gate do not change. The numbers in the instance arrays are the same: the tests compare the buffer with the returned objects, and compare the returned objects with values recorded from the code before the change.

Heap bytes for each tick and frame, before → after. The measurement is `scripts/fx-stress.mjs` from PR #718 (not merged at this time; the script is not in this change), Node v22.23.5, sampling heap profiler of V8. No browser and no GPU are in this measurement. No phone gave a number. The cloud machine has no real GPU.

| Scenario | Tier | Function | Bytes for each tick before | Bytes for each tick after |
| --- | --- | --- | --- | --- |
| `mixed` | high (18 streaks) | speed lines | 3 196 | 49 |
| `mixed` | phone (10 streaks) | speed lines | 1 671 | 49 |
| `landings` | high (16 spikes) | impact spikes | 692 | 510 |
| `landings` | phone (10 spikes) | impact spikes | 292 | 215 |

- Before, `speedLineSegments` was allocator 3 of the `mixed` scenario on the 2 tiers. After, it is not in the first 5. In a run that lists 80 functions, the new function `writeSpeedLines` is at 49 bytes for each tick.
- The total of the `mixed` scenario: 41 491 → 33 565 bytes for each tick on high, and 24 685 → 22 922 on phone. The total changes between runs: a second run after the change gave 35 881 on high. `stepFx` (the burst list, 21 kB on high) was the largest allocator in this run, which was made before PR #718 merged.
- The impact spikes fall less in the `landings` scenario. They make no array and no object now. The bytes that stay are numbers that V8 puts on the heap while the code is not yet optimized: an impact runs for only 3 frames in each 20 ticks, so the function stays cold in this run. A direct check gave 48 bytes for each call after 20 000 calls (2 768 for the object version), and 65 bytes for each call for the speed lines (3 430 for the object version).

NOT verified: the garbage collector pauses in a browser or on a phone; a frame time. The Playwright specs did not run, because this change adds and touches none. No person looked at the speed lines after the change; the proof that the look is the same is the equal numbers in the Vitest tests.

After the merge of PR #718 into `main` (the burst pool), this change merged `main` and the run was made again with `node scripts/fx-stress.mjs` on the merged code. The "before" numbers are from `reports/fx/emitter-stress.json` of `main`. Same limits: Node, no browser, no GPU, no phone.

| Scenario | Tier | Total bytes for each tick, `main` → merged | First allocator on `main` | First allocator after |
| --- | --- | --- | --- | --- |
| `mixed` | high | 7 152 → 3 722 | `speedLineSegments` 3 186 | `sparkSpecs` 714 |
| `mixed` | phone | 5 361 → 4 460 | `speedLineSegments` 1 678 | `sampleTrails` 571 |
| `landings` | high | 2 984 → 2 654 | `impactSpikes` 689 | `writeImpactSpikes` 505 |
| `landings` | phone | 2 417 → 2 254 | `next` 317 (`impactSpikes` 291) | `update` 373 (`writeImpactSpikes` 205) |

`speedLineSegments` and `writeSpeedLines` are not in the first 5 allocators of the `mixed` scenario. The cold-code bytes of the impact spikes stay, as above. `reports/fx/emitter-stress.json` is not changed by this change.


## 2026-12-19 — One batch for the far ground tiles; the draw calls of each Eastside mesh family (#494)

Ticket #494 asks for a batch of one repeated mesh family where the draw submission is the cost. The phone profile of #476 is deferred, so the evidence is a measurement in headless Chromium. **No phone gave these numbers. The machine has no GPU (SwiftShader, 4 CPU cores), and each frame time is from that machine.** The report with all the tables is `docs/perf/494/README.md`.

Measurement (the trail ride of `scripts/perf.mjs`, 900 ticks, `window.__atl.runScript`; `node scripts/draw-families.mjs` reads `renderer.info` around each draw of each frame):

- Before, at 1280 x 720: 304.0 draw calls and 1,141,154 triangles for each frame on the desktop tier (`quality=high`); 128.7 draw calls and 471,902 triangles on the low tier (`quality=low`).
- The kit props, the facade kit and each crowd batch are already 1 draw call. No repeated draw calls remain there.
- The repeated family with the most draw calls is the far ground (`surface-far`): 31.6 draw calls for each frame on the desktop tier (maximum 36) and 19.4 on the low tier (maximum 23). Each far tile was one mesh. All the tiles have one material.

Decisions:

- The far ground tiles are one `BatchedMesh` (`src/render/tile-batch.js`). Each tile is one geometry and one instance, so each tile is still a spatial group: three.js culls each instance, and the box view test of #490 hides each instance by the box of its tile (`addBatch` in `src/render/ground-cull.js`). The material object, the vertices and the triangles do not change.
- `?farbatch=0` keeps one mesh for each tile, for a comparison.
- The batch stays on by default. The owner chose this on 2026-12-19 from 3 options (on by default, off by default, numbers only), with the knowledge that the frame time did not change on a machine with no GPU.
- The toon ground material makes its wetness uniform one time, not at each shader compile. The far ground batch and the ground tiles are two shader variants of one material, and the weather writes one object (review of #730). The pbr ground material already did this. Check: a test in `src/render/tile-batch.test.js`, which fails with the old code. Rain was not looked at in the browser.
- No other family changes. The building tiles have the build-in animation and the overlay swaps on each mesh. The edge fence (22.6 draw calls on desktop) and the landmark far models have many materials: that is texture packing (#491). The distant meshes of #487 are not touched.
- The player skater takes 23 draw calls in the main pass, and 23 more in the shadow pass of the desktop tier. This is not an Eastside mesh family and is not changed here.

Result on the same route (matched rides, one build, page 320 x 180, 2 runs for each variant, 180 frames each):

| Tier | Draw calls for each frame | Far ground draw calls | Triangles for each frame | Frame p95 (ms) | Frame mean (ms) |
|---|---|---|---|---|---|
| Desktop, before | 283.3 and 282.4 | 25.9 | 1,073,325 and 1,071,544 | 1,649.9 and 1,699.8 | 1,298.8 and 1,347.8 |
| Desktop, after | 258.2 and 257.2 | 1 | 1,072,586 and 1,067,422 | 1,699.9 and 1,766.6 | 1,313.9 and 1,350.6 |
| Low, before | 118.1 and 118.1 | 14.2 | 457,228 and 457,231 | 333.3 and 333.3 | 254.3 and 252.9 |
| Low, after | 104.9 and 104.9 | 1 | 457,231 and 457,231 | 333.3 and 333.3 | 256.1 and 268.3 |

At 1280 x 720: desktop 304.0 to 272.0 draw calls (the two rides stopped at the wall time limit and are not matched); low 128.7 to 110.2 draw calls with 471,902 triangles before and after (matched, 180 frames).

- The draw calls of a frame go down by 9% to 14%. The triangles do not change.
- The frame time did not change on this machine: the difference between "before" and "after" is not larger than the difference between two runs of the same variant. A software GPU puts most of the frame time in the vertices and the pixels. Thus this measurement does not show that the draw submission is a cost, and it does not show the opposite for a phone.

Checks: `src/render/tile-batch.test.js` (the instance count, the groups by attribute set, the box of each tile, the shown and seen states, the box view test), `src/perf/draw-families.test.js`. Full Vitest suite: 3,369 tests pass, 1 skipped; after the merge of the 8 new commits of `main`, 253 files, 3,497 tests pass, 1 skipped. `e2e/far-batch-494.spec.js` (headless, software GPU): 2 passed, before that merge. It saves 8 matched screenshots (2 views, 2 tiers, before and after). In each pair the far tiles in use, the far ground triangles and each other family of the frame are the same, and 2 to 530 of 921,600 pixels differ (tree leaves and grass with a dither that changes with time).

NOT verified: no phone and no computer with a GPU ran the change; the rides and the desktop test of the spec were not run again after the merge of the 8 new commits of `main` (the low tier test ran again and passed); the effect on the frame time of a real GPU is not known; a browser with no `WEBGL_multi_draw` was not run; `quality=phone` has no far ground and was not run; the `toon` look was not run in the browser; the full Playwright suite and `e2e/far-terrain.spec.js` were not run; rain, photo mode and the full map were not looked at with the batch; the cause of the 23 skater draw calls in the shadow pass was not examined.

## 2026-12-19 — The shadow map draws the player skater's parts in groups (#494)

- Finding (the measurement of #494): with `quality=high&look=pbr`, the shadow map drew the player skater (Nia, the hero model) with 23 draw calls, the same as the main pass. `src/render/skin-merge.js` must give one merged stand-in for each skater.
- Cause: a defect in `mergeShadow()`. It made a stand-in only when all the parts of the skater merged as one set (`canMerge()`). The hero Nia has 24 skinned parts, and the set does not merge:
  - 10 parts have shape keys (the face, the lids, the jaw). The merged geometry has no shape keys.
  - The parts have two material sides: 7 parts are `FrontSide` and 17 are `DoubleSide`. One stand-in has one side.
  - Thus `mergeShadow()` made no stand-in, and each part cast its own shadow. The play page did turn the stand-ins on, and the draw split gave the correct names.
- Fix (`shadowGroups()` in `src/render/skin-merge.js`): the parts that can merge go into groups, one group for each skeleton, bind, transform and side. Each group of 2 or more parts gets one stand-in. These parts stay out and keep their own shadow:
  - a part with shape keys (a shadow of the neutral shape on a moved surface can give a wrong self shadow);
  - a part with no plain depth (transparent or alpha test);
  - a part that is hidden at the time of the merge (the teeth of Nia). It draws no shadow, and the stand-in must not draw one for it.
- `mergeShadow()` now returns the list of the stand-ins. A skater whose parts all merge (the NPC models) gets one stand-in, as before.
- Result on the opening view of `beltline-eastside` (`/?level=beltline-eastside&quality=high&look=pbr&perf=1&mute=1&governor=0`, 1280 x 720, `window.__atl.drawSplit`):

| Shadow pass | Before | After |
|---|---|---|
| Player skater, draw calls | 23 | 13 (11 parts + 2 stand-ins) |
| Player skater, triangles | 170,336 | 170,336 |
| All casters, draw calls | 39 | 29 |
| All casters, triangles | 275,975 | 275,975 |
| Stand-ins shown (`__atl.shadowPass.standIns`) | 0 | 2 |

- The 2 stand-ins hold 3 `FrontSide` parts and 9 `DoubleSide` parts (32,814 triangles). The 11 parts that stay are the 10 parts with shape keys and the transparent part (137,522 triangles).
- The triangles do not change: the stand-ins draw the same surface. The picture does not change (`docs/perf/494/skater-shadow/shadow-before.png` and `shadow-after.png`).
- Frame time: the machine has no GPU (headless Chromium with SwiftShader). The median frame time was 3,133 ms before (12 frames) and 3,483 ms after (13 frames) in 30 s. This difference is noise. These numbers do not show the effect on a device with a GPU.
- Not done: a merge of the parts with shape keys. It needs merged shape keys and a copy of the influences for each frame, or a GLB with fewer parts (#187). It can remove up to 10 more draw calls.
- The toon look is not changed: the outline hull (`toonSkater()`) merges all the parts or no parts, as before.
- Test: `src/render/skin-merge.test.js` ("groups the parts that merge by side and leaves the other parts out", "adds one stand-in for each group; the other parts keep their own shadow").

## 2026-12-19 — The Ponce to Krog continuity check: what a break is, and how the ride runs (#477, desktop part)

Scope: a new Playwright spec, ride plans, a pure ride check and a report. No game code changed. Report: `reports/ponce-krog-continuity/README.md`.

Decisions:

- A break is one of 4 things, with fixed limits in `src/playtest/continuity-check.js`: a stop (2 s with no brake input and less than 1 m of movement), a fall through the ground (more than 1 m under the ground, no ground, or a respawn), a short ride (the end is more than 2 m from the mapped end), and an art package in the `failed` state. A bonk or a slide that does not stop the skater is a contact, not a break. The report lists the contacts.
- The rides use the plans of the earlier audit (`scripts/zones/continuity-routes.mjs`, PR #615): the 2 main legs, 6 turn-backs and 68 side paths. `scripts/zones/ponce-krog-plans.mjs` collects them and adds 5 carve turn-backs. Reason: the BRAKE turn of the earlier plans fails at z = -275 because of a controller rule (#725), and that result says nothing about the route. The carve turn-back shows that each boundary can be crossed back.
- The spec uses the stepped capture clock at 12 frames for each second of game time, quality `phone`, and a 320 x 180 ride view. Reason: the software renderer of the cloud machine needs 2.5 s for one frame at quality `high` and 1280 x 720. With the stepped clock the ride does not change with the speed of the renderer. The pictures are the game canvas at 640 x 360.
- `KNOWN_BREAKS` in the spec and in `src/playtest/ponce-krog-routes.test.js` names each break that has an issue. A new break fails the test, and a known break that is gone also fails the test. Reason: the spec must pass on `main` today, and the fix of #725 or #726 must remove its line.
- The spec writes to the Playwright output directory. `CONTINUITY_OUT` selects another directory. Reason: a normal run must not change files of the checkout.
- A visible object with no collider is not a break for the ride check, because the skater does not stop. The Freedom Parkway pier on the trail line (#724) was found in the pictures. `scripts/zones/ponce-krog-line-probe.mjs` is a ray sweep of the main trail line for such objects. It is a probe, not a test in the spec: the object names that are permitted on the line (for example a fact card) are not a stable list yet.

Results (headless Chromium, SwiftShader software renderer, no real GPU): the 2 main legs are clean (2,043.7 m and 2,043.8 m, 0 bonk ticks); 10 of 11 turn-backs and 67 of 68 side paths are clean; the 2 fallback rides are the same as the loaded rides (0.0000 m). New issues: #724, #725, #726, #731.

After review (same day): a package that is not ready at the end of a ride is a break; each ride in `results.json` has the revision of its run; a picture that one object fills fails the test unless `KNOWN_VIEWS` names an issue. Reason for the last rule: `main` moved during the work, and on the merged `main` the camera goes into a tree on the side path `1-comparison` (#731). Each test of the spec passed again on the merged `main`.

NOT verified: see the list in `reports/ponce-krog-continuity/README.md` (the phone part, the human review, the frame rate, the transfer size, quality `high`, Marcus, a deployed revision, other seeds, the full Playwright suite).

## 2026-12-19 — The ride planner of the browser tests uses the level and the trick rules of the page (#711, #697)

The planner in `e2e/skatepark-ride.js` built its own level: the base level, the canopy and the skatepark. The page adds the districts, the zones, the facade rules and the skate objects (`src/level/levels.js`). Zone 3 (#497) raised the ground around the skatepark pad, and the planner did not know it. The combo ride started 0.58 m below the ground of the page, the skater bonked on each tick, and the test ended only at its timeout. The planner also had no trick rules, but the page has them on since #402.

Decisions:

- `park()` takes the level from `world()` in `e2e/skate-objects-ride.js`, the planner level that the newer ride tests use, and sets `simTricks({})`. There is no second list of level parts in the planner.
- `src/level/ride-level.test.js` loads the level of the page through `LEVELS` and compares it with the planner level, key by key. A new zone that is not in `baseLevel()` (`scripts/place-skate-objects.mjs`) fails this unit test.
- `__atl.runScript()` throws when the start is more than `maxStep` (0.25 m) below the ground, with the place, the depth and the ground id. It throws and does not return a rejected promise, because most callers do not read the rejection.
- The planner plays with the trick rules on. In a combo ride it waits for the dance before it jumps: a press with no direction waits 0.06 s (GDD R3), and a jump in that time cancels the dance. In the pin ride it presses GRIND 2.5 m before the rail, because an early GRIND hold starts a manual (GDD R8), and it presses SPIN with the left direction for the Toe Spin (GDD R7).
- `e2e/landmarks.spec.js` waits for the banner of the spot under test. Before, it could read the banner of the spot before it. The assertion did not change.

No limit of a test changed.

## 2026-12-19 — A held BRAKE holds a stopped skater on a grade (#725)

The fault: south of the Ralph McGill bridge, a skater who stopped and held BRAKE and steer did not turn round. The ride `turn--275` of the continuity spec ended 82.1 m from its planned end.

The cause is in the controller rule, not in the test plan. In the slope step of `stepRolling()` (`src/sim/skate/controller.js`), the brake set the speed to 0, and gravity then gave a speed below 0 on the same tick when the heading pointed up a grade steeper than the roll friction (`coastDecel` 1.2 m/s^2 against `gravity` 20 m/s^2: a grade of about 6 percent). The roll-back branch then added 180 degrees to the yaw. Thus a player on such a grade could not point the skater up the grade with BRAKE and steer.

Decisions:

- While BRAKE is held and the speed is 0, the slope step adds no speed. The skater stays in position, and the steer input turns her in place at the standstill rate.
- While BRAKE is held, a speed below 0 becomes 0. A skater who brakes on the way up a grade stops and does not roll back.
- No constant changed. On flat ground the slope term is 0, so the 2 rules change nothing there. A skater who does not brake rolls back on a steep grade as before.
- A release of BRAKE gives the slope back its effect on the next tick.
- The carve turn-backs stay in the plans. They test a different turn.

Tests: `src/sim/skate/brake-hold-725.test.js` (6 tests; 4 fail without the change). The line `turn--275` is removed from `KNOWN_BREAKS` in `e2e/ponce-krog-continuity.spec.js` and in `src/playtest/ponce-krog-routes.test.js`. In headless Chromium (SwiftShader software renderer, no real GPU), `CONTINUITY_ONLY=turn` gave `turn--275` CLEAN with an end error of 0.25 m; the other 4 BRAKE turn-backs and the 5 carve turn-backs are CLEAN.

Seen during the work, not changed: on a grade between about 6 percent and 15 percent, a stopped skater with no input moves at about 0.05 m/s and does not get faster. The cause is the `stopSpeed` rule: it sets the speed of one tick of gravity to 0 on the next tick. The issue #725 puts the feel of the grade out of scope.

NOT verified: the feel has no playtest (no person played the change); a phone and a real GPU; touch input; quality `high`; Marcus; the full Playwright suite; a deployed revision. `reports/ponce-krog-continuity/` is the record of the run of PR #727 and still shows the break.

## 2026-12-19 — The effect quads are only as large as their shapes; the pixel work of the effects has a report and a budget; no cap of the dust without a phone (#495)

Ticket #495 asks for a replay of a busy effect sequence, isolated toggles, and a cap of the effect with the highest cost if the numbers support it. The phone profile of #476 is deferred. **No phone and no GPU gave the numbers of this entry. The machine draws with SwiftShader (4 CPU cores). The counts of pixels, quads, layers and draw calls do not depend on the GPU; each frame time does, and is not evidence for a phone.** The report with all tables is `reports/fx/495/README.md`.

Decisions:

- The measure is the fill: the area of all effect quads of a frame as a part of the screen, with the quads that overlap counted again. It is the upper limit of the transparent pixel work. `src/render/effects/fx-fill.js` calculates it from the instance arrays and the camera matrices, with no GPU. Reason: Node can then give the number for each tier and each effect in a second, and a Vitest test can hold a budget. The Playwright spec counts the same fragments on the GPU path, and the 2 numbers agree on each of 480 frames (mean 10.686 % and 10.686 %).
- The sequence is `src/render/effects/busy-sequence.js`: 240 ticks at 11 m/s with a grind, a fall off the rail, a wall slide, a landmark claim, a hard landing, a hard carve and on-beat moves. It comes from the "mixed" scenario of the stress run of #492, with a carve added. `replaySequence()` plays it through the effects layer, one frame for each tick; Node and the page (`__atl.effects.replay`) use the same code. Reason: a ride of the game does not give the same particles on each run, and the software renderer needs minutes for a ride.
- The isolated toggles are a list of policy rows: `effectsPolicy(tier, { only })`, `?fxonly=dust,sparks`, `__atl.effects.only()`. A toggle never turns an effect on: the low tier, reduced motion and `?fx=0` stay off.
- The quad trim is on for each tier. A burst shape does not fill its quad: a wall spark is a streak in the middle fifth of it. The vertex shader now makes the quad of a star, a ring, a petal, a spark and a puff only as large as the part that can have a visible pixel (`QUAD_EXTENT`; the GLSL lines come from the same table). The picture does not change: a Vitest test checks that each shape has an alpha under 0.003 outside its extent, and the matched pictures differ in 43 of 1,316,640 pixels. `?fxtrim=0` gives the full quads for a comparison.
- A held layer (`hold(true)`, a test hook) does not take the ticks of the game. Reason: a tick of the skater at rest stopped the held trails, so 2 pictures of the same held state were different.
- No cap of the landing dust by default. The dust has the highest frame of all effects after the trim (14.3 % alone), and `EFFECT_CAPS.dust` is a candidate: 0.8 of the puff size on the phone tier, 64 % of the area. It is on only with `?fxcap=dust`. Reason: the dust is the main contact cue of a landing, the ticket says to cap only if the numbers support it, and no number of this machine shows that the pixel work of the dust costs a frame on a phone. The phone profile (#476) must compare `?fxcap=dust` with the default.
- No change of the cap of 96 instances or of the draw order (the question that the entry of #492 gave to this ticket). On the phone tier the sequence has 70 quads at most and cuts 0. On the high tier it has 114 with the speed lines and cuts 3 skate quads in 240 ticks.
- No change of the outline. The hull of the player skater is 1 opaque draw call of 23,472 triangles (13.4 % of the triangles of the frame). It is not transparent pixel work, and its ink line is 0.75 % of the picture. The ink switch of the settings menu does not remove the full-screen pass of the lite chain; that is a finding, not a change.
- `FILL_BUDGET.phone` (a peak of 31.5 % and a mean of 9.2 % for the sequence with the camera of `scripts/fx-fill.mjs`) is 1.25 times the values of today. `scripts/fx-fill.test.js` fails over it, so a new effect or a larger particle shows in a test. The limits do not come from a phone.

Results, phone tier, busy sequence:

| | Mean fill | Peak fill | Most layers on a pixel |
| --- | --- | --- | --- |
| Node (16:9, follow camera at 11 m/s), full quads | 10.13 % | 26.60 % | |
| Node, trim | 7.35 % | 25.13 % | |
| Node, trim and dust cap (not default) | 6.69 % | 20.54 % | |
| Page (844 x 390, camera at rest), full quads | 16.09 % | 37.57 % | 11 |
| Page, trim | 10.69 % | 33.76 % | 8 |
| Reduced motion, low tier | 0 % | 0 % | 0 |

In the page the trim removes 33.6 % of the effect fragments (28,598,708 to 18,993,580). The wall sparks go from 2.54 % to 0.51 % mean. The quads (70 at most) and the draw calls (2 for each pass) do not change. The 3 skate effects of #501 and the speed lines are 0.5 % together. The frame times of the software renderer are the same with the trim, without it and with no effect (median 83.3 ms): they show no cost and no gain.

The older report `reports/fx/skate-fx-overdraw.json` (#501) has the fill of the full quads; `e2e/skate-fx.spec.js` writes it again on its next run.

NOT verified: a physical phone (the cost in ms, slow frames, heat: #476 and #469); a real GPU; a ride of the game in place of the sequence; the depth test in the fill; the outlines of the NPC skaters and the ink pass of the high tier; the pbr look and the high tier in the browser; a review by real skaters; the full Playwright suite. #495 stays open for the comparison on a phone.

## 2026-12-19 — A crown at the skater holds the camera at the closest distance when the camera point is in the leaves (#731)

Fault: on the side path `1-comparison` of the first Ponce block (continuity check, #477), the follow camera was in the leaves of a tree. The leaves filled the view at game time 5.42 s.

Cause: the path is 3.3 m over the foot of the tree at (-43.25, -722.43), so the skater goes through its crown volume at head height. When she came out of the crown, the ray from the pivot to the camera went into the crown again 0.02 m from the pivot. The `near` exception of #474 (PR #722) then removed that crown from the ray: `canopyDistance()` gave no hit. The exception was made for a ray that goes through the edge of a low crown and out of it (the carve ride of #474). Here the camera point itself was in the crown, 6 m to 8 m behind the skater. In the 60 Hz replay of the ride, the camera was in the crown for 13 frames on the wide screen and for 31 frames on the tall screen. Before #722 the crown put the camera on the skater at this place.

Decision: the exception stays, with one limit. When the camera point is in the crown at the skater, the ray stops at the hold distance, or where it goes into the crown when that is farther. The hold distance puts the camera at `canopyNear()` from the pivot (1.2 m on a wide screen, 2 m on a tall screen): the camera is not in the leaves at 7 m, and it is not on the skater. A ray that goes through that crown and out of it does not stop, as before. The bark of the trunk stops the camera, as before.

- `canopyDistance(from, to, volumes, near, hold)` in `src/sim/camera.js`: the new `hold` (default `near`) and the test of `to`. The rule is also for a ray that starts in the crown (the skater is in the crown, and the camera point also). With `near` 0 the function does not change.
- `src/render/follow-camera.js`: the camera asks for `hold` = `canopyNear()` + `CAMERA.clipMargin`, because `resolveClip()` puts the camera one clip margin in front of a hit. A second test is for a camera that the clip pulled in on its ray (in front of a wall, or on its way out again): the full ray can go through the crown and out of it, while the camera on that ray is in the crown. The test point is not nearer than the hold distance, so the camera does not go out into the crown and back in again on each frame.
- The hold is a blocker for the swing. The camera thus swings to a clear side of the skater, as it does for a wall.
- Reason for a hold and not a full stop at the crown: a stop at 0.02 m is the fault that #474 removed (the skater off the screen). Reason for no depth limit or chord limit: the measured values of the two cases are not apart. The ray goes through 3.8 m to 4.8 m of the low crown of #474 and through 4.8 m to 7.7 m of this crown. The camera point is the difference: out of the crown in #474 on the wide screen, in the crown here.

Verified:

- Vitest, pure: `src/sim/camera.test.js` ("a camera point in the crown at the skater stops at `near`"), with the positions of this ride. It fails on the code of `main`.
- Vitest, replay with no browser: `src/render/follow-camera-ponce.test.js` ("Ponce side path through a crown"), the straight part of the ride with the level, the walls, the trees and the fence of the page, on the wide screen and the tall screen, at 1, 2, 3, 5, 7 and 12 ticks for each frame. No frame with the camera in a tree volume farther than `canopyNear()` from the pivot. On the code of `main` at 60 Hz: 3 frames (wide) and 15 frames (tall). The tests of the six rides of #474 in the same file pass with no change of a limit.
- Browser: `CONTINUITY_ONLY='^1-'`, the zone 1 side rides of `e2e/ponce-krog-continuity.spec.js`: 6 of 6 rides clean, no hidden picture. `1-comparison-middle.jpg` is 41,654 bytes (before: 6,354 bytes). The line of #731 is removed from `KNOWN_VIEWS`. The pictures are in `reports/camera-crown-731/`.
- Browser: `e2e/ponce-camera.spec.js` (#474): 2 passed in 27.2 min (desktop tier and phone tier). The numbers of the run are those of `reports/ponce-camera-474/` but for the frame counts of the browser (58 or 60 frames in a window, for example), so the stored report has no change.
- `npm test`: 3,524 tests pass, 1 is skipped.

Limits that stay:

- On the wide screen the picture at 5.42 s shows the skater from 1.2 m. That is the closest camera distance. The camera is behind a crown at head height there, and the swing to a clear side takes some frames.
- On the tall screen, the camera is in the crown volume while the crown holds it, not more than 2 m from the skater (the skater is in the volume also at that time).
- At 12 Hz and less on the tall screen, the swing after the crown puts the skater out of the narrow frame for 1 or 2 frames. The cause is the swing at a low frame rate, not the hold. The replay test does the on-screen check at 20 Hz and more.

NOT verified: a real GPU (the browser runs used the SwiftShader software renderer); a physical phone and a person at the controls; the picture of the ride on a tall screen in the browser (the replay test covers the tall screen, the continuity spec uses a wide viewport); quality `high` and the toon look on this ride; Marcus (the rides use Nia); the rides of zones 2 to 7, the main legs and the turn-backs of the continuity spec with this camera change; the full Playwright suite; the frame rate. A run of the one ride alone (`CONTINUITY_ONLY='^1-comparison'`) gave a package break in 1 of 1 run with the fix (`zone2/legacy-angier` started to load and was not ready at the end of the ride); the run of the 6 zone 1 rides did not. The cause is not known, and no run compared it with the code of `main`.

## 2026-12-19 — The supports of the Freedom Parkway model keep the ground paths clear (#724)

Cause. `scripts/blender/landmarks.py` put a bent of columns at each 16 m of a road deck where the deck is 3 m or more above the ground. The builder had no data about the paths under the deck. Three bents of the Freedom Parkway model had columns on the surface of the Eastside trail (strip `w83291377`, 4.3 m wide):

| Deck | Column (level meters x, z) | Distance from the trail line |
|---|---|---|
| `w156324725` (road) | (336.58, 8.06) | 0.52 m |
| `w29094065` (road) | (335.73, 42.80) | 0.14 m (the pier of #724) |
| `w44851092` (Stone Mountain Trail) | (335.23, 56.55) and (334.81, 55.65) | 0.69 m and 1.10 m |

The ray sweep of #477 found only the second one, because the ray is on the center line of the trail. The model is art only: the landmark models have no colliders, so the skater went through the column.

Decision. The pier moves off the trail; no collider is added. At the real place the trail goes under the bridge and no support stands on it.

- `src/level/geo/bridge-clearance.js` (pure) lists the level strips near the decks of a bridge group. `scripts/assets/bridge-clearance.mjs` writes them to `assets/landmarks/bridge-clearance.json`.
- The builder keeps each column 0.6 m or more from the edge of each path. A column on a path moves along the cap of its bent to the nearest clear point, and the columns of one clear part are put at equal distances, 4.5 m or more between centers (a bent can lose a column). If the cap has no clear point, the bent moves along the deck, not more than 8 m.
- The builder writes the column positions to `supports` in `assets/landmarks/landmarks-build.json`. `src/level/geo/bridge-clearance.test.js` checks them against the level and against the trail line of the continuity rides. `e2e/freedom-pier-724.spec.js` runs the ray sweep in the game from station 1,000 m to station 1,120 m.
- Only `bridge-freedom-parkway` was built again. `sites.json` was not written again (see below).

Rejected: a collider on the pier (a wall in the middle of the main trail, and not the real place); an edit of the GLB by hand (the next build puts the pier back).

Result (headless Chromium, SwiftShader, quality `phone`, look `pbr`): the sweep has 0 hits from 1,000 m to 1,120 m (before: 2 hits at 1,068 m). In the 28 pictures of `docs/fixes/724/after`, no world object is between the camera and the skater (before: 6 pictures). Triangles: LOD0 7,706 to 7,658, LOD1 3,406 to 3,370. File: 70,960 to 72,764 bytes.

Found, not changed:

- `node scripts/assets/landmark-sites.mjs` does not give the stored `assets/landmarks/sites.json` on `main`. For `bridge-freedom-parkway` the deck heights differ by up to 4.3 m and the origin height by 0.81 m. The cause is not known. This change uses the stored file, so the decks of the model did not move.
- The models of the three trail bridges have columns in the street under them (North Avenue: 0.24 m and 0.50 m from the street line; Ralph McGill Boulevard: 0.93 m and 1.71 m; Ponce de Leon Avenue: 3.11 m and 3.17 m, street 14 m wide). They are not in #724.
- LOD0 and LOD1 of a bridge put their bents at different points of the deck (a structure point each 3 m and each 6 m). This was so before.

Not verified:

- The build ran in the Blender Python module (`bpy` 5.2.3), not in the Blender program. The old script in the module gives the triangle counts of the old file. No person looked at the model in Blender.
- A real GPU, a phone, quality `high`, the cel look. No person played.
- The look of the changed bents from all sides. The pictures are from the trail.
- The full Playwright suite. Only `e2e/freedom-pier-724.spec.js` and the 2 main legs of `e2e/ponce-krog-continuity.spec.js` ran.

## 2026-12-19 — The planter of the skatepark pad moves off the west entry line (#726)

**Fault.** The ride `3-original-entry` follows the mapped west entry of the Thomas Taylor Memorial Skatepark from the trail to the east end of the pad. It stopped at (258.66, -1.55) for 29.8 s and ended 18.44 m short.

**The collider.** The object is the pad feature `h4w-skatepark:planter`: the model `ledge_planter` (3.04 m by 1.24 m, 0.85 m high) from `levels/beltline-eastside/skatepark.json`, at pad position [-2, -6.2], which is (260.52, -1.93) in level meters.

**Root cause.** The planter was in the wrong place. The entry line was correct. Two pieces of work made the park:

- #222 made the pad: a 30 m by 14 m rectangle with a grind line at v = -3.5 and the ramps at v = 0 to 3. It put the planter in the band between the grind line and the north edge of the pad (v = -6.8 to -5.6). At that time the pad had grass on each side and no entry.
- The zone 3 work put the photo-referenced deck around the pad and the west entry path `zone3:skatepark:west-entry`. From the end of that path the deck goes along the north edge of the pad. The deck is 2.5 m wide north of the pad, and the grind line is 3.5 m in from the edge. Thus the north band of the pad is the only clear lane from the west entry to the east end, and the entry line goes along it at v = -6.5 to -5.5. The planter was across that lane: the line went through its footprint.

No other position of the line is better: a line north of the pad edge leaves the pad, and a line south of the planter is on the run of the long rail.

**Decision.** The planter moves to pad position [-13, -5.6], which is (250.29, 2.17): the northwest corner of the pad, on the right of a skater who comes in from the west entry. The planter stays in the park and it stays near the grind line, so the look of the park is the same: 11 features, the same models. No other feature moves. The entry line does not change.

**Rule.** No pad feature is nearer than 1.6 m to the center line of a mapped entry (`SKATEPARK.entryClear` in `src/level/skatepark.js`). 1.6 m is half the width of the 2.8 m entry path plus 0.2 m, the same edge margin that the free route check of `docs/skate-object-placement.md` uses for a path. The entry line is now data: `parkWestLine` in `src/level/geo/zone3/placements.js` (before, the points were only in the ride script `scripts/zone3/replay.mjs`). `lineClearance()` in `src/level/skatepark.js` gives the distance from each feature to a line.

**Result.** Distance from the west entry line to each feature (m): line ledge 1.78, planter 1.97, end rail 2.27, long rail 2.70, each other feature 6.2 or more. Before, the planter was at 0 (on the line). The planter is 1.30 m from the long rail (the prop rule of the placement checks is 1.2 m).

**Alternatives.** (1) Move the entry line north of the planter, as the ride `3-willoughby-to-skatepark` does: rejected, because the map path and the deck lead straight to the planter, and a player follows what she sees. (2) Remove the planter: rejected, it is part of the look of the park and a grind object. (3) Put the planter on the south edge: rejected, the pyramid is 0.5 m from that position. (4) Remove the collider of the planter: rejected, a body in a solid object is the fault that #262 repaired.

**Changes.**

- `levels/beltline-eastside/skatepark.json`: the planter position.
- `src/level/skatepark.js`: `SKATEPARK.entryClear`, `lineClearance()`. `src/level/geo/zone3/placements.js`: `parkWestLine`.
- `e2e/skatepark-ride.js` and `src/sim/skate/skatepark-262.test.js`: the planter rides of #262 read the new position.
- `3-original-entry` is out of `KNOWN_BREAKS` in `e2e/ponce-krog-continuity.spec.js` and in `src/playtest/ponce-krog-routes.test.js`. The ride `3-willoughby-to-skatepark` (the line north of the old planter position) stays, so the count of side rides is 68.

**Verified.** Vitest: `src/level/skatepark.test.js` (each feature is 1.6 m or more from the entry line; with the planter at its old position the check gives 0), `src/playtest/ponce-krog-routes.test.js` (the pure controller: no break on `3-original-entry`), `src/sim/skate/skatepark-262.test.js` (no body in the planter from 24 directions at the new position). Playwright: see `reports/skatepark-entry-726/README.md`.

**Not verified.** See `reports/skatepark-entry-726/README.md`.

## 2026-12-20 — Browser specs get limits for a machine with no GPU; the facade kit timer stops after a load (#519)

The owner stopped the full Playwright run at test 183 of 485, because merges to `main` were in progress. The 35 failures of that part are sorted in `reports/playwright-519/README.md`. The full run stays open on #519.

- A spec that failed only on a time limit gets a longer limit (300 s or 900 s for each test). A machine with no GPU (SwiftShader) draws the Beltline level at 0.33 to 8.6 frames in 1 s. The assertions do not change.
- A spec on the phone tier that does not test the governor sets `governor=0`. With no GPU the governor loads the page again in the toon look (#246), and the reload breaks a test in progress.
- `facadeKitReady()` in `src/main.js` stops its timer when the kit loads in time. Before, a page that stayed open longer than `kitwait` printed the fallback warning after a good load.
- 3 tests (`callouts:127`, `fact-cards:94`, `intro:114`) get no change. They need a frame rate that a machine with no GPU does not have. No run on a machine with a GPU confirms this cause yet.

## 2026-12-20 — The cold transfer of the Eastside ride: 36.43 MB to 33.06 MB; the 25 MB target is not met (#477)

**Problem.** The full-neighborhood cold transfer has a budget of 25 MB (#18). The last local number was about 36.41 MB (2026-12-15).

**Method.** The method of the 2026-12-14 entry: `node scripts/zones/continuity.mjs bench nia` with `CONTINUITY_LEG=south`, CDP `Network.loadingFinished` `encodedDataLength`, HTTP cache off, all requests from navigation to Krog, and one second of quiet after the ride. The server is `scripts/zones/serve-dist.mjs` (new): Node HTTP on loopback, HTTP/1.1, Brotli quality 4 for each file but the images, the audio and the fonts (138 responses with `br`, the others with no encoding). The browser is headless Chromium 158.0.8127.88 with the SwiftShader software renderer. This is not the public host. The public host gave 48,465,069 bytes on 2026-12-14, before the shared maps.

**A ride with no GPU.** SwiftShader draws this scene at about 0.3 frames in a second, so one ride takes more than 2 hours. `CONTINUITY_GPU=software` (new) skips the WebGL draw calls and does not check the GPU name. The game asks for its files from the skater position, not from the pixels, so the requests are the same. The control: the baseline of this run is 36,429,471 bytes, and the 2026-12-15 entry gives 18.69 MB + 17.72 MB = 36.41 MB. The frame times of such a run are not evidence.

**Baseline (`main` at 4184b78, 211 requests, 36,429,471 bytes).** The Eastside ride packages were 49% of the transfer. Their content, for all 35 packages: 14.58 MB of Draco geometry after this change (18.16 MB before) and 4.44 MB of maps. Three findings:

1. The packages carried meshes that the game hides in each load, in all modes: the comparison trees of zone 4 (`Landscape_Tree_*` in Bernina, Highland Steel and Painted Park) and the pavement that the level ground replaces (Painted Park and Highland). 22 mesh nodes, 0.79 MB of Draco streams.
2. The newer packages (zones 5 to 7, Mariposa, and parts of zones 1 to 4) had their positions on a grid of 20 bits (0.06 mm to 0.23 mm). The older studies (Ponce, Ralph McGill, McGruder, Freedom) have a grid of 14 bits (5 mm to 19 mm), and they are in the game since November.
3. Three landmark GLBs embedded the same 203,220 bytes of brick, trim and window maps, and the four bridges embedded the same 19,626 bytes. The loader shared the GPU textures, but each file downloaded its own copy: 714,816 bytes of duplicates.

**Decision.**

- `scripts/assets/pack-eastside.mjs` removes the hidden meshes from the ride packages, with the materials and the maps that only those meshes use. The rules (`HIDDEN`) are the same expressions as in `src/render/eastside-zone4.js` and `src/render/eastside-zone-2.js`. The landmark exports in `assets/landmarks/` keep the meshes for art review.
- Each mesh gets the smallest position grid with a step of 5 mm or less, from 12 to 16 bits (`STEP`, `targetBits()`). Leaves and grass get 14 bits at most, as in the Ponce study. Normals keep 10 bits, texture coordinates get 14 bits.
- A mesh that is not finer than its target stays on its own grid. The script encodes it again with the slowest Draco setting on the same position and texture coordinate grids, so the positions do not move (measured: 0.000 mm on Ponce, McGruder, Angier and Freedom South). When the grid is not clear, the stream stays verbatim.
- The encoder drops triangles that have no area on the grid (two corners on one point): 30,008 of 2,286,541. Before, such a mesh kept its 20-bit stream. A triangle with no area draws no pixel.
- `scripts/assets/pack-landmark-maps.mjs` (new) makes `assets/landmark-ride/`: the eight landmark GLBs with each map that two or more files hold as one file in `shared/` (12 files). No image and no mesh is encoded again; a Vitest test compares the bytes. `sharedTextures()` in `src/render/landmark-models.js` gives each file the one texture of a shared map file.

**Result (221 requests, 33,058,157 bytes; 3,371,314 bytes less, 9.3%).**

| Group | Requests before | Bytes before | Requests after | Bytes after |
| --- | ---: | ---: | ---: | ---: |
| Eastside ride packages | 30 | 17,895,334 | 30 | 15,213,665 |
| Skaters (player and NPC) | 5 | 4,991,712 | 5 | 4,991,712 |
| People | 21 | 2,523,435 | 21 | 2,523,435 |
| Vehicles | 8 | 2,001,558 | 8 | 2,001,558 |
| Props, kit and facades | 19 | 1,889,550 | 19 | 1,889,550 |
| Landmark GLBs and their maps | 17 | 1,693,503 | 29 | 1,007,612 |
| Textures (ground, murals, other) | 5 | 1,301,016 | 5 | 1,301,016 |
| WASM | 2 | 1,185,323 | 2 | 1,185,323 |
| JS, CSS and HTML | 55 | 1,155,304 | 55 | 1,154,499 |
| Trees | 7 | 1,000,643 | 7 | 1,000,643 |
| Eastside shared maps | 41 | 789,874 | 39 | 786,925 |
| Other | 1 | 2,219 | 1 | 2,219 |
| **Total** | 211 | 36,429,471 | 221 | 33,058,157 |

The budget is not met: the ride is 8,058,157 bytes over 25,000,000. The inventories and the list of the largest files are in `reports/eastside-transfer/`.

**What the next decrease needs.** No encoding change that keeps the look gives 8 MB. The parts, in order of size:

1. Plant geometry: 8.0 MB of the 14.6 MB of package geometry is leaves, grass blades, shrubs and branches (1.03 million of 2.16 million triangles). Each card is unique geometry with its own corners, so Draco needs about 8 bytes for a triangle. The decrease needs instances: one clump mesh and a list of positions for each package, drawn as an `InstancedMesh`. That is an art and render change, with a new look review.
2. The NPC skater models: 2.61 MB for two files, 1.72 MB of it in maps. Maps of half the size give about 1.2 MB (estimate). The 2026-11-07 entry (#190) set 1024 px for them; this is an owner decision.
3. The 1024 px normal maps of Ponce, Ralph McGill and Freedom: 8 maps, about 1.8 MB. The packages of zones 4 to 7 use 512 px. 512 px gives about 1.3 MB (estimate) and changes the close look of the ground.
4. JPEG maps of the landmark textures and the skate trim sheet (0.81 MB) to WebP: about 0.3 MB.
5. `ledge_planter.glb` (97,445 bytes) is in the count two times: two skatepark views ask for it one after the other, and the measurement has the HTTP cache off. A browser with its cache on reads the second copy from the cache.

**Alternatives.** (1) 14 bits for each mesh: smaller (not measured for the final script), but a step of 15 mm on the 240 m pavement meshes of zone 7, where the crossing paint is 7 mm from the sidewalk (#611). Rejected. (2) Normals of 8 bits: about 0.5 MB in a first trial on all 35 packages, not compared on the picture. Not done. (3) Load the landmark GLBs later: the ride shows each of them, so the transfer is the same.

**Changes.** `scripts/assets/pack-eastside.mjs`, `scripts/assets/pack-landmark-maps.mjs`, `assets/eastside/` (35 GLBs, 39 shared maps, 15 `provenance.json`), `assets/landmark-ride/` (8 GLBs, 12 maps, `provenance.json`), `src/render/landmark-models.js` and its test, `scripts/zones/continuity.mjs` (`CONTINUITY_GPU=software`), `scripts/zones/serve-dist.mjs`, `scripts/zones/transfer-groups.mjs`, `scripts/zones/transfer-shots.mjs`, `scripts/zones/transfer-compare.mjs`. No gameplay code and no collision code changed.

**Verified.** See `reports/eastside-transfer/README.md`: the two inventories, and matched screenshots at 14 stations of the trail before and after.

**Not verified.** See `reports/eastside-transfer/README.md`.

## 2026-12-20 — The full-route transfer cap is 34 MB; the 25 MB target of #18 ends (#477, #18, owner decision)

**Question.** After the entry above, the Eastside ride is 33,058,157 bytes on the local server. The 25 MB target needs about 8 MB more, and each remaining decrease changes the look.

**Where 25 MB came from.** Issue #18 set it on 2026-10-31, before a neighborhood level was built, for "a full neighborhood (4 to 8 blocks)" with 5 to 10 landmark models. The route is now 2.05 km through seven zones with 35 location packages. No document ties the number to a load time, a connection speed or a phone data limit. The player does not wait for the full transfer: the first frame needs about 4.9 MiB (#561, #613), and the packages stream in during the ride.

**Decision (owner, 2026-12-20).** A cap near the measured value replaces the target. `docs/perf/budget.json` has `routes["beltline-eastside"].coldTransferBytes = 34000000` for the local method (the south leg of `continuity.mjs bench nia` against `scripts/zones/serve-dist.mjs`). `node scripts/zones/transfer-groups.mjs <bench.json> --budget docs/perf/budget.json` fails a run over the cap. A PR that goes over the cap must decrease its bytes or raise the cap on purpose, with a line in this file. The "25 MB" of the High PBR row in `docs/perf/baseline.md` and of the 2026-12-03 roadmap now reads as this cap.

**Result.** The 2026-12-20 run is in the budget: 33,058,157 of 34,000,000 bytes.

**Not decided.** A cap for the public host: it compresses with its own setting, so it needs one measurement of this build after the deploy. A transfer target for the phone: it comes from the physical-phone measurement of #469. The look-changing decreases of the entry above (plant instances, NPC skater maps, 512 px normal maps) are not planned.

## 2026-12-20 — No atlas for the Eastside packages: the audit finds no texture family to pack (#491)

**Question.** #491 asks for an atlas of one compatible material family of the Eastside pilot, if an audit shows repeated textures or material changes and #476 shows a cost.

**Audit.** `node scripts/texture-audit.mjs` reads the 35 GLB files of `assets/eastside` (pure part: `src/perf/texture-audit.js`). Report and tables: `reports/texture-audit-491/`.

- 863 draws, 815 materials, 182 different images (5,120.4 KB).
- #620 shares 41 images (765.3 KB, 184 uses). 141 images stay (4,355.1 KB). None of them is in more than one package.
- 139 of the 141 repeat on their meshes (UV outside 0..1). The other 2 have one draw each in two packages.
- The signs of the packages are letter geometry with a flat color: 54 draws, 16 materials, no texture.
- 618 materials are flat colors, on 665 of the 863 draws.
- #476 is open and has no device trace.

**Decision.** No atlas. No asset and no game code changes. An atlas cell cannot hold a texture that repeats, the signs have no texture, and an atlas of the 2 other images removes no draw. #491 stays open until #476 gives a device result (owner, 2026-12-20).

**Recorded, with no new issue (owner, 2026-12-20).** No device measured these costs. #476 ranks them first.

- Each loaded package makes its own GPU texture from a shared map: at most 198.7 MB of 522.7 MB if all 35 packages are loaded (a calculation, RGBA8 with mips).
- A merge of the flat-color meshes of each package can remove at most 635 draws. A merge of the meshes that already have one material can remove 48.

**Not verified.** A phone, a real GPU, a browser run, the sign legibility on a device, the real GPU memory of a ride. See the report.

## 2026-12-19 — Autopilot run after the #692 fix: no head-on stop at a street prop; one bonk at a path ledge (#692, #564)

Build: `main` at `c29548d3`. Player: Autopilot (agent and Jev), keyboard, the train 3 prompt without change. No person played. Report: `reports/autopilot/eastside-692-2026-12-19/README.md`.

- Autopilot ($1.80, own keys): about 320 s of play in 4 episodes (9.6, 90.5, 120.2 and 100.2 s). The page loaded again 9.6 s into episode 1, so the gate log has 2 segments. The run is shorter than runs 1 and 2 (472.5 s and 426.3 s).
- Head-on stops at a street prop: 0. Glance ticks: 13, all at street props (trees, a bin, a lamp, a painted bench, a bike dock, a city bike). The skater kept 0.48 to 0.67 of her speed, and the lowest speed after a glance was 2.62 m/s. 7 of the 13 glances were at props of the 2026-12-18 collider table, where runs 1 and 2 stopped.
- Head-on stops at a solid object of any kind: 1. At 308.47 s the body of path ledge `skatepark:path-ledge:w431795702` at (-116.02, -875.77) stopped the skater from 7.5 m/s for 2.45 s (1 bonk tick). The end of the episode cut the stop short. A skate object is a hard wall by the 2026-12-18 decision, so this is the designed result.
- With one calculation on the 1 s samples of all 3 gate logs (a stop of 2 s or more under 0.5 m/s on the ground): run 1 has 11 stops (longest 45 s), run 2 has 11 (longest 17 s), this run has 1 in play.
- First grind 3.75 s; first 3-link combo 6.05 s (target 180 s); 3 banks of 3 links or more. GRIND presses 7, grinds 4, missed 3. Rail falls 0 in each minute.
- Autopilot read its code index from the worktree of the commit under test (`--project`). The page script `page.mjs` is a copy of `ponce-gate-page.mjs` with a log of bonk and glance ticks and with 0.25 s samples.

Verdict: none. This run is evidence for #692 only; the gate verdict of #564 stays pending.

NOT verified: the curb of sidewalk `w741961718` past the south end with Autopilot (the nearest sample is 16.1 m from it; the tests of #692 cover it); the time a player stands at a path ledge after a head-on bonk; the cause of the page reload; 7 to 8 min of play; a person at the controls. No game code changed, and no test ran.

## 2026-12-20 — The full Playwright run for #519 is on the Mac with the Metal renderer (#519, #564)

The owner asked for the full run on the local Mac, because a Claude cloud container has no GPU. The decision of 2026-12-13 names the cloud T4; this run uses a hardware GPU that is not the T4. Report: `reports/playwright-519/2026-12-20-full-run.md`.

- `playwright.metal.config.js` is the config for a full run on a Mac. It imports `playwright.config.js` and adds `--use-angle=metal --enable-gpu`, a JSON reporter and traces for failures. It changes no test and no assertion. `playwright.config.js` keeps SwiftShader.
- Run on `main` `b6bd6c2c`, renderer `ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)`, 1 worker, 78.7 min: 506 tests, 455 passed, 36 failed, 15 skipped by the specs, 0 flaky.
- Each failure ran again alone one time. 3 pass alone. 33 stay: 26 with an open issue (#699, #700, #702, #703, #704, #712, #713, #714, #715) and 7 with a new issue (#746 to #751).
- This work changed no test and no game code. A spec that writes evidence files changes the checkout during a run; restore those files after a run.
- No gate verdict for #564 comes from this run.

NOT verified: the T4; a second run; the causes in #746, #748, #749, #750 and #751; `main` after `b6bd6c2c`.

## 2026-12-20 — A hard landing of Marcus holds one time, not two (#749)

**Problem.** `e2e/rail-balance.spec.js:4` failed for Marcus on `main` with "Landing never released". The Nia variant passed. First bad commit: `a05ea60` (#717). The test passes on its parent.

**Cause.** Two rules made the same landing longer, and the view multiplied them.
- #606 (`src/render/rail-motion.js` `touchdown()`, Marcus only): the lock of a landing clip becomes `lock + 0.18 * impact - 0.06`, and the clip plays slower by the same ratio. At the full impact (a fall of 9 m/s), `land` holds for 0.42 s.
- #717 (`RESPONSE.hardStretch`, both rigs): a hard landing (a fall of 7 m/s or more, or 0.9 s of air) multiplies the lock of `land` by 1.4. For Nia this gives 0.3 × 1.4 = 0.42 s.
- For Marcus the view applied the two: 0.42 × 1.4 = 0.588 s, 36 ticks. With the 5 ticks of hit stop, the clip went back to `coast` after tick 40, the limit of the test. The hard landing (36 ticks) was also longer than the stumble (32 ticks), and the test and the comment in `stepAnim` say that the stumble is the longer one.

The drop that failed: `hard` (`drop(9, "clean")`), for the two model sizes. Measured recovery ticks for `hop` / `hard` / `stumble`: 16 / 26 / 32 before #717, 16 / 36 / 32 after it.

**Decision.** The two rules do not multiply. `landingHold(base, scaled, stretch)` in `src/render/skater-response.js` (pure) gives the hold: for a hard landing, the longer of the impact-scaled lock and `base * stretch`; for all other landings, the impact-scaled lock without change. The view plays the clip at the rate `base / hold`. The limit of 40 ticks in the test did not change.

- Nia: no change (0.42 s for a hard landing).
- Marcus, hard landing from a fast fall: 0.42 s again, as before #717.
- Marcus, hard landing after a long air with a slow fall: 0.42 s (before this correction, 0.24 s × 1.4 = 0.336 s).

Real skaters must review this tuning (AGENTS.md).

NOT verified: a person did not look at the landings in the game; a hardware GPU (the tests ran with SwiftShader); the full Playwright suite.
## 2026-12-20 — The ride of the traffic pin test sets its heading at the start (#750)

The fault: `e2e/traffic-pin.spec.js:42` failed on `main`. The skater did not go to the stopped van (smallest gap 4.55 m, the limit is 2 m), so the pin check tested no contact.

The cause is the test, not the game. A `git bisect` with a Node copy of the ride (the skater and the traffic only) gave the first bad commit: `8b2eaf08`, "Hold a stopped skater on a grade while BRAKE is held (#725) (#733)". The ride of #285 stands for 31 s with BRAKE held at (454, -262), on a grade. Before #725, gravity rolled the stopped skater 0.72 m down the grade and turned her 180 degrees during the stand, and the ride used that turn: steer right for 1 s then pointed her at the van. Since #725 she holds her position and her heading (yaw 0), so the same steer points her away from the van, and she moves 57.4 m down the street. The rule of #725 is correct and stays.

Decisions:

- The ride starts with a yaw of pi (`YAW` in the spec). This is the heading that the roll-back gave before #725. The stand, the turn and the push have no other change.
- The test has one more assertion: at least one sample is in contact with the van (body gap below 0.5 m). Without a contact, the pin check proves nothing, and the test must fail.
- No game code changed.

Seen during the work, not changed: the contact is short. With the calm traffic of #261, a moving car is a soft wall, so the skater glances off the van while it backs off (10 ticks in contact in the Node copy, smallest gap 0.36 m, longest pin 0.08 s). In the Node copy of the commit of #285 (`eec73cdd`), she stayed near the van for about 3 s. Five other start headings (direct lines to the van) also gave a glance.

Tests: Vitest, 3594 passed and 1 skipped in 262 files. `e2e/traffic-pin.spec.js` in headless Chromium (SwiftShader software renderer, no real GPU): passed in 1.9 min with a 320 x 180 viewport from a local config that is not in git (`stopped car 20 (van) gap 4.55 m`; `push: 72 samples, nearest 0.39 m, touching 2, longest pin 0.00 s, moved 35.1 m`). At the 1280 x 720 viewport of `playwright.config.js`, SwiftShader in the cloud container is too slow: the run of the spec before the change reached the 15 min limit of the test in the push, after the same 4.55 m stand gap.

NOT verified: the spec at 1280 x 720; a real GPU (the Metal renderer of the #519 run); the 3 screenshots in `reports/traffic-pin-285/` (they are from #285 and show the old ride; the 320 x 180 screenshots show only the HUD and are not in git); a contact longer than a glance, so the test gives no evidence that a car cannot hold a skater who stays against it for seconds; the full Playwright suite.
## 2026-12-20 — A key tap between 2 input samples is 1 press in the next sample (#715)

Cause: `createInput()` in `src/input/input.js` gave `mapKeyboard()` only the set of keys that are down at the sample. A key that went down and up between 2 samples was not in that set, so the press had no effect.

- The input keeps a second set, `tapped`: the keys that went down after the last sample. The sample reads the keys that are held and the keys in `tapped` (`heldOrTapped()` in `src/input/mapping.js`, a pure function), then makes `tapped` empty.
- A tap gives the button for exactly one sample. 2 taps of the same key between 2 samples give 1 press, not 2.
- A hold does not change. The direction events use the same queue as before, so the direction times of the trick rules do not change.
- A blur, `reset()` and `skip()` drop the taps that wait.
- Not in this change: a held key that goes up and down again between 2 samples stays down, so that second press is lost. The gamepad and the touch input are not changed.

Tests: Vitest 262 files, 3600 passed, 1 skipped. Playwright `e2e/teach.spec.js:108` and `:306` passed 1 time each with SwiftShader in a cloud container.

NOT verified: a hardware GPU (the acceptance item "`teach.spec.js:306` passes 3 times in sequence with a hardware GPU"); the measurement of 18 presses of 0 ms from the issue; a low frame rate; a person at the keyboard; the full Playwright suite.
## 2026-12-20 — A skater reset is a camera cut: the swing has no rate limit in that frame. The swing keeps the trunk clearance of a tree at the skater (#746, #748)

Two failures of the Metal run of 2026-12-20. Report, numbers and pictures: `reports/camera-746-748/`.

**#746, cause.** A defect in the camera code, and a test that hid it on a slow renderer. `e2e/camera-pushin.spec.js` starts a ride 0.4 m from the east fence. A skater reset puts the camera at its goal, which is outside the fence there. The clip put the camera at her back in the first frame (0.80 m at 60 FPS), and the swing went to the clear side at `CAMERA.swingRate`: the camera was nearer than 3 m for about 0.22 s at each frame rate (2 frames at 15 FPS, 13 at 60 FPS, 27 at 120 FPS). The test skipped the first 5 drawn frames: 0.5 s with SwiftShader in real time, 0.08 s at 60 FPS. The least distance after 5 frames at a held 60 FPS with SwiftShader is 1.13 m, the value of the Metal run. The renderer is not a cause.

**#746, decision.** The first camera frame after a start or a reset is a cut. In that frame the swing goes to its target at once (`stepSwing()` with an infinite `dt`; `cut` in `src/render/follow-camera.js`). `swingRate` does not change for each other frame. The test skips no frame now; its 3 m limit does not change. After: 5.88 m in the first frame and 3.48 m as the least value of the ride, at 30, 60 and 120 FPS.

- Reason for a correction in the game and not only in the test: each respawn and each run restart is a reset. Next to a wall or the fence, the player saw her back fill the screen for 0.2 s, which is the fault of the 2026-11-09 playtest for a short time.
- Reason for no time-based skip in the test: a skip hides the first frames, and the first frames were the fault.

**#748, cause.** A defect in the camera code. The first bad commit is `ec6ce0e` (PR #722, #474): sightline to the trunk axis 1.2043 m at `e9ff6fd`, 0.9557 m at `ec6ce0e`, `755abca` and `main`. The `near` exception of #722 lets a tree volume nearer than `canopyNear()` stop the camera ray only at its bark, so the clip does not put the camera on the skater. The swing probes used the same ray. At the grove pine (the skater 1.37 m from the trunk) the swing then ended at the first offset with the bark off the ray, and the trunk clearance of #550 was lost: the trunk was against her arm on the screen (`grove-before.jpg`). The test is not out of date. The 2026-12-19 entry says that the #550 trunk clearance does not change for a volume farther away; it did not measure a tree this near.

**#748, decision.** The clip and the swing ask two different questions. The clip keeps the `near` exception with no change. The swing probes and the swing start keep the trunk clearance of a near tree (`canopyDistance(..., clearance = true)`, `swingRoom()` in `src/render/follow-camera.js`). A low crown at the pivot is still not a stop for the swing, and a pivot in the clearance still tests only the bark, so the camera can swing away. After: 1.2043 m, the value before #722 (`grove-after.jpg`). The limit of the test does not change.

**Verified.** Vitest: 3,600 pass, 1 skipped. New tests: `src/render/follow-camera-blockers.test.js` (the two places with the level, the walls, the trees and the fence of the page, no browser; the fence ride at 30, 60 and 120 Hz) and 2 tests in `src/sim/camera.test.js`. The Ponce replays of #474 and #731 pass with no change of a limit. Browser, headless Chromium with SwiftShader (a cloud container, no GPU): `e2e/camera-pushin.spec.js` passes; in `e2e/nia.spec.js:7` the grove assertion passes, and the full test passes in 5.7 min with a local limit of 1,500 s. Its 180 s limit is too short for SwiftShader in this container, on `main` also; the limit has no change here.

NOT verified: a hardware GPU (no Metal run and no T4 run after the change); a person at the two places; `e2e/ponce-camera.spec.js`, `e2e/ponce-krog-continuity.spec.js` and the other specs that use the follow camera; the other 3 tests of `e2e/nia.spec.js`; a tall screen at the two places.

## 2026-12-20 — The pbr material audit names 3 materials that are not lit, and the intro wait test keeps the model file back (#702, #703)

Two failures of the Metal run of 2026-12-20 (`reports/playwright-519/2026-12-20-full-run.md`). The two causes are tests that were out of date. The game does not change.

**#702, cause.** `e2e/pbr-materials.spec.js` "high tier: no toon material" fails on each material that is not a lit pbr material and is not on a list in the spec. Three changes added such a material, and none of them ran this spec. The spec stops at the first one that it finds, so each failure hid the next one. Runs of the test alone with SwiftShader:

| Commit | Result |
| --- | --- |
| `e556c717` (before #565) | Pass |
| `1517d59c` (#565) | Fail near (120, -476): `LineBasicMaterial Nia root fibers<Nia close details<LOD<mixamorigHead<mixamorigNeck` |
| `ca112524` (before #598) | Fail, the same text |
| `33e06596` (#598) | Fail at the spawn: unlit `Wheel contact<skater-model<skater-facing<skater<Scene` |
| `b3e5c1d3` (`main`) | Fail at the spawn, the same text as `33e06596` |
| `b3e5c1d3` with only the wheel contact on the list | Fail at the spawn: `LineBasicMaterial Line<trail-dogWalker-20<trail-models<Scene` |

- The hair fibers of Nia: #565 (`portraitFibers()` in `src/render/nia-detail.js`). The mesh is made only when the camera is near her head, so the test finds it at some landmarks and not at the spawn. Thus issue #702 gives #565 as the first bad commit and gives the error text of a later commit.
- The wheel contact shadows: the mesh is from #570 (`skateContacts()` in `src/render/marcus-detail.js`), for Marcus only. #598 (`33e06596`) gave it to each skater with wheel probes, so the default skater (Nia) got it.
- The lead of a dog walker: #572 (`dogLead()` in `src/render/trail-models.js`).

**#702, decision.** The 3 materials stay, and the spec lists them. The purpose of the audit is to find a toon material that stays in the pbr look, or a new material that no person examined. These 3 are not toon materials, and they are examined here:

- `Wheel contact` is a `MeshBasicMaterial`: 8 black patches on the ground below the wheels, with the opacity in the vertex colors. It is a shadow, as `skater-blob` and `skater-shadow`, which are on the list. A black surface is the same with or without light. The entry is the full path from the scene, so only the player skater gets it.
- `Nia root fibers` and the dog lead are `LineBasicMaterial`. Three.js has no lit material for a line, so a line cannot be a pbr material. The entries give the mesh and its parents.
- Not chosen: to make the 3 parts from lit meshes. That changes the reviewed look of Nia and Marcus (#565, #570) to satisfy a test, and it adds triangles.
- A new unlit material or a new line fails the spec as before. A person must examine it and add it to the list with a reason.

**#703, cause.** `e2e/intro.spec.js` "the intro waits for the skater model" examines the frames that come before the model loads: the intro clock must stay at 0 and the load screen must stay. Its first check is that there is such a frame. #612 (`d4d94e2b`) decodes the desktop skater while the level is built (`parseSkaterGltf()` early in `src/main.js`), and its decision says that the player is in the first frame. On a local server the model is thus always loaded at the first frame, the test has no frame to examine, and its validity check gets 0. Runs of the test alone with SwiftShader: pass at `64328a38` (before #612), fail with `Expected: > 0, Received: 0` at `d4d94e2b` and at `main`. The wait in the game (`frontHeld()` in `src/ui/intro.js`, `frontWait()` in `src/main.js`) did not change.

**#703, decision.** The wait is still necessary: with a slow connection the model file comes after the first frame. The test now makes that condition. It keeps the request for `skater-transfer.glb` back until the first frame, then lets it continue. All the checks of the test stay as they were, and none of its limits changed.

- Control: with `frontHeld()` set to give `false` at all times, the corrected test fails (`held: false`, `covered: false` in a frame before the model). With the game as it is, it passes.
- Not chosen: the phone tier, which loads its model later. The order there is not sure, so the test could again have no frame to examine.

NOT verified: a hardware GPU (no Metal run and no T4 run after the change); the audit with Marcus as the player (his curls are `LineSegments`; the spec uses the default skater); the look of the dog lead at night, because an unlit line does not get darker; the full Playwright suite.
## 2026-12-20 — SWITCH is a 60 px circle; the contrast check waits for the settled screen; the results card has no fade with reduced motion; the claim target test checks TRICK and SPIN in the air (#699, #751, #712)

Three failures of the full Playwright runs for #519. Each has a cause that a test proves.

**#699, cause.** A defect in the game. First bad commit: `6cf59f21` (PR #545, the style tokens). The type scale of that pull request has no 10 px size, so the SWITCH label went from 10 px to 11 px (`--ui-text-2xs`). The circle stayed 56 px. The label then had 2.10 px of space to the inner edge of the circle on the Mac and 2.25 px in the cloud container. The rule of 2026-11-10 is 4 px or more.

**#699, decision.** The circle of SWITCH is 60 px (`src/shell.css`: `right: 130px; bottom: 88px`). The label stays 11 px and the 4 px limit of `e2e/touch.spec.js` does not change. After: 4.25 px in the cloud container.

- The left edge stays 190 px from the pad right edge, so SWITCH stays clear of the stick base on a 360 px screen. The top edge is 148 px above the pad bottom (the limit is 162 px).
- The space between the SWITCH circle and the TRICK circle goes from 5.1 px to 1.2 px. The space to the GRIND circle goes from 13.7 px to 11.1 px. The up arrow of GRIND (finger down) stays 1.2 px clear of SWITCH.
- Not chosen: a 10 px size in the type scale. The decision of 2026-12-09 made 11 px the smallest text. Not chosen: a tighter letter spacing, which makes a small label harder to read.
- `src/input/touch-layout.test.js` (new, Vitest) reads the 5 circles from the sheet: no 2 circles touch, each is in the pad, the top row limit, the stick base limit and the GRIND arrow.

**#751, cause.** A defect in the test, from its first commit (`b98d765e`, PR #544). `checkScreen()` in `e2e/a11y.spec.js` did not wait for the settled screen. Two layers of the game hide a screen for a short time, and `contrastReport()` then measures 0 texts:

- The start screen (`#front`): the load screen (`#loader`, z-index 50) stays over it for 0.4 s while it fades (`src/ui/loader.js`, #74). Each text is then behind a layer.
- The results screen (`#results`): the card has an opacity of 0 while the round end callout plays (`body.callout-end` in `src/ui/callouts.css`, #305). The callout clock is real time, and the hold before the results is game time. On a fast computer the callout is longer than the hold, so the card shows only after some seconds. On a slow software renderer the callout ends first. That is why the failed screen changed with the renderer.
- The text is on the screen for a player after the fade and after the callout. This is the design of #74 and #305, so the game does not change for this cause.

**#751, decision.** `settled()` in `e2e/a11y-helpers.js` waits until `#loader` is gone, `body.callout-end` is off and no opacity transition runs in the root of the check. `checkScreen()` calls it first. No limit changes. A new test in `e2e/a11y.spec.js` holds the two layers for a known time on any computer: it shows 0 measured texts under each layer, then the check must pass. Without the wait that test fails with the error text of the issue (`texts measured in #front`: 0).

**#751, a second finding: a defect in the game.** With reduced motion, the results card still faded in for 0.25 s after the round end callout (`#results .results-card { transition: opacity 0.25s }`, from `529c7e4c`, #305). The reduced motion test of `e2e/a11y.spec.js` fails when it reads the motion list during that fade. It failed 1 time in the cloud container. Decision: with reduced motion the card shows at once (`transition: none` for `body.reduced-motion` and for `prefers-reduced-motion: reduce`). The test now reads the transition time of the card: `0.25s` before, `0s` after.

**#712, cause.** The test was out of date. PR #402 (`b29cef70`, 2026-11-26) turned on the trick rules in the game. With them, TRICK in the air starts a grab, so the game does not refuse that press. PR #741 (`4184b782`, 2026-12-19) changed the press of the test to SPIN before this work started, and the timeout was gone on `main` at `b3e5c1d`.

**#712, decision.** The test now checks the two rules for a press in the air:

- TRICK starts the Mute Grab (`skater.trick` is `{ kind: "grab", id: "mute" }`) and the count of refusals does not change.
- SPIN with no direction, before the landing buffer of #482, is refused with `REFUSED_TEXT.air` ("Dance on the ground, not in the air").
- `REFUSED_TEXT.air` stays. The game uses it for a SPIN press in the air and for a SPIN press whose landing buffer ends with no dance (`src/sim/skate/trick-step.js`; Vitest `src/sim/skate/skater.test.js` and `src/sim/skate/style-landing-482.test.js`).

**Verified.** Renderer: headless Chromium with SwiftShader, in a cloud container with no GPU. The numbers are in the pull request.

NOT verified: a hardware GPU (no Metal run and no T4 run after the change; the acceptance item of #751 for 3 runs with a hardware GPU is open); a physical phone and a thumb on the 60 px SWITCH next to TRICK; real skaters did not review the SWITCH place; the other specs that show the touch buttons (`callouts`, `hud-goals`, `minimap`, `photo-mode`, `settings`, `style-pass`, `ui-tokens`); `e2e/style-pass.spec.js` and `e2e/ui-tokens.spec.js` also call `contrastReport()` and do not call `settled()`; the two desktop failures of `e2e/claim-targets.spec.js` at lines 207 and 208 with Metal (#713).
## 2026-12-20 — The Marcus blend test reads the two push takes, the fade of each skater and the real wheels. Swag Surf has its own hand limit in the dance entry test (#700, #704)

Two failures of the Metal run of 2026-12-20. The two fail the same way with SwiftShader on `main` at `b3e5c1d`. In the two cases the game is correct and the test was out of date. No game motion, no clip and no GLB changes.

**#700, cause.** `e2e/skater-blend.spec.js` "marcus: blend, lean, and foot contact sheets" has 3 checks that are out of date. The first hides the others. The issue names PR #551 from the exit code only; the error text is different at each commit.

1. Push weight 0.007, limit more than 0.1. First bad commit: `04f687fa` (PR #603). Marcus has 2 takes of the push, `push` and `push_relaxed`. They share the blend weight of the push, and the speed sets the part of each take. At 4 m/s the relaxed take has 0.93 of it. The test read only `push`. The sum at that tile is 0.151.
2. Push weight after a push of 7 frames: 0.272, limit more than 0.3. Marcus has a fade of 0.34 s between the push and the glide (`begin()` in `src/render/marcus-motion.js`), so that the trailing skate completes the drive. The lab used the times of the 0.15 s fade of Nia, so 7 frames were not "past the middle" of the fade of Marcus.
3. Skate gap on the ramp 0.053 m, limit less than 0.05 m. First bad commit: `47d83c7a` (PR #551, the reviewed Marcus model). The lab measured the gap from the ankle bone and the toe bone. The ankle of the reviewed model is 0.325 m above the ground (Nia: 0.172 m). On the 27 degree slope his toe bone is up the slope from the ankle, so the lab read a ground that is too high. The real wheels are correct: with foot IK on, the 8 wheels are from -0.001 m to 0.005 m from the ramp. With foot IK off, the lowest wheels are at -0.125 m and 0.055 m.

**#700, decision.** Correct the test and the lab. No limit changes.

- The test adds the 2 takes (`pushOf()`). The limits stay 0.1 and 0.3.
- The lab (`src/viewer/anim-lab.js`) measures the 2 fades of the skater in frames and puts the tiles at fractions of them. Nia keeps her tiles (9 and 15 frames, push of 7 frames). Marcus gets 21 and 21 frames and a push of 17 frames.
- On the ramp, the test reads the real wheels when the model has them: the lowest and the highest wheel of each skate must be less than 0.05 m from the ramp, and foot IK must decrease the gap. This is a harder check than before, because the lowest wheel alone cannot show a skate that does not tilt. `wheelSpread` in `src/render/player-controls.js` gives the values (`spreadOf()`, pure, with Vitest tests). The ankle value stays for the stairs and for the "IK is better than no IK" check.

**#704, cause.** `e2e/skater-model.spec.js` "Marcus enters all 14 dances" gives a hand travel of 0.206 m in one frame at 30 Hz for Swag Surf from a settled coast; the limit is 0.2 m. First bad commit: `349ce488` in PR #632 ("Lift both hands and sweep through a center dip", 0.236 m; the last commit of the PR lowered it to 0.206 m). The commit before it passes. The limit is from PR #601, before Swag Surf had the arm wave. The owner asked for the arm wave (decision 2026-12-15, #626). The entry lifts the 2 hands approximately 0.96 m in 8 frames. The travel in each frame is a smooth curve (0.07, 0.145, 0.206, 0.202, 0.145 m), not a jump in one frame. The loop has a peak of 0.128 m.

- A longer entry does not help without a change of the look: 0.5 beats gives 0.206 m again. 0.6 beats gives 0.195 m, but then the first step of Swag Surf lifts only 0.037 m (`e2e/swag-surf.spec.js` needs more than 0.06 m).

**#704, decision (owner, 2026-12-20).** Keep the game as reviewed. Swag Surf has its own hand limit of 0.22 m in a frame in this test. The other 13 dances keep 0.2 m. The leg limit (0.09 m) and the foot limit (0.18 m) do not change for a dance. The real skater review of the move set includes the Swag Surf entry.

NOT verified: a hardware GPU (no Metal run and no T4 run after the change); the IK cost check of `e2e/skater-blend.spec.js` (less than 1 ms), which depends on the CPU: in the cloud container it fails for Nia (1.3 to 1.7 ms, also on `main` with no change), and for Marcus it failed one time (1.06 ms) and passed one time. This check comes after the corrected checks; a person who looks at the Swag Surf entry.

## 2026-12-20 — The response clips of the skater: wall slide, bonk, glance, hard landing and missed GRIND press (#107)

Scope: the clips that the entry of 2026-12-19 (#107) left open, for both skaters, and the clip choice for them. The review by real skaters (#116) stays open.

**Tools.** Cascadeur is not in the cloud session of the agent, and no Cascadeur file is in the repository. Blender 5.2.2 is available there as the `bpy` package, but it was not used: `marcus/skater.glb` and `nia/hero/skater.glb` come from later builds (Blender 5.3 and Unreal Engine), and the `.blend` sources in git are those of the compact bodies only. The clips are keyed by a Node.js script on each GLB, the method of `scripts/assets/atl-rydin.mjs` (2026-12-13). No paid credit, no AI generation, no motion capture.

**The clips** (`scripts/assets/response-clips.mjs`, 30 keys per second):

| Clip | Length | Motion |
|---|---|---|
| `wall_slide_left`, `wall_slide_right` | 0.8 s, a loop | The wall is on that side. The hand of that side is on the wall at shoulder height, the elbow down. The head turns to the wall. The other arm is out and low. |
| `bonk` | 0.6 s, one time | The hands come up to the wall and the knees bend. The arms push, and the body goes back. The palms stay at the wall. |
| `glance_left`, `glance_right` | 0.5 s, one time | A turn to that side round a prop on the other side. The skate of the prop side comes up and steps in and ahead. The arm of the prop side comes in front of the chest. |
| `land_hard` | 0.8 s, one time | The hips go down by 0.47 of the leg length. One hand goes to the ground beside the back skate (Nia: the right hand; Marcus: the left hand). The extension takes 0.56 s. |
| `rail_miss_left`, `rail_miss_right` | 0.5 s, one time | The head and the chest turn to the rail on that side, and the hand of that side goes out and down to it. |

That is 8 clips for 5 responses. The count of 6 in the issue did not have the two sides of each clip.

**Method.** Each pose starts from the first key of the coast clip of that GLB. The hips, the spine and the head turn about the world axes. Each skate and each wrist is solved with the two-bone IK of the game (`src/render/foot-ik.js`), and each boot keeps the pitch of the coast clip. Thus each of the five bodies gets its own keys: `nia/skater.glb`, `nia/skater-1024.glb`, `nia/hero/skater.glb`, `marcus/skater.glb` and `marcus/skater-1024.glb`. The largest distance between a skate and its target is 0.0 mm in each clip. The script adds float buffers: one hips translation track and 65 rotation tracks for each clip, as the ATL Rydin clip of Nia. The meshes, the skin and the textures keep their bytes. `scripts/assets/pack-skater-transfer.mjs` packs the two desktop players again. Before the change, the pack script gave the same bytes as the files in `main`.

The palms are at a fixed distance from the center of the skater (wrist 0.28 m), because the body stops 0.3 m from a wall (`SKATE.bodyRadius`). The first keys put the hand 0.45 m to the side, and it went into the wall in the lab.

**Sizes.** Each GLB is under 10 MB.

| File | Before | Now | Clips |
|---|---:|---:|---:|
| `nia/skater.glb` | 2,545,588 | 2,692,976 | 41 |
| `nia/skater-1024.glb` (phone) | 2,095,632 | 2,243,024 | 41 |
| `nia/hero/skater.glb` | 8,081,324 | 8,228,920 | 41 |
| `nia/hero/skater-transfer.glb` (desktop) | 4,848,980 | 4,932,316 | 41 |
| `marcus/skater.glb` | 9,823,472 | 9,973,956 | 45 |
| `marcus/skater-1024.glb` (phone) | 2,464,888 | 2,614,660 | 45 |
| `marcus/skater-transfer.glb` (desktop) | 5,304,796 | 5,393,124 | 45 |

`marcus/skater.glb` is 26,044 bytes under 10,000,000 bytes. The browser does not download it: the game loads `skater-transfer.glb`. A next clip on that file needs a smaller track format or a clip file of its own. With Brotli quality 4, the files that the game loads grow by 10,715 bytes to 33,941 bytes (0.010 MiB to 0.032 MiB). The last recorded first-frame download of the phone Marcus was 4.22 MiB against the cap of 4.3 MiB (`docs/perf/561/README.md`), so the estimate is 4.25 MiB. `npm run perf:first-frame` did not run.

**Clip choice** (`src/render/skater-response.js`, `src/render/skater-anim.js`):

| State or event | Before (2026-12-19) | Now | A model with no response clip |
|---|---|---|---|
| Wall slide, on the ground, a wall of 1.2 m or more | The carve clip away from the wall | `wall_slide_left` or `wall_slide_right`, for the slide and 0.25 s after it | The carve clip, as before |
| Wall slide at a lower wall (a ledge, a planter) | The carve clip | The carve clip. The hand of the clip is at shoulder height. | The carve clip |
| Glance off a street prop | The carve clip of the side of the turn, 0.4 s | `glance_left` or `glance_right`, 0.4 s | The carve clip |
| Bonk on the ground, 1.5 m/s or faster | `land` (to 3 m/s) or `land_stumble` | `bonk`. It holds 0.45 s. | `land` or `land_stumble` |
| Hard landing | `land`, 1.4 times slower | `land_hard`. It holds 0.6 s. The stretch of Marcus (`rail-motion.js`) stays. | `land`, 1.4 times slower |
| Missed GRIND press | The focus face, 0.24 s | The focus face, and `rail_miss_left` or `rail_miss_right` for 0.4 s | The face only |

Decisions:

- `stepAnim(prev, state, dt, clips)` has a fourth argument: the set of the clips that the model can play now. A response clip that is not in the set gives its fallback (`RESPONSE_CLIPS`). The NPC bodies (`skater-npc.glb`) do not get the clips: an NPC does not use `stepAnim()`, and the clips cost download bytes.
- The wall height: the view (`skater-view.js`) takes the wall slide clip out of the set when the ground sampler gives less than 1.2 m, 0.55 m to the side of the skater (`wallIsTall()`). The sim state has no wall height. In the game on the greybox level, the north ledge (0.55 m) gives the lean and the north building gives the hand.
- The speed loss of a slide tick is not a brake. On a long frame (the software renderer, a slow device) the slow-down time of one frame reached `ANIM.brakeHold`, and the brake clip played at a wall slide. A frame with a slide or a glance event sets the slow-down time to 0. The first game run of this task showed the fault.
- The side of the missed rail comes from the sim: `grindMissed` is `{ id, side }`, with +1 for a rail on the left of the heading. This is the one edit in `src/sim/skate/`. It changes no movement and no score. With no side, the face alone responds.
- The clip names for a missed press start with `rail_`, not `grind_`. The view and the face read a `grind_` clip as a grind.
- Fades: `bonk` and `land_hard` are in the group `land` (in 0.05 s, out 0.25 s). The other 6 clips are in a new group `contact` (in 0.1 s, out 0.25 s), after the rules of the jump, the rails, the dances and the brake.
- The face: `land_hard` and `bonk` get the rough face of `land_stumble` (`face-anim.js`).
- `e2e/skater-anim.spec.js`: the clip sheet test has a limit of 180 s. With 41 and 46 screenshots, the default 30 s is too short on a software renderer (it stopped after about 23 clips).

Still open (no response at this time): the wall slide and the bonk in the air, in the backward ride and in a manual. The clips of this task face forward, and the backward ride turns the model.

Checks:

- Vitest, full suite (after the merge of `main` at 14c03d5): 262 files, 3682 tests passed, 1 skipped. `src/render/skater-response.test.js` has each row of the table for both rigs, with the clip in each GLB, and the same row for a model with no response clip. `src/sim/skate/missed-grind-694.test.js` has the side of the rail.
- Playwright (headless, software GPU), the specs that this task adds or touches: `e2e/skater-responses.spec.js` (2 passed: the lab sheet with each response clip at a weight over 0.9), `e2e/skater-response-game.spec.js` (new, 4 passed: the game page with real key presses), `e2e/skater-anim.spec.js`, the clip sheet tests (2 passed).
- Pictures: `e2e/__screenshots__/anim-107-{nia,marcus}-responses.png` (lab), `anim-107-{nia,marcus}-game-{bonk,wall-slide}.png` (game), and one sheet for each new clip in `assets/skaters/{nia,marcus}/clips/`.

Seen in the pictures: the palm is at the wall in the wall slide and in the bonk. The fingertips are at the ground in the hard landing. In the wall slide the shoulder is still near the wall or in it, as before this task. The game pictures are from behind and are small; the SKATE! banner covers Nia in her bonk picture.

## 2026-12-20 — The `land_hard` clip holds as long as a hard `land` (#107, #749)

**Problem.** The first version of the `land_hard` clip had a lock of 0.6 s (36 ticks). With the impact scale of Marcus (`rail-motion.js` `touchdown()`), the hold was 0.72 s. After the merge of `main` with #749, `e2e/rail-balance.spec.js:4` failed for Marcus with "Landing never released": the `hard` drop must go back to `coast` by tick 40, and a hard landing must stay shorter than a stumble from the same fall. PR 757 did not run that spec before.

**Decision.**
- The lock of `land_hard` is 0.42 s, the hold of a hard `land` (0.3 s × `hardStretch`). `hardClipHold(landLock, extra)` in `src/render/skater-response.js` (pure) gives the hold and the clip rate. It uses `landingHold()` of #749, so the impact scale of Marcus does not add to the hold. A hard landing has the same length with the clip and with the fallback.
- The clip keys did not change. The view plays `RESPONSE.hardSpan` (0.6 s) of the clip in the hold, thus at 1.43 times the key rate. The GLB files did not change.
- The limit of 40 ticks in the spec did not change.
- One assertion of the spec changed (owner decision, 2026-12-20): for a hard clean landing the hips are now lower than for a stumble, because the hand goes to the ground in `land_hard`. Before, the spec required the stumble to be the lower one. The stumble stays the longer one, and the stumble must stay lower than a hop.
- A bonk does not go through `touchdown()`. The clip `bonk` is in the group `land` for its fades and its lock, but it is not a touchdown: the sim keeps `landFall` after a landing, and a bonk from the jump clip could get the impact scale and the knee compression of that old fall.

**Measured** (`e2e/rail-balance.spec.js`, headless, software GPU), recovery ticks for `hop` / `hard` / `stumble`, Marcus, the two model sizes: 16 / 26 / 32. Before the correction: `hard` did not release in 40 ticks. Lowest hips of Marcus (desktop body): hop 0.787 m, hard 0.517 m, stumble 0.648 m. The Nia variant has no drop rows; its `land` / `land_stumble` rows are 20 / 26 ticks, without change.

Real skaters must review this tuning (AGENTS.md).

NOT verified: a person did not look at the faster `land_hard` in the game; a hardware GPU; the full Playwright suite; `e2e/skater-blend.spec.js`.
## 2026-12-20 — A test sets its tier and waits for the frame that shows the state. The IK cost limit uses the median (#713, #714, #747)

19 tests of the Metal run of 2026-12-20 that pass with SwiftShader. Report, numbers and methods: `reports/gpu-tests-713-714-747/`. No hardware GPU ran in this work: each "reproduced" is the hardware behavior with the software renderer.

**Cause 1: the test assumes the tier of a software renderer (#713).** `src/render/quality.js` gives the auto tier `low` to a software renderer and `high` to a hardware GPU. `e2e/settings.spec.js` expected `low`. The landmark and claim target tests gave no `quality=`, and their values are those of the low tier: 1 ring mesh, and a ring that is its band only. The high tier adds a fade cone to each ring: 1 more mesh, and 7 times more changed pixels than the band, most of them not the gold of the band.

- Decision: a test of the auto tier sets the renderer name (`e2e/renderer-name.js`). It does not use `quality=`, because a URL flag is a different source for the settings menu. One new test uses the name of the Metal run and checks the auto tier `high`.
- Decision: a test whose values are for one tier gives that tier in the address. `open()` in `e2e/landmarks.spec.js` adds `quality=low` when the test gives no tier; the desktop size of `e2e/claim-targets.spec.js` gives `quality=low`.
- Decision: the high tier of the rings has its own test (`S-4 on the high tier`, toon look). It measures the band alone with the limits of the low tier, then the band with the cone. `drawRings(hidden, { cones: false })` in the test hook draws the band alone.
- The game has no defect here. The band has the same gold share on the two tiers (0.64 and 0.62 at the Ponce de Leon bridge), and no ring pixel is red. An agent examined the high tier picture. No person examined it.
- The red pixels of `claim-targets.spec.js` on the high tier are skin pixels of the skater: the cone lights the skater who stands in the pad outline. No limit changed.

**Cause 2: the test reads a state before the frame that shows it (#713, #714).** Each view reads the game state one time in each drawn frame. With SwiftShader the page is always in a frame, so each read of a test waits for it. With a hardware GPU the page is idle between 2 frames, and a read at once sees the view of the frame before.

- `landmarks.spec.js:163` and `:358`: the spawn is in a find zone, so the ring view has 1 ring from the frame before the reset. Decision: the test waits for 1 drawn frame (`drawn()`). Reproduced with the held clock at 60 FPS and 0 frames between the reset and the read.
- `style-pass.spec.js:84` and `a11y.spec.js:178`: the test stopped the render in the task that first saw the results screen, so the teach card stayed under it. The load screen and the entry of the teach card are CSS fades of 0.35 s and 0.25 s. Decision: `settle()` in `e2e/a11y-helpers.js` waits for 2 drawn frames, for the end of each CSS transition and each CSS animation that has an end, and for the load screen to leave the page. Each render hold and each scan of the 2 specs calls it. Reproduced: the error text of the Metal run.
- `landmark-map.spec.js:105`: the pulse of a newly claimed icon draws over the icon for 0.7 s. Decision: the minimap and the full map give `state.pulsing`, the count of pulses that run, and the test waits for 0.
- `story-cards.spec.js:299`: the `close` event of the confirm dialog does the reset, one task after the dialog closes. Decision: the test waits for the status text "Progress reset.", as the desktop test does. The order in the game does not change: no player can see one task.
- No time wait replaces a time wait. Each new wait is a condition.

**Cause 3: the governor test read the page during a reload (#747).** With `?govbudget=1` on pbr lite, no pixel ratio rung can reach the budget, so `nextRung()` goes to the toon look at the first step. That step is a reload (#246), on each renderer: 4.5 s after the start at 60 FPS, and 7.9 s after the ready state with SwiftShader. The test passed with SwiftShader only when no read came during the reload.

- Decision: `e2e/phone-tier.spec.js:53` gives `look=toon`. The toon ladder has the pixel ratio rungs and no look rung. The assertion on `pixelRatio` stays, and the test also checks that the page did not load again. `e2e/pbr-lite.spec.js` tests the step to the toon look.
- Reason for not `lookdown=0`: without the look rung, pbr lite uses `GOVERNOR`, which ignores each frame longer than 250 ms. A SwiftShader frame of pbr lite is longer, so the rung then never changes on a computer with no GPU.

**The IK cost (#714).** `__lab.ikCost()` gave the mean of 300 frames. The mean follows each stop of the page by the scheduler (1.07 ms in 1 of 3 Metal runs, at a load average near 18). Decision: the lab gives `{ count, mean, median, max }` (`src/viewer/cost-stats.js`, pure), and the test compares the median with the same 1 ms limit. The limit does not change. The cost is CPU time, so a slow CPU can be over the limit with no load: see the report.

**`a11y.spec.js:217`.** No change. It passed in the Metal run of 2026-12-20, and the keyboard path of the test reaches `#settings-version` on the high tier with SwiftShader. The cause of the 2 failures of 2026-12-18 and 2026-12-19 was not found.

## 2026-12-27 · Deterministic ledge approach (#766)

**#766.** On Metal the original keyboard release could land at 0.358 rad and miss the ledge. At a held 60 Hz, releasing on the first step above 0.35 reached 0.370 and still missed. Releasing above 0.4 reached 0.421 and hit the ledge with Nia at x −9.52, z −6.33. Use the game's 60 Hz capture clock with real W/A keys, step to each heading and contact, and check that the lean starts before the end of the ledge. Preserve the subsequent hand slide, no-brake and wrong-side assertions. Gameplay and clip selection are unchanged.

## 2026-12-27 · Phone car geometry (#765)

The parked-row test could measure 1,840 triangles from temporary kit cars while GLBs were loading. With 14 GLB cars, the same view measured 41,630. Wait for the model view and check the number of GLB cars before enforcing the existing limit of fewer than 15,000 triangles. Keep the counter for all cars in the distance bands, including cars behind the camera.

Use the resolved quality tier for the loader and renderer. On phone, keep the animated wheels below 18 m, show the existing textured static model from 18 to 80 m, then use the kit to the original draw distance. This gives up middle-distance wheel motion. The nearest rig, vehicle population, lamps, traffic rules and collision bodies stay intact. Low and high keep the original distance thresholds. Automatic and saved phone and low settings now skip the 1024 px model just like explicit tier selections.

## 2026-12-27 · Wait for Controls to release focus before reopening Settings (#713)

In a Chromium Metal replay of Escape then O, Controls closed at 8173 ms. Its hidden button still received O at 8188 ms and lost focus at 8196 ms. The dialog stops key propagation, so Settings stayed closed. Wait for focus to leave Controls and check the reopened modal owns focus before testing every Tab stop. This is a test change. Rapid keys during native focus transfer can still be swallowed.

## 2026-12-27 · Landmark banner timing and draw calls (#764, #768)

- **#764.** The recorder uses the same requestAnimationFrame timestamp as the game. A frame may arrive before a fixed simulation step is due. While the banner is up, a stall longer than one step still fails. Keep the banner duration, movement and mean cadence checks.
- **#768.** In the synchronous drawRings test hook, measure renderer calls between each ring or cone mesh's before/after render callbacks and restore the hooks and visibility in finally. The high tier must yield 0 / 1 / 2 calls with neither, the band alone and both. The phone must yield 0 before a find and 1 for all five found spots. Late scenery and shadow passes outside those meshes cannot affect the result.

## 2026-12-27 · Wait for startup before counting skater choices (#769)

Wait for the game ready signal before counting skater buttons in the shell. Keep the two-button count, selection state, model and URL checks.

## 2026-12-27 · Wait for the landscape resize before restoring the portrait hint (#767)

Measure the 44 px OK target in the same snapshot as the portrait hint, starting at the first frame. After the 8 s dismissal, observe the actual landscape resize event before turning back. A hidden hint alone cannot prove a turn. Under heavy SwiftShader load the OK tap lost its eight-second window even without taking a picture, and a fullscreen check timed out too. Keep the live turn for the screenshot, then pause the game renderer and turn again for the taps. Browser resize, timers, touch and fullscreen stay active.

## 2026-12-28 · Separate the software-rendered startup deadline (#796)

Both production smoke jobs on dd14aca4 exceeded the 120 s test limit and the 90 s frame wait on retry. The same game bundle started on Metal. Allow 240 s for frame 31 and 300 s overall for this one software WebGL test, including the screenshot. Report elapsed time at navigation, frame 31, loader removal and screenshot completion. Keep the other deadlines, renderer, assertions and player performance budgets unchanged.

## 2026-12-27 · Reuse rigid skate transforms per contact probe (#714)

All three Nia runs on a534993e missed the strict 1 ms median on the loaded host. Her 1,408 wheel vertices inherit 28 relative position morph slots. Every delta on the wheels is zero, while the body still uses those channels. Check the mesh once and compute each rigid bone transform once per probe. Retain the original operation order, the live pose and world matrices, every rim sample, and the existing Three.js vertex path for blended weights or actual position morphs.

The 300-frame median over three focused Metal runs was 0.5 ms for Nia and 0.2–0.3 ms for Marcus. Both skaters’ blend, lean and foot contact sheets matched a534993e byte for byte. Keep the 1 ms check and the existing phone IK setting.

## 2026-12-27 · Reproduce the archived landmark sites (#740)

An isolated run with revision 7291ad4c reproduced assets/landmarks/sites.json byte for byte. Changing just the level back left modern terrain heights in the output. Restoring the old terrain module recovered all bridge decks. The building anchor still required its older placement dependencies. Regenerating with today's level would move the Ponce City Market model origin from 3.98 to 15.15 m while retaining its historic mesh.

Rebuild the authored recipe using the archived revision. Use the read-only --check to detect drift in either the stored recipe or the live projection, and --current to emit the live candidate separately. Revisit the known projection difference with a coordinated model and terrain review. The default rebuild requires local Git history. The check works in a shallow checkout. The prebuild step runs the check before Vite.

Follow the same loadLevel path as the game for the live projection. Reading raw level.json missed 445 North Avenue terrain samples and 289 around Freedom Parkway, with differences up to 4.09 m and 1.79 m respectively. The historical generator runs without loading any live modules or installed packages.

## 2026-12-27 · Separate held poses from continuous movement in the clip scorecard (#510)

The grind controller snaps to the rail before the visible approach ends. Wait at least 0.35 seconds on the rail before pausing for a held pose. Refilm all six affected grinds for a new panel. Verify the requested player file on both cameras, then replay the approach, hold and recovery independently. The [review procedure](characters/clip-scorecard/review-510.md) preserves the original scores and requires fresh judgments for changed exports. No gameplay code or player assets change.

Load a fresh skeleton before binding each dance mixer. Reusing the previous pose changed 71 of 128 measurement rows on 6f9ed649. The same inputs now give identical results in forward and reverse case order. Awards and returns to Coast stayed the same.

## 2026-12-27 — Wait for the expected Zone 3 art (#763)

A reset can leave every package idle until the next frame. Check for the specific packages visible at each stop to reach ready, then let active loads finish. Already prefetched packages qualify. Both the mesh inspection and the ride setup use the same condition. Keep the existing geometry checks and all four package assertions.

## 2026-12-27 — Preserve the source precision of thin Eastside surfaces (#762)

After the package readiness fix, the original Zone 3 corridor still had one flipped aggregate face. A 5 mm position grid can also move a joint across the paving or collapse a sawcut. Drawing paint higher cannot restore dropped triangles. Keep the source depth of the affected meshes and their supports in seven ride packages. Fourteen streams stay verbatim. For Inman paving, re-encode with no further position or UV quantization and 16-bit normals. The original streams cost 34,015,671 bytes on the #477 cold route. Repacking this one surface saves 37,381 Brotli bytes while preserving all 1,705 oriented triangles, vertex colors, positions and UVs. Use the existing compression policy elsewhere. Ground, collision geometry, test tolerances and the 34 MB cap stay unchanged.

The regression compares packed and authored triangle counts, pavement coverage, decal side and above/below counts. It preserves the six original Krog crossing samples under the sidewalk. The independent browser checks still measure maximum burial depth, the ordering of the joints and plates, and the mesh normals.

## 2026-12-28 · Separate trail cost from the Glen Iris building (#775)

Keep OpenCities in its separate trial build. Compare that build off/on/on/off
on the standard phone route, then verify the adapted tile at street level on
desktop and emulated phone. Reject comparisons with different streaming,
visible items or finishes. Keep the budget checks independent.

All 50,644 extra triangles in the historical pair came from four pedestrian
batches. Current main and all four study endpoints used 142 calls and 415,919
triangles, above both limits. The nearby phone views added 52 triangles with
equal calls. Keep existing limits and defaults. The host was busy and the
physical phone comparison remains open. See [the method and results](perf/775.md).

For #775, record package status in held views as well as timed rides. Reject missing or failed packages even when both sides match. A toon run must finish without browser errors and produce measured frames before it can serve as the control for a relative budget. These checks leave the game and budgets unchanged.

## 2026-12-27 · Crossing clearance and repeatable Eastside rides (#477, #647)

Walkers wait before entering a branch when a moving skater could turn into it. They skip new cheers in the opening and move into single file before a narrowing. Keep the same pool sizes, seeded draws, collision geometry and streets. The two waypoints beside the Alaska walk sign change only the scripted route.

Use the prescribed 7 m/s line for the pedestrian regressions and the actual controller for both skaters' route checks. Marcus uses his own steering inputs on the same side paths with the same expected finishes as Nia. Cold deployed rides, visibility and device performance still need separate measurements.

## 2026-12-28 — Five-view landmark evidence (#18)

Use a scripted sheet for the eight ride GLBs and the two market templates. Check each packed model against the production build and keep the source hashes and angles with the sheets. An isolated first LOD view covers silhouette and construction. The game camera and full-route checks cover visibility.

## 2026-12-28 — Repeat Eastside checks against a pinned deployment (#477)

Keep the existing Nia southbound Brotli 4 budget and the desktop frame-rate harness separate. The opt-in proof mode draws a fixed-clock ride in a fresh browser for each direction and skater. It records the route files by family and fails on missing art, incomplete samples, or a mismatched fallback. The deployed server needs only the built game. Branch inputs come from the matching planner. Keep the 75 m review stations plus the former Freedom pier, and cap each branch at three pictures. See [the route checks](route-proof.md).

## 2026-12-27 · Preview desktop skin repairs behind skinpreview=1 (#458, #459)

Keep the current players and #447 ceilings in place. The [desktop preview](characters/skin-strain/preview/README.md) fits the shoulders, cuffs, knees and shorts offline, adjusts response poses and corrects three Marcus leg rotations without retiming the clips. Recheck deformation on the decoded transfers because packing at eight-bit weight precision reintroduced shorts stretch on Marcus. Only his preview uses 16-bit weights. Both players pass the requested regional limits and the original baseline comparison. Marcus retains 21 legacy twist exceptions, so this is an opt-in review build. Phone and NPC models stay unchanged.

## 2026-12-28 — Compare rolling dance clips without changing the shipped players (#621, #623, #626)

Use an explicit player-only `dancetrial` URL option. The Jam variants (`jamgroove`, `jamstep`) use the existing rig sampler at load time. Each closes in two source beats, with low arms trailing a right then left transfer. Keep Marcus's loaded-foot blend, selectors and awards. The diagnostic `surf-source` skips only the generated Swag Surf replacement for comparison with #632. The normal wave still mirrors across two awards. No default change or external motion capture. See [the study](review/dance-trials.md) for source limits and review requirements.

### Cross Step (#627)

For `dancetrial=crisscross`, sample the existing crossing order. Increase the longitudinal stagger through overlap, lift the leading skate and open both arms for balance. Preserve the full stride when open and leave each rig's entry mechanism in place. Compare the four axle pairs and sixteen wheel pairs per tick. The compact sole band gives a proxy only.

### ATL Rydin (#586, #631)

The opt-in `dancetrial=atlrydin` straightens the recovering and supporting wheels without changing the authored push, approach, stride span or eight-count clock. Give Nia a small delayed shoulder turn. Keep Marcus's measured shoulder delay. #595 still needs permission and a skater's timing comparison.

### Swag Surf elbow check (#626)

At 100 BPM the generated desktop Nia wave reached 43.1 degrees off the anatomical elbow hinge (35 degree warning). The `swagsurf` trial rolls each upper arm toward the bend plane and cancels the rotation at the forearm. Retain the original sweep, stepping side, facial controls and wrist path. Keep the raw export, current wave and trial separate in the measurements. Marcus keeps #632.

### Cloud dance validation (#621, #623, #626, #627, #631)

Keep the trial opt-in. Start compensating Nia’s Surf arm roll at 0.42 radians to cover the Push blend. Share the Jam arm motion with the shoulders. Tune the crossing stagger and lift for each source, preserving compact Nia’s left lead and desktop Nia’s alternating lead. Compare 90 BPM Surf from Coast at 11 m/s on all arms of the study so the six beats and exit finish above idle speed. Keep the original gates. Neither desktop skin supplies shoulder weights at the 0.5 cutoff, so #447 coverage and reviewer approval remain pending.

For the #510 order check, load a new model and create a new view for each replay and each selector probe. Reusing a player across respawns changed the first approach pose, including bones without tracks on the target clip. Keep the parsed GLB cache and compare the unrounded samples by case key.

## 2026-12-28 · Opt-in trick motion review (#329, #658–675)

Use `trickpreview=1` to load a small set of replacement rotation tracks on the selected player. Desktop uses the #458/#459 skin preview, so use `skinpreview=1` alone as its control. The phone control keeps the original compact mesh. The preview leaves scoring, inputs, the controller, cached clips and NPCs alone. Removing the flag restores normal selection. [Review steps and limitations](characters/trick-preview.md).

The existing rail solver knows about narrow rails. The Greybox tube has a 50 mm radius, which the simulation discards when it prepares a spline. Carry that radius on the preview renderer's copy and aim transverse plates at the top of the tube, preserving the along-rail stride except for Unity. Centering both Unity boots can make them overlap. On a wide bar, give each Unity plate at least 13 cm along the rail on its own side of the skater origin. Keep the narrow control unchanged. The plate target alone cannot establish wheel or boot clearance.

In the preview, fade procedural arm lag and counter-twist with the grab weight. At full weight the fitted palms stay on the authored targets. Continue tracking the springs so the effects return on release. A manual balance-out reports `manualEnd` for one tick. Carry that event through multi-tick render frames and use the existing stumble recovery. Leave the simulation and default animation selection unchanged.

### #329, #663, #666 · Lengthwise skate on a wide rail

With trick preview enabled, use the loaded foot's rigid vertices to place the lengthwise skate against the side of a level wide tube during Soul and Royale. Ease the correction in near lock and release it early on dismount. Move the trailing Soul skate slightly backward to protect toe clearance. Keep the transverse plate target and the existing narrow-bar solution. A Frontside turn worsened plate penetration on exit and was rejected. The side correction leaves transverse wheel, frame and boot intersections unresolved.

## 2026-12-27 · Opt-in phone texture residency (#783, #784)

Enable `residency=1` only on Eastside PBR at phone quality when bitmap resizing is available. Omit the parameter to restore the previous loader. Use shared compressed bytes with matching sampler, UV and color settings to share one live texture across packages. Keep a 48 px preview and restore up to 1024 px nearby, with 8 m hysteresis and three concurrent decodes. Aim for 50 MiB of managed maps within the existing 400 MiB scene estimate. Maps on instanced street props use up to 512 px for color and 256 px otherwise. Distant surfaces and props can look softer, and returning abruptly can expose previews while detail loads. Leave geometry, authored signs, controls and collision alone.

Run `node scripts/residency-check.mjs` with `--peak`, `--views` and `--ride` separately, pointing DETAIL_URL at the production preview. The first samples the populated 11-stop trip including a return. The second matches poses, cameras and collision counts with the HUD visible on return. The last times a populated turn across the streaming boundary in both directions. Append `--effects` only for a build containing the four optional visual effects. The harness verifies those switches so an unsupported build cannot silently stand in for the study. Run `node scripts/residency-route.mjs` separately for the 2 km held-clock replay. The standard phone performance budget stays unchanged.

On Chromium 153 and Metal phone emulation, the 11-stop peak fell from 845.7 to 370.9 MiB and returned at 361.5 MiB with all 30 packages. The standalone continuous replay peaked at 379.3 MiB. A separate local build carrying the four study effects peaked at 844.6 MiB off and 369.9 MiB on, returning at 360.4 MiB. The phone and desktop captures matched positions, ground IDs and live collider counts. The images were captured after streaming settled. The return jump on the standalone build showed about 0.7 s between the first and last observed texture work. These are scene estimates on a desktop GPU. Actual device memory and transient image quality remain unverified.

## 2026-12-27 · Clear Eastside bridge columns from streets and sidewalks (#739)

Keep the authored bridge decks from #740. Select ground paths by segment distance. Checking vertices alone missed long sidewalks w741961718 and w1389689840 and would have placed four columns inside the 0.6 m clearance margin. Test the final positions against every non-deck strip in the current level, independently of the clearance filter.

Use 1 m stations for support pairs in both trail bridge LODs. Ralph McGill keeps four columns with at least 0.87 m clearance. North Avenue and Ponce have no clear pair and span the road without intermediate columns. Rebuild the Blender sources and the shared-map ride variants together. This changes scenery only. The North Avenue girder remains low above the road in the archived deck geometry. Vertical clearance needs a separate terrain and deck review.

## 2026-12-27 · Guide mural rewards (#223)

Reuse the three Eastside mural designs for 5, 10 and 13 claimed spots. Keep earned prints after a progress reset and read the existing outfits field so old saves carry over. The Guide uses the small atlas for previews and requests the full atlas on export to produce a 3:1 JPEG. Claiming a spot keeps its original score.

## 2026-12-27 — Made on the Eastside in Tour (#771, #772, #773)

Enable only with `?level=beltline&run=tour&mission=made-eastside` and the full map available. Reuse the three prepared landmark find zones, existing art and card sources. The gold destination points to a reachable approach, especially at Telephone Factory where the find point is on the trail. A visit stamps once per itinerary regardless of lifetime status or answer. Treat claims and their rewards independently. Keep questions in the paused map, give an active skate challenge priority, and store mission progress separately in the browser. No changes to world geometry or collision. Verify both viewports with `e2e/made-eastside.spec.js`.

If a required stop, prepared find zone or story source is unavailable, omit the itinerary for that load. Ordinary Tour remains available and saved stamps survive. A missing optional challenge hint only hides that hint.

Reset progress in Settings clears landmark finds, claims and run points. Keep mission stamps and answers until the player chooses “Ride the mission again” on the completed itinerary.

## 2026-12-27 · Keep the first Eastside lesson readable on touch screens (#298)

The Freedom Parkway banner covered the lesson and phone controls. Turning the phone back could also put TRICKS under SETTINGS. In portrait, keep the lesson beside the map and move the rotation hint and goal chips to the sides. On short screens put the discovery beside the skater and move SWITCH clear of the wheels. In landscape, fit the full discovery above the head and move the goal left of the wheels. This costs a smaller type size and more wrapping on small phones. Keep this arrangement through push and steer so the controls stay put as the banner fades. Recalculate the normal TRICKS position when the lesson changes, even if the viewport stays the same. Preserve the existing daylight title, intro, Settings, static card and skate physics.

The regression in `e2e/first-push.spec.js` checks the projected skater and HUD at opening, rotation, return and banner dismissal at six starting sizes. A touch drag checks that the steering hint clears the buttons at 360 px. On the 390 px title path it also checks the gap between TRICKS and SETTINGS when the jump lesson begins.

At 734 × 343 a full upward drag from rest obscured 21 px of the lesson. Move the resting stick 32 px lower during push and steer on short landscape screens. Keep the existing touch zone and place the pointer-transparent prompt over the stick when a player starts a drag higher up. Test the moving knob as well as the idle base.

## 2026-12-27 · Combine visible Eastside ground draws on phone (#785)

On the Eastside phone PBR follow view, `drawpack=1` alone enables batching and triangle trimming. The separate `residency=1` flag controls texture streaming. The budget benchmark uses both, while the crowd test also checks drawing with streaming off. Leave it off by default and skip far terrain, isometric views and incompatible tiles. Combine the static surface attributes once. Rebuild a single draw index from the existing visibility, layer and frustum decisions. Ground culling and the level retain their original tile handles. The batch uses the same material, shadow reception and depth settings. Neither collision nor streamed pavement reads its draw index. Preserve the renderer’s opaque tile order by projected sphere depth and object ID. Insertion order changed one pixel at Trail and one at Krog where surfaces shared a depth.

Use `node scripts/residency-check.mjs --views --drawpack` and `--peak --drawpack` against the production preview. Both sides enable residency. Five matched phone views saved 15 to 23 calls each without changing their triangle counts. Both 11-stop runs peaked at 370.9 MiB and finished at 361.5 MiB. Dense stops such as Ford Factory still exceeded 125 draws. Removing the flag restores separate tile draws.

## 2026-12-27 · Skip invisible ground and crowd triangles on phone (#786)

Keep this inside the opt-in Eastside phone PBR `drawpack=1` experiment. Add `trianglepack=0` to isolate the ground batching from #785. Reject a terrain triangle only when all three vertices lie outside the same frustum plane with a 5 cm margin. Leave asset detail, distance rules, streamed materials, overlays and simulation intact.

For posed pedestrian batches on the single-sample path without shadows, retain a triangle if any visible walker using that pose could cover a sample. Keep ambiguous edges and triangles at the eye plane. Restore original indices when a pose stops contributing or the pass is disabled. The CPU cost of coverage testing is a tradeoff for the geometry savings.

Run the focused `e2e/phone-crowd.spec.js` and the production `scripts/residency-check.mjs` views and peak checks with `--triangles`. All ten held frames in the local Metal test had identical RGBA samples. Five phone frames saved 69,908 to 122,872 triangles each. The desktop control retained its counts. This sample does not establish fidelity on every device or route.

## 2026-12-27 · Share Eastside skate surfaces and compress model downloads on phone (#787, #788)

Enable `leanphone=1` for the Eastside phone tier in PBR or toon. Leave it off by default. The player, traffic, walker and route samplers can share the 21,766 upward skate triangles. Store one grid of double-precision plane coefficients, preserving triangle order, normals and height ties. Keep each sampler’s own obstacles, sidewalks, bridges and ramps. Fall back to ordinary sampling for a different surface array or grid size.

Vite also emits gzip copies of the two existing phone skaters and seven pedestrian GLBs. The original model files and provenance stay in place. Request only the selected skater and the models already used by the active look. On unsupported browsers or a failed stream, retry the original GLB URL. This costs extra build storage and a fallback can lose the transfer savings. The initial player request uses the phone tier prediction before WebGL is available.

Run `node scripts/phone-memory-equivalence.mjs` after the build. All nine files decoded byte for byte. Player, traffic, walker and route checks matched at 53,328 positions each, including 28 route stops and 14,451 route candidates. Run `node scripts/residency-check.mjs --views --leanphone` and `--peak --leanphone` against the production preview. The 12 desktop and phone pairs matched camera, skater, ground and collider state. The populated 11-stop trip peaked at 370.9 MiB on both sides. Ford still reached 185 draws and about 539,000 triangles outside the standard benchmark.

Check the unmodified 15-second `scripts/perf.mjs` phone benchmark with both looks and `docs/perf/budget.json`. Use `&residency=1&drawpack=1` on both sides, adding only `&leanphone=1` for the candidate. In local Chromium 153 on Metal, the control exceeded heap in both looks and PBR transfer limits. All three enabled passes met all standard caps. PBR heap fell from 127.6 to 70.1–78.2 MB and toon from 105.8 to 51.8–73.0 MB. PBR transfer fell from 4.48 to 3.87 MB before first frame and 13.53 to 12.32 MB overall, including 0.97 MB JS. Toon fell from 6.05 to 5.44 MB overall. PBR mean frame time was 16.7 ms off and 16.7–17.9 ms on, p95 16.7 ms off and 16.7–16.8 ms on. Toon mean and p95 held at 16.7 ms. These measurements cover phone emulation on a shared host. Physical phone performance remains unverified.

A separate startup diagnostic collected garbage after 120 frames and asset readiness. Retained JS heap fell from 92.6 to 48.7 MiB for PBR and 86.3 to 41.5 MiB for toon. Buffer backing storage rose by about 2.4 MiB. Both sides had 45 walkers, 68 moving cars and 450 parked cars. PBR retained three near walkers plus 42 baked walkers with eight frames and 1,222,088 vertices. No collection was forced during the benchmark.
