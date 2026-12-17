# PR #465 review dispositions

[GitHub review](https://github.com/William-Hill/atl-arcade/pull/465) checked December 16, 2026. Ten inline threads, three already resolved. The seven below were open at the time of the local review. These draft replies record the fixes before shipping.

## [Runtime classification · 4849617917](https://github.com/William-Hill/atl-arcade/pull/465#discussion_r4849617917) · Fixed

I reproduced both East Avenue mismatches. The source script and Zone 3 now share `zone3Building`. The generator retains the OSM type for the record and matches the classified type with the final height. `scripts/building-sources.test.js` compares the selected IDs, styles and rule references against the loaded game, including w973976336 and w973976337.

## [Porch clearance · 4849617922](https://github.com/William-Hill/atl-arcade/pull/465#discussion_r4849617922) · Fixed

The pitch now affects clearance only when the gable fits. In `facade-rules.test.js`, the 40 × 30 m Craftsman at 3.6 m with 5 m clear keeps its porch and the same vertex positions with a 50° pitch as with the default. The 8 m square test still measures a 4 m rise at 45°.

## [Shop entrance · 4849617930](https://github.com/William-Hill/atl-arcade/pull/465#discussion_r4849617930) · Fixed

I separated the flat-roof kit from the street frontage. The 40 × 15 m, 8 m high storefront test compares belt, signs, door, step and sconces to the flat version and checks that the gable omits cornice, coping, vents and solar panels.

## [Parapet · 4849617938](https://github.com/William-Hill/atl-arcade/pull/465#discussion_r4849617938) · Fixed

The body extrusion now checks the same gable fit as the roof kit on rule-tagged footprints. `buildGeoMeshes` tops out at 8 m in the fitting example. The flat, over-wide and over-height cases keep their 0.9 m parapets. The live, empty-file body and kit hashes match the starting revision.

## [Immediate kit failure · 4850592779](https://github.com/William-Hill/atl-arcade/pull/465#discussion_r4850592779) · Fixed

The screenshot test checks `facadeGlb.loaded` before shooting and again before accepting a frame. A rejected GLB or timeout that leaves the procedural kit active goes through the bounded retry even without a matching console warning. After three failed attempts the comparison fails.

## [Landmark readiness · 4850592785](https://github.com/William-Hill/atl-arcade/pull/465#discussion_r4850592785) · Fixed

The capture waits for the combined `landmarks.loaded` flag from the game and rejects nonzero `landmarks.failed`. A tower count or two matching frames alone can no longer admit a shot while standalone landmark models are pending.

## [Split IDs · 4850592794](https://github.com/William-Hill/atl-arcade/pull/465#discussion_r4850592794) · Fixed

The matcher tries the exact piece, then the parent from `osmIdOf`, then ordered rules. The selected key is preserved in the provenance reference. A synthetic relation in `facade-rules.test.js` verifies the r123-0 exception, parent fallback for r123-1 and rejection of nonexistent r123-2. The current Eastside data has no split IDs.
