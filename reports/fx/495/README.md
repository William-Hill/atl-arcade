# Transparent effects and the outline on the phone tier (#495)

Date: 2026-12-19. Branch `claude/awesome-mendel-2ray7j`.

**No phone and no GPU gave these numbers.** The cloud machine draws with SwiftShader (a software renderer, 4 CPU cores). The counts of pixels, quads, layers and draw calls do not depend on the GPU, so they are correct for a phone with the same screen shape. Each frame time is the time of the software renderer. It does not show the cost on a phone.

## What was measured

The busy sequence (`src/render/effects/busy-sequence.js`): 240 ticks of 1/60 s at 11 m/s, 2 cycles. Each cycle has a grind, a fall off the rail, a wall slide, a landmark claim, a hard landing, a hard carve and 4 on-beat moves. One frame for each tick.

The fill of a frame is the area of all effect quads as a part of the screen. 100 % is each pixel one time. Quads that overlap count again. The fill is the upper limit of the transparent pixel work: the depth test of the game hides some of it.

Two tools give the fill:

- `scripts/fx-fill.mjs` (`npm run perf:fx-fill`), in Node: it calculates the quad areas from the instance arrays and the camera matrices (`src/render/effects/fx-fill.js`). Data: `fill.json`.
- `e2e/fx-fill-495.spec.js`, in headless Chromium: the page plays the same sequence (`__atl.effects.replay`) and the GPU path counts each fragment of each quad in an offscreen target. Data: `browser.json`, `outline.json`.

The 2 tools agree. On each of the 480 frames (with the trim and without it) the Node estimate is within 0.4 points and 6 % of the GPU count; the mean values are 10.686 % and 10.686 %. The cameras of the 2 reports are not the same, so their numbers are not the same: the Node report uses the follow camera at 11 m/s on a 16:9 screen (7.47 m behind the skater, 64.2 degrees); the page uses the follow camera of a skater at rest on a 844 x 390 screen (5.6 m behind, 60 degrees), which is nearer to the effects.

## Result 1: where the fill is (phone tier, Node, 16:9)

Each effect alone (the isolated toggles, `?fxonly=`), before this change (full quads):

| Effect row | Mean fill | Peak fill of one frame | Most quads |
| --- | --- | --- | --- |
| Landing dust (`dust`) | 1.91 % | 15.02 % | 4 |
| Wall-slide sparks (`sparks`) | 2.54 % | 7.37 % | 37 |
| Grind and beat ring (`burst`) | 2.46 % | 8.32 % | 2 |
| Claim ring (`claim`) | 0.97 % | 9.36 % | 1 |
| Landing ring (`landRing`) | 0.69 % | 8.56 % | 1 |
| Bail skid (`skid`) | 0.65 % | 5.99 % | 3 |
| Claim petals (`petals`) | 0.44 % | 4.88 % | 8 |
| Speed lines (`lines`) | 0.20 % | 0.22 % | 10 |
| Grind sparks (`grindSparks`) | 0.12 % | 0.72 % | 9 |
| Skate trails (`trails`) | 0.12 % | 0.16 % | 10 |
| Carve sparks (`carveSparks`) | 0.02 % | 0.14 % | 5 |
| Impact spikes (`impact`) | 0.01 % | 0.92 % | 10 |
| All together | 10.13 % | 26.60 % | 70 |

The 3 skate effects of #501 and the speed lines are 0.5 % together. The cost is in 3 places: the landing dust (the highest frame), the wall sparks (the highest mean and the most layers), and the flat rings.

## Result 2: the quad trim (the change of this PR)

A burst shape does not fill its quad. A wall spark is a streak in the middle fifth of its quad; the other four fifths have an alpha of 0, and the GPU rasterizes them and throws them away. The vertex shader now makes each quad only as large as the part that can have a visible pixel (`QUAD_EXTENT` in `fx-fill.js`). The picture does not change. `?fxtrim=0` gives the full quads.

| Shape | Quad after the trim | Area |
| --- | --- | --- |
| Spark (wall slide) | 1 x 0.2 | 20 % |
| Petal | 0.9 x 0.5 | 45 % |
| Star | 0.92 x 0.96 | 88 % |
| Ring | 0.95 x 0.95 | 90 % |
| Puff (dust, skid) | 0.975 x 0.975 | 95 % |

| Busy sequence | Mean fill | Peak fill | Frames over 10 % | Frames over 20 % |
| --- | --- | --- | --- | --- |
| Phone, Node, full quads | 10.13 % | 26.60 % | | |
| Phone, Node, trim | 7.35 % | 25.13 % | 69 of 240 | 11 of 240 |
| High, Node, full quads | 17.21 % | 44.77 % | | |
| High, Node, trim | 12.64 % | 42.02 % | | |
| Phone, page (GPU count), full quads | 16.09 % | 37.57 % | 168 of 240 | 81 of 240 |
| Phone, page (GPU count), trim | 10.69 % | 33.76 % | 109 of 240 | 31 of 240 |

In the page the trim removes 33.6 % of the effect fragments of the sequence (28,598,738 to 18,993,533 at 1266 x 585) and the most layers on one pixel go from 11 to 8. The number of quads (70 at most) and of draw calls (2 at most for each pass) does not change. The wall sparks go to a fifth: 2.54 % to 0.51 % mean.

The pictures with the trim and without it are the same. At tick 75, 43 of 1,316,640 pixels differ (0.003 %); 2 pictures of the same state differ in 0 pixels. At tick 108, 534 pixels differ; 2 pictures of the same state there differ in 812 pixels, because the carve sparks take their seed from the spawn count of the pool.

## Result 3: the candidate cap of the landing dust (not on by default)

After the trim, the landing dust has the highest frame of all effects (14.3 % alone). `?fxcap=dust` makes each puff 0.8 of its size on the phone tier (64 % of the area).

| Phone, trim | Mean fill | Peak fill |
| --- | --- | --- |
| Node, no cap | 7.35 % | 25.13 % |
| Node, dust cap | 6.69 % | 20.54 % |
| Page, no cap | 10.69 % | 33.76 % |
| Page, dust cap | 9.82 % | 27.20 % |

The cap is not on by default. It changes the size of the main contact cue of a landing, and no measurement on this machine can show that the pixel work of the dust costs a frame on a phone. The switch is there for the comparison on a phone (#476).

## Result 4: reduced motion and the low tier

With `prefers-reduced-motion` the same sequence draws no quad: the fill is 0 on each of the 240 frames (Node and page), and the 2 effect meshes are not visible. The low tier also draws no quad.

## Result 5: the outline (phone tier, toon look, the player skater)

| Item | Value |
| --- | --- |
| Hull meshes | 1 (the merged hull of 22 skater parts) |
| Draw calls of the frame | 73 with the hull, 72 without it |
| Triangles of the frame | 174,662 with the hull, 151,190 without it (the hull: 23,472, or 13.4 %) |
| Hull material | opaque, back faces, depth write: not transparent pixel work |
| Pixels of the ink line of the hull | 0.75 % of the picture |
| Pixels of the skater | 1.44 % of the picture |
| Ink pass | the lite chain: 1 pass over the full screen (100 % fill, 1 layer) |

The hull is opaque, so it adds no transparent layer. Its pixel work is at most the area of the skater (1.44 % of the screen for each layer of back faces). Its cost is the skinning of 23,472 triangles in 1 draw call. The ink switch of the settings menu sets the ink strength of the lite pass to 0; the pass still runs, so the switch does not remove its pixel work on the phone tier. No change was made to the outline.

## Frame times (software renderer: relative only)

40 frames each, with the effects of tick 108 held on the screen, 1266 x 585:

| Case | Median | p95 | Frames of 50 ms or more |
| --- | --- | --- | --- |
| Effects, trim | 83.3 ms | 100.1 ms | 40 |
| Effects, full quads | 83.3 ms | 100.0 ms | 40 |
| Reduced motion (no effect) | 83.3 ms | 83.4 ms | 40 |
| Outline test: with the hull | 83.3 ms | 83.4 ms | 40 |
| Outline test: without the hull | 66.8 ms | 83.4 ms | 40 |

Each frame is slow with the effects and also without them. The scene sets the frame time of the software renderer, and the times are steps of 16.7 ms. These numbers show no cost and no gain of the effects. In 3 runs the median without the hull was 66.7 ms, 83.3 ms and 66.8 ms, and with the hull 83.3 ms each time: the hull can cost one step on the software renderer, which does the skinning and the pixels on the CPU. None of these times is evidence for a phone.

## Pictures

In `e2e/__screenshots__/`, 844 x 390 at device pixel ratio 2, phone tier, toon look:

- `fx-495-t75-phone.png`, `fx-495-t75-phone-notrim.png`, `fx-495-t75-phone-reduced.png`: tick 75 (a wall slide after a landmark claim: sparks, trails, petals, a ring, speed lines);
- `fx-495-t108-phone.png`, `fx-495-t108-phone-notrim.png`, `fx-495-t108-phone-dustcap.png`, `fx-495-t108-phone-reduced.png`: tick 108 (7 ticks after a hard landing: dust, a ground ring, trails, a carve spark);
- `fx-495-outline-phone.png`, `fx-495-outline-phone-nohull.png`, `fx-495-outline-phone-noskater.png`.

The skater in the pictures is at rest: the replay puts the effects of the tick around her. The straight cut of the ground ring at the right is the ground mesh in front of the ring (the depth test); it is the same with the full quads.

## How to compare on a phone (#476)

Open the game on the phone tier with one switch for each visit, on the same ride:

- `?fxtrim=0`: the full quads (the state before this PR);
- `?fxonly=dust` (or `sparks`, `burst`, `claim`, `petals`, `landRing`, `skid`, `lines`, `impact`, `grindSparks`, `carveSparks`, `trails`; a list with commas): only those effects;
- `?fxcap=dust`: the candidate cap of the landing dust;
- `?fx=0`: no effect.

## Not verified

- No physical phone. The cost of the transparent pixels in ms, the slow frames, the heat and the battery need the phone profile of #476 and the phone baseline of #469. This report gives pixel counts only.
- No real GPU. A tile-based phone GPU can have a cost for each layer that these counts do not show.
- The busy sequence is made in code. It is not a ride of the game; the effects of a real ride can be fewer or more.
- The depth test is not in the fill: the numbers are upper limits.
- The outlines of the NPC skaters (each has a hull of its own) and the full ink pass of the high tier were not measured.
- The pbr look and the high tier were not run in the browser for this report; the Node report has the high tier.
- Real skaters did not review the pictures.
- The full Playwright suite was not run (AGENTS.md: only the spec that the PR adds).
