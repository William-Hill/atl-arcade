# Playwright suite on main, partial run (#519)

Status: interim. The triage is in progress. This file will change.

- Commit: `0005766a0b95e2d8abb337a688a739966486bdad` (`main`).
- Start: 2026-12-19T15:19:26Z. Stop: 2026-12-19T19:44:22Z. The owner stopped the run, because more merges to `main` are in progress.
- Machine: cloud container, 4 cores, no GPU. Chromium draws WebGL with SwiftShader.
- Command: `npx playwright test --workers=1 --trace off`.
- Result: 183 of 485 tests ran. 141 pass, 35 fail, 7 skipped by the specs. 302 tests did not run.

## Failures (cause not yet recorded)

```
✘   37 [chromium] › e2e/bridges.spec.js:53:1 › high tier: a picture of each bridge end (6.0m)
✘   39 [chromium] › e2e/build-in.spec.js:22:1 › counts every building, then goes away (30.4s)
✘   43 [chromium] › e2e/callouts.spec.js:68:3 › each callout on phone-portrait: screenshot, in the screen, clear of the HUD and the controls (16.8s)
✘   45 [chromium] › e2e/callouts.spec.js:127:1 › the first key of a timed run plays the count-in; the round end plays ROUND OVER, the medal, then the results card (42.4s)
✘   47 [chromium] › e2e/camera-fx.spec.js:45:1 › the speed FOV widens the view and the landing dips the camera (32.8s)
✘   48 [chromium] › e2e/camera-fx.spec.js:82:1 › ?camfx=0 keeps at most a smaller speed FOV (32.9s)
✘   50 [chromium] › e2e/camera-fx.spec.js:103:1 › a gap event punches the view in and shows the flash layer (33.4s)
✘   57 [chromium] › e2e/canopy-camera.spec.js:120:1 › after (#230): riding past a street tree, the camera stays out of every canopy and Nia stays on screen (4.1m)
✘   63 [chromium] › e2e/cars.spec.js:66:1 › parked cars and calm traffic show on a street, the bodies in one draw call (32.7s)
✘   66 [chromium] › e2e/cars.spec.js:115:1 › a car stops short of the skater in its lane, waits, and never comes within 2 m (35.0s)
✘   67 [chromium] › e2e/cars.spec.js:144:1 › the skater bonks on a parked car as on a wall (33.2s)
✘   68 [chromium] › e2e/city-clipping.spec.js:99:3 › nia stops against a tree, a lamp, a parked car and a wall with no mesh inside them (#286) (12.1m)
✘   69 [chromium] › e2e/city-clipping.spec.js:99:3 › marcus stops against a tree, a lamp, a parked car and a wall with no mesh inside them (#286) (12.2m)
✘   77 [chromium] › e2e/claim-targets.spec.js:139:5 › #264 and #365 in the toon look on the desktop: the Ralph McGill curb and the skatepark pad show as claim targets (15.5m)
✘   78 [chromium] › e2e/claim-targets.spec.js:139:5 › #264 and #365 in the toon look on the phone: the Ralph McGill curb and the skatepark pad show as claim targets (15.4m)
✘   79 [chromium] › e2e/claim-targets.spec.js:139:5 › #264 and #365 in the pbr look on the desktop: the Ralph McGill curb and the skatepark pad show as claim targets (17.7m)
✘   85 [chromium] › e2e/combo.spec.js:65:1 › the two style moves animate the capsule differently (6.9s)
✘  101 [chromium] › e2e/effects.spec.js:148:1 › prefers-reduced-motion turns the effects off (at the load and live) (2.3m)
✘  104 [chromium] › e2e/facade-rules.spec.js:161:1 › the sample rule file restyles the picked buildings (9.4m)
✘  106 [chromium] › e2e/fact-cards.spec.js:94:1 › collecting a card scores it and shows the text for 2 s without pausing play (18.8s)
✘  124 [chromium] › e2e/fullmap.spec.js:14:1 › M opens the map at the overview, the game stops, and M closes it (30.5s)
✘  125 [chromium] › e2e/fullmap.spec.js:40:1 › the wheel zooms, the keys pan, C centers on the skater, and Escape closes (30.9s)
✘  127 [chromium] › e2e/fullmap.spec.js:74:3 › phone map › the expand button opens the map, and the close button closes it (30.1s)
✘  128 [chromium] › e2e/fullmap.spec.js:87:1 › fast travel: pick a landmark, press T, and the skater is there on the ground (30.9s)
✘  134 [chromium] › e2e/goals.spec.js:147:1 › desktop: the results screen on the Beltline keeps clear of the minimap (57.9s)
✘  135 [chromium] › e2e/goals.spec.js:181:5 › phone portrait › the results screen fits the screen, keeps clear of the minimap, and a tap replays (55.3s)
✘  136 [chromium] › e2e/goals.spec.js:181:5 › phone landscape › the results screen fits the screen, keeps clear of the minimap, and a tap replays (1.1m)
✘  142 [chromium] › e2e/grind.spec.js:100:1 › falls per minute are logged for a scripted free-skate loop (30.5s)
✘  155 [chromium] › e2e/hud-text.spec.js:84:1 › a ride back into ring 1 shows that the ring line restarted (2.4m)
✘  159 [chromium] › e2e/intro.spec.js:114:3 › intro and title screen › the intro waits for the skater model, so the capsule does not show (12.4s)
✘  177 [chromium] › e2e/landmark-map.spec.js:237:1 › a click opens the panel of each state; Escape, the close button and a click outside close it (3.0m)
✘  178 [chromium] › e2e/landmark-map.spec.js:278:1 › the keyboard opens the Guide tab and the panel of each state (5.0m)
✘  179 [chromium] › e2e/landmark-map.spec.js:333:3 › phone › a tap opens the panel of each state; the close button and a tap outside close it (3.0m)
✘  180 [chromium] › e2e/landmark-map.spec.js:379:1 › a free run: a Found spot reads 'Start a timed run to claim it', and an edge marker keeps its facts (35.0s)
✘  182 [chromium] › e2e/landmark-map.spec.js:424:1 › a newly claimed icon pulses once on the minimap and the full map (30.5s)
```
