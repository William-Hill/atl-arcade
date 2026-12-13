# Zone 3 geometry checks · Ralph McGill south landing and Willoughby approach

December 13, 2026. Evidence for #473, acceptance item 2. Train 3, lane L3 (#564). Base: `main` at `1517d59`.

The spec [`e2e/zone3-geometry.spec.js`](../../e2e/zone3-geometry.spec.js) made all results and captures in this folder:

```bash
npx playwright test e2e/zone3-geometry.spec.js --trace off
```

The run used headless Chromium with SwiftShader (a software GPU, no hardware GPU in the cloud container), at 960 × 540 and `quality=low`, with walkers, cars, crowd and NPC skaters off. The run takes 12 minutes. The checks read the collision sampler and the meshes of the live page, not the pixels. Thus the GPU changes only the time of the run.

- [surface.json](surface.json): the play surface, the curb ramps, the skatepark and the base faces
- [art.json](art.json): the art meshes and the geodata ground under them
- [rides.json](rides.json): the four rides with the follow camera

The limits come from the skate constants in `src/sim/skate/constants.js`. If a tuning change moves a constant, the limit moves with it.

## Result

All 3 tests pass. The checks found four faults on `main` (F1 to F4). These faults are outside the files of this lane, so the spec does not fix them. The spec lists them in `KNOWN`, reports them as known in `surface.json` and `art.json`, and fails on each new fault.

| Finding | Fault | Where | Owner |
| --- | --- | --- | --- |
| F1 | The Ralph McGill deck `w83291376` follows the terrain near its north joint: it rises 0.97 m in 2.75 m (35 %) and drops 0.82 m in 1.75 m (47 %). On these spans the normal y is 0.958 (under `rampNormalY` 0.97), and the slope from the normal is 0.30, not 0.47. | [208.9, -322.2] to [214.5, -315.5] | Bridge deck heights (`src/level/geo/bridges.js`) or the terrain under the deck |
| F2 | `rampAt()` adds the terrain slope to the ramp height but not to the ramp normal. On the East Avenue slope, ramp `w1043074287` is 14.0 %, and on ramp `w1043074288` the slope from the normal differs from the heights by 0.083. | [218.52, 186.63], [215.13, 172.70] | `src/level/geo/curbs.js` |
| F3 | Duplicate base faces by mapped ID: the Freedom Parkway bridge decks cover their approach ways, and the approach ways stay in the sampler on the same segment. Pairs: `w44851092` + `w1451196892` (Stone Mountain Trail), `w29094065` + `w525617222` (Freedom Parkway). | [290.1, 76.7] to [296.9, 64.0] | Bridge approach cuts (`src/level/geo/bridges.js`) |
| F4 | Bake faults in the zone 3 art: ground triangles with the winding down and the vertex normals up (the materials are double-sided, so these triangles are shaded as back faces), and coplanar faces of two meshes with no offset (Block Lofts facade: 208 face pairs). | See the tables below | `scripts/zone3/bake.py` and the GLB files |

## 1. Play surface, both directions

The spec samples the collision ground every 0.25 m along each line. The probe height follows the ground, so the bridge deck stays under the probe. The reverse direction is sampled again from the other end.

| Line | Meters | Largest step up | Largest drop | Largest grade (1 m) | Smallest normal y | Largest normal error | Lips over 2 cm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `ralph-mcgill-south-landing` (20 m north of the north joint to 80 m south of the south joint) | 154.50 | 0.117 m | 0.117 m | 0.469 (F1) | 0.958 (F1) | 0.169 (F1) | 1 |
| `trail-at-willoughby-turn` (30 m each side) | 60.00 | 0.007 m | 0.007 m | 0.028 | 0.999 | 0.010 | 0 |
| `willoughby-turn-mouth` (trail onto `w1431135526`) | 39.75 | 0.024 m | 0.024 m | 0.049 | 0.997 | 0.009 | 1 |
| `willoughby-access` (`w1431135526`, whole way) | 103.50 | 0.024 m | 0.024 m | 0.064 | 0.997 | 0.010 | 1 |
| `field-walk` (`w182470299` to the skatepark) | 162.25 | 0.017 m | 0.017 m | 0.066 | 0.995 | 0.010 | 0 |

Limits: step up at most `maxStep` (0.25 m), drop under `dropThreshold` (0.30 m), grade under `pushAccel / gravity` (0.40), normal y at least `rampNormalY` (0.97) on a trail, and normal error at most `coastDecel / gravity` (0.06). The normal error is the difference between the slope from the ground normal and the slope from the sampled heights. The spec does not measure it at a crease (a terrain triangle edge), because there the two one-sided slopes do not agree.

- No holes on any line.
- South of the south deck joint, the landing is clean: no grade, normal or step fault from the joint to 80 m south. The two seams have a lip under 2 cm, except the joint itself: 3.2 cm from `w83291376` to `w83291377` at [244.17, -279.69]. This is less than `maxStep`, and the rides go over it with no air.
- The Willoughby mouth has a 2.4 cm lip from `w83291377` to `w1431135526` at [322.15, -125.24]. This is also less than `maxStep`.

**Curb ramps in the zone (5):** the smallest normal y is 0.997. All normals face up. F2 lists the two ramps that are over the limits. The ramps at [229.20, 184.07], [225.71, 170.42] and `zone3:east-avenue:crosswalk-return` are within the limits.

**Skatepark (6,983 points on a 0.5 m grid in the traced plaza):** no holes, no normals that face down, and no point under `launchNormalY`. The smallest normal y is 0.404 (bowl wall). The largest angle between the normal and the height gradient is 1.42° (limit 2°), and 44 points on a crease are not measured. The deck has 82 (street course) and 62 (practice bowl) sliver triangles with two corners in the same centimeter. They have no area to stand on and the spec only counts them.

**Duplicate base faces by mapped ID:** 21,252 sampler shapes in the zone box. F3 gives the two duplicate pairs. No mapped ID is used two times in the strips, the skate surfaces or the objects of the zone.

## 2. Art meshes and the geodata ground

Packages: `ralph-mcgill` (41 meshes), `corridor` (15), `skatepark` (21), `south-join` (9). 103,049 art triangles and 93,706 geodata ground triangles near them. The spec puts the triangles in a 1 m grid. The cells of each triangle grow by 6 mm, so two faces that are closer than 6 mm across a cell boundary are compared.

- Duplicate faces (the same three corners to 1 mm): none.
- Coplanar faces of two meshes (planes parallel, gap under 1 mm, overlap over 5 mm):
  - The saw cut decals on the pavement have the constant polygon offset of #484, so they are stable.
  - The old deck paving `Trail_Ralph_McGill_Deck` and the corridor concrete overlap (14 face pairs). The game hides the old paving while the corridor is in view (`src/render/eastside-zone3.js`), so it never draws the two together.
  - Faults (F4):

| Meshes | Face pairs | Place [x, z] |
| --- | ---: | --- |
| Block Lofts limestone white + oxide siding | 115 | [233.7, -153.1] |
| Block Lofts window in shade + powder-coated and galvanized steel | 58 | [230.0, -151.7] |
| Block Lofts gray masonry + limestone white | 21 | [237.8, -154.6] |
| Block Lofts gray masonry + oxide siding | 14 | [239.1, -155.2] |
| `Park path concrete.001` + `Trail_Zone3 aggregate.001` | 1 | [225.3, -106.2] |

- Ground triangles with the winding against the vertex normals (F4):

| Package | Mesh | Flipped | Faces down |
| --- | --- | ---: | ---: |
| skatepark | `Trail_Zone3 aggregate.001` | 169 | 170 |
| skatepark | `Park_Deck 1` | 98 | 94 |
| skatepark | `Park path concrete.001` | 47 | 47 |
| skatepark | `Park_Deck 2` | 9 | 11 |
| south-join | `Park path concrete.002` | 57 | 57 |
| south-join | `Trail_Zone3 brushed concrete.001`, `Trail_Zone3 sawcut.001` | 4, 4 | 4, 4 |
| corridor | `Trail_Zone3 sawcut` | 6 | 6 |
| ralph-mcgill | `Trail_Angier_Bank`, `Trail_Angier_Porous_Shoulder` | 3, 5 | 3, 4 |
| skatepark | sign lettering (`SKATEPARK` ×4, `MEMORIAL SKATEPARK` ×2) | 1 each | 0 |

`Trail_Angier_Grass_Seeds` has 1,226 faces down. It is a plant mesh with a `Trail_` name, so the ground rule counts it. It is listed and not a ground fault.

Notes in `art.json` that the spec does not fail:

- 60 thin pairs, with a gap of 1 mm to 6 mm and no offset. Among them, `Park path concrete.002` over the geodata ground of `w1431135523` and `w83291377`, and `Trail_Angier_Concrete` over `w83291376`. `src/render/overlay-depth.js` expects 15 mm to 30 mm between the art pavement and the geodata ground. At 100 m the depth buffer resolves about 6 mm, so these can flicker far away.
- 4,574 coplanar face pairs inside one mesh, mostly the sign lettering and the Block Lofts limestone. One mesh has one material, so a color change can only come from different texture coordinates. Look at these in the next bake of F4.

The hardware-GPU flicker counts at the bridge, the landing and the connector are in [`reports/zone-seams`](../zone-seams/README.md) (#484, #490, Tesla T4).

## 3. Rides with the follow camera

The spec plans each ride with the real controller on the live sampler (`followLineScript`). The page then plays the input script at 60 fixed ticks for each second. Each ride starts at rest, and each one ended at the planned point with 0.00 m of drift.

| Ride | Meters | Falls | Respawns | Camera wall hits | Lowest camera over ground | Smallest skater height on screen | Frames out of view | Frames hidden | Air frames |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `landing-southbound` | 113.64 | 0 | 0 | 0 | 1.89 m | 0.168 | 0 | 0 | 0 |
| `landing-northbound` | 113.69 | 0 | 0 | 0 | 1.10 m | 0.175 | 0 | 0 | 0 |
| `turn-in-from-north` | 53.98 | 0 | 0 | 0 | 2.62 m | 0.195 | 0 | 0 | 0 |
| `turn-out-to-north` | 53.94 | 0 | 0 | 0 | 2.61 m | 0.194 | 0 | 0 | 0 |

Limits: the camera is 0.5 m or more over the ground under it, the skater is 6 % or more of the screen height, and no mesh is between the camera and her chest for more than 30 ticks. The spec casts the occlusion ray every third frame against all drawn meshes, which include the batched and instanced meshes (trees, props and building modules).

Captures (960 × 540):

- [South landing, southbound](landing-southbound-landing.png)
- [South landing, northbound](landing-northbound-landing.png)
- [Willoughby turn, from the north](turn-in-from-north-turn.png)
- [Willoughby turn, back to the trail](turn-out-to-north-turn.png)

An earlier run with a wrong start speed (2.5 m/s in the plan, rest in the page) went past the park sign at the turn. That sign hid Nia for 3 samples, under 30 ticks. The final plans do not pass behind the sign.
