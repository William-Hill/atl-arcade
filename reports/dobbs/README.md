# John Wesley Dobbs Avenue access

[Play the local comparison](http://127.0.0.1:5290/?level=beltline&dobbs=after) with Vite on port 5290. Press **V** to switch between Before and After.

- [Matched skate-camera video](dobbs-pbr-comparison.mp4) and [replay still](skate-camera-comparison.jpg)
- [Overhead comparison](access-comparison.jpg) and [street and sidewalk](street-and-sidewalk.jpg)
- [Virginia Cotton Docks](cotton-docks.jpg), [Rathbun patio](rathbun-patio.jpg), and [photo references](../../assets/landmarks/dobbs/provenance.json)

## How much of the level is remodeled

The playable map has a 1.889 km² footprint, including 1,042 mapped buildings and the streets around the trail. The 17 photo-referenced environment GLBs touch 0.124 km², or 6.6% of the map, after Dobbs. About 1.765 km², or 93.4%, falls outside those passes and retains the game's base art. Before Dobbs, the Blender footprint was 0.111 km², or 5.9%.

The count projects the geometry of the Blender assets onto a 10 × 10 m grid. A tile counts if it contains any of that geometry, even when the rest of the tile uses base art. The estimate tracks the reach of these passes. It excludes the preexisting market landmark models and does not time or price the remaining work. [Coverage map](whole-map-coverage.png) · [Measurement data](whole-map-coverage.json)

Along the 2.046 km Ponce-to-Krog ride, about 1.451 km (70.9%) had a photo pass before Dobbs. The new stretch brings that to 1.526 km (74.6%). About 519 m remain in two gaps. Roughly 324 m are between the Ralph McGill finish and the Freedom Parkway spawn. The other 195 m lie south of the new Dobbs finish toward Krog. [Full-route baseline](../eastside-baseline/README.md)

## Streets, sidewalks, and crossing

The playable avenue ends uphill of the 4.30 m trail. A 2 m sidewalk follows the Cotton Docks frontage and meets the west footway. Two 3 m paths meet the trail about 9 m into the run. The finished model uses the estimated 5.40 m terminal road width and keeps road paint inside the pavement. The trail crossing is unstriped, consistent with the aerial reference.

Chromium checked the road and sidewalk in both comparison views and the default game. Separate rides followed the road, followed the sidewalk, and crossed from the west footway to the east footway across the trail. All three finished without a fall or respawn. [Surface samples and ride checks](street-and-crossing-checks.json)

## Matched skate run

The 75.02 m comparison begins at the exact Ladybird finish. Both views use the corrected streets, the closer camera, and Nia's restored coast and completed push strokes. The After view adds the photo-referenced frontages and PBR pavement, landscaping, dock and patio details. The 60 fps footage contains 622 matching skater and camera poses. [Capture data](capture.json)

The production build passed. All 101 focused level, marking, controller and replay tests passed.
