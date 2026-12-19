# Ponce chase camera: the next skate feature (#474)

Made by `e2e/ponce-camera.spec.js` on December 19, 2026 (first version: December 9, 2026). Headless Chromium, SwiftShader (a software GPU), the toon look. The rides are in `e2e/ponce-camera-rides.js`: the pure simulation plans each input script and the page replays it tick for tick.

## The problem

The follow camera is behind the skater, on her heading. On a straight approach the skater is between the camera and the rail, so her body covers the rail. In the pure simulation the body covers the rack rail from 8.2 m to the snap on a wide screen (16:9), and from 10.9 m on a tall screen (393 x 852). On a tall screen a carve also puts the rail out of the narrow frame for a short time.

## The change

The camera turns a small angle around the skater (the lead, 0.42 rad at most, 0.7 rad/s at most). The lead shows the next rail, ledge or ramp at one side of her, or brings it back into the frame. The lead uses the wall ray, the fence and the tree volumes: it does not go to a side where the camera is blocked. With reduced motion the lead is slow (0.25 rad/s at most; owner decision of December 19, 2026). The lead is 0 on vert, while the player turns the camera, and while a wall swings the camera. `?camlead=0` turns the lead off.

## The rides

| Ride | Line |
|---|---|
| approach | Straight at the rack rail from 15 m, then the grind. |
| carve | The same line with an S carve (steer 0.7, a period of 1.6 s). |
| ramp | Straight over the access ramp from 12 m. |
| slowTurn | 2 m/s, from 6 m at the side of the rail line, a turn to the rail. |
| reverse | The approach line with a switch to ride backward at tick 30. |
| turnBack | Away from the rail, a U-turn, and back to the rail. |

Each tier plays the rides three times: before (`?camlead=0`), with the lead (#474), and with the lead and `prefers-reduced-motion: reduce`.

## The numbers

The approach window is the set of frames with the object of the ride as the next feature, 2.5 m or more ahead, within 0.6 rad of the heading, with the skater on the ground. The test counts each tick one time. "Clear" is the part of those frames where the player sees one half or more of the object: in the frame and not behind the body of the skater (a box 0.7 m wide and 1.7 m high). "In frame" does not include the body test. The test samples 11 points on each object.

### Desktop tier (`quality=high`)

| Ride | Clear, no lead | Clear, lead | Clear, reduced motion | In frame, no lead | In frame, lead | Largest lead (rad) | Largest lead, reduced motion (rad) | Frames with the camera past a blocker | Frames with the skater off the screen |
|---|---|---|---|---|---|---|---|---|---|
| approach | 38% | 100% | 94% | 100% | 100% | 0.404 | 0.368 | 0 | 0 |
| carve | 69% | 81% | 69% | 100% | 100% | 0.236 | 0.1 | 0 | 0 |
| ramp | 56% | 100% | 100% | 100% | 100% | 0.403 | 0.369 | 0 | 0 |
| slowTurn | 100% | 100% | 100% | 100% | 100% | 0.408 | 0.402 | 0 | 0 |
| reverse | 38% | 100% | 94% | 100% | 100% | 0.404 | 0.369 | 0 | 0 |
| turnBack | 72% | 100% | 100% | 100% | 100% | 0.409 | 0.394 | 0 | 0 |

### Phone tier (`quality=phone`)

| Ride | Clear, no lead | Clear, lead | Clear, reduced motion | In frame, no lead | In frame, lead | Largest lead (rad) | Largest lead, reduced motion (rad) | Frames with the camera past a blocker | Frames with the skater off the screen |
|---|---|---|---|---|---|---|---|---|---|
| approach | 0% | 100% | 100% | 100% | 100% | 0.405 | 0.371 | 0 | 0 |
| carve | 47% | 47% | 33% | 100% | 100% | 0.327 | 0.137 | 0 | 0 |
| ramp | 34% | 100% | 97% | 100% | 100% | 0.396 | 0.351 | 0 | 0 |
| slowTurn | 100% | 100% | 100% | 100% | 100% | 0.403 | 0.402 | 0 | 0 |
| reverse | 0% | 100% | 100% | 100% | 100% | 0.405 | 0.361 | 0 | 0 |
| turnBack | 36% | 85% | 81% | 88% | 96% | 0.403 | 0.391 | 0 | 0 |

The full numbers are in `metrics-desktop.json` and `metrics-phone.json`.

Results:

- The lead shows the rail and the ramp on the straight approaches: 38% to 100% (desktop) and 0% to 100% (phone) for the rail, 56% to 100% and 34% to 100% for the ramp.
- With reduced motion the slow lead shows them also: 94% (desktop) and 100% (phone) for the rail, 100% and 97% for the ramp. Before December 19 the lead was 0 with reduced motion, and the numbers were those of the "no lead" column.
- The phone turnBack ride has 85% with the lead. Before the turn-back fix of #636 came to `main`, the lead went back behind the skater after the U-turn (57% in a run of the same day with no fix).
- The carve rides are the weak case: 81% (desktop) and 47% (phone) with the lead, and 69% and 33% with reduced motion. On the phone tier the slow lead is lower than no lead on this ride (33% and 47%, a difference of 2 samples). The rail goes behind the skater as she swings across the line, and the lead does not follow each swing. Each carve window has 15 or 16 samples, so one sample is 6% to 7%.
- The camera was not past a wall, the fence or a tree volume on any frame. The camera was not below the skater, and the skater was on the screen on each frame. Before December 19 the carve ride had one frame with the skater off the screen on each tier: the ride ends below a low tree crown, and the crown volume pulled the camera on her.
- The end position, the skate events, the counts and the combo of each ride are equal for the three camera variants. For the rides with no grind, the end position is also equal to the pure simulation (0.01 m).
- `src/render/follow-camera-ponce.test.js` replays the same rides at 60 Hz with no browser. Its numbers are different from this table, because the page has about 5 ticks for each frame and does not reset the camera between rides.

## The pictures

One picture for each ride and variant, from the follow camera, with the object 5 m ahead: `<tier>-<ride>-<variant>.jpg`. `base` is `?camlead=0`, `lead` is #474, `reduced` is #474 with reduced motion. Examples: `desktop-approach-base.jpg` and `desktop-approach-lead.jpg`; `phone-ramp-base.jpg` and `phone-ramp-lead.jpg`.

## Not verified

- No physical phone. The phone tier is the iPhone 15 emulation of Playwright with `quality=phone`.
- No person played. The rides are scripts.
- No person with motion sensitivity reviewed the slow lead of reduced motion.
- A hardware GPU and the pbr look. On the software GPU each frame has about 5 simulation ticks, so each ride has 50 to 71 camera samples.
- Features other than the 7 skate objects of the first Ponce block. The camera does not lead to the curbs and benches of OpenStreetMap.

## A finding outside #474

On the page, the speed on the rack rail is 0.14 m/s less than in the pure simulation of `e2e/skate-objects-ride.js` (5.87 m/s and 6.01 m/s at tick 175 of the approach ride). The difference starts at the snap. It is the same with and without the lead. The test compares the grind ride across the camera variants, not with the pure simulation.
