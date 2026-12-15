# Zone seams and view tests · Ralph McGill bridge, connector, look-back turn

December 8, 9 and 12, 2026. Evidence for #484 and #490. The spec `e2e/zone-seams.spec.js` made all captures and both JSON reports. The decision entries are in `docs/decisions.md` (December 8, 2026 · Zone decal depth order and box view test; December 9, 2026 · Zone seam flicker limits on a hardware GPU).

All runs used headless Chromium at 1280 × 720, `quality=high`, with pedestrians, cars and wind off. The #484 captures are from the December 9 Tesla T4 run. [seams.json](seams.json) has the December 12 Tesla T4 measurements (ANGLE, Vulkan) with the new mask and shadow settings. The #490 captures and [culling.json](culling.json) are from the software GPU (SwiftShader, December 8).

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

These Vulkan measurements predate the bridge and corridor rebuild. For the rebuilt geometry and the coplanar control, see the [December 14 measurements](../../docs/decisions.md#2026-12-14--ralph-mcgill-fallback-and-corridor-depth-484).

The spec moves the camera by 0.8 mm and 1.6 mm. At each of the three places it takes four shots with different layers visible. The skater is hidden and the cloud clock is stopped. The test switches off shadow casting during the four-shot measurements and restores it for the report captures. In control measurements at 12 m, ground flips ranged from 0.76 % to 3.27 % with shadows, reached 0 % with no camera move and fell to 0.40 % in a run with the camera move and shadows off.

- Art ground pixels: the pixels that change when the pavement and decals are hidden, at all three places. The two mask shots hide geodata so a frame where the geodata ground wins the depth test does not remove a pixel.
- Ground flips: art ground pixels whose brightness changes by more than 20 levels.
- Decal flips: art ground pixels where a decal shows at some places and not at others.

The limits apply only on a hardware GPU: at most 2 % decal flips and 2.5 % ground flips at each view and ride place, and at the steep view at most 0.6 of the decal flips without the offset. On SwiftShader one count takes about 15 minutes, so there the spec makes only the captures.

Tesla T4, "before" with the decal offset off, "after" with it on:

| View | Art ground pixels | Ground flips, before | Ground flips, after | Decal flips, before | Decal flips, after | Decal flips after, part |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| North approach | 66373 | 289 | 289 | 12 | 11 | 0.02 % |
| South approach | 133882 | 411 | 414 | 422 | 412 | 0.31 % |
| South landing | 91858 | 233 | 228 | 541 | 531 | 0.58 % |
| Landing from above | 23919 | 595 | 146 | 735 | 171 | 0.71 % |

The offset cuts the decal flips at the steep view to 0.23 of the count without it. The count changes by at most 10 decal pixels at each low view.

The ride: the camera moves from the north approach over the bridge deck, offset on.

| Meters | Art ground pixels | Ground flips | Decal flips |
| ---: | ---: | ---: | ---: |
| 0 | 66373 | 289 | 11 |
| 4 | 122407 | 421 | 13 |
| 8 | 193017 | 334 | 27 |
| 12 | 93685 | 1449 | 1067 |
| 16 | 83542 | 289 | 22 |
| 20 | 151186 | 167 | 25 |
| 24 | 116291 | 433 | 77 |

The old count (December 8, SwiftShader: 10406 to 7691 at the north approach) used all `Trail_` meshes as the mask, plants too. On the T4, a map of its changed pixels showed them on grass blade edges, on the idle skater and on the cloud edges, not on the pavement.

### The gray wedge at the north approach

The spec samples the heights on a 1 m grid at the north approach (x 190 to 245, z -340 to -290): the geodata ground height minus the art pavement height. A positive gap puts the geodata ground in front of the art.

| Pavement mesh | Points | Under the geodata ground | Median gap | Largest gap |
| --- | ---: | ---: | ---: | ---: |
| `Trail_Angier_Concrete` | 96 | 96 | 192 mm | 272 mm |
| `Trail_Angier_Porous_Shoulder` | 25 | 24 | 172 mm | 230 mm |
| `Trail_Angier_Bank` | 350 | 325 | 207 mm | 915 mm |
| `Trail_Zone3_brushed_concrete` | 199 | 0 | -24 mm | -16 mm |

The original Angier trail lay below the geodata ground, creating the gray wedge at the corridor edge. After the [north approach rebuild](../../assets/landmarks/ponce-trial/ralph-mcgill/provenance.json), all 96 concrete samples cleared the ground by a median of 19 mm. All 375 bank and shoulder samples cleared it too. The current seam test rejects buried concrete.

### Decal gaps in the art

`node scripts/zones/decal-gaps.mjs` measures each decal mesh in each zone package against its pavement: [decal-gaps.json](decal-gaps.json). Saw cut and joint meshes of zones 3, 4, 5 and 7 are dark sheets with a median position 5 mm to 11 mm below the pavement. The joints, paint and tactile panels of zones 1 and 2 are 6 mm to 41 mm above it.

Art faults in the original audit:

- Some sheets have triangles above the pavement, and those triangles show as dark marks. The largest: `Trail_Highland sawcuts` in `eastside-zone4/highland-current.glb` (2702 of 6425 triangles), `Trail_McGruder fine concrete joints` (987 of 3663), `Trail_South saw cut` (527 of 3928), `Trail_Painted saw cuts` (476 of 3408), `Trail_Z7 control joints` (371 of 13526), `Trail_Highland saw cuts` (345 of 2829), `Trail_Bernina saw cuts` (276 of 1238), `Trail_Zone3 sawcut` in `corridor.glb` (260 of 10052).
- `Trail_Zone1 recessed control joints` has 1710 of 4855 triangles below the pavement in `north-approaches.glb`, and 448 of 1276 in `ponce-approaches.glb`.
- One `Trail_Angier ochre tactile panels` triangle in `eastside-zone-2/park.glb` is 97 mm below the pavement.
- North approach of the bridge: `Trail_Angier_Concrete` lies under the geodata trail surface (see the gray wedge above), and the corridor concrete ends in an uneven edge. The captures show a gray wedge on the tan trail.

The updated gap audit covers the rebuilt Highland, zone 1 and Irwin packages. Of the triangles with pavement below their centers, 2,702 Highland center-cut samples are above the pavement and 3,723 recessed-joint samples are below it. All 4,864 north-approach, 1,276 Ponce-approach, and six Irwin tactile samples clear the pavement. The audit still shows mixed samples elsewhere, including McGruder and the south trail.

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
