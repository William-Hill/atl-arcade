# Eastside zones 1, 3 and 7 integration

The first wave of the Eastside map work covers Ponce and North Avenue, Ralph McGill and Freedom Parkway, and Irwin and Krog. The normal Eastside level streams the photo-referenced PBR overlays as the player approaches. It preserves the previous photo art in those areas and the existing skatepark challenge pad, rails and ramps. The new deck and bowl surfaces fit around that pad. The three sets of new exports were rebaked against current main's terrain. Their editable Blender sources are packed.

| Area | Playable changes | Evidence |
| --- | --- | --- |
| Ponce and North Avenue | Ford Place crossing and both curb ramps, the graded east trail approach, and the underpass roadbed | [Zone 1 handoff](../eastside-zone-1/README.md) · [North Avenue comparison off the main trail](../eastside-zone-1/matched-bridge.png) |
| Ralph McGill, skatepark and Freedom Parkway | South landing and roughly 324 m of new trail context, Willoughby access, skatepark deck, bowl and ledge, east connector and curb ramps | [Zone 3 handoff](../eastside-zone3/README.md) · [Matched main-route frame](ralph-mcgill-side-by-side.jpg) |
| Irwin, Krog and south edge | Roughly 120 m from the McGruder handoff, Irwin trail crossing, Lake Avenue sidewalks, market approach, Stove Works and Studioplex | [Zone 7 handoff](../zone7/README.md) · [Matched main-route frame](irwin-krog-side-by-side.jpg) |

## Matched replay

The continuous Ponce-to-Krog run covers 2.046 km and renders in 3:52 at 30 fps. It uses the same 13,905 fixed simulation steps on both sides. Across all 6,953 video frames, Nia's animation clip, skater pose, camera position and camera target matched exactly. There were zero falls, respawns or wall bonks. Both sides use the corrected playable surfaces and closer follow camera. Before shows the previous PBR art and After loads the first three new zones. The full-resolution MP4 stays with the local review artifacts. [Replay data and landmarks](matched-replay.json) · [Fixed-step inputs](route-input.json)

## Compiled build checks

Chromium ran the production build at the normal Freedom Parkway spawn and near North Avenue and Krog in desktop high and emulated phone quality. PBR was the default on both tiers. All six representative 180-tick rides moved Nia forward without a fall or respawn, and the expected assets loaded over HTTP. Short samples held about 60 median FPS on the test Mac. Physical phone performance and the remaining street-by-street coverage still need review. [Browser results](production-browser.json)

Node 24 passed the Vite build and all 2,738 Vitest tests with four workers. Early runs during concurrent capture hit five test timeouts. The bounded-worker rerun passed.
