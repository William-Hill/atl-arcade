# The Freedom Parkway pier on the Eastside trail (#724)

Run on 2026-12-19. Headless Chromium with the SwiftShader software renderer (the cloud machine has no real GPU), quality `phone`, look `pbr`, skater Nia, no people and no cars. Cause and decision: `docs/decisions.md`, 2026-12-19.

In each sheet the top row is BEFORE (`main` at `3021d0e`) and the bottom row is AFTER.

Southbound, stations 1,064 m, 1,068 m, 1,070 m, 1,072 m, 1,074 m and 1,076 m:

![southbound](sheet-south.jpg)

Northbound, stations 1,076 m, 1,072 m, 1,068 m, 1,066 m, 1,064 m and 1,060 m:

![northbound](sheet-north.jpg)

Fixed cameras, 2.6 m above the ground and 3 m to the side of the trail line. Left: from station 1,052 m to the south (a column that is off the trail is near the camera). Right: from station 1,086 m to the north. The skater stands at the look point (station 1,070 m and station 1,068 m); BEFORE, the pier hides her.

![overview](sheet-overview.jpg)

| Check | Before | After |
|---|---|---|
| Ray sweep of the trail line, stations 1,000 m to 1,120 m (`scripts/zones/ponce-krog-line-probe.mjs`) | 2 hits at 1,068 m (`reports/ponce-krog-continuity/line-probe.json`) | 0 hits (`line-probe-after.json`) |
| Pictures with a world object between the camera and the skater, of 28 (`before/frames.json`, `after/frames.json`) | 6 | 0 |
| Columns nearer than 0.6 m to the edge of a ground path, LOD0 | 6 columns of 3 bents | 0 |

All 28 pictures of each state are in `before/` and `after/`. Make them again:

```sh
npx vite --config e2e/vite-e2e.config.js --port 5199 --strictPort
node scripts/zones/freedom-pier-shots.mjs docs/fixes/724/after
```
