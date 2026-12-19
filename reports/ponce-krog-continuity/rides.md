<!-- Made by scripts/zones/ponce-krog-report.mjs from results.json. Do not edit. -->

# Rides and locations

Commit `8c8a73b01a25b5338c5e4fbe05e3e79648a36323`, run on 2026-12-19. Renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` (a software renderer: this cloud machine has no real GPU). Query: `?level=beltline&run=free&quality=phone&look=pbr&skater=nia&mute=1&governor=0&npcseed=1&skaters=1`. Player: nia. Population: crowd 40, pedestrians 45, moving cars 68, parked cars 450, NPC skaters 5.

The clock is stepped at 12 frames for each second of game time (5 sim ticks for each frame). The ride runs in a 320 x 180 viewport. Each picture is the game canvas (no HUD) at 640 x 360. Positions are local meters (x east, y up, z south). The heading is the yaw in degrees.

Rides for each revision: `197bc076` 4, `8c8a73b0` 73, `79aeb22f` 6. The `run` field of each ride in `results.json` has its revision and its date.

## Rides

| Ride | Group | Game time (s) | Distance (m) | Bonk ticks | Slide ticks | Falls | Respawns | Crowd bumps | End error (m) | Frames with the skater out of view | Game time for each wall second (%) | Result | Pictures |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| `south` | main | 231.8 | 2043.7 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 56 | CLEAN | 29 (see below) |
| `north` | main | 229.6 | 2043.8 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 52 | CLEAN | 29 (see below) |
| `turn--670` | turn | 20.3 | 74.1 | 0 | 0 | 0 | 0 | 0 | 0.11 | 1 | 51 | CLEAN | [start](shots/turn--670-start.jpg) · [turn](shots/turn--670-turn.jpg) · [end](shots/turn--670-end.jpg) |
| `turn--275` | turn | 20.7 | 87.8 | 0 | 1 | 0 | 0 | 0 | 82.10 | 0 | 79 | **BREAK** (short) #725 | [start](shots/turn--275-start.jpg) · [turn](shots/turn--275-turn.jpg) · [end](shots/turn--275-end.jpg) |
| `turn-195` | turn | 20.8 | 74.8 | 0 | 0 | 0 | 0 | 0 | 0.21 | 0 | 58 | CLEAN | [start](shots/turn-195-start.jpg) · [turn](shots/turn-195-turn.jpg) · [end](shots/turn-195-end.jpg) |
| `turn-470` | turn | 20.9 | 74.7 | 0 | 0 | 0 | 0 | 0 | 0.24 | 0 | 64 | CLEAN | [start](shots/turn-470-start.jpg) · [turn](shots/turn-470-turn.jpg) · [end](shots/turn-470-end.jpg) |
| `turn-760` | turn | 20.7 | 74.6 | 0 | 0 | 0 | 0 | 0 | 0.14 | 0 | 69 | CLEAN | [start](shots/turn-760-start.jpg) · [turn](shots/turn-760-turn.jpg) · [end](shots/turn-760-end.jpg) |
| `ralph-deck` | turn | 24.3 | 93.0 | 0 | 0 | 0 | 0 | 0 | 0.25 | 0 | 64 | CLEAN | [start](shots/ralph-deck-start.jpg) · [turn](shots/ralph-deck-turn.jpg) · [end](shots/ralph-deck-end.jpg) |
| `turn--670-carve` | turn | 19.7 | 81.9 | 0 | 0 | 0 | 0 | 0 | 0.96 | 0 | 49 | CLEAN | [start](shots/turn--670-carve-start.jpg) · [middle](shots/turn--670-carve-middle.jpg) · [end](shots/turn--670-carve-end.jpg) |
| `turn--275-carve` | turn | 20.3 | 83.4 | 0 | 1 | 0 | 0 | 0 | 0.94 | 0 | 63 | CLEAN | [start](shots/turn--275-carve-start.jpg) · [middle](shots/turn--275-carve-middle.jpg) · [end](shots/turn--275-carve-end.jpg) |
| `turn-195-carve` | turn | 20.6 | 83.5 | 0 | 0 | 0 | 0 | 0 | 0.96 | 0 | 61 | CLEAN | [start](shots/turn-195-carve-start.jpg) · [middle](shots/turn-195-carve-middle.jpg) · [end](shots/turn-195-carve-end.jpg) |
| `turn-470-carve` | turn | 20.4 | 82.8 | 0 | 0 | 0 | 0 | 0 | 0.95 | 0 | 67 | CLEAN | [start](shots/turn-470-carve-start.jpg) · [middle](shots/turn-470-carve-middle.jpg) · [end](shots/turn-470-carve-end.jpg) |
| `turn-760-carve` | turn | 20.4 | 83.1 | 0 | 0 | 0 | 0 | 0 | 0.98 | 0 | 71 | CLEAN | [start](shots/turn-760-carve-start.jpg) · [middle](shots/turn-760-carve-middle.jpg) · [end](shots/turn-760-carve-end.jpg) |
| `1-approach` | side 1 | 21.4 | 127.1 | 0 | 0 | 0 | 0 | 0 | 0.04 | 0 | 44 | CLEAN | [start](shots/1-approach-start.jpg) · [middle](shots/1-approach-middle.jpg) · [end](shots/1-approach-end.jpg) |
| `1-return` | side 1 | 20.9 | 114.8 | 0 | 0 | 0 | 0 | 0 | 0.08 | 0 | 53 | CLEAN | [start](shots/1-return-start.jpg) · [middle](shots/1-return-middle.jpg) · [end](shots/1-return-end.jpg) |
| `1-comparison` | side 1 | 10.7 | 73.9 | 0 | 0 | 0 | 0 | 0 | 0.13 | 0 | 48 | CLEAN | [start](shots/1-comparison-start.jpg) · [middle](shots/1-comparison-middle.jpg) · [end](shots/1-comparison-end.jpg) |
| `1-ponce` | side 1 | 6.7 | 36.2 | 0 | 0 | 0 | 0 | 0 | 0.09 | 0 | 62 | CLEAN | [start](shots/1-ponce-start.jpg) · [middle](shots/1-ponce-middle.jpg) · [end](shots/1-ponce-end.jpg) |
| `1-underpass` | side 1 | 11.6 | 80.2 | 0 | 0 | 0 | 0 | 0 | 0.09 | 0 | 62 | CLEAN | [start](shots/1-underpass-start.jpg) · [middle](shots/1-underpass-middle.jpg) · [end](shots/1-underpass-end.jpg) |
| `1-mainBridge` | side 1 | 12.4 | 74.5 | 0 | 0 | 0 | 0 | 0 | 0.13 | 0 | 44 | CLEAN | [start](shots/1-mainBridge-start.jpg) · [middle](shots/1-mainBridge-middle.jpg) · [end](shots/1-mainBridge-end.jpg) |
| `2-trail-to-park` | side 2 | 88.3 | 312.8 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 74 | CLEAN | [start](shots/2-trail-to-park-start.jpg) · [middle](shots/2-trail-to-park-middle.jpg) · [end](shots/2-trail-to-park-end.jpg) |
| `2-park-to-trail` | side 2 | 92.2 | 312.1 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 64 | CLEAN | [start](shots/2-park-to-trail-start.jpg) · [middle](shots/2-park-to-trail-middle.jpg) · [end](shots/2-park-to-trail-end.jpg) |
| `2-park-lower-loop` | side 2 | 103.7 | 378.7 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 75 | CLEAN | [start](shots/2-park-lower-loop-start.jpg) · [middle](shots/2-park-lower-loop-middle.jpg) · [end](shots/2-park-lower-loop-end.jpg) |
| `2-angier-springs` | side 2 | 17.0 | 69.1 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 68 | CLEAN | [start](shots/2-angier-springs-start.jpg) · [middle](shots/2-angier-springs-middle.jpg) · [end](shots/2-angier-springs-end.jpg) |
| `2-ralph-bridge-handoff` | side 2 | 24.3 | 137.9 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 62 | CLEAN | [start](shots/2-ralph-bridge-handoff-start.jpg) · [middle](shots/2-ralph-bridge-handoff-middle.jpg) · [end](shots/2-ralph-bridge-handoff-end.jpg) |
| `2-ralph-bridge-northbound` | side 2 | 24.3 | 137.9 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 45 | CLEAN | [start](shots/2-ralph-bridge-northbound-start.jpg) · [middle](shots/2-ralph-bridge-northbound-middle.jpg) · [end](shots/2-ralph-bridge-northbound-end.jpg) |
| `2-comparison-75m` | side 2 | 15.6 | 75.0 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 66 | CLEAN | [start](shots/2-comparison-75m-start.jpg) · [middle](shots/2-comparison-75m-middle.jpg) · [end](shots/2-comparison-75m-end.jpg) |
| `3-comparison-75m` | side 3 | 10.1 | 75.2 | 0 | 0 | 0 | 0 | 0 | 0.05 | 0 | 62 | CLEAN | [start](shots/3-comparison-75m-start.jpg) · [middle](shots/3-comparison-75m-middle.jpg) · [end](shots/3-comparison-75m-end.jpg) |
| `3-ralph-northbound` | side 3 | 15.2 | 122.1 | 0 | 0 | 0 | 0 | 0 | 0.06 | 0 | 49 | CLEAN | [start](shots/3-ralph-northbound-start.jpg) · [middle](shots/3-ralph-northbound-middle.jpg) · [end](shots/3-ralph-northbound-end.jpg) |
| `3-corridor-to-spawn` | side 3 | 36.0 | 323.9 | 0 | 0 | 0 | 0 | 0 | 0.04 | 0 | 69 | CLEAN | [start](shots/3-corridor-to-spawn-start.jpg) · [middle](shots/3-corridor-to-spawn-middle.jpg) · [end](shots/3-corridor-to-spawn-end.jpg) |
| `3-original-entry` | side 3 | 77.0 | 273.5 | 1398 | 0 | 0 | 0 | 0 | 18.44 | 0 | 80 | **BREAK** (stop, short) #726 | [start](shots/3-original-entry-start.jpg) · [middle](shots/3-original-entry-middle.jpg) · [end](shots/3-original-entry-end.jpg) |
| `3-willoughby-to-skatepark` | side 3 | 45.3 | 291.9 | 0 | 0 | 0 | 0 | 0 | 0.11 | 0 | 82 | CLEAN | [start](shots/3-willoughby-to-skatepark-start.jpg) · [middle](shots/3-willoughby-to-skatepark-middle.jpg) · [end](shots/3-willoughby-to-skatepark-end.jpg) |
| `3-park-pad` | side 3 | 3.2 | 21.4 | 0 | 0 | 0 | 0 | 0 | 0.07 | 0 | 65 | CLEAN | [start](shots/3-park-pad-start.jpg) · [middle](shots/3-park-pad-middle.jpg) · [end](shots/3-park-pad-end.jpg) |
| `3-park-bank` | side 3 | 2.2 | 9.2 | 0 | 0 | 0 | 0 | 0 | 0.07 | 0 | 56 | CLEAN | [start](shots/3-park-bank-start.jpg) · [middle](shots/3-park-bank-middle.jpg) · [end](shots/3-park-bank-end.jpg) |
| `3-park-return-to-trail` | side 3 | 13.5 | 84.6 | 0 | 0 | 0 | 0 | 0 | 0.08 | 0 | 74 | CLEAN | [start](shots/3-park-return-to-trail-start.jpg) · [middle](shots/3-park-return-to-trail-middle.jpg) · [end](shots/3-park-return-to-trail-end.jpg) |
| `3-freedom-east-path` | side 3 | 18.6 | 111.7 | 0 | 0 | 0 | 0 | 0 | 0.09 | 0 | 82 | CLEAN | [start](shots/3-freedom-east-path-start.jpg) · [middle](shots/3-freedom-east-path-middle.jpg) · [end](shots/3-freedom-east-path-end.jpg) |
| `3-freedom-east-return` | side 3 | 17.7 | 111.6 | 0 | 0 | 0 | 0 | 0 | 0.09 | 0 | 54 | CLEAN | [start](shots/3-freedom-east-return-start.jpg) · [middle](shots/3-freedom-east-return-middle.jpg) · [end](shots/3-freedom-east-return-end.jpg) |
| `3-freedom-to-south-seam` | side 3 | 21.2 | 186.0 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 52 | CLEAN | [start](shots/3-freedom-to-south-seam-start.jpg) · [middle](shots/3-freedom-to-south-seam-middle.jpg) · [end](shots/3-freedom-to-south-seam-end.jpg) |
| `3-east-avenue-curb-ramps` | side 3 | 5.0 | 23.0 | 0 | 0 | 0 | 0 | 0 | 0.05 | 0 | 58 | CLEAN | [start](shots/3-east-avenue-curb-ramps-start.jpg) · [middle](shots/3-east-avenue-curb-ramps-middle.jpg) · [end](shots/3-east-avenue-curb-ramps-end.jpg) |
| `3-willoughby-street-to-field` | side 3 | 21.1 | 138.4 | 0 | 0 | 0 | 0 | 0 | 0.04 | 0 | 73 | CLEAN | [start](shots/3-willoughby-street-to-field-start.jpg) · [middle](shots/3-willoughby-street-to-field-middle.jpg) · [end](shots/3-willoughby-street-to-field-end.jpg) |
| `4-comparison` | side 4 | 9.9 | 75.2 | 0 | 0 | 0 | 0 | 0 | 0.05 | 0 | 53 | CLEAN | [start](shots/4-comparison-start.jpg) · [middle](shots/4-comparison-middle.jpg) · [end](shots/4-comparison-end.jpg) |
| `4-bridge-to-inman-village` | side 4 | 27.2 | 204.7 | 0 | 0 | 0 | 0 | 0 | 0.08 | 0 | 82 | CLEAN | [start](shots/4-bridge-to-inman-village-start.jpg) · [middle](shots/4-bridge-to-inman-village-middle.jpg) · [end](shots/4-bridge-to-inman-village-end.jpg) |
| `4-bridge-to-inman-village-return` | side 4 | 28.2 | 204.0 | 0 | 0 | 0 | 0 | 0 | 0.03 | 0 | 61 | CLEAN | [start](shots/4-bridge-to-inman-village-return-start.jpg) · [middle](shots/4-bridge-to-inman-village-return-middle.jpg) · [end](shots/4-bridge-to-inman-village-return-end.jpg) |
| `4-bridge-to-alaska` | side 4 | 21.7 | 123.3 | 1 | 15 | 0 | 0 | 0 | 0.08 | 0 | 77 | CLEAN | [start](shots/4-bridge-to-alaska-start.jpg) · [middle](shots/4-bridge-to-alaska-middle.jpg) · [end](shots/4-bridge-to-alaska-end.jpg) |
| `4-bridge-to-alaska-return` | side 4 | 25.4 | 128.8 | 27 | 3 | 0 | 0 | 0 | 0.05 | 0 | 66 | CLEAN | [start](shots/4-bridge-to-alaska-return-start.jpg) · [middle](shots/4-bridge-to-alaska-return-middle.jpg) · [end](shots/4-bridge-to-alaska-return-end.jpg) |
| `4-alaska-crosswalk` | side 4 | 3.7 | 14.7 | 0 | 0 | 0 | 0 | 0 | 0.04 | 0 | 70 | CLEAN | [start](shots/4-alaska-crosswalk-start.jpg) · [middle](shots/4-alaska-crosswalk-middle.jpg) · [end](shots/4-alaska-crosswalk-end.jpg) |
| `4-alaska-crosswalk-return` | side 4 | 3.3 | 14.7 | 0 | 0 | 0 | 0 | 0 | 0.07 | 0 | 51 | CLEAN | [start](shots/4-alaska-crosswalk-return-start.jpg) · [middle](shots/4-alaska-crosswalk-return-middle.jpg) · [end](shots/4-alaska-crosswalk-return-end.jpg) |
| `4-bernina-neighborhood` | side 4 | 14.4 | 83.9 | 0 | 0 | 0 | 0 | 0 | 0.03 | 0 | 68 | CLEAN | [start](shots/4-bernina-neighborhood-start.jpg) · [middle](shots/4-bernina-neighborhood-middle.jpg) · [end](shots/4-bernina-neighborhood-end.jpg) |
| `4-bernina-neighborhood-return` | side 4 | 13.9 | 84.0 | 0 | 0 | 0 | 0 | 0 | 0.08 | 0 | 74 | CLEAN | [start](shots/4-bernina-neighborhood-return-start.jpg) · [middle](shots/4-bernina-neighborhood-return-middle.jpg) · [end](shots/4-bernina-neighborhood-return-end.jpg) |
| `4-steel-at-grade-access` | side 4 | 16.7 | 98.1 | 0 | 0 | 0 | 0 | 0 | 0.11 | 0 | 70 | CLEAN | [start](shots/4-steel-at-grade-access-start.jpg) · [middle](shots/4-steel-at-grade-access-middle.jpg) · [end](shots/4-steel-at-grade-access-end.jpg) |
| `4-steel-at-grade-access-return` | side 4 | 17.1 | 98.5 | 0 | 1 | 0 | 0 | 0 | 0.70 | 0 | 55 | CLEAN | [start](shots/4-steel-at-grade-access-return-start.jpg) · [middle](shots/4-steel-at-grade-access-return-middle.jpg) · [end](shots/4-steel-at-grade-access-return-end.jpg) |
| `4-freedom-park-to-sampson` | side 4 | 14.1 | 89.0 | 0 | 0 | 0 | 0 | 0 | 0.04 | 0 | 61 | CLEAN | [start](shots/4-freedom-park-to-sampson-start.jpg) · [middle](shots/4-freedom-park-to-sampson-middle.jpg) · [end](shots/4-freedom-park-to-sampson-end.jpg) |
| `4-freedom-park-to-sampson-return` | side 4 | 14.1 | 89.1 | 0 | 0 | 0 | 0 | 0 | 0.08 | 0 | 65 | CLEAN | [start](shots/4-freedom-park-to-sampson-return-start.jpg) · [middle](shots/4-freedom-park-to-sampson-return-middle.jpg) · [end](shots/4-freedom-park-to-sampson-return-end.jpg) |
| `4-montag-access` | side 4 | 8.1 | 45.8 | 0 | 0 | 0 | 0 | 0 | 0.05 | 0 | 53 | CLEAN | [start](shots/4-montag-access-start.jpg) · [middle](shots/4-montag-access-middle.jpg) · [end](shots/4-montag-access-end.jpg) |
| `4-montag-access-return` | side 4 | 6.9 | 45.6 | 0 | 0 | 0 | 0 | 0 | 0.05 | 0 | 45 | CLEAN | [start](shots/4-montag-access-return-start.jpg) · [middle](shots/4-montag-access-return-middle.jpg) · [end](shots/4-montag-access-return-end.jpg) |
| `4-through-zone` | side 4 | 44.6 | 408.7 | 0 | 0 | 0 | 0 | 0 | 0.02 | 0 | 57 | CLEAN | [start](shots/4-through-zone-start.jpg) · [middle](shots/4-through-zone-middle.jpg) · [end](shots/4-through-zone-end.jpg) |
| `5-dobbsEast` | side 5 | 74.6 | 448.7 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 59 | CLEAN | [start](shots/5-dobbsEast-start.jpg) · [middle](shots/5-dobbsEast-middle.jpg) · [end](shots/5-dobbsEast-end.jpg) |
| `5-dobbsWest` | side 5 | 76.6 | 448.5 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 73 | CLEAN | [start](shots/5-dobbsWest-start.jpg) · [middle](shots/5-dobbsWest-middle.jpg) · [end](shots/5-dobbsWest-end.jpg) |
| `5-mcGruderEast` | side 5 | 49.9 | 310.4 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 66 | CLEAN | [start](shots/5-mcGruderEast-start.jpg) · [middle](shots/5-mcGruderEast-middle.jpg) · [end](shots/5-mcGruderEast-end.jpg) |
| `5-mcGruderWest` | side 5 | 51.1 | 310.4 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 84 | CLEAN | [start](shots/5-mcGruderWest-start.jpg) · [middle](shots/5-mcGruderWest-middle.jpg) · [end](shots/5-mcGruderWest-end.jpg) |
| `5-sampsonCross` | side 5 | 6.3 | 27.2 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 58 | CLEAN | [start](shots/5-sampsonCross-start.jpg) · [middle](shots/5-sampsonCross-middle.jpg) · [end](shots/5-sampsonCross-end.jpg) |
| `5-krogSeam` | side 5 | 13.9 | 120.1 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 75 | CLEAN | [start](shots/5-krogSeam-start.jpg) · [middle](shots/5-krogSeam-middle.jpg) · [end](shots/5-krogSeam-end.jpg) |
| `5-comparison` | side 5 | 8.8 | 75.1 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 66 | CLEAN | [start](shots/5-comparison-start.jpg) · [middle](shots/5-comparison-middle.jpg) · [end](shots/5-comparison-end.jpg) |
| `6-trailSouth` | side 6 | 14.9 | 128.8 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 64 | CLEAN | [start](shots/6-trailSouth-start.jpg) · [middle](shots/6-trailSouth-middle.jpg) · [end](shots/6-trailSouth-end.jpg) |
| `6-trailNorth` | side 6 | 14.8 | 128.9 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 63 | CLEAN | [start](shots/6-trailNorth-start.jpg) · [middle](shots/6-trailNorth-middle.jpg) · [end](shots/6-trailNorth-end.jpg) |
| `6-curveWalk` | side 6 | 17.9 | 94.3 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 71 | CLEAN | [start](shots/6-curveWalk-start.jpg) · [middle](shots/6-curveWalk-middle.jpg) · [end](shots/6-curveWalk-end.jpg) |
| `6-curveWalkBack` | side 6 | 17.7 | 94.3 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 67 | CLEAN | [start](shots/6-curveWalkBack-start.jpg) · [middle](shots/6-curveWalkBack-middle.jpg) · [end](shots/6-curveWalkBack-end.jpg) |
| `6-houseWalk` | side 6 | 14.2 | 75.0 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 64 | CLEAN | [start](shots/6-houseWalk-start.jpg) · [middle](shots/6-houseWalk-middle.jpg) · [end](shots/6-houseWalk-end.jpg) |
| `6-eastToTrail` | side 6 | 35.0 | 190.0 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 69 | CLEAN | [start](shots/6-eastToTrail-start.jpg) · [middle](shots/6-eastToTrail-middle.jpg) · [end](shots/6-eastToTrail-end.jpg) |
| `6-trailToEast` | side 6 | 29.4 | 162.7 | 0 | 1 | 0 | 0 | 0 | 0.00 | 0 | 74 | CLEAN | [start](shots/6-trailToEast-start.jpg) · [middle](shots/6-trailToEast-middle.jpg) · [end](shots/6-trailToEast-end.jpg) |
| `6-lakeAvenue` | side 6 | 55.8 | 346.2 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 71 | CLEAN | [start](shots/6-lakeAvenue-start.jpg) · [middle](shots/6-lakeAvenue-middle.jpg) · [end](shots/6-lakeAvenue-end.jpg) |
| `6-lakeCross` | side 6 | 21.0 | 100.4 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 67 | CLEAN | [start](shots/6-lakeCross-start.jpg) · [middle](shots/6-lakeCross-middle.jpg) · [end](shots/6-lakeCross-end.jpg) |
| `6-ashlandWest` | side 6 | 23.5 | 142.1 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 57 | CLEAN | [start](shots/6-ashlandWest-start.jpg) · [middle](shots/6-ashlandWest-middle.jpg) · [end](shots/6-ashlandWest-end.jpg) |
| `6-comparison` | side 6 | 8.9 | 75.0 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 59 | CLEAN | [start](shots/6-comparison-start.jpg) · [middle](shots/6-comparison-middle.jpg) · [end](shots/6-comparison-end.jpg) |
| `7-seamToKrog` | side 7 | 13.6 | 120.0 | 0 | 0 | 0 | 0 | 0 | 0.03 | 0 | 69 | CLEAN | [start](shots/7-seamToKrog-start.jpg) · [middle](shots/7-seamToKrog-middle.jpg) · [end](shots/7-seamToKrog-end.jpg) |
| `7-comparison` | side 7 | 8.8 | 75.2 | 0 | 0 | 0 | 0 | 0 | 0.06 | 0 | 65 | CLEAN | [start](shots/7-comparison-start.jpg) · [middle](shots/7-comparison-middle.jpg) · [end](shots/7-comparison-end.jpg) |
| `7-crossingMarketSouth` | side 7 | 38.3 | 240.7 | 0 | 0 | 0 | 0 | 0 | 0.04 | 0 | 71 | CLEAN | [start](shots/7-crossingMarketSouth-start.jpg) · [middle](shots/7-crossingMarketSouth-middle.jpg) · [end](shots/7-crossingMarketSouth-end.jpg) |
| `7-marketCanopy` | side 7 | 28.9 | 172.6 | 0 | 0 | 0 | 0 | 0 | 0.09 | 0 | 72 | CLEAN | [start](shots/7-marketCanopy-start.jpg) · [middle](shots/7-marketCanopy-middle.jpg) · [end](shots/7-marketCanopy-end.jpg) |
| `7-krogToSouthTrail` | side 7 | 14.7 | 124.6 | 0 | 0 | 0 | 0 | 0 | 0.11 | 0 | 84 | CLEAN | [start](shots/7-krogToSouthTrail-start.jpg) · [middle](shots/7-krogToSouthTrail-middle.jpg) · [end](shots/7-krogToSouthTrail-end.jpg) |
| `7-studioplex` | side 7 | 18.7 | 105.5 | 0 | 0 | 0 | 0 | 0 | 0.10 | 0 | 86 | CLEAN | [start](shots/7-studioplex-start.jpg) · [middle](shots/7-studioplex-middle.jpg) · [end](shots/7-studioplex-end.jpg) |
| `7-auburn` | side 7 | 40.7 | 268.4 | 0 | 56 | 0 | 0 | 0 | 0.09 | 0 | 96 | CLEAN | [start](shots/7-auburn-start.jpg) · [middle](shots/7-auburn-middle.jpg) · [end](shots/7-auburn-end.jpg) |
| `7-euclid` | side 7 | 31.0 | 194.9 | 0 | 55 | 0 | 0 | 0 | 0.05 | 0 | 83 | CLEAN | [start](shots/7-euclid-start.jpg) · [middle](shots/7-euclid-middle.jpg) · [end](shots/7-euclid-end.jpg) |
| `fallback-south` | fallback | 231.8 | 2043.7 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 77 | CLEAN | 29 (see below) |
| `fallback-north` | fallback | 229.6 | 2043.8 | 0 | 0 | 0 | 0 | 0 | 0.00 | 0 | 80 | CLEAN | 29 (see below) |

## Pictures in which one object fills the view

| Ride | Picture | Game time (s) | Position | Heading (deg) | Issue |
| --- | --- | ---: | --- | ---: | --- |
| `1-comparison` | [middle](shots/1-comparison-middle.jpg) | 5.42 | (-48.1, 14.3, -724.7) | 179 | #731 |

## Breaks

| Ride | Kind | Game time (s) | Position | Heading (deg) | Detail | Issue |
| --- | --- | ---: | --- | ---: | --- | --- |
| `turn--275` | short | 20.7 | (278.9, 22.1, -229.9) | -134 | The ride ends 82.1 m from the planned end. | #725 |
| `3-original-entry` | stop | 47.25 | (257.9, 24.3, -1.4) | 11 | No movement for 29.8 s with no brake input. | #726 |
| `3-original-entry` | short | 77 | (258.7, 24.3, -1.6) | 13 | The ride ends 18.44 m from the planned end. | #726 |

## Contacts with no break

These rides reached the end with no stop. The table gives the contact counters.

| Ride | Bonk ticks | First bonk at | Slide ticks | Falls | Crowd bumps | Frames with the skater out of view |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| `turn--670` | 0 |  | 0 | 0 | 0 | 1 |
| `turn--275-carve` | 0 |  | 1 | 0 | 0 | 0 |
| `4-bridge-to-alaska` | 1 | (115.1, 32.9, 369.2) at 5.92 s | 15 | 0 | 0 | 0 |
| `4-bridge-to-alaska-return` | 27 | (114.9, 32.9, 369.2) at 16.92 s | 3 | 0 | 0 | 0 |
| `4-steel-at-grade-access-return` | 0 |  | 1 | 0 | 0 | 0 |
| `6-trailToEast` | 0 |  | 1 | 0 | 0 | 0 |
| `7-auburn` | 0 |  | 56 | 0 | 0 | 0 |
| `7-euclid` | 0 |  | 55 | 0 | 0 | 0 |

## Packages

The state of the art packages that started to load in each main ride.

| Ride | Ready at the end | Failed at some time | Not ready at the end |
| --- | --- | --- | --- |
| `south` | zone2/east, zone2/gateway, zone2/legacy-angier, zone2/legacy-common-ground, zone2/legacy-factory, zone2/legacy-junction, zone2/park, zone3/arboretum, zone3/corridor, zone3/freedom, zone3/ralph-mcgill, zone3/skatepark, zone3/south-join, zone4/bernina, zone4/freedom-west, zone4/highland, zone4/landings, zone4/painted-park, zone4/south-trail, zone4/steel, zone5/dobbs, zone6/ladybird, zone6/mariposa, zone6/mid, zone6/village, zone7/irwin-krog, zone7/mcgruder | none | none |
| `north` | zone2/east, zone2/gateway, zone2/legacy-angier, zone2/legacy-common-ground, zone2/legacy-factory, zone2/legacy-junction, zone2/park, zone3/arboretum, zone3/corridor, zone3/freedom, zone3/ralph-mcgill, zone3/skatepark, zone3/south-join, zone4/bernina, zone4/freedom-west, zone4/highland, zone4/landings, zone4/painted-park, zone4/south-trail, zone4/steel, zone5/dobbs, zone6/ladybird, zone6/mariposa, zone6/mid, zone6/village, zone7/irwin-krog, zone7/mcgruder | none | none |
| `fallback-south` | none | zone2/east, zone2/gateway, zone2/legacy-angier, zone2/legacy-common-ground, zone2/legacy-factory, zone2/legacy-junction, zone2/park, zone3/arboretum, zone3/corridor, zone3/freedom, zone3/ralph-mcgill, zone3/skatepark, zone3/south-join, zone4/bernina, zone4/freedom-west, zone4/highland, zone4/landings, zone4/painted-park, zone4/south-trail, zone4/steel, zone5/dobbs, zone6/ladybird, zone6/mariposa, zone6/mid, zone6/village, zone7/irwin-krog, zone7/mcgruder | none |
| `fallback-north` | none | zone2/east, zone2/gateway, zone2/legacy-angier, zone2/legacy-common-ground, zone2/legacy-factory, zone2/legacy-junction, zone2/park, zone3/arboretum, zone3/corridor, zone3/freedom, zone3/ralph-mcgill, zone3/skatepark, zone3/south-join, zone4/bernina, zone4/freedom-west, zone4/highland, zone4/landings, zone4/painted-park, zone4/south-trail, zone4/steel, zone5/dobbs, zone6/ladybird, zone6/mariposa, zone6/mid, zone6/village, zone7/irwin-krog, zone7/mcgruder | none |

Packages that failed in a ride with the packages on: none.

## Locations of `south`

| Station from Ponce City Market (m) | Game time (s) | Position | Heading (deg) | Ground | Picture |
| ---: | ---: | --- | ---: | --- | --- |
| 0 | 0.1 | (-111.1, 12.6, -894.0) | -78 | w83291378 | [south-0000.jpg](shots/south-0000.jpg) |
| 75 | 9.5 | (-94.7, 13.4, -819.9) | -75 | w83291378 | [south-0075.jpg](shots/south-0075.jpg) |
| 150 | 18.0 | (-69.7, 14.2, -748.7) | -70 | w83291378 | [south-0150.jpg](shots/south-0150.jpg) |
| 225 | 26.3 | (-46.4, 14.4, -681.2) | -62 | w83294499 | [south-0225.jpg](shots/south-0225.jpg) |
| 300 | 34.8 | (-13.2, 16.1, -614.2) | -61 | w83294499 | [south-0300.jpg](shots/south-0300.jpg) |
| 375 | 43.3 | (26.6, 17.2, -550.4) | -57 | w83294499 | [south-0375.jpg](shots/south-0375.jpg) |
| 450 | 51.8 | (69.1, 18.5, -488.6) | -54 | w83294499 | [south-0450.jpg](shots/south-0450.jpg) |
| 525 | 60.2 | (116.4, 19.5, -431.0) | -49 | w83294499 | [south-0525.jpg](shots/south-0525.jpg) |
| 600 | 68.7 | (164.8, 20.2, -373.6) | -50 | w83294499 | [south-0600.jpg](shots/south-0600.jpg) |
| 675 | 77.3 | (213.4, 23.0, -316.8) | -50 | w83291376 | [south-0675.jpg](shots/south-0675.jpg) |
| 750 | 85.8 | (261.3, 22.2, -258.0) | -52 | w83291377 | [south-0750.jpg](shots/south-0750.jpg) |
| 825 | 94.2 | (299.6, 22.5, -194.2) | -63 | w83291377 | [south-0825.jpg](shots/south-0825.jpg) |
| 900 | 102.7 | (324.8, 23.0, -123.6) | -76 | w83291377 | [south-0900.jpg](shots/south-0900.jpg) |
| 975 | 111.1 | (337.7, 23.7, -50.0) | -85 | w83291377 | [south-0975.jpg](shots/south-0975.jpg) |
| 1050 | 119.6 | (335.8, 24.8, 25.0) | -90 | w83291377 | [south-1050.jpg](shots/south-1050.jpg) |
| 1125 | 128.0 | (328.4, 24.8, 99.1) | -104 | w83291377 | [south-1125.jpg](shots/south-1125.jpg) |
| 1200 | 136.4 | (306.8, 25.4, 170.6) | -109 | w83291377 | [south-1200.jpg](shots/south-1200.jpg) |
| 1275 | 144.9 | (273.9, 26.1, 238.1) | -122 | w83291377 | [south-1275.jpg](shots/south-1275.jpg) |
| 1350 | 153.4 | (230.6, 26.9, 299.4) | -127 | w83291377 | [south-1350.jpg](shots/south-1350.jpg) |
| 1425 | 161.8 | (179.4, 27.8, 353.4) | -136 | w83291377 | [south-1425.jpg](shots/south-1425.jpg) |
| 1500 | 170.3 | (124.4, 28.0, 405.1) | -141 | w83291377 | [south-1500.jpg](shots/south-1500.jpg) |
| 1575 | 178.8 | (66.0, 28.6, 451.5) | -141 | w83291377 | [south-1575.jpg](shots/south-1575.jpg) |
| 1650 | 187.3 | (8.1, 29.5, 499.9) | -138 | w83291377 | [south-1650.jpg](shots/south-1650.jpg) |
| 1725 | 195.8 | (-43.3, 30.6, 554.1) | -129 | w83291377 | [south-1725.jpg](shots/south-1725.jpg) |
| 1800 | 204.2 | (-85.8, 31.6, 615.4) | -119 | w83291377 | [south-1800.jpg](shots/south-1800.jpg) |
| 1875 | 212.7 | (-119.2, 32.2, 683.0) | -114 | w83291377 | [south-1875.jpg](shots/south-1875.jpg) |
| 1950 | 221.1 | (-142.0, 33.0, 753.7) | -103 | w83291377 | [south-1950.jpg](shots/south-1950.jpg) |
| 2025 | 229.6 | (-156.7, 34.0, 827.3) | -100 | w1043756762 | [south-2025.jpg](shots/south-2025.jpg) |
| 2046 | 231.9 | (-160.2, 34.2, 847.8) | -99 | w1043756762 | [south-2046.jpg](shots/south-2046.jpg) |

## Locations of `north`

| Station from Ponce City Market (m) | Game time (s) | Position | Heading (deg) | Ground | Picture |
| ---: | ---: | --- | ---: | --- | --- |
| 2046 | 0.1 | (-160.0, 34.2, 846.7) | 80 | w1043756762 | [north-2046.jpg](shots/north-2046.jpg) |
| 2025 | 3.1 | (-156.4, 34.0, 825.4) | 80 | w1043756762 | [north-2025.jpg](shots/north-2025.jpg) |
| 1950 | 11.5 | (-141.6, 33.0, 751.8) | 77 | w83291377 | [north-1950.jpg](shots/north-1950.jpg) |
| 1875 | 19.9 | (-118.2, 32.2, 680.7) | 66 | w83291377 | [north-1875.jpg](shots/north-1875.jpg) |
| 1800 | 28.3 | (-84.7, 31.6, 613.4) | 61 | w83291377 | [north-1800.jpg](shots/north-1800.jpg) |
| 1725 | 36.8 | (-41.6, 30.6, 552.0) | 50 | w83291377 | [north-1725.jpg](shots/north-1725.jpg) |
| 1650 | 45.1 | (9.8, 29.5, 498.3) | 42 | w83291377 | [north-1650.jpg](shots/north-1650.jpg) |
| 1575 | 53.5 | (67.7, 28.6, 450.2) | 39 | w83291377 | [north-1575.jpg](shots/north-1575.jpg) |
| 1500 | 61.9 | (126.5, 28.0, 403.4) | 40 | w83291377 | [north-1500.jpg](shots/north-1500.jpg) |
| 1425 | 70.3 | (180.7, 27.7, 352.2) | 44 | w83291377 | [north-1425.jpg](shots/north-1425.jpg) |
| 1350 | 78.8 | (232.0, 26.9, 297.4) | 53 | w83291377 | [north-1350.jpg](shots/north-1350.jpg) |
| 1275 | 87.2 | (275.3, 26.1, 235.8) | 58 | w83291377 | [north-1275.jpg](shots/north-1275.jpg) |
| 1200 | 95.5 | (307.3, 25.4, 168.8) | 71 | w83291377 | [north-1200.jpg](shots/north-1200.jpg) |
| 1125 | 103.9 | (328.9, 24.8, 97.0) | 76 | w83291377 | [north-1125.jpg](shots/north-1125.jpg) |
| 1050 | 112.3 | (335.8, 24.9, 22.7) | 90 | w83291377 | [north-1050.jpg](shots/north-1050.jpg) |
| 975 | 120.8 | (337.4, 23.7, -52.2) | 95 | w83291377 | [north-0975.jpg](shots/north-0975.jpg) |
| 900 | 129.2 | (324.1, 23.0, -126.0) | 105 | w83291377 | [north-0900.jpg](shots/north-0900.jpg) |
| 825 | 137.6 | (298.7, 22.4, -196.0) | 116 | w83291377 | [north-0825.jpg](shots/north-0825.jpg) |
| 750 | 146.1 | (259.5, 22.5, -260.1) | 128 | w83291377 | [north-0750.jpg](shots/north-0750.jpg) |
| 675 | 154.7 | (212.1, 23.2, -318.3) | 130 | w83291376 | [north-0675.jpg](shots/north-0675.jpg) |
| 600 | 162.9 | (163.7, 20.2, -374.9) | 130 | w83294499 | [north-0600.jpg](shots/north-0600.jpg) |
| 525 | 171.3 | (115.1, 19.4, -432.6) | 131 | w83294499 | [north-0525.jpg](shots/north-0525.jpg) |
| 450 | 179.8 | (67.5, 18.4, -490.7) | 126 | w83294499 | [north-0450.jpg](shots/north-0450.jpg) |
| 375 | 188.2 | (25.0, 17.2, -552.8) | 123 | w83294499 | [north-0375.jpg](shots/north-0375.jpg) |
| 300 | 196.6 | (-14.4, 16.1, -616.4) | 120 | w83294499 | [north-0300.jpg](shots/north-0300.jpg) |
| 225 | 204.8 | (-47.3, 14.4, -682.9) | 126 | w83294499 | [north-0225.jpg](shots/north-0225.jpg) |
| 150 | 212.8 | (-70.6, 14.1, -750.6) | 109 | w83291378 | [north-0150.jpg](shots/north-0150.jpg) |
| 75 | 221.3 | (-95.2, 13.4, -822.0) | 104 | w83291378 | [north-0075.jpg](shots/north-0075.jpg) |
| 0 | 229.7 | (-111.3, 12.7, -894.8) | 101 | w83291378 | [north-0000.jpg](shots/north-0000.jpg) |

## Locations of `fallback-south`

30 package files were stopped. The largest difference from the loaded ride at the same tick: 0.0000 m.

| Station from Ponce City Market (m) | Game time (s) | Position | Heading (deg) | Ground | Picture |
| ---: | ---: | --- | ---: | --- | --- |
| 0 | 0.1 | (-111.1, 12.6, -894.0) | -78 | w83291378 | [south-0000.jpg](fallback/south-0000.jpg) |
| 75 | 9.5 | (-94.7, 13.4, -819.9) | -75 | w83291378 | [south-0075.jpg](fallback/south-0075.jpg) |
| 150 | 18.0 | (-69.7, 14.2, -748.7) | -70 | w83291378 | [south-0150.jpg](fallback/south-0150.jpg) |
| 225 | 26.3 | (-46.4, 14.4, -681.2) | -62 | w83294499 | [south-0225.jpg](fallback/south-0225.jpg) |
| 300 | 34.8 | (-13.2, 16.1, -614.2) | -61 | w83294499 | [south-0300.jpg](fallback/south-0300.jpg) |
| 375 | 43.3 | (26.6, 17.2, -550.4) | -57 | w83294499 | [south-0375.jpg](fallback/south-0375.jpg) |
| 450 | 51.8 | (69.1, 18.5, -488.6) | -54 | w83294499 | [south-0450.jpg](fallback/south-0450.jpg) |
| 525 | 60.2 | (116.4, 19.5, -431.0) | -49 | w83294499 | [south-0525.jpg](fallback/south-0525.jpg) |
| 600 | 68.7 | (164.8, 20.2, -373.6) | -50 | w83294499 | [south-0600.jpg](fallback/south-0600.jpg) |
| 675 | 77.3 | (213.4, 23.0, -316.8) | -50 | w83291376 | [south-0675.jpg](fallback/south-0675.jpg) |
| 750 | 85.8 | (261.3, 22.2, -258.0) | -52 | w83291377 | [south-0750.jpg](fallback/south-0750.jpg) |
| 825 | 94.2 | (299.6, 22.5, -194.2) | -63 | w83291377 | [south-0825.jpg](fallback/south-0825.jpg) |
| 900 | 102.7 | (324.8, 23.0, -123.6) | -76 | w83291377 | [south-0900.jpg](fallback/south-0900.jpg) |
| 975 | 111.1 | (337.7, 23.7, -50.0) | -85 | w83291377 | [south-0975.jpg](fallback/south-0975.jpg) |
| 1050 | 119.6 | (335.8, 24.8, 25.0) | -90 | w83291377 | [south-1050.jpg](fallback/south-1050.jpg) |
| 1125 | 128.0 | (328.4, 24.8, 99.1) | -104 | w83291377 | [south-1125.jpg](fallback/south-1125.jpg) |
| 1200 | 136.4 | (306.8, 25.4, 170.6) | -109 | w83291377 | [south-1200.jpg](fallback/south-1200.jpg) |
| 1275 | 144.9 | (273.9, 26.1, 238.1) | -122 | w83291377 | [south-1275.jpg](fallback/south-1275.jpg) |
| 1350 | 153.4 | (230.6, 26.9, 299.4) | -127 | w83291377 | [south-1350.jpg](fallback/south-1350.jpg) |
| 1425 | 161.8 | (179.4, 27.8, 353.4) | -136 | w83291377 | [south-1425.jpg](fallback/south-1425.jpg) |
| 1500 | 170.3 | (124.4, 28.0, 405.1) | -141 | w83291377 | [south-1500.jpg](fallback/south-1500.jpg) |
| 1575 | 178.8 | (66.0, 28.6, 451.5) | -141 | w83291377 | [south-1575.jpg](fallback/south-1575.jpg) |
| 1650 | 187.3 | (8.1, 29.5, 499.9) | -138 | w83291377 | [south-1650.jpg](fallback/south-1650.jpg) |
| 1725 | 195.8 | (-43.3, 30.6, 554.1) | -129 | w83291377 | [south-1725.jpg](fallback/south-1725.jpg) |
| 1800 | 204.2 | (-85.8, 31.6, 615.4) | -119 | w83291377 | [south-1800.jpg](fallback/south-1800.jpg) |
| 1875 | 212.7 | (-119.2, 32.2, 683.0) | -114 | w83291377 | [south-1875.jpg](fallback/south-1875.jpg) |
| 1950 | 221.1 | (-142.0, 33.0, 753.7) | -103 | w83291377 | [south-1950.jpg](fallback/south-1950.jpg) |
| 2025 | 229.6 | (-156.7, 34.0, 827.3) | -100 | w1043756762 | [south-2025.jpg](fallback/south-2025.jpg) |
| 2046 | 231.9 | (-160.2, 34.2, 847.8) | -99 | w1043756762 | [south-2046.jpg](fallback/south-2046.jpg) |

## Locations of `fallback-north`

30 package files were stopped. The largest difference from the loaded ride at the same tick: 0.0000 m.

| Station from Ponce City Market (m) | Game time (s) | Position | Heading (deg) | Ground | Picture |
| ---: | ---: | --- | ---: | --- | --- |
| 2046 | 0.1 | (-160.0, 34.2, 846.7) | 80 | w1043756762 | [north-2046.jpg](fallback/north-2046.jpg) |
| 2025 | 3.1 | (-156.4, 34.0, 825.4) | 80 | w1043756762 | [north-2025.jpg](fallback/north-2025.jpg) |
| 1950 | 11.5 | (-141.6, 33.0, 751.8) | 77 | w83291377 | [north-1950.jpg](fallback/north-1950.jpg) |
| 1875 | 19.9 | (-118.2, 32.2, 680.7) | 66 | w83291377 | [north-1875.jpg](fallback/north-1875.jpg) |
| 1800 | 28.3 | (-84.7, 31.6, 613.4) | 61 | w83291377 | [north-1800.jpg](fallback/north-1800.jpg) |
| 1725 | 36.8 | (-41.6, 30.6, 552.0) | 50 | w83291377 | [north-1725.jpg](fallback/north-1725.jpg) |
| 1650 | 45.1 | (9.8, 29.5, 498.3) | 42 | w83291377 | [north-1650.jpg](fallback/north-1650.jpg) |
| 1575 | 53.5 | (67.7, 28.6, 450.2) | 39 | w83291377 | [north-1575.jpg](fallback/north-1575.jpg) |
| 1500 | 61.9 | (126.5, 28.0, 403.4) | 40 | w83291377 | [north-1500.jpg](fallback/north-1500.jpg) |
| 1425 | 70.3 | (180.7, 27.7, 352.2) | 44 | w83291377 | [north-1425.jpg](fallback/north-1425.jpg) |
| 1350 | 78.8 | (232.0, 26.9, 297.4) | 53 | w83291377 | [north-1350.jpg](fallback/north-1350.jpg) |
| 1275 | 87.2 | (275.3, 26.1, 235.8) | 58 | w83291377 | [north-1275.jpg](fallback/north-1275.jpg) |
| 1200 | 95.5 | (307.3, 25.4, 168.8) | 71 | w83291377 | [north-1200.jpg](fallback/north-1200.jpg) |
| 1125 | 103.9 | (328.9, 24.8, 97.0) | 76 | w83291377 | [north-1125.jpg](fallback/north-1125.jpg) |
| 1050 | 112.3 | (335.8, 24.9, 22.7) | 90 | w83291377 | [north-1050.jpg](fallback/north-1050.jpg) |
| 975 | 120.8 | (337.4, 23.7, -52.2) | 95 | w83291377 | [north-0975.jpg](fallback/north-0975.jpg) |
| 900 | 129.2 | (324.1, 23.0, -126.0) | 105 | w83291377 | [north-0900.jpg](fallback/north-0900.jpg) |
| 825 | 137.6 | (298.7, 22.4, -196.0) | 116 | w83291377 | [north-0825.jpg](fallback/north-0825.jpg) |
| 750 | 146.1 | (259.5, 22.5, -260.1) | 128 | w83291377 | [north-0750.jpg](fallback/north-0750.jpg) |
| 675 | 154.7 | (212.1, 23.2, -318.3) | 130 | w83291376 | [north-0675.jpg](fallback/north-0675.jpg) |
| 600 | 162.9 | (163.7, 20.2, -374.9) | 130 | w83294499 | [north-0600.jpg](fallback/north-0600.jpg) |
| 525 | 171.3 | (115.1, 19.4, -432.6) | 131 | w83294499 | [north-0525.jpg](fallback/north-0525.jpg) |
| 450 | 179.8 | (67.5, 18.4, -490.7) | 126 | w83294499 | [north-0450.jpg](fallback/north-0450.jpg) |
| 375 | 188.2 | (25.0, 17.2, -552.8) | 123 | w83294499 | [north-0375.jpg](fallback/north-0375.jpg) |
| 300 | 196.6 | (-14.4, 16.1, -616.4) | 120 | w83294499 | [north-0300.jpg](fallback/north-0300.jpg) |
| 225 | 204.8 | (-47.3, 14.4, -682.9) | 126 | w83294499 | [north-0225.jpg](fallback/north-0225.jpg) |
| 150 | 212.8 | (-70.6, 14.1, -750.6) | 109 | w83291378 | [north-0150.jpg](fallback/north-0150.jpg) |
| 75 | 221.3 | (-95.2, 13.4, -822.0) | 104 | w83291378 | [north-0075.jpg](fallback/north-0075.jpg) |
| 0 | 229.7 | (-111.3, 12.7, -894.8) | 101 | w83291378 | [north-0000.jpg](fallback/north-0000.jpg) |

## Locations of the turn-backs and the side paths

| Ride | Location | Game time (s) | Position | Heading (deg) | Ground | Picture |
| --- | --- | ---: | --- | ---: | --- | --- |
| `turn--670` | start | 0.1 | (-57.6, 15.7, -694.0) | -62 | w83294497 | [turn--670-start.jpg](shots/turn--670-start.jpg) |
| `turn--670` | turn | 10.7 | (-37.6, 14.7, -662.4) | 27 | w83294499 | [turn--670-turn.jpg](shots/turn--670-turn.jpg) |
| `turn--670` | end | 20.4 | (-56.7, 15.9, -692.6) | 128 | w83294497 | [turn--670-end.jpg](shots/turn--670-end.jpg) |
| `turn--275` | start | 0.1 | (229.0, 23.0, -298.3) | -50 | w83291376 | [turn--275-start.jpg](shots/turn--275-start.jpg) |
| `turn--275` | turn | 11.2 | (253.3, 22.7, -268.1) | -137 | w83291377 | [turn--275-turn.jpg](shots/turn--275-turn.jpg) |
| `turn--275` | end | 20.8 | (278.5, 22.1, -229.5) | -134 | w83291377 | [turn--275-end.jpg](shots/turn--275-end.jpg) |
| `turn-195` | start | 0.1 | (308.0, 25.3, 167.0) | -109 | w83291377 | [turn-195-start.jpg](shots/turn-195-start.jpg) |
| `turn-195` | turn | 11.4 | (293.4, 25.8, 203.0) | -23 | w83291377 | [turn-195-turn.jpg](shots/turn-195-turn.jpg) |
| `turn-195` | end | 20.9 | (307.0, 25.4, 169.5) | 71 | w83291377 | [turn-195-end.jpg](shots/turn-195-end.jpg) |
| `turn-470` | start | 0.1 | (66.5, 28.6, 451.2) | -141 | w83291377 | [turn-470-start.jpg](shots/turn-470-start.jpg) |
| `turn-470` | turn | 11.4 | (36.6, 28.9, 475.3) | -47 | w83291377 | [turn-470-turn.jpg](shots/turn-470-turn.jpg) |
| `turn-470` | end | 21.0 | (65.2, 28.6, 452.1) | 39 | w83291377 | [turn-470-end.jpg](shots/turn-470-end.jpg) |
| `turn-760` | start | 0.1 | (-135.8, 32.6, 731.0) | -107 | w83291377 | [turn-760-start.jpg](shots/turn-760-start.jpg) |
| `turn-760` | turn | 11.4 | (-145.3, 33.3, 768.5) | -6 | w83291377 | [turn-760-turn.jpg](shots/turn-760-turn.jpg) |
| `turn-760` | end | 20.8 | (-136.6, 32.7, 732.9) | 74 | w83291377 | [turn-760-end.jpg](shots/turn-760-end.jpg) |
| `ralph-deck` | start | 0.1 | (266.3, 22.1, -251.3) | 123 | w83291377 | [ralph-deck-start.jpg](shots/ralph-deck-start.jpg) |
| `ralph-deck` | turn | 13.3 | (236.6, 23.0, -289.3) | -135 | w83291376 | [ralph-deck-turn.jpg](shots/ralph-deck-turn.jpg) |
| `ralph-deck` | end | 24.4 | (264.9, 22.1, -253.7) | -54 | w83291377 | [ralph-deck-end.jpg](shots/ralph-deck-end.jpg) |
| `turn--670-carve` | start | 0.1 | (-57.6, 15.7, -694.0) | -62 | w83294497 | [turn--670-carve-start.jpg](shots/turn--670-carve-start.jpg) |
| `turn--670-carve` | middle | 10.0 | (-40.8, 14.9, -660.3) | 149 | w187955939 | [turn--670-carve-middle.jpg](shots/turn--670-carve-middle.jpg) |
| `turn--670-carve` | end | 19.8 | (-57.4, 15.8, -693.6) | 125 | w83294497 | [turn--670-carve-end.jpg](shots/turn--670-carve-end.jpg) |
| `turn--275-carve` | start | 0.1 | (229.0, 23.0, -298.3) | -50 | w83291376 | [turn--275-carve-start.jpg](shots/turn--275-carve-start.jpg) |
| `turn--275-carve` | middle | 10.3 | (256.7, 22.6, -269.1) | 72 | ground | [turn--275-carve-middle.jpg](shots/turn--275-carve-middle.jpg) |
| `turn--275-carve` | end | 20.4 | (229.3, 23.0, -298.0) | 130 | w83291376 | [turn--275-carve-end.jpg](shots/turn--275-carve-end.jpg) |
| `turn-195-carve` | start | 0.1 | (308.0, 25.3, 167.0) | -109 | w83291377 | [turn-195-carve-start.jpg](shots/turn-195-carve-start.jpg) |
| `turn-195-carve` | middle | 10.4 | (295.1, 25.7, 205.5) | -10 | ground | [turn-195-carve-middle.jpg](shots/turn-195-carve-middle.jpg) |
| `turn-195-carve` | end | 20.7 | (307.8, 25.3, 167.6) | 71 | w83291377 | [turn-195-carve-end.jpg](shots/turn-195-carve-end.jpg) |
| `turn-470-carve` | start | 0.1 | (66.5, 28.6, 451.2) | -141 | w83291377 | [turn-470-carve-start.jpg](shots/turn-470-carve-start.jpg) |
| `turn-470-carve` | middle | 10.3 | (33.8, 28.9, 474.4) | 118 | ground | [turn-470-carve-middle.jpg](shots/turn-470-carve-middle.jpg) |
| `turn-470-carve` | end | 20.6 | (66.2, 28.6, 451.4) | 39 | w83291377 | [turn-470-carve-end.jpg](shots/turn-470-carve-end.jpg) |
| `turn-760-carve` | start | 0.1 | (-135.8, 32.6, 731.0) | -107 | w83291377 | [turn-760-carve-start.jpg](shots/turn-760-carve-start.jpg) |
| `turn-760-carve` | middle | 10.3 | (-143.2, 33.2, 770.5) | 2 | ground | [turn-760-carve-middle.jpg](shots/turn-760-carve-middle.jpg) |
| `turn-760-carve` | end | 20.6 | (-136.0, 32.6, 731.4) | 73 | w83291377 | [turn-760-carve-end.jpg](shots/turn-760-carve-end.jpg) |
| `1-approach` | start | 0.1 | (24.0, 14.1, -719.6) | -180 | w1389258256 | [1-approach-start.jpg](shots/1-approach-start.jpg) |
| `1-approach` | middle | 10.8 | (-38.5, 14.0, -724.3) | 177 | w1118174881:graded | [1-approach-middle.jpg](shots/1-approach-middle.jpg) |
| `1-approach` | end | 21.5 | (-42.2, 14.6, -673.1) | -69 | w83294499 | [1-approach-end.jpg](shots/1-approach-end.jpg) |
| `1-return` | start | 0.1 | (-43.5, 14.4, -684.0) | 82 | w741961707 | [1-return-start.jpg](shots/1-return-start.jpg) |
| `1-return` | middle | 10.6 | (-34.1, 13.9, -724.1) | -3 | w1118174881:graded | [1-return-middle.jpg](shots/1-return-middle.jpg) |
| `1-return` | end | 21.0 | (23.2, 14.1, -719.6) | 0 | w1389258256 | [1-return-end.jpg](shots/1-return-end.jpg) |
| `1-comparison` | start | 0.1 | (-13.1, 13.3, -723.1) | 177 | w1118174881:graded | [1-comparison-start.jpg](shots/1-comparison-start.jpg) |
| `1-comparison` | middle | 5.4 | (-48.1, 14.3, -724.7) | 179 | w1118174881:graded | [1-comparison-middle.jpg](shots/1-comparison-middle.jpg) |
| `1-comparison` | end | 10.8 | (-43.0, 14.3, -688.2) | -93 | w741961707 | [1-comparison-end.jpg](shots/1-comparison-end.jpg) |
| `1-ponce` | start | 0.1 | (-395.0, 6.3, -960.0) | -5 | w824056132 | [1-ponce-start.jpg](shots/1-ponce-start.jpg) |
| `1-ponce` | middle | 3.5 | (-377.7, 5.2, -958.4) | -5 | w824056132 | [1-ponce-middle.jpg](shots/1-ponce-middle.jpg) |
| `1-ponce` | end | 6.8 | (-358.4, 4.5, -956.7) | -5 | w824056132 | [1-ponce-end.jpg](shots/1-ponce-end.jpg) |
| `1-underpass` | start | 0.1 | (-103.0, 11.1, -709.4) | 1 | w1216499871 | [1-underpass-start.jpg](shots/1-underpass-start.jpg) |
| `1-underpass` | middle | 5.9 | (-66.6, 10.4, -709.7) | 0 | w782645243 | [1-underpass-middle.jpg](shots/1-underpass-middle.jpg) |
| `1-underpass` | end | 11.8 | (-22.1, 11.4, -709.9) | 0 | w782645243 | [1-underpass-end.jpg](shots/1-underpass-end.jpg) |
| `1-mainBridge` | start | 0.1 | (-70.1, 14.2, -750.0) | -70 | w83291378 | [1-mainBridge-start.jpg](shots/1-mainBridge-start.jpg) |
| `1-mainBridge` | middle | 6.3 | (-65.7, 14.2, -716.3) | -71 | w83294497 | [1-mainBridge-middle.jpg](shots/1-mainBridge-middle.jpg) |
| `1-mainBridge` | end | 12.5 | (-46.1, 14.4, -681.6) | -62 | w83294499 | [1-mainBridge-end.jpg](shots/1-mainBridge-end.jpg) |
| `2-trail-to-park` | start | 0.1 | (36.8, 17.7, -534.5) | -57 | w83294499 | [2-trail-to-park-start.jpg](shots/2-trail-to-park-start.jpg) |
| `2-trail-to-park` | middle | 44.3 | (-52.7, 9.8, -480.0) | -164 | w496236682 | [2-trail-to-park-middle.jpg](shots/2-trail-to-park-middle.jpg) |
| `2-trail-to-park` | end | 88.5 | (-128.9, 5.4, -374.6) | -88 | w182470303 | [2-trail-to-park-end.jpg](shots/2-trail-to-park-end.jpg) |
| `2-park-to-trail` | start | 0.1 | (-128.9, 5.4, -374.8) | 91 | w182470303 | [2-park-to-trail-start.jpg](shots/2-park-to-trail-start.jpg) |
| `2-park-to-trail` | middle | 46.2 | (-50.2, 10.0, -480.8) | 16 | w496236682 | [2-park-to-trail-middle.jpg](shots/2-park-to-trail-middle.jpg) |
| `2-park-to-trail` | end | 92.3 | (36.8, 17.7, -534.5) | 122 | w83294499 | [2-park-to-trail-end.jpg](shots/2-park-to-trail-end.jpg) |
| `2-park-lower-loop` | start | 0.1 | (-175.5, 3.9, -503.8) | -154 | w182470301 | [2-park-lower-loop-start.jpg](shots/2-park-lower-loop-start.jpg) |
| `2-park-lower-loop` | middle | 51.9 | (-162.4, 7.3, -354.4) | 0 | w182470301 | [2-park-lower-loop-middle.jpg](shots/2-park-lower-loop-middle.jpg) |
| `2-park-lower-loop` | end | 103.8 | (-174.6, 3.9, -503.9) | -173 | w182470301 | [2-park-lower-loop-end.jpg](shots/2-park-lower-loop-end.jpg) |
| `2-angier-springs` | start | 0.1 | (37.3, 17.6, -533.6) | -57 | w83294499 | [2-angier-springs-start.jpg](shots/2-angier-springs-start.jpg) |
| `2-angier-springs` | middle | 8.7 | (59.8, 18.3, -531.8) | 124 | w9273319 | [2-angier-springs-middle.jpg](shots/2-angier-springs-middle.jpg) |
| `2-angier-springs` | end | 17.2 | (77.2, 19.9, -559.4) | 86 | w502484220 | [2-angier-springs-end.jpg](shots/2-angier-springs-end.jpg) |
| `2-ralph-bridge-handoff` | start | 0.1 | (166.0, 20.2, -372.2) | -50 | w83294499 | [2-ralph-bridge-handoff-start.jpg](shots/2-ralph-bridge-handoff-start.jpg) |
| `2-ralph-bridge-handoff` | middle | 12.3 | (210.2, 22.7, -320.6) | -50 | w83291376 | [2-ralph-bridge-handoff-middle.jpg](shots/2-ralph-bridge-handoff-middle.jpg) |
| `2-ralph-bridge-handoff` | end | 24.4 | (254.8, 22.4, -266.2) | -53 | w83291377 | [2-ralph-bridge-handoff-end.jpg](shots/2-ralph-bridge-handoff-end.jpg) |
| `2-ralph-bridge-northbound` | start | 0.1 | (254.6, 22.4, -266.4) | 128 | w83291377 | [2-ralph-bridge-northbound-start.jpg](shots/2-ralph-bridge-northbound-start.jpg) |
| `2-ralph-bridge-northbound` | middle | 12.3 | (211.9, 23.2, -318.5) | 130 | w83291376 | [2-ralph-bridge-northbound-middle.jpg](shots/2-ralph-bridge-northbound-middle.jpg) |
| `2-ralph-bridge-northbound` | end | 24.4 | (165.8, 20.2, -372.3) | 130 | w83294499 | [2-ralph-bridge-northbound-end.jpg](shots/2-ralph-bridge-northbound-end.jpg) |
| `2-comparison-75m` | start | 0.1 | (-145.2, 3.8, -438.0) | 147 | w182470306 | [2-comparison-75m-start.jpg](shots/2-comparison-75m-start.jpg) |
| `2-comparison-75m` | middle | 7.9 | (-145.9, 3.5, -467.6) | 70 | w182470306 | [2-comparison-75m-middle.jpg](shots/2-comparison-75m-middle.jpg) |
| `2-comparison-75m` | end | 15.8 | (-156.8, 3.4, -501.1) | 147 | w182470301 | [2-comparison-75m-end.jpg](shots/2-comparison-75m-end.jpg) |
| `3-comparison-75m` | start | 0.1 | (196.8, 22.3, -336.4) | -49 | w83294499 | [3-comparison-75m-start.jpg](shots/3-comparison-75m-start.jpg) |
| `3-comparison-75m` | middle | 5.2 | (220.2, 22.9, -308.7) | -50 | w83291376 | [3-comparison-75m-middle.jpg](shots/3-comparison-75m-middle.jpg) |
| `3-comparison-75m` | end | 10.2 | (245.4, 22.9, -278.1) | -51 | w83291377 | [3-comparison-75m-end.jpg](shots/3-comparison-75m-end.jpg) |
| `3-ralph-northbound` | start | 0.1 | (273.9, 22.0, -239.5) | 123 | w83291377 | [3-ralph-northbound-start.jpg](shots/3-ralph-northbound-start.jpg) |
| `3-ralph-northbound` | middle | 7.8 | (238.8, 23.1, -286.5) | 128 | w83291376 | [3-ralph-northbound-middle.jpg](shots/3-ralph-northbound-middle.jpg) |
| `3-ralph-northbound` | end | 15.3 | (197.3, 22.3, -335.7) | 131 | w83294499 | [3-ralph-northbound-end.jpg](shots/3-ralph-northbound-end.jpg) |
| `3-corridor-to-spawn` | start | 0.1 | (229.7, 23.0, -297.5) | -50 | w83291376 | [3-corridor-to-spawn-start.jpg](shots/3-corridor-to-spawn-start.jpg) |
| `3-corridor-to-spawn` | middle | 18.2 | (313.3, 22.7, -162.4) | -69 | w83291377 | [3-corridor-to-spawn-middle.jpg](shots/3-corridor-to-spawn-middle.jpg) |
| `3-corridor-to-spawn` | end | 36.2 | (336.9, 24.3, -0.1) | -96 | w83291377 | [3-corridor-to-spawn-end.jpg](shots/3-corridor-to-spawn-end.jpg) |
| `3-original-entry` | start | 0.1 | (320.4, 22.8, -139.3) | -74 | w83291377 | [3-original-entry-start.jpg](shots/3-original-entry-start.jpg) |
| `3-original-entry` | middle | 38.6 | (217.7, 20.7, -8.7) | -94 | w182470299 | [3-original-entry-middle.jpg](shots/3-original-entry-middle.jpg) |
| `3-original-entry` | end | 77.1 | (258.7, 24.3, -1.6) | 13 | skatepark:h4w-skatepark | [3-original-entry-end.jpg](shots/3-original-entry-end.jpg) |
| `3-willoughby-to-skatepark` | start | 0.1 | (320.4, 22.8, -139.3) | -74 | w83291377 | [3-willoughby-to-skatepark-start.jpg](shots/3-willoughby-to-skatepark-start.jpg) |
| `3-willoughby-to-skatepark` | middle | 22.8 | (223.1, 19.8, -85.7) | -94 | w182470299 | [3-willoughby-to-skatepark-middle.jpg](shots/3-willoughby-to-skatepark-middle.jpg) |
| `3-willoughby-to-skatepark` | end | 45.4 | (277.1, 24.2, -7.5) | 3 | ground | [3-willoughby-to-skatepark-end.jpg](shots/3-willoughby-to-skatepark-end.jpg) |
| `3-park-pad` | start | 0.1 | (300.4, 25.9, -8.1) | 178 | zone3:skatepark:street-course | [3-park-pad-start.jpg](shots/3-park-pad-start.jpg) |
| `3-park-pad` | middle | 1.8 | (289.8, 24.7, -8.4) | 179 | zone3:skatepark:manual-pad | [3-park-pad-middle.jpg](shots/3-park-pad-middle.jpg) |
| `3-park-pad` | end | 3.3 | (278.3, 24.2, -8.4) | 180 | zone3:skatepark:street-course | [3-park-pad-end.jpg](shots/3-park-pad-end.jpg) |
| `3-park-bank` | start | 0.1 | (282.1, 24.2, -9.3) | -90 | zone3:skatepark:street-course | [3-park-bank-start.jpg](shots/3-park-bank-start.jpg) |
| `3-park-bank` | middle | 1.3 | (282.1, 24.7, -5.3) | -90 | zone3:skatepark:street-course | [3-park-bank-middle.jpg](shots/3-park-bank-middle.jpg) |
| `3-park-bank` | end | 2.3 | (282.1, 24.2, 0.4) | -90 | zone3:skatepark:street-course | [3-park-bank-end.jpg](shots/3-park-bank-end.jpg) |
| `3-park-return-to-trail` | start | 0.1 | (274.2, 24.3, -6.5) | 10 | skatepark:h4w-skatepark | [3-park-return-to-trail-start.jpg](shots/3-park-return-to-trail-start.jpg) |
| `3-park-return-to-trail` | middle | 6.9 | (313.2, 25.9, -8.3) | -13 | zone3:skatepark:east-entry | [3-park-return-to-trail-middle.jpg](shots/3-park-return-to-trail-middle.jpg) |
| `3-park-return-to-trail` | end | 13.7 | (336.8, 24.4, 6.2) | -92 | w83291377 | [3-park-return-to-trail-end.jpg](shots/3-park-return-to-trail-end.jpg) |
| `3-freedom-east-path` | start | 0.1 | (335.9, 24.9, 47.1) | -90 | w83291377 | [3-freedom-east-path-start.jpg](shots/3-freedom-east-path-start.jpg) |
| `3-freedom-east-path` | middle | 9.4 | (371.2, 26.6, 75.2) | 22 | w186814444 | [3-freedom-east-path-middle.jpg](shots/3-freedom-east-path-middle.jpg) |
| `3-freedom-east-path` | end | 18.8 | (426.8, 27.8, 66.0) | -8 | w186814444 | [3-freedom-east-path-end.jpg](shots/3-freedom-east-path-end.jpg) |
| `3-freedom-east-return` | start | 0.1 | (425.8, 27.8, 65.8) | 173 | w186814444 | [3-freedom-east-return-start.jpg](shots/3-freedom-east-return-start.jpg) |
| `3-freedom-east-return` | middle | 9.0 | (373.2, 26.8, 74.3) | -157 | w186814444 | [3-freedom-east-return-middle.jpg](shots/3-freedom-east-return-middle.jpg) |
| `3-freedom-east-return` | end | 17.8 | (335.9, 24.9, 46.4) | 90 | w83291377 | [3-freedom-east-return-end.jpg](shots/3-freedom-east-return-end.jpg) |
| `3-freedom-to-south-seam` | start | 0.1 | (335.8, 24.8, 15.6) | -90 | w83291377 | [3-freedom-to-south-seam-start.jpg](shots/3-freedom-to-south-seam-start.jpg) |
| `3-freedom-to-south-seam` | middle | 10.8 | (326.6, 24.8, 106.0) | -105 | w83291377 | [3-freedom-to-south-seam-middle.jpg](shots/3-freedom-to-south-seam-middle.jpg) |
| `3-freedom-to-south-seam` | end | 21.3 | (296.6, 25.7, 196.9) | -112 | w83291377 | [3-freedom-to-south-seam-end.jpg](shots/3-freedom-to-south-seam-end.jpg) |
| `3-east-avenue-curb-ramps` | start | 0.1 | (225.7, 30.1, 170.6) | -75 | w1043074288 | [3-east-avenue-curb-ramps-start.jpg](shots/3-east-avenue-curb-ramps-start.jpg) |
| `3-east-avenue-curb-ramps` | middle | 2.7 | (228.4, 29.7, 181.5) | -76 | zone3:east-avenue:crosswalk-return | [3-east-avenue-curb-ramps-middle.jpg](shots/3-east-avenue-curb-ramps-middle.jpg) |
| `3-east-avenue-curb-ramps` | end | 5.2 | (238.7, 29.3, 181.7) | 14 | w1043074287 | [3-east-avenue-curb-ramps-end.jpg](shots/3-east-avenue-curb-ramps-end.jpg) |
| `3-willoughby-street-to-field` | start | 0.1 | (87.4, 24.6, 89.8) | 0 | junction:87.36,89.8 | [3-willoughby-street-to-field-start.jpg](shots/3-willoughby-street-to-field-start.jpg) |
| `3-willoughby-street-to-field` | middle | 10.7 | (154.0, 25.6, 80.4) | 24 | w182470307 | [3-willoughby-street-to-field-middle.jpg](shots/3-willoughby-street-to-field-middle.jpg) |
| `3-willoughby-street-to-field` | end | 21.3 | (214.5, 23.8, 44.7) | 53 | w182470299 | [3-willoughby-street-to-field-end.jpg](shots/3-willoughby-street-to-field-end.jpg) |
| `4-comparison` | start | 0.1 | (197.9, 27.6, 335.7) | -135 | w83291377 | [4-comparison-start.jpg](shots/4-comparison-start.jpg) |
| `4-comparison` | middle | 5.1 | (171.7, 27.8, 360.8) | -136 | w83291377 | [4-comparison-middle.jpg](shots/4-comparison-middle.jpg) |
| `4-comparison` | end | 10.0 | (142.8, 28.0, 388.3) | -136 | w83291377 | [4-comparison-end.jpg](shots/4-comparison-end.jpg) |
| `4-bridge-to-inman-village` | start | 0.1 | (136.0, 32.8, 377.6) | 0 | w44062174 | [4-bridge-to-inman-village-start.jpg](shots/4-bridge-to-inman-village-start.jpg) |
| `4-bridge-to-inman-village` | middle | 13.8 | (234.1, 31.1, 363.3) | 30 | w44062166 | [4-bridge-to-inman-village-middle.jpg](shots/4-bridge-to-inman-village-middle.jpg) |
| `4-bridge-to-inman-village` | end | 27.3 | (300.2, 25.9, 363.1) | -74 | w93729375 | [4-bridge-to-inman-village-end.jpg](shots/4-bridge-to-inman-village-end.jpg) |
| `4-bridge-to-inman-village-return` | start | 0.1 | (299.9, 26.0, 362.0) | 104 | w93729375 | [4-bridge-to-inman-village-return-start.jpg](shots/4-bridge-to-inman-village-return-start.jpg) |
| `4-bridge-to-inman-village-return` | middle | 14.3 | (237.4, 30.9, 361.4) | -149 | w44062166 | [4-bridge-to-inman-village-return-middle.jpg](shots/4-bridge-to-inman-village-return-middle.jpg) |
| `4-bridge-to-inman-village-return` | end | 28.3 | (134.8, 32.8, 377.6) | -180 | w44062174 | [4-bridge-to-inman-village-return-end.jpg](shots/4-bridge-to-inman-village-return-end.jpg) |
| `4-bridge-to-alaska` | start | 0.1 | (148.0, 32.9, 369.5) | 180 | w638316217 | [4-bridge-to-alaska-start.jpg](shots/4-bridge-to-alaska-start.jpg) |
| `4-bridge-to-alaska` | middle | 10.9 | (87.8, 32.9, 370.0) | -178 | w1510444346 | [4-bridge-to-alaska-middle.jpg](shots/4-bridge-to-alaska-middle.jpg) |
| `4-bridge-to-alaska` | end | 21.8 | (45.5, 36.4, 348.5) | 90 | w9278236 | [4-bridge-to-alaska-end.jpg](shots/4-bridge-to-alaska-end.jpg) |
| `4-bridge-to-alaska-return` | start | 0.1 | (45.5, 36.3, 349.0) | -91 | w9278236 | [4-bridge-to-alaska-return-start.jpg](shots/4-bridge-to-alaska-return-start.jpg) |
| `4-bridge-to-alaska-return` | middle | 12.8 | (91.7, 32.9, 369.9) | 2 | w1510444346 | [4-bridge-to-alaska-return-middle.jpg](shots/4-bridge-to-alaska-return-middle.jpg) |
| `4-bridge-to-alaska-return` | end | 25.6 | (148.8, 32.9, 369.5) | -1 | w638316217 | [4-bridge-to-alaska-return-end.jpg](shots/4-bridge-to-alaska-return-end.jpg) |
| `4-alaska-crosswalk` | start | 0.1 | (54.6, 33.2, 385.5) | 104 | w638312732 | [4-alaska-crosswalk-start.jpg](shots/4-alaska-crosswalk-start.jpg) |
| `4-alaska-crosswalk` | middle | 2.0 | (52.7, 33.8, 378.0) | 103 | w41545422 | [4-alaska-crosswalk-middle.jpg](shots/4-alaska-crosswalk-middle.jpg) |
| `4-alaska-crosswalk` | end | 3.8 | (51.0, 34.4, 370.4) | 104 | zone4:alaska:east-landing | [4-alaska-crosswalk-end.jpg](shots/4-alaska-crosswalk-end.jpg) |
| `4-alaska-crosswalk-return` | start | 0.1 | (51.1, 34.4, 371.2) | -77 | w1510444346 | [4-alaska-crosswalk-return-start.jpg](shots/4-alaska-crosswalk-return-start.jpg) |
| `4-alaska-crosswalk-return` | middle | 1.8 | (52.8, 33.8, 378.1) | -76 | w41545422 | [4-alaska-crosswalk-return-middle.jpg](shots/4-alaska-crosswalk-return-middle.jpg) |
| `4-alaska-crosswalk-return` | end | 3.4 | (54.7, 33.2, 386.0) | -76 | w638312732 | [4-alaska-crosswalk-return-end.jpg](shots/4-alaska-crosswalk-return-end.jpg) |
| `4-bernina-neighborhood` | start | 0.1 | (310.0, 25.3, 161.0) | -109 | w83291377 | [4-bernina-neighborhood-start.jpg](shots/4-bernina-neighborhood-start.jpg) |
| `4-bernina-neighborhood` | middle | 7.3 | (279.5, 26.9, 172.8) | 166 | w1431135523 | [4-bernina-neighborhood-middle.jpg](shots/4-bernina-neighborhood-middle.jpg) |
| `4-bernina-neighborhood` | end | 14.5 | (265.3, 27.2, 206.5) | -109 | w1043074286 | [4-bernina-neighborhood-end.jpg](shots/4-bernina-neighborhood-end.jpg) |
| `4-bernina-neighborhood-return` | start | 0.1 | (265.5, 27.2, 205.8) | 71 | w1043074286 | [4-bernina-neighborhood-return-start.jpg](shots/4-bernina-neighborhood-return-start.jpg) |
| `4-bernina-neighborhood-return` | middle | 7.1 | (278.0, 27.1, 172.5) | -9 | w1043074286 | [4-bernina-neighborhood-return-middle.jpg](shots/4-bernina-neighborhood-return-middle.jpg) |
| `4-bernina-neighborhood-return` | end | 14.1 | (310.4, 25.3, 159.9) | 71 | w83291377 | [4-bernina-neighborhood-return-end.jpg](shots/4-bernina-neighborhood-return-end.jpg) |
| `4-steel-at-grade-access` | start | 0.1 | (257.1, 26.4, 263.6) | -126 | w83291377 | [4-steel-at-grade-access-start.jpg](shots/4-steel-at-grade-access-start.jpg) |
| `4-steel-at-grade-access` | middle | 8.5 | (270.6, 25.9, 301.4) | -52 | w208783340 | [4-steel-at-grade-access-middle.jpg](shots/4-steel-at-grade-access-middle.jpg) |
| `4-steel-at-grade-access` | end | 16.8 | (305.6, 24.8, 316.1) | 31 | w44062166 | [4-steel-at-grade-access-end.jpg](shots/4-steel-at-grade-access-end.jpg) |
| `4-steel-at-grade-access-return` | start | 0.1 | (304.8, 24.8, 316.6) | -146 | w44062166 | [4-steel-at-grade-access-return-start.jpg](shots/4-steel-at-grade-access-return-start.jpg) |
| `4-steel-at-grade-access-return` | middle | 8.7 | (271.1, 25.8, 301.6) | 127 | w208783340 | [4-steel-at-grade-access-return-middle.jpg](shots/4-steel-at-grade-access-return-middle.jpg) |
| `4-steel-at-grade-access-return` | end | 17.2 | (258.0, 26.4, 262.5) | 54 | w83291377 | [4-steel-at-grade-access-return-end.jpg](shots/4-steel-at-grade-access-return-end.jpg) |
| `4-freedom-park-to-sampson` | start | 0.1 | (-139.8, 40.3, 311.2) | -147 | w44851091 | [4-freedom-park-to-sampson-start.jpg](shots/4-freedom-park-to-sampson-start.jpg) |
| `4-freedom-park-to-sampson` | middle | 7.2 | (-175.3, 40.8, 336.4) | -146 | w44851091 | [4-freedom-park-to-sampson-middle.jpg](shots/4-freedom-park-to-sampson-middle.jpg) |
| `4-freedom-park-to-sampson` | end | 14.2 | (-208.3, 41.0, 363.9) | -102 | w30977521 | [4-freedom-park-to-sampson-end.jpg](shots/4-freedom-park-to-sampson-end.jpg) |
| `4-freedom-park-to-sampson-return` | start | 0.1 | (-208.1, 41.0, 363.2) | 77 | w30977521 | [4-freedom-park-to-sampson-return-start.jpg](shots/4-freedom-park-to-sampson-return-start.jpg) |
| `4-freedom-park-to-sampson-return` | middle | 7.2 | (-176.5, 40.8, 337.2) | 32 | w44851091 | [4-freedom-park-to-sampson-return-middle.jpg](shots/4-freedom-park-to-sampson-return-middle.jpg) |
| `4-freedom-park-to-sampson-return` | end | 14.3 | (-139.1, 40.3, 310.8) | 32 | w44851091 | [4-freedom-park-to-sampson-return-end.jpg](shots/4-freedom-park-to-sampson-return-end.jpg) |
| `4-montag-access` | start | 0.1 | (144.1, 27.9, 387.1) | -136 | w83291377 | [4-montag-access-start.jpg](shots/4-montag-access-start.jpg) |
| `4-montag-access` | middle | 4.2 | (134.0, 27.9, 403.0) | -34 | w1431135522 | [4-montag-access-middle.jpg](shots/4-montag-access-middle.jpg) |
| `4-montag-access` | end | 8.2 | (156.0, 29.3, 401.7) | 1 | w9239208 | [4-montag-access-end.jpg](shots/4-montag-access-end.jpg) |
| `4-montag-access-return` | start | 0.1 | (155.3, 29.2, 401.8) | -169 | w9239208 | [4-montag-access-return-start.jpg](shots/4-montag-access-return-start.jpg) |
| `4-montag-access-return` | middle | 3.6 | (133.4, 28.0, 402.1) | 137 | w1431135522 | [4-montag-access-return-middle.jpg](shots/4-montag-access-return-middle.jpg) |
| `4-montag-access-return` | end | 7.0 | (144.7, 27.9, 386.6) | 44 | w83291377 | [4-montag-access-return-end.jpg](shots/4-montag-access-return-end.jpg) |
| `4-through-zone` | start | 0.1 | (304.1, 25.5, 178.1) | -112 | w83291377 | [4-through-zone-start.jpg](shots/4-through-zone-start.jpg) |
| `4-through-zone` | middle | 22.4 | (190.3, 27.7, 343.0) | -136 | w83291377 | [4-through-zone-middle.jpg](shots/4-through-zone-middle.jpg) |
| `4-through-zone` | end | 44.7 | (33.0, 29.0, 478.2) | -141 | w83291377 | [4-through-zone-end.jpg](shots/4-through-zone-end.jpg) |
| `5-dobbsEast` | start | 0.1 | (-479.8, 47.9, 613.2) | -1 | w1386528071 | [5-dobbsEast-start.jpg](shots/5-dobbsEast-start.jpg) |
| `5-dobbsEast` | middle | 37.4 | (-279.9, 43.1, 587.3) | -2 | junction:-277.87,587.33 | [5-dobbsEast-middle.jpg](shots/5-dobbsEast-middle.jpg) |
| `5-dobbsEast` | end | 74.7 | (-86.7, 31.6, 617.0) | -119 | w83291377 | [5-dobbsEast-end.jpg](shots/5-dobbsEast-end.jpg) |
| `5-dobbsWest` | start | 0.1 | (-86.7, 31.6, 617.0) | 61 | w83291377 | [5-dobbsWest-start.jpg](shots/5-dobbsWest-start.jpg) |
| `5-dobbsWest` | middle | 38.4 | (-276.8, 42.9, 587.4) | 178 | junction:-277.87,587.33 | [5-dobbsWest-middle.jpg](shots/5-dobbsWest-middle.jpg) |
| `5-dobbsWest` | end | 76.7 | (-479.7, 47.9, 613.2) | 179 | w1386528071 | [5-dobbsWest-end.jpg](shots/5-dobbsWest-end.jpg) |
| `5-mcGruderEast` | start | 0.1 | (-418.8, 41.8, 681.4) | -1 | w1386521191 | [5-mcGruderEast-start.jpg](shots/5-mcGruderEast-start.jpg) |
| `5-mcGruderEast` | middle | 25.1 | (-263.5, 36.7, 685.5) | -1 | w1386521191 | [5-mcGruderEast-middle.jpg](shots/5-mcGruderEast-middle.jpg) |
| `5-mcGruderEast` | end | 50.0 | (-131.3, 32.4, 715.8) | -106 | w83291377 | [5-mcGruderEast-end.jpg](shots/5-mcGruderEast-end.jpg) |
| `5-mcGruderWest` | start | 0.1 | (-131.2, 32.4, 715.6) | 73 | w83291377 | [5-mcGruderWest-start.jpg](shots/5-mcGruderWest-start.jpg) |
| `5-mcGruderWest` | middle | 25.7 | (-263.5, 36.7, 685.5) | 179 | w1386521191 | [5-mcGruderWest-middle.jpg](shots/5-mcGruderWest-middle.jpg) |
| `5-mcGruderWest` | end | 51.3 | (-418.9, 41.8, 681.4) | 179 | w1386521191 | [5-mcGruderWest-end.jpg](shots/5-mcGruderWest-end.jpg) |
| `5-sampsonCross` | start | 0.1 | (-223.8, 39.5, 591.3) | -5 | w1384422449 | [5-sampsonCross-start.jpg](shots/5-sampsonCross-start.jpg) |
| `5-sampsonCross` | middle | 3.3 | (-212.4, 38.5, 595.7) | -20 | w1386510623 | [5-sampsonCross-middle.jpg](shots/5-sampsonCross-middle.jpg) |
| `5-sampsonCross` | end | 6.4 | (-211.1, 38.5, 608.7) | -92 | w1390910905 | [5-sampsonCross-end.jpg](shots/5-sampsonCross-end.jpg) |
| `5-krogSeam` | start | 0.1 | (-135.4, 32.6, 729.6) | -107 | w83291377 | [5-krogSeam-start.jpg](shots/5-krogSeam-start.jpg) |
| `5-krogSeam` | middle | 7.1 | (-149.4, 33.5, 786.7) | -103 | w83291377 | [5-krogSeam-middle.jpg](shots/5-krogSeam-middle.jpg) |
| `5-krogSeam` | end | 14.1 | (-160.2, 34.2, 848.0) | -100 | w1043756762 | [5-krogSeam-end.jpg](shots/5-krogSeam-end.jpg) |
| `5-comparison` | start | 0.1 | (-72.8, 31.3, 593.9) | -125 | w83291377 | [5-comparison-start.jpg](shots/5-comparison-start.jpg) |
| `5-comparison` | middle | 4.6 | (-91.5, 31.8, 625.6) | -119 | w83291377 | [5-comparison-middle.jpg](shots/5-comparison-middle.jpg) |
| `5-comparison` | end | 9.0 | (-109.0, 32.0, 660.6) | -115 | w83291377 | [5-comparison-end.jpg](shots/5-comparison-end.jpg) |
| `6-trailSouth` | start | 0.1 | (42.2, 28.9, 470.8) | -141 | w83291377 | [6-trailSouth-start.jpg](shots/6-trailSouth-start.jpg) |
| `6-trailSouth` | middle | 7.6 | (-5.8, 29.8, 512.4) | -137 | w83291377 | [6-trailSouth-middle.jpg](shots/6-trailSouth-middle.jpg) |
| `6-trailSouth` | end | 15.1 | (-49.5, 30.8, 561.9) | -129 | w83291377 | [6-trailSouth-end.jpg](shots/6-trailSouth-end.jpg) |
| `6-trailNorth` | start | 0.1 | (-49.2, 30.8, 561.5) | 52 | w83291377 | [6-trailNorth-start.jpg](shots/6-trailNorth-start.jpg) |
| `6-trailNorth` | middle | 7.5 | (-7.1, 29.8, 513.8) | 43 | w83291377 | [6-trailNorth-middle.jpg](shots/6-trailNorth-middle.jpg) |
| `6-trailNorth` | end | 14.9 | (42.8, 28.9, 470.3) | 39 | w83291377 | [6-trailNorth-end.jpg](shots/6-trailNorth-end.jpg) |
| `6-curveWalk` | start | 0.1 | (0.4, 28.5, 539.3) | 80 | inman-curve-sidewalk | [6-curveWalk-start.jpg](shots/6-curveWalk-start.jpg) |
| `6-curveWalk` | middle | 9.1 | (24.1, 28.0, 507.0) | -57 | inman-curve-sidewalk | [6-curveWalk-middle.jpg](shots/6-curveWalk-middle.jpg) |
| `6-curveWalk` | end | 18.1 | (56.6, 27.8, 542.7) | -43 | inman-curve-sidewalk | [6-curveWalk-end.jpg](shots/6-curveWalk-end.jpg) |
| `6-curveWalkBack` | start | 0.1 | (56.4, 27.8, 542.6) | 137 | inman-curve-sidewalk | [6-curveWalkBack-start.jpg](shots/6-curveWalkBack-start.jpg) |
| `6-curveWalkBack` | middle | 9.0 | (24.4, 28.1, 507.6) | 132 | inman-curve-sidewalk | [6-curveWalkBack-middle.jpg](shots/6-curveWalkBack-middle.jpg) |
| `6-curveWalkBack` | end | 17.8 | (0.4, 28.5, 539.6) | -100 | inman-curve-sidewalk | [6-curveWalkBack-end.jpg](shots/6-curveWalkBack-end.jpg) |
| `6-houseWalk` | start | 0.1 | (43.6, 28.1, 480.2) | -137 | w211062141 | [6-houseWalk-start.jpg](shots/6-houseWalk-start.jpg) |
| `6-houseWalk` | middle | 7.3 | (32.5, 28.3, 507.3) | -48 | inman-townhome-sidewalk | [6-houseWalk-middle.jpg](shots/6-houseWalk-middle.jpg) |
| `6-houseWalk` | end | 14.3 | (57.7, 27.8, 535.1) | -38 | inman-townhome-sidewalk | [6-houseWalk-end.jpg](shots/6-houseWalk-end.jpg) |
| `6-eastToTrail` | start | 0.1 | (137.5, 26.3, 586.4) | 129 | w1384938388 | [6-eastToTrail-start.jpg](shots/6-eastToTrail-start.jpg) |
| `6-eastToTrail` | middle | 17.6 | (75.1, 27.6, 515.1) | 132 | w1384938389 | [6-eastToTrail-middle.jpg](shots/6-eastToTrail-middle.jpg) |
| `6-eastToTrail` | end | 35.1 | (5.2, 29.6, 502.5) | -138 | w83291377 | [6-eastToTrail-end.jpg](shots/6-eastToTrail-end.jpg) |
| `6-trailToEast` | start | 0.1 | (24.3, 29.2, 485.3) | -138 | w83291377 | [6-trailToEast-start.jpg](shots/6-trailToEast-start.jpg) |
| `6-trailToEast` | middle | 14.8 | (60.3, 27.6, 541.0) | 41 | w334597491 | [6-trailToEast-middle.jpg](shots/6-trailToEast-middle.jpg) |
| `6-trailToEast` | end | 29.6 | (117.0, 27.1, 561.8) | -48 | ground | [6-trailToEast-end.jpg](shots/6-trailToEast-end.jpg) |
| `6-lakeAvenue` | start | 0.1 | (343.4, 21.7, 538.9) | -138 | w742982443 | [6-lakeAvenue-start.jpg](shots/6-lakeAvenue-start.jpg) |
| `6-lakeAvenue` | middle | 28.0 | (208.0, 23.4, 647.4) | -140 | w742982443 | [6-lakeAvenue-middle.jpg](shots/6-lakeAvenue-middle.jpg) |
| `6-lakeAvenue` | end | 55.9 | (72.7, 28.2, 754.4) | -143 | w1384816631 | [6-lakeAvenue-end.jpg](shots/6-lakeAvenue-end.jpg) |
| `6-lakeCross` | start | 0.1 | (354.8, 24.1, 591.8) | 89 | w1384831585 | [6-lakeCross-start.jpg](shots/6-lakeCross-start.jpg) |
| `6-lakeCross` | middle | 10.7 | (355.6, 21.9, 540.3) | 89 | w1384831585 | [6-lakeCross-middle.jpg](shots/6-lakeCross-middle.jpg) |
| `6-lakeCross` | end | 21.2 | (355.7, 21.3, 499.9) | 48 | w93729374 | [6-lakeCross-end.jpg](shots/6-lakeCross-end.jpg) |
| `6-ashlandWest` | start | 0.1 | (94.4, 26.6, 714.0) | -169 | junction:98.05,718.25 | [6-ashlandWest-start.jpg](shots/6-ashlandWest-start.jpg) |
| `6-ashlandWest` | middle | 11.9 | (24.5, 25.9, 727.5) | -169 | w1384940340 | [6-ashlandWest-middle.jpg](shots/6-ashlandWest-middle.jpg) |
| `6-ashlandWest` | end | 23.7 | (-45.9, 26.7, 739.0) | 171 | w1384940340 | [6-ashlandWest-end.jpg](shots/6-ashlandWest-end.jpg) |
| `6-comparison` | start | 0.1 | (27.4, 29.1, 482.8) | -140 | w83291377 | [6-comparison-start.jpg](shots/6-comparison-start.jpg) |
| `6-comparison` | middle | 4.6 | (-0.1, 29.7, 507.3) | -138 | w83291377 | [6-comparison-middle.jpg](shots/6-comparison-middle.jpg) |
| `6-comparison` | end | 9.0 | (-27.0, 30.3, 535.4) | -132 | w83291377 | [6-comparison-end.jpg](shots/6-comparison-end.jpg) |
| `7-seamToKrog` | start | 0.1 | (-135.4, 32.6, 729.6) | -107 | w83291377 | [7-seamToKrog-start.jpg](shots/7-seamToKrog-start.jpg) |
| `7-seamToKrog` | middle | 6.9 | (-149.3, 33.5, 786.5) | -103 | w83291377 | [7-seamToKrog-middle.jpg](shots/7-seamToKrog-middle.jpg) |
| `7-seamToKrog` | end | 13.8 | (-160.2, 34.2, 847.8) | -100 | w1043756762 | [7-seamToKrog-end.jpg](shots/7-seamToKrog-end.jpg) |
| `7-comparison` | start | 0.1 | (-146.4, 33.3, 773.3) | -103 | w83291377 | [7-comparison-start.jpg](shots/7-comparison-start.jpg) |
| `7-comparison` | middle | 4.5 | (-153.6, 33.8, 809.0) | -100 | w1043756762 | [7-comparison-middle.jpg](shots/7-comparison-middle.jpg) |
| `7-comparison` | end | 8.9 | (-160.2, 34.2, 848.0) | -100 | w1043756762 | [7-comparison-end.jpg](shots/7-comparison-end.jpg) |
| `7-crossingMarketSouth` | start | 0.1 | (-150.0, 33.5, 788.1) | -99 | w83291377 | [7-crossingMarketSouth-start.jpg](shots/7-crossingMarketSouth-start.jpg) |
| `7-crossingMarketSouth` | middle | 19.3 | (-93.1, 31.6, 849.0) | -96 | w742982435 | [7-crossingMarketSouth-middle.jpg](shots/7-crossingMarketSouth-middle.jpg) |
| `7-crossingMarketSouth` | end | 38.4 | (-95.5, 31.8, 969.1) | -85 | w742982435 | [7-crossingMarketSouth-end.jpg](shots/7-crossingMarketSouth-end.jpg) |
| `7-marketCanopy` | start | 0.1 | (-150.0, 33.5, 788.1) | -99 | w83291377 | [7-marketCanopy-start.jpg](shots/7-marketCanopy-start.jpg) |
| `7-marketCanopy` | middle | 14.6 | (-80.8, 30.5, 808.0) | -5 | w742982437 | [7-marketCanopy-middle.jpg](shots/7-marketCanopy-middle.jpg) |
| `7-marketCanopy` | end | 29.1 | (-44.4, 30.2, 864.8) | -110 | zone7-market-forecourt | [7-marketCanopy-end.jpg](shots/7-marketCanopy-end.jpg) |
| `7-krogToSouthTrail` | start | 0.1 | (-159.7, 34.2, 845.0) | -100 | w1043756762 | [7-krogToSouthTrail-start.jpg](shots/7-krogToSouthTrail-start.jpg) |
| `7-krogToSouthTrail` | middle | 7.5 | (-170.0, 34.9, 905.6) | -100 | w1043756762 | [7-krogToSouthTrail-middle.jpg](shots/7-krogToSouthTrail-middle.jpg) |
| `7-krogToSouthTrail` | end | 14.8 | (-180.3, 35.3, 968.5) | -99 | w1043756762 | [7-krogToSouthTrail-end.jpg](shots/7-krogToSouthTrail-end.jpg) |
| `7-studioplex` | start | 0.1 | (-163.3, 34.5, 866.2) | -100 | w1043756762 | [7-studioplex-start.jpg](shots/7-studioplex-start.jpg) |
| `7-studioplex` | middle | 9.5 | (-179.2, 35.0, 911.9) | 172 | w1396654868 | [7-studioplex-middle.jpg](shots/7-studioplex-middle.jpg) |
| `7-studioplex` | end | 18.8 | (-229.3, 38.8, 899.7) | 178 | w1396654868 | [7-studioplex-end.jpg](shots/7-studioplex-end.jpg) |
| `7-auburn` | start | 0.1 | (-222.3, 37.6, 810.0) | -138 | w1390892437 | [7-auburn-start.jpg](shots/7-auburn-start.jpg) |
| `7-auburn` | middle | 20.5 | (-321.1, 42.7, 901.7) | -138 | w1390892437 | [7-auburn-middle.jpg](shots/7-auburn-middle.jpg) |
| `7-auburn` | end | 40.8 | (-416.5, 47.2, 969.7) | -180 | ground | [7-auburn-end.jpg](shots/7-auburn-end.jpg) |
| `7-euclid` | start | 0.1 | (479.8, 42.3, 853.4) | -141 | w1384906428 | [7-euclid-start.jpg](shots/7-euclid-start.jpg) |
| `7-euclid` | middle | 15.6 | (404.1, 42.9, 914.6) | -141 | w1384906428 | [7-euclid-middle.jpg](shots/7-euclid-middle.jpg) |
| `7-euclid` | end | 31.1 | (324.7, 42.4, 969.7) | -180 | ground | [7-euclid-end.jpg](shots/7-euclid-end.jpg) |
