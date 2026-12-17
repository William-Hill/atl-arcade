# Eastside zone 7 · Irwin, Krog District and the south edge

Built in the isolated worktree at the requested `f582b7728f165923139f213f32f1514edbb83aaf` baseline on December 5, 2026. The normal PBR BeltLine level loads the package on approach. `?level=beltline&zone7=before` shows the existing art on the corrected playable layout.

- [Full-resolution matched replay](irwin-krog-comparison.mp4) · 2560 × 720, 60 fps · baseline art on the left
- [Matched still](irwin-comparison.jpg) · [Irwin and Lake overhead](overhead.jpg) · [Market entrance](market-front.jpg) · [Studioplex and Stove Works](studioplex-and-stove-works.jpg)
- [McGruder join](mcgruder-join.jpg) · [Auburn approach](auburn-approach.jpg) · [Euclid approach](euclid-approach.jpg)
- [Replay inputs and collision samples](replay.json) · [Production and neighboring-art smoke checks](packaging-smoke.json) · [Feature IDs and handoff coordinates](handoff.json)

## Chromium QA

The numbers and stills below describe the December 5 capture. The [updated replay](replay.json) uses Nia and the current fence. See [Pass 18](../../docs/art-loop/reports/pass-18-zone7-routes/README.md) for its endpoints, measurements and screenshots.

The comparison covered 75.09 m over 532 rendered frames. The two sides used identical scripted inputs, camera and skater poses. Nia spent 266 frames pushing and 266 coasting. The capture ran at 60 fixed game ticks per second on Chromium 153 and Apple ANGLE Metal with the default PBR look, closer camera and the existing Nia clips. It started rolling at 2.6 m/s so the first push would carry uphill. Ambient traffic and NPCs were off for deterministic playback. The market's baked entrance model loaded on both sides.

| Route | Mapped distance | Browser finish |
| --- | ---: | --- |
| Exact McGruder replay pose to Krog trail access | 119.92 m | At the access point, about 2 cm from its center |
| Irwin crossing to market street frontage and south via Krog sidewalk | 245.49 m | 1.19 m from the south boundary |
| Irwin crossing, Lake sidewalk and market canopy | 174.23 m | In the paved forecourt |
| Krog replay area to south edge on the BeltLine | 124.57 m | 5.31 m from the south boundary |
| BeltLine to Studioplex | 105.92 m | On the mapped west access line |
| Irwin/Auburn approach to south edge | 266.58 m | 0.81 m from the south boundary |
| Euclid/Delta sidewalks to south edge | 193.83 m | 0.64 m from the south boundary |

All seven routes finished with zero falls and respawns. Browser and local simulation endpoints matched within 1 cm. The browser sampled eight curb-ramp ends at Irwin and Krog and rode over the west landing where a procedural lamp previously occupied the verge. The built-level route checks loading of the Draco art through the normal production path. The neighboring-art check rides the trail with the existing McGruder comparison active.

## Assets and integration

| Package | Draco export | Blender source |
| --- | --- | --- |
| Irwin, Krog and Studioplex | [GLB](../../assets/landmarks/zone7/irwin-krog.glb) | [Blender](../../assets/landmarks/zone7/irwin-krog.blend) |
| Auburn and west approaches | [GLB](../../assets/landmarks/zone7/west-sidewalks.glb) | [Blender](../../assets/landmarks/zone7/west-sidewalks.blend) |
| Euclid and east approaches | [GLB](../../assets/landmarks/zone7/east-sidewalks.glb) | [Blender](../../assets/landmarks/zone7/east-sidewalks.blend) |

The three packages transfer about 3.70 MB combined. Each GLB requires Draco and each Blender scene packs its image data. The main package covers the 4.30 m trail, one marked crossing centered on `w742982445`, the market forecourt, Junction, the Gravel Building, Stove Works, the trail-side Studioplex storefronts and the historic tower. Streets and background blocks keep the existing PBR kits. The road paint transitions, sidewalk landings and stock curb cuts on the west and east approaches share the existing geodata geometry. [Photo and material credits](../../assets/landmarks/zone7/provenance.json)

- **North seam** · The ride starts at `(-135.380396, 32.621579, 729.421409)` on `w83291377`. The existing McGruder art ends at `(-136.064732, 731.731211)` in plan. The new concrete sits under the prior overrun there and uses the same width and material recipe. The trail crosses the band at `(-143.431, 760)`. Through streets and footprints keep their existing IDs and geometry. All sidewalk and road handoff coordinates, widths and sampled heights are in the handoff file.
- **Feature ownership** · Zone 7 owns `w742982445` at Irwin, the trail finish toward `w1390483462`, the south trail `w1043756762`, and the named approaches in the handoff file. The temporary loader swaps `w1139043893`, `w1396654871`, `w211061297`, and `w738377170`. The market model remains on `r5413435`. The ten buildings straddling `z=760` retain their existing art and need a single owner each if the parent replaces them.
- **Shared integration points** · The parent can attach this package to the common art loader later. The local wiring separates render replacements from the original colliders and loads the three GLBs by proximity. The reusable sidewalk change accepts authored end joins. The Irwin through-node and the Krog crossing exceptions are scoped to Zone 7. The camera, skater controller and shared materials use the tuned baseline.
- **Open edge** · The existing playable map ends at `z=972.96`. The road and path endings can still expose the baked map cut from skate height. The in-bounds art follows the existing public alignments to that boundary. The existing Stove Works footprint crosses the map edge. Its shell stays whole. The short `w1390483463` stairs are decorative steps on the mapped walking shortcut. The continuous skating line runs via Lake Avenue, with the regular terrain and curb collision.

## Build checks

The production build passed. Vitest passed 907 of 909 tests with two failures reproduced on an untouched checkout of the requested commit. The cached offline bake did not reproduce the committed level byte for byte, and the raw baked curb fixture lacked the expected OSM crossing ramp source. The Zone 7 crossing and curb checks exercised the normal level after its placement data loaded.

## Reproduce

From the worktree, serve Vite on port 5377 and run `node scripts/zone7/verify.mjs reports/zone7 /tmp/zone7-frames`. The script uses the standard gameplay harness and fails on route drift, falls, respawns, or mismatched replay cameras. `scripts/zone7/smoke.mjs` captures the short baseline same-camera check. The smoke capture matched both 30-frame inputs, camera and skater poses, and FFmpeg encoded a 2560 × 720 video. With the production preview on 5378, `node scripts/zone7/verify-package.mjs reports/zone7` checks both the compiled level and the McGruder composition. The current Node 24.22.3 is available in the installed ChatGPT app and ran the browser and geometry scripts. Host Vite used Node 26.5.0 because the bundled Node executable could not load the project's native Rolldown binding under macOS code signing.

Rebuild the sources and Draco files with `"/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup --python-exit-code 22 --python scripts/blender/zone7.py`. The default Blender 5.2.4 binary crashed in Metal detection in this environment. The installed 5.3 binary exported the smoke cube and all three packages and reopened the packed sources.
