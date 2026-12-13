# Eastside zone 1 · Ponce and North Avenue

Baseline `f582b7728f165923139f213f32f1514edbb83aaf` in the isolated worktree. The authored band runs from the north edge at `z = −972.96 m` to `z = −670 m` across the baked level. The new art concentrates on the mapped pedestrian corridors, crossings and visible frontages. The shared PBR buildings and streets supply the background blocks.

## What changed

- **North Avenue.** The north sidewalk now reaches both curb cuts at Ford Place. The public approach follows mapped way `w1118174881` onto the east BeltLine span `w741961708` and rejoins the main trail south of the bridge. The terrain grid had carried the railroad embankments into North Avenue. The two rows beside the street now follow the street-level profile between the bridge approaches. The original west deck profile and its baked artwork are preserved.
- **Public approaches and frontage.** The Blender assets add scored concrete along mapped sidewalks, local detectable warning pads, Ford Place crossing paint, bridge cap and abutment details, the modeled North Avenue grocery return and the street side of Excelsior Mill. The 619 Ponce frontage adds zinc profiles, glazing, pine columns and the Pottery Barn portal. The south Ponce sidewalk continues across the market service entrance. Main-road striping and junctions still come from the mapped road kit.
- **Runtime.** The regular PBR level loads both new overlays and the existing Ponce trial asset as the camera approaches the band. The existing asset preserves Ponce City Market, The Shed, 725 Ponce, Ford Factory and Signal House. The legacy Ponce layer includes some earlier North & Line artwork south of the package edge. The two new assets stop at `z = −670`. [Photo references and texture credits](../../assets/landmarks/eastside-zone-1/provenance.json)

The Ford Place paint, curb widths, exposed walk structure and modeled façade dimensions are game reconstructions. The frontage photographs establish materials and visible architectural details. A street survey is needed for exact curb profiles, lane paint and slopes. The completed Ponce switchback is north of the baked map edge. [Atlanta Beltline project photo and scope](https://beltline.org/learn/current-projects/ponce-streetscape/)

## Browser QA

The gameplay harness starts the regular `?level=beltline` PBR level and replays inputs at 60 Hz. The art comparison uses the same corrected collision and camera on both sides. Capture ran with street props loaded, with traffic and NPCs disabled. The phone pass used the emulated phone tier.

| Check | Route |
| --- | --- |
| Sidewalk to BeltLine · 130.10 m | North Avenue sidewalk east of Ford Place, both curb ramps, the graded access, east span, and south trail join |
| BeltLine to sidewalk · 118.00 m | Reverse through the east span and Ford Place to the street sidewalk |
| Road under the bridges · 80.06 m | West-side approach coordinates near Excelsior Mill through to the east side of both spans |
| Main trail · 75.04 m | Both landings of the original west span. The scripted ride briefly passed over the verge at the trail split. |
| Ponce approach · 36.10 m | Glen Iris end of the south Ponce sidewalk toward 619 Ponce |
| Phone · 130.10 m | Full Ford Place sidewalk-to-trail ride in the landscape phone tier |

The side route stayed on pavement in both directions with zero jumps, falls or respawns. The sampled main access slope peaked at 5.92% over 0.5 m intervals, with a short existing 16.64% portion at the east landing turn outside that sample. The three roadbed sweep lines peaked at 6.88% along the underpass. The original west deck matched its baseline height at 303 sampled positions.

The 75.06 m comparison contains 405 frames at 30 fps, with 1280 × 720 per side. Left is the previous art with the corrected playable surfaces, right adds the zone overlays. Nia’s push and coast both appear. The follow camera and end pose matched between the two captures. The full-resolution MP4 is a local task artifact in this directory. [Replay inputs](replay.json) · [Browser results and sampled heights](browser-qa.json) · [Matched comparison frame](matched-bridge.png)

Node 24.22.2, Playwright Chromium 153 with ANGLE Metal and FFmpeg 9.0.1 passed the initial toolchain smoke. Blender 5.2.4 crashed at headless Metal initialization. The installed Blender 5.3 produced the test and final Draco GLBs. Both packed Blender files reopened headlessly. The final GLBs are 1,158,492 and 888,652 bytes. [North Avenue Blender source](../../assets/landmarks/eastside-zone-1/north-approaches.blend) · [Ponce Blender source](../../assets/landmarks/eastside-zone-1/ponce-approaches.blend)

The built production preview completed the 130.10 m route with the default 40 pedestrians, five other skaters and road traffic enabled. All three zone art requests returned HTTP 200 and Nia finished rolling on the main trail without a fall, jump or respawn. [Production browser result](production-preview.json)

Vitest had 907 passes and two failures. The cached offline level rebuild and the baked-level curb-ramp fixture also fail on the starting commit.

## Seam and integration handoff

| Feature | Ownership and tie-in |
| --- | --- |
| North Avenue spans `w83294497`, `w741961708` and raised segment `w1118174881:graded` | Zone 1. The west art remains in the original Ponce GLB. No new deck spans the zone boundary. |
| North Avenue street under the spans | Zone 1 owns the roadbed adjustment and crossing `eastside-zone1-ford-place-crossing`. The roadbed edits are inside the band. |
| BeltLine `w83294499` | Whole mapped way owned by the parent. The zone seam is `(−40.956, 14.232, −670.000) m` at width `4.30 m`. Zone 2 owns new ground art south of the seam. The legacy Ponce overlay continues past it and needs an integration decision if the next package replaces this portion. |
| Excelsior Mill `w887718749`, `w887718750` | Proposed Zone 1 ownership for both whole footprints. The north face is new art. The earlier trail-facing façade remains in the legacy group and extends south into Zone 2. |
| 755 North `w335271424` and Historic Fourth Ward Park `w182470312` | Proposed Zone 2 ownership of the whole building and park. The old façade is in the legacy Ponce group. Keep the baked park polygon whole. |
| North edge at Ponce | The trail bridge reaches `(−127.790, 12.410, −972.960) m` in mapped way `w83291379`. The newer switchback leads north of this clip at mapped way `w1455524749` and needs a future map extension. |

[Exact anchors for all 28 crossings and proposed ownership of whole footprints](seams.json)

Parent integration points are the PBR attachment and visibility calls in `src/main.js`, the Eastside level hook in `src/level/levels.js`, and the optional per-bridge elevation source in `src/level/geo/terrain.js`. The default attachment streams roughly 2 MB of new GLBs plus 9.48 MB of prior Ponce art near the band. Parent cold-load and density budgets should account for the prior asset. No new shared material IDs are required. The emulated phone check covers function and imagery. Populated performance, physical-phone play, the full west plaza staircase and the remaining side-street rides await integration.

## Screenshots

- [North Avenue overview](north-overhead.png)
- [Ford Place approach and crossing](north-ford-place.png)
- [North Avenue west approach](north-west-approach.png)
- [South trail landing](north-south-landing.png)
- [619 Ponce from Glen Iris](ponce-glen-iris.png)
- [Nia at the south end of the Ford Place ride](approach.png)
- [Emulated phone route](phone.png)
