# Zone seams and view tests · Ralph McGill bridge, connector, look-back turn

December 8 and 9, 2026. Evidence for #484 and #490. The spec `e2e/zone-seams.spec.js` made all captures and both JSON reports. The decision entries are in `docs/decisions.md` (December 8, 2026 · Zone decal depth order and box view test; December 9, 2026 · Zone seam flicker limits on a hardware GPU).

All runs used headless Chromium at 1280 × 720, `quality=high`, with pedestrians, cars and wind off. The #484 captures and [seams.json](seams.json) are from a Tesla T4 (ANGLE, Vulkan, December 9). The #490 captures and [culling.json](culling.json) are from the software GPU (SwiftShader, December 8).

## #484 · Depth seams and the swap

### Delayed load

The spec holds back `corridor.glb` and `ralph-mcgill-bridge.glb`, captures the fallback, then releases the files.

| View | Art held back (fallback) | Art in view, before this change | Art in view, after this change |
| --- | --- | --- | --- |
| North approach | [fallback](north-approach-fallback.jpg) | [before](north-approach-before.jpg) | [after](north-approach-after.jpg) |
| South approach | [fallback](south-approach-fallback.jpg) | [before](south-approach-before.jpg) | [after](south-approach-after.jpg) |
| South landing | | [before](south-landing-before.jpg) | [after](south-landing-after.jpg) |
| Landing from above (30 m) | | [before](landing-overhead-before.jpg) | [after](landing-overhead-after.jpg) |

"Before" and "after" are the same page and the same camera. "Before" has the decal offset off. "After" has it on.

Checks that passed ([seams.json](seams.json)):

- With the files held back, the geodata bridge structure stays in view and each of the 15 ground samples has a surface. No piece is missing.
- When the files arrive, the base bridge structure and the older deck paving (`Trail_Ralph_McGill_Deck`) are out of view, and the bridge art and the corridor concrete are in view.
- The collision is the same before the files arrive, after the swap, and at the end of the test: 271 colliders, the same collider identifiers, and the same surface, height and normal at the 15 samples (deck, both landings, trail, connector).
- Each joint, saw cut, crossing and tactile mesh in the scene has a constant offset on the side that its geometry gives. No pavement mesh has an offset. 56 pavement and decal meshes were in the scene; 7 were decals.
- A failed load of the bridge file keeps the geodata bridge in view and the collision the same: [capture](north-approach-failed-load.jpg).

### Stability of the surface

The spec moves the camera by 0.8 mm and 1.6 mm. At each of the three places it takes four shots: all, only the decals hidden, the geodata ground hidden, and the geodata ground and the art pavement and decals hidden. The skater is hidden and the cloud clock of the sky is stopped, so nothing moves but the camera.

- Art ground pixels: the pixels that change when the pavement and decals are hidden, at all three places. The mask uses two more shots with the geodata ground hidden, so a frame where the geodata ground wins the depth test does not remove a pixel. This change came after the T4 run: the tables below come from the earlier mask (all and art ground hidden, geodata ground shown).
- Ground flips: art ground pixels whose brightness changes by more than 20 levels.
- Decal flips: art ground pixels where a decal shows at some places and not at others.

The limits apply only on a hardware GPU: at most 2 % decal flips and 2.5 % ground flips at each view and ride place, and at the steep view at most 0.6 of the decal flips without the offset. On SwiftShader one count takes about 15 minutes, so there the spec makes only the captures.

Tesla T4, "before" with the decal offset off, "after" with it on:

| View | Art ground pixels | Ground flips, before | Ground flips, after | Decal flips, before | Decal flips, after | Decal flips after, part |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| North approach | 66316 | 493 | 477 | 136 | 114 | 0.17 % |
| South approach | 174182 | 745 | 749 | 453 | 436 | 0.25 % |
| South landing | 141668 | 350 | 350 | 528 | 520 | 0.37 % |
| Landing from above | 28675 | 772 | 390 | 970 | 349 | 1.22 % |

The offset cuts the flips at the steep view to 0.36 of the count without it. At the low views the counts are the same with and without the offset: the flips that stay are thin saw cut lines and edges, less than one pixel wide, that change with a move much smaller than one pixel.

The ride: the camera moves from the north approach over the bridge deck, offset on.

| Meters | Art ground pixels | Ground flips | Decal flips |
| ---: | ---: | ---: | ---: |
| 0 | 66316 | 383 | 6 |
| 4 | 171154 | 613 | 10 |
| 8 | 253407 | 523 | 20 |
| 12 | 141565 | 422 | 55 |
| 16 | 124289 | 758 | 39 |
| 20 | 207659 | 371 | 19 |
| 24 | 166213 | 236 | 64 |

The old count (December 8, SwiftShader: 10406 to 7691 at the north approach) used all `Trail_` meshes as the mask, plants too. On the T4, a map of its changed pixels showed them on grass blade edges, on the idle skater and on the cloud edges, not on the pavement.

### The gray wedge at the north approach

The spec samples the heights on a 1 m grid at the north approach (x 190 to 245, z -340 to -290): the geodata ground height minus the art pavement height. A positive gap puts the geodata ground in front of the art.

| Pavement mesh | Points | Under the geodata ground | Median gap | Largest gap |
| --- | ---: | ---: | ---: | ---: |
| `Trail_Angier_Concrete` | 96 | 96 | 192 mm | 272 mm |
| `Trail_Angier_Porous_Shoulder` | 25 | 24 | 172 mm | 230 mm |
| `Trail_Angier_Bank` | 350 | 325 | 207 mm | 915 mm |
| `Trail_Zone3_brushed_concrete` | 199 | 0 | -24 mm | -16 mm |

The zone 2 Angier trail lies under the geodata ground, so the geodata trail covers it. The zone 3 corridor concrete lies above it and shows. The edge between the two is the gray wedge. It is a height fault of the art, not a depth fault: no depth offset can repair a gap of 0.2 m. The spec records the heights with no pass limit.

### Decal gaps in the art

`node scripts/zones/decal-gaps.mjs` measures each decal mesh in each zone package against its pavement: [decal-gaps.json](decal-gaps.json). Saw cut and joint meshes of zones 3, 4, 5 and 7 are dark sheets with a median position 5 mm to 11 mm below the pavement. The joints, paint and tactile panels of zones 1 and 2 are 6 mm to 41 mm above it.

Art faults in the original audit:

- Some sheets have triangles above the pavement, and those triangles show as dark marks. The largest: `Trail_Highland sawcuts` in `eastside-zone4/highland-current.glb` (2702 of 6425 triangles), `Trail_McGruder fine concrete joints` (987 of 3663), `Trail_South saw cut` (527 of 3928), `Trail_Painted saw cuts` (476 of 3408), `Trail_Z7 control joints` (371 of 13526), `Trail_Highland saw cuts` (345 of 2829), `Trail_Bernina saw cuts` (276 of 1238), `Trail_Zone3 sawcut` in `corridor.glb` (260 of 10052).
- `Trail_Zone1 recessed control joints` has 1710 of 4855 triangles below the pavement in `north-approaches.glb`, and 448 of 1276 in `ponce-approaches.glb`.
- One `Trail_Angier ochre tactile panels` triangle in `eastside-zone-2/park.glb` is 97 mm below the pavement.
- North approach of the bridge: `Trail_Angier_Concrete` lies under the geodata trail surface (see the gray wedge above), and the corridor concrete ends in an uneven edge. The captures show a gray wedge on the tan trail.

The Highland, zone 1 and Irwin follow-up replaces the affected packages in the gap audit. Of the triangles with pavement below their centers, 2,702 Highland center-cut samples are above the pavement and 3,723 recessed-joint samples are below it. All 4,864 north-approach, 1,276 Ponce-approach, and six Irwin tactile samples clear the pavement. The audit still shows mixed samples elsewhere, including McGruder and the south trail.

## #490 · View tests

The spec compares, for each mesh, what the renderer draws with what is in the view. "Loose" is a mesh that is drawn while its box is out of the view. "Vanished" is a mesh that is not drawn while one of its vertices is in the view. The shadow proxies of the landmark models are not in the count: they are on the shadow layer and the main camera does not draw them (#199).

### Three matched angles

Each angle was read with the sphere test of Three.js only, and then with the box test of `src/render/ground-cull.js`, from the same camera in the same page ([culling.json](culling.json)).

| Angle | Capture | Draw calls, sphere test | Draw calls, box test | Triangles, sphere | Triangles, box | Loose meshes, sphere | Loose meshes, box | Vanished |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Ralph McGill bridge, south approach | [capture](angle-bridge.jpg) | 390 | 383 | 949977 | 899690 | 9 (52619 triangles) | 2 (2332 triangles) | 0 |
| Connector | [capture](angle-connector.jpg) | 267 | 263 | 646754 | 638748 | 6 (10864 triangles) | 2 (2858 triangles) | 0 |
| Look-back to the bridge | [capture](angle-look-back.jpg) | 389 | 384 | 915002 | 889422 | 5 (25580 triangles) | 0 (0 triangles) | 0 |

- No mesh vanished at any angle in either mode. No bound hides an object that is in the view.
- The loose meshes in the sphere column are long merged ground strips: their spheres are much larger than their boxes. The box test removes them from the draw list.
- The box test registers only plain meshes that cast no shadow, because a caster out of the view can put a shadow into the view. It also keeps a margin around the view. The loose meshes that stay in the box column are shadow casters or lie in that margin. The spec did not record which.
- At the bridge angle the first sphere reading and the last sphere reading had different draw counts, because zone art was added to the scene between them. The table uses the last reading, taken after the box reading.
- The far tree batch and the shop name batch have `frustumCulled = false` by design. The far tree coverage belongs to #288.

### Look-back turn

The camera stays on the trail south of the landing and turns in nine steps from the way ahead (180 degrees) to the bridge (0 degrees), with the box test on. Captures: [180](turn-00.jpg) · [135](turn-02.jpg) · [90](turn-04.jpg) · [45](turn-06.jpg) · [0](turn-08.jpg).

| Step | Degrees from the bridge | Draw calls | Triangles | Ground meshes hidden | Rail | Wall | Deck paving |
| ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 0 | 180 | 196 | 508036 | 590 | out of view | out of view | in view |
| 1 | 158 | 163 | 425192 | 641 | out of view | out of view | in view |
| 2 | 135 | 112 | 356244 | 684 | out of view | out of view | in view |
| 3 | 113 | 109 | 350814 | 683 | out of view | out of view | in view |
| 4 | 90 | 138 | 369899 | 657 | out of view | out of view | out of view |
| 5 | 68 | 213 | 569418 | 626 | out of view | out of view | in view |
| 6 | 45 | 357 | 818547 | 563 | in view | in view | in view |
| 7 | 23 | 385 | 871442 | 520 | in view | in view | in view |
| 8 | 0 | 384 | 889422 | 513 | in view | in view | in view |

- No mesh vanished at any step.
- The bridge rail (`Ralph_McGill_dark_galvanized_steel`) and the landing wall (`Ralph_landing_cast_retaining_wall`) come into view at 45 degrees and stay in view to the end of the turn. The test reads each vertex against the view, so "in view" means inside the view volume. It does not mean that no tree or wall is in front of it.
- The count of hidden ground meshes is largest when the camera looks away from the bridge, and the draw calls go down with it.

## Not verified

- A hardware GPU, a phone, and frame rate. The container gives 2 to 4 frames each second.
- No person looked at the game in motion. The captures are single frames.
- The full Playwright suite. This work ran only `e2e/zone-seams.spec.js` and the full Vitest suite, as `AGENTS.md` requires for a pull request.
- Zones 1, 2, 4, 5 and 7 in the browser. The offset rule is the same for all zones, and the gap table includes them, but the captures are of zone 3 and the zone 2 gateway only.
