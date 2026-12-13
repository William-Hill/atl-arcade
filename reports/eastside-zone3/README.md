# Eastside zone 3 · Ralph McGill to Freedom Parkway

December 5, 2026. Local delivery from `f582b7728f165923139f213f32f1514edbb83aaf`, the tuned PBR baseline. The ordinary `?level=beltline` entry loads the zone as Nia approaches. The exact Freedom Parkway spawn is `[337.07, 24.26, -1.30]`, with the existing north-facing yaw of `1.464`.

## What is playable

- The 4.30 m Eastside Trail runs 323.88 m from the Ralph McGill replay checkpoint to within 4 cm of the ordinary Freedom Parkway spawn. The package reuses the historic span, steel rails, and bridge structure. New brushed concrete follows the collision deck triangles through both landing joints and continues as scored concrete and aggregate through the south approach.
- The 3 m Willoughby access leads from the trail around the athletic field to the west skatepark entrance. The public drive from the named Willoughby Way street also reaches the field walk. The field walk, east park entrance, and west Freedom connector form a return route to the BeltLine.
- The Thomas Taylor Memorial Skatepark has two connected transitions, a smaller practice bowl, a shallow bank, and a grindable steel-edged manual pad. Its textured top and its triangulated collision share the same surface. The pavilion, concrete layout, and floodlights come from the site photographs. Transition depths are estimates that fit the existing elevation grid and the first playable line.
- The Freedom approach loads the existing Marketplace and arboretum bakes. The east Freedom connector is playable in both directions. South paving reaches the zone line and the East Avenue crossing has a second accessible ramp and a clear landing at Patterson Way. The Willoughby drive width and the East Avenue rowhouse treatment reflect the aerial reference.
- The full-width band includes 102 street ways, 61 sidewalks and 50 paths including these additions. Ordinary blocks use the shared PBR facade, curb, marking, canopy, and street kits. The named approaches and edges above received the site-specific changes. A street-by-street ride and individual frontage photo match across the entire band remain open.

## Assets and replay

| Asset | Size | Content |
| --- | ---: | --- |
| [Corridor](../../assets/landmarks/eastside-zone3/corridor.glb) | 1.39 MB | Ralph McGill deck and landing paving, retaining edges, Block Lofts trim, and the north approach to Freedom |
| [Skatepark](../../assets/landmarks/eastside-zone3/skatepark.glb) | 1.10 MB | Street course, transitions, coping, paths, fixtures, and park wayfinding |
| [South join](../../assets/landmarks/eastside-zone3/south-join.glb) | 0.58 MB | Trail paving and connectors from the arboretum to the south seam |
| [Packed Blender scene](../../assets/landmarks/eastside-zone3/eastside-zone3.blend) | 5.6 MiB | Three named collections in level coordinates with packed PBR maps |

- [Source photographs, data credits, and rebuild command](../../assets/landmarks/eastside-zone3/provenance.json)
- [Placement and collision source](../../src/level/geo/zone3/park.js) · [World-coordinate placement data](../../src/level/geo/zone3/placements.js) · [Blender generator](../../scripts/zone3/bake.py)
- Full-resolution matched comparison in the local zone session · 75.10 m, 303 frames, 2560 × 720 side by side, 30 fps, 10.10 seconds. This is a local task artifact.
- [Exact 60 Hz input replay](replay.json) · [Chromium results](browser-qa.json)
- [Bridge south](ralph-southbound.png) · [Bridge north](ralph-northbound.png) · [Willoughby turn](willoughby-turn.png) · [Park overhead](skatepark-overhead.png) · [Ledge grind](skatepark-pad.png) · [Bank](skatepark-bank.png)
- [Park east exit](skatepark-east-exit.png) · [Public park drive](willoughby-public-drive.png) · [Normal spawn](freedom-normal-spawn.png) · [Freedom east connector](freedom-east-path.png) · [East Avenue crosswalk](east-avenue-crossing.png)

## Browser QA

Headless Chromium ran on an Apple M4 Max through ANGLE Metal at 1280 × 720 in the normal PBR level. The opening view had population enabled. The scripted route checks kept map props and switched crowds and cars off to isolate the route surfaces.

- Southbound and northbound Ralph McGill runs stayed grounded through the joints. The routed distance through the north-facing pass was 121.93 m. No camera wall contacts were recorded on either bridge pass.
- Nia rode 294.50 m from the trail through Willoughby into the street course and 84.99 m from the park through the east entrance back to the trail. The park routes used the mapped field walk and the west Freedom connector.
- The manual pad recorded a 0.65 s grind, an end exit, and a landing on the street course. On the 9.12 m bank pass Nia rose about 0.60 m and stayed on the deck surface.
- Both directions of the Freedom east connector covered 112 m. The 186 m southbound pass crossed the `z = 195 m` seam on the mapped trail. The public drive and East Avenue crossing covered 138.48 m and 23.08 m respectively.
- All 12 checks finished without a fall or respawn. The comparison used 251 colliders per view and identical animation clips, camera poses, and skater positions for each capture. The camera and character animation use the tuned baseline.
- The compiled Vite build opened directly at the default BeltLine spawn and loaded the zone. Holding W moved Nia 3.07 m north with the push clip active. [Production browser smoke](production-smoke.json)
- Vite built successfully. Vitest passed 907 of 909 with two workers and a 25 s per-test timeout. An isolated copy of the original commit reproduced both assertions, the cached level byte-for-byte rebuild and the expected OSM-sourced curb-ramp entry. Node 24.22.3, Chromium, Blender 5.2.4 Draco export, and FFmpeg 9.0.1 were exercised locally. Blender reopened the packed source with all eight image dependencies present.

## Integration and ownership

[Seam coordinates and crossing IDs](seams.json) records the sampled heights below, exact field and connector joints, and the routes and footprints intersecting each band edge. Y is the playing surface height. Width is the full paved width.

| Location | World position (x, y, z), meters | Ownership |
| --- | --- | --- |
| Ralph McGill north deck joint | `[207.7612, 21.8993, -323.5431]` | Zone 3 owns the whole `w83291376` span. Zone 2 owns the through approach on `w83294499`. |
| Ralph McGill south deck joint | `[242.6878, 23.2133, -281.5630]` | Zone 3 owns the whole bridge and both landing transitions, including the portion north of the band. |
| Zone 2 / zone 3 main trail | `[247.8714, 22.5910, -275.0000]` | Continue `w83291377` at 4.30 m. |
| Corridor / Freedom spawn art | `[338.2108, 23.9819, -29.2289]` | Zone 3 uses the existing Freedom spawn art from 28 m north of spawn. |
| Arboretum / south join | `[314.8828, 25.1305, 145.9840]` | Zone 3 continues the prior Freedom South art. |
| Zone 3 / zone 4 main trail | `[297.3672, 25.7243, 195.0000]` | Zone 4 owns the trail beyond this section. |

- **Zone 2 seam.** Load the existing Ralph McGill GLB once. Its original northern approach and frontages extend beyond zone 3. Keep the existing alignment of Ralph McGill Boulevard `w28685648` and its continuous sidewalks. The three north boundary footprint IDs and the crossing ways are recorded in the seam file for parent coordination.
- **Zone 4 seam.** The earlier Bernina comparison starts near the arboretum finish inside zone 3. Trim its continuous trail overlay to the south seam when adopting it. The Freedom span IDs are `w156324725`, `w29094065`, and `w44851092`. The Parkway and Stone Mountain Trail centerlines span multiple zones. East Avenue rowhouse `w973976337` straddles the edge and uses the zone 3 style override for the whole mapped footprint.
- **Shared code proposed for integration.** The local renderer loads six groups by distance and keeps geodata visible during loading. It replaces the Ralph structure only while the richer span is present. The authored ground hook is shared between the sampler and Rapier. A map-keyed street-sign anchor clears the East Avenue ramp. Zone-specific placement lives under `src/level/geo/zone3`. The parent can fold the loader into the shared world packages and rebake the isometric map after the neighbor overlays are placed.
- **Remaining evidence.** The comparison is a fixed-step visual ride. Populated cold-load, physical-phone performance, and neighboring art alignment still need the parent’s integrated build. The artistic bowl depths, planting, and frontage spacing remain estimates.
