# Eastside Trail world baseline

Recorded December 4, 2026. This is the reference ride for the [world roadmap](../../docs/games/2026-12-03-skate-atl-world-roadmap.md). It follows the current local Vite development comparison, including the Blender detail through the Ralph McGill bridge. The footage ends at the mapped Krog District trail access just past Irwin Street.

The video starts at the Ponce comparison spawn. The normal Eastside Trail level starts **1,025 m south of that point**, just north of Freedom Parkway. The production level currently uses the geodata-derived art there. The Freedom Parkway package in the roadmap includes the normal spawn and its first skate line. [Normal level opening view](normal-eastside-spawn.jpg)

- [Continuous ride with full push strokes](ponce-to-krog-smooth-replay.mp4) · 4:12, 30 fps
- [13-second push cadence comparison](nia-push-cadence-comparison.mp4) · the first 101 m in the original and corrected recordings
- [Original baseline ride](ponce-to-krog-baseline.mp4) · 4:16, 30 fps
- [Route map](route-map.png) · distances from the Ponce replay start along the baked trail centerline
- [Bridge and skatepark connector screenshots](bridge-and-park-checks.jpg) · both bridge directions and the Willoughby Way turn
- [Replay inputs, route coordinates, and skate-object inventory](replay.json) · `rides.south`, `rides.north`, `rides.park`, and `rides.perf`
- [Chromium verification](browser-verification.json) · endpoint, ground strip, camera and skater checks

## Where to look in the original video

| Time | Location |
| --- | --- |
| 0:00 | Ponce City Market and The Shed |
| 0:22 | North Avenue bridge approach |
| 0:52 | Angier Springs junction |
| 1:27 | Ralph McGill bridge, with the historic deck beside the trail |
| 1:52 | Willoughby Way turn toward the skatepark |
| 2:12 | Freedom Parkway underpass |
| 3:00 | North Highland area |
| 3:44 | John Wesley Dobbs area |
| 4:10 | Irwin Street crossing |
| 4:15 | Krog District trail access |

## Nia’s replay cadence

The original replay toggled the push input whenever speed crossed its target. In the first 13 seconds, Chromium sampled 123 animation clip switches as Nia flickered between push and coast. The revised replay lets the current push stroke finish before coasting. It sampled 26 switches over the same time, and both versions covered about 101 m. The correction is in the scripted replay planner. The player’s controller and Nia’s source animations are shared by both recordings. [Replay and checkpoint timings](smooth-replay.json)

## Ride checks

- **Southbound.** Chromium completed the continuous 2.046 km run on the game’s fixed 60 Hz simulation. No respawns or falls. The skater remained in frame at all 7,678 captured samples. The end position matched the pure simulation to within 1 cm.
- **Northbound.** A separate replay made it back from Krog to within 0.13 m of the Ponce start along the trail. No respawns or falls. The southbound view shows where bridge detail gives way to the default trail surface. The reverse view shows how much of the railroad deck can be seen on approach.
- **Willoughby Way connector.** The slower scripted ride turned from the trail onto the mapped paved access (`w1431135526`) and finished 70.6 m along the connector with no respawns or falls. The scripted approach briefly ran onto the ground off the trail before the turn. The connector is playable in the current build and visually easy to miss from the main trail. The [official park page](https://beltline.org/parks-trails/thomas-taylor-memorial-skatepark/) identifies Willoughby Way as the park access.

## First-block skate objects

The normal level derives 22 bench ledges and 194 curb ledges from mapped features. Using the existing 175 m comparison from Ponce to the North Avenue approach as the audit boundary, none of these ledges fall within 35 m of the trail centerline along that stretch. The level has zero authored rails and ramps. That leaves the playable-block placement work open: choose six photo- and map-backed grindable features and a ramp in the Ponce block, then verify a single lap reaches three grindables under normal input. [Placement rules and source IDs](../../src/level/geo/grindables.js) · [M1-04 acceptance criteria](https://github.com/William-Hill/atl-arcade/issues/14)

## Performance baseline

Measured the same 22-second, 163 m run across Ralph McGill in normal production and the Blender development comparison. Each run used native browser animation frames with the governor off. Chromium ran on an M4 Max with ANGLE Metal. The phone rows use a landscape Pixel 7 viewport and the game’s phone tier on the same Mac. [Timings and draw counts](rolling-performance.json)

| Render tier | Game build | Median FPS | p95 frame time | Median draw calls | Median triangles |
| --- | --- | ---: | ---: | ---: | ---: |
| Desktop high | Production | 59.9 | 16.7 ms | 236 | 942,384 |
| Desktop high | Blender comparison | 59.9 | 16.8 ms | 485 | 1,582,186 |
| Emulated phone | Production | 59.9 | 16.8 ms | 50 | 191,989 |
| Emulated phone | Blender comparison | 59.9 | 16.8 ms | 97 | 339,390 |

The Blender comparison downloaded all six detail assets (32.27 MB) before the ride. The separate production cold-load check transferred 5.45 MiB on the 9 Mbps, 60 ms emulated connection with 4× CPU throttle. It reached first game frame at 7.4 seconds and skater-ready at 7.8 seconds on a busy host. Those timings are a single baseline sample. Physical-phone FPS, cold-load time, and thermal behavior still need measurements before setting production budgets. [Cold-load check](production-cold-load.json)

The default scene already includes 40 trail and sidewalk NPCs, five animated skaters, 455 parked cars, and 54 moving cars across the map. A 12-second production ride from the normal spawn held 59.9 median FPS and 16.7–16.8 ms p95 across four Apple M4 Max Chromium samples with population on and off. It went from 208 to 244 median draw calls on desktop and 47 to 56 on the emulated phone tier. In the populated phone-tier sample the peak drawn counts were 19 trail and sidewalk NPCs, two animated skaters, and 15 cars. For the held-key motion control, 120 samples after the first second remained on Nia’s push clip. [Spawn population and input checks](spawn-population-performance.json)

## First location package

The mapped bridge south landing is at **709.5 m** and the paved Willoughby turn is at **899.0 m**. Starting from the latest replay’s **700.5 m** finish gives the next package about **199 m** of main trail plus the connector mouth. The southbound picture shows the material seam after the bridge. The park check shows where a distinct entry, signs, and a clear view across the verge would help players see the turn. Use those shots and the current ride as the reference for the next photo-referenced pass.
