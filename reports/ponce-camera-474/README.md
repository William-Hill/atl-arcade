# Ponce chase camera: the next skate feature (#474)

Made by `e2e/ponce-camera.spec.js` on December 9, 2026. Headless Chromium, SwiftShader (a software GPU), the toon look. The rides are in `e2e/ponce-camera-rides.js`: the pure simulation plans each input script and the page replays it tick for tick.

## The problem

The follow camera is behind the skater, on her heading. On a straight approach the skater is between the camera and the rail, so her body covers the rail. In the pure simulation the body covers the rack rail from 8.2 m to the snap on a wide screen (16:9), and from 10.9 m on a tall screen (393 x 852). On a tall screen a carve also puts the rail out of the narrow frame for a short time.

## The change

The camera turns a small angle around the skater (the lead, 0.42 rad at most, 0.7 rad/s at most). The lead shows the next rail, ledge or ramp at one side of her, or brings it back into the frame. The lead uses the wall ray, the fence and the tree volumes: it does not go to a side where the camera is blocked. The lead is 0 with reduced motion, on vert, while the player turns the camera, and while a wall swings the camera. `?camlead=0` turns the lead off.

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

The approach window is the set of frames with the object of the ride as the next feature, 2.5 m or more ahead, within 0.6 rad of the heading, with the skater on the ground. "Clear" is the part of those frames where the player sees one half or more of the object: in the frame and not behind the body of the skater (a box 0.7 m wide and 1.7 m high). "In frame" does not include the body test. The test samples 11 points on each object.

### Desktop tier (`quality=high`)

| Ride | Clear, before | Clear, #474 | Clear, reduced motion | In frame, before | In frame, #474 | Largest lead (rad) | Frames with a blocker on the camera ray (before / #474) | Frames with the camera past a blocker |
|---|---|---|---|---|---|---|---|---|
| approach | 63% | 100% | 65% | 100% | 100% | 0.398 | 24 / 15 | 0 |
| carve | 97% | 97% | 94% | 100% | 100% | 0.137 | 15 / 15 | 0 |
| ramp | 49% | 100% | 49% | 100% | 100% | 0.403 | 0 / 0 | 0 |
| slowTurn | 100% | 100% | 100% | 100% | 100% | 0.407 | 0 / 0 | 0 |
| reverse | 67% | 100% | 65% | 100% | 100% | 0.398 | 25 / 16 | 0 |
| turnBack | 91% | 100% | 91% | 100% | 100% | 0.403 | 9 / 0 | 0 |

### Phone tier (`quality=phone`)

| Ride | Clear, before | Clear, #474 | Clear, reduced motion | In frame, before | In frame, #474 | Largest lead (rad) | Frames with a blocker on the camera ray (before / #474) | Frames with the camera past a blocker |
|---|---|---|---|---|---|---|---|---|
| approach | 51% | 97% | 51% | 100% | 100% | 0.288 | 0 / 3 | 0 |
| carve | 88% | 94% | 85% | 94% | 100% | 0.409 | 2 / 3 | 0 |
| ramp | 31% | 100% | 31% | 100% | 100% | 0.39 | 0 / 0 | 0 |
| slowTurn | 92% | 98% | 92% | 92% | 98% | 0.404 | 0 / 0 | 0 |
| reverse | 50% | 97% | 50% | 100% | 100% | 0.289 | 0 / 2 | 0 |
| turnBack | 36% | 75% | 38% | 90% | 94% | 0.402 | 0 / 0 | 0 |

The full numbers are in `metrics-desktop.json` and `metrics-phone.json`.

Results:

- The lead shows the rail and the ramp on the straight approaches: 63% to 100% (desktop) and 51% to 97% (phone) for the rail, 49% to 100% and 31% to 100% for the ramp.
- With reduced motion the lead is 0 on each frame. The numbers are those of the camera before #474. The rail stays in the frame, but the skater covers it on a straight approach.
- The camera was not past a wall, the fence or a tree volume on any frame. The camera was not below the skater, and the skater was on the screen on each frame.
- The end position, the skate events, the counts and the combo of each ride are equal for the three camera variants. For the rides with no grind, the end position is also equal to the pure simulation (0.01 m).
- The phone turnBack ride has 75%: after the U-turn the camera must go from one side of the skater to the other side, and the rail goes behind her for a short time.
- The carve rides have short times (0.15 s) where the rail goes behind the skater as she swings across the line. The lead does not follow each swing.

## The pictures

One picture for each ride and variant, from the follow camera, with the object 5 m ahead: `<tier>-<ride>-<variant>.jpg`. `base` is before, `lead` is #474, `reduced` is #474 with reduced motion. Examples: `desktop-approach-base.jpg` and `desktop-approach-lead.jpg`; `phone-ramp-base.jpg` and `phone-ramp-lead.jpg`.

## Not verified

- No physical phone. The phone tier is the iPhone 15 emulation of Playwright with `quality=phone`.
- No person played. The rides are scripts.
- A hardware GPU and the pbr look. On the software GPU each frame has about 5 simulation ticks, so each ride has 50 to 71 camera samples.
- Features other than the 7 skate objects of the first Ponce block. The camera does not lead to the curbs and benches of OpenStreetMap.

## A finding outside #474

On the page, the speed on the rack rail is 0.14 m/s less than in the pure simulation of `e2e/skate-objects-ride.js` (5.87 m/s and 6.01 m/s at tick 175 of the approach ride). The difference starts at the snap. It is the same with and without the lead. The test compares the grind ride across the camera variants, not with the pure simulation.
