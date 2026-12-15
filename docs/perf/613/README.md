# Eastside opening strokes on High/PBR (#613)

The ride probe in [scripts/opening-ride.mjs](../../../scripts/opening-ride.mjs) measures the time between game draws and between Chrome presentations. The runtime on main comes from [#616](https://github.com/William-Hill/atl-arcade/pull/616). Its acceptance measurements are in the [Eastside streaming decision](../../decisions.md#2026-12-14--stream-the-eastside-opening-ride-in-small-pieces-613).

## Probe check on main (7c0c2ce9)

One cold run per player using the procedure below, with Chromium 153 on the Tesla T4. Both players drew in detail on frame one, appeared before W and reached the movement, prop, landmark and walker milestones without page errors. The intervals here use Chrome presentations.

| Player | 0–6 s p95 / worst (ms) | 6–16 s p95 / worst (ms) | Gaps over 100 ms | Matched / total draws |
| --- | ---: | ---: | ---: | ---: |
| Nia | 42.5 / 70.8 | 18.1 / 27.6 | 0 | 849 / 850 |
| Marcus | 38.9 / 80.5 | 18.1 / 28.3 | 0 | 849 / 851 |

## Historical comparison

The remaining tables compare the baseline d4d94e2b with the experimental implementation 0c5d0e79 from [#617](https://github.com/William-Hill/atl-arcade/pull/617/commits/0c5d0e7932aa8748a25c2dc6c4543b96f6be129d). All “after” results and transfer totals refer to that experiment. This probe presses W after the first uncovered draw and groups gaps by their end time, including the gap across W. The #616 benchmark waited 180 ms and grouped gaps by start time. Use the same probe for both builds when comparing results.

## What blocked the frame

In separate instrumented rides, Chromium spent most of the landmark and walker frames waiting for ANGLE to answer WebGL program queries. The timing below sums seven `getProgramInfoLog` calls per group on d4d94e2b. Texture times sum the CPU duration of `texSubImage2D` calls in the same frame. They exclude asynchronous GPU work.

| Skater | Landmark frame / queries / uploads (ms) | Walker frame / queries / uploads (ms) | Crowd pose bake across tasks (ms) |
| --- | ---: | ---: | ---: |
| Nia | 1428 / 1220 / 9 | 1230 / 1010 / 55 | 468 |
| Marcus | 1371 / 1148 / 10 | 1109 / 934 / 40 | 445 |

Marcus's eight landmark assemblies spanned about 14 ms. Both groups also paid for texture uploads and first buffer use. The WebGL trace showed 79–80 subimage calls on the first walker frame. Other gaps overlapped tree atlas rendering and readback, prop placement and bounds, Draco callbacks, car assembly and trail art. In an intermediate run, preparing landmark and pedestrian shaders still left waits on the double-sided trail material and the distant cell-lit windows. Their vertex color channels, map slots and material patches all matter to Three's program cache.

Submit those program variants during level construction with the scene lights and offscreen output. Query uniforms only for completed programs. Keep late requests concurrent and pace GLTFLoader's `beforeRoot` work across frames. Trees use a separate queue so they can assemble while the street models decode. Read the atlas asynchronously and yield between the prop batch stages. Bake crowd poses in slices with an 8 ms soft limit checked between poses, upload outfit maps separately, and prepare each crowd batch before attaching the group.

An intermediate build still stalled at frame 35. At about 1.54 s from W the first uniform lookup called `getProgramInfoLog` for 47.9 ms with Nia and 40.8 ms with Marcus. A separate shader trace matched the double-sided shaded program to submissions about ten seconds before W. The experimental build checks completed programs again when the first frame resolves. In a follow-up Nia WebGL trace, the 1.15–1.73 s window had zero such queries. Other work still overlaps this window.

## Repeating the ride

Build d4d94e2b and 0c5d0e79 separately with Node 24 and `npm run build`. Serve each dist at the origin root. These runs used local HTTP with Brotli quality 4 for code, WASM and GLBs and original image files. Run the probe from this repository against each build, e.g. `node scripts/opening-ride.mjs http://127.0.0.1:4191 3 --trace`. Check the GPU field before comparing timings.

Each ride used a fresh headless Playwright Chromium 153.0.8010.12 process, disabled HTTP cache, 1280×720 at DPR 1, ANGLE D3D11 on a Tesla T4, and the normal follow camera. Open Eastside High/PBR with `run=free` and the named skater. Hold W after loader DOM removal and the first uncovered detailed-player draw. The first matched presentation of that draw preceded W in all twelve samples.

Game intervals use `performance.now()` at the end of each game callback. Display intervals use Chrome's `AnimationFrame::Presentation`, matching the animation frame ID containing the game mark and converting from trace to page time. This includes delays after the game callback. The final column gives matched draws out of all the game draws sampled. The baseline used the ride probe and the new build additionally recorded scene counts, long tasks and displacement with the same timing and trace analysis. WebGL hooks ran separately.

## Opening and following stretch

Each cell gives nearest-rank p95 / worst (ms) / count strictly over 100 ms. Group gaps by end time relative to W and count the entire gap straddling W. Across three cold rides per player, opening game gaps above 100 ms fell from 56 to two. Display gaps above 100 ms fell from 62 to ten. The target was zero.

| Player and run | Game 0–6 s | Game 6–16 s | Display 0–6 s | Display 6–16 s | Matched / total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nia before 1 | 342.6 / 1311.4 / 10 | 19.7 / 69.1 / 0 | 343.3 / 1311.1 / 11 | 18.7 / 96.6 / 0 | 667 / 668 |
| Nia before 2 | 414.8 / 1174.5 / 8 | 21.8 / 76.1 / 0 | 413.9 / 1153.3 / 9 | 21.9 / 100.8 / 1 | 655 / 657 |
| Nia before 3 | 585.7 / 1410.0 / 9 | 21.2 / 90.0 / 0 | 564.3 / 1410.7 / 10 | 21.6 / 102.2 / 1 | 636 / 638 |
| Nia after 1 | 63.2 / 96.0 / 0 | 19.7 / 73.7 / 0 | 74.9 / 112.9 / 2 | 18.1 / 102.5 / 1 | 816 / 816 |
| Nia after 2 | 62.8 / 102.3 / 1 | 19.2 / 76.0 / 0 | 73.0 / 109.3 / 2 | 18.1 / 99.8 / 0 | 812 / 812 |
| Nia after 3 | 62.4 / 98.3 / 0 | 19.7 / 87.0 / 0 | 69.3 / 113.2 / 2 | 18.6 / 110.3 / 1 | 814 / 814 |
| Marcus before 1 | 460.3 / 1279.2 / 8 | 19.6 / 28.5 / 0 | 459.4 / 1282.0 / 9 | 18.6 / 28.2 / 0 | 678 / 680 |
| Marcus before 2 | 417.0 / 1355.8 / 9 | 19.9 / 31.2 / 0 | 416.2 / 1361.9 / 10 | 18.6 / 27.2 / 0 | 672 / 674 |
| Marcus before 3 | 651.9 / 1356.8 / 12 | 21.9 / 45.6 / 0 | 617.3 / 1361.3 / 13 | 22.9 / 48.3 / 0 | 622 / 624 |
| Marcus after 1 | 63.2 / 100.5 / 1 | 19.1 / 38.6 / 0 | 63.6 / 110.5 / 3 | 18.2 / 34.0 / 0 | 826 / 826 |
| Marcus after 2 | 60.2 / 88.2 / 0 | 19.1 / 30.9 / 0 | 72.8 / 97.2 / 0 | 18.1 / 30.7 / 0 | 815 / 815 |
| Marcus after 3 | 66.1 / 84.3 / 0 | 19.7 / 28.1 / 0 | 69.2 / 107.9 / 1 | 18.1 / 27.1 / 0 | 818 / 818 |

- Nia's one long game interval was 102.3 ms ending at 1.836 s (31 ms in the callback). Marcus had 100.5 ms ending at 0.396 s (22 ms in the callback). All six following stretches stayed under 100 ms on this clock.
- Three long display intervals crossed W and ended within 3.5 ms of keydown. Three more ended at 0.335–0.627 s during tree and prop preparation, three at 1.615–1.669 s during street model and texture work, and one at 4.117 s near crowd activation. Timing alone cannot assign these to a specific blocking call.
- The following stretch had two long display intervals with Nia on each revision. They ended at 10.849 and 11.019 s before, 7.111 and 7.166 s after. In the new build Nia's worst following game gap consistently occurred 60.32–60.33 m from spawn, matching the location in three separate baseline game runs. The exact cause is unresolved.

## Startup and scenery

Median ms from navigation. Frame 1 uses the first game callback, loader removal and W use DOM events and the remaining milestones use the corresponding Chrome presentations. The last three columns give medians of per-ride deltas. Movement and push use horizontal displacement over 1 mm and 5 cm. Props, landmark and walkers mark the first presentations with the prop batch loaded, at least one landmark GLB placed and the full pedestrian models loaded. These flags measure scene availability. Camera and culling determine which objects enter the image. The nearest rig can appear before the full crowd.

| Skater | Frame 1 | Loader removed | Visible | W | Move | Push | Props | Landmark | Walkers | W to move | W to push | W to props |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Nia before | 22357 | 23035 | 23156 | 23292 | 23354 | 23815 | 23815 | 26903 | 28118 | 64 | 558 | 523 |
| Nia after | 20495 | 20970 | 21150 | 21262 | 21333 | 21477 | 22046 | 23405 | 25356 | 74 | 211 | 784 |
| Marcus before | 20728 | 21406 | 21466 | 21585 | 21647 | 22135 | 22063 | 25029 | 26363 | 64 | 549 | 523 |
| Marcus after | 18605 | 19090 | 19248 | 19343 | 19413 | 19541 | 20082 | 21499 | 23461 | 70 | 198 | 767 |

The prop batch appeared 1.77 s earlier from navigation for Nia and 1.98 s earlier for Marcus. Relative to W it appeared 261 and 244 ms later as the first pushes ran through several shorter frames. W to movement increased by 10 and 6 ms, while W to 5 cm fell by 347 and 351 ms. The original simulation step cap makes progress depend on frame pacing. At six seconds holding W both players had reached the trees on the new build.

Scene counters in the six new rides and six baseline detail checks retained 7,932 prop instances, 18 tree impostor kinds, eight landmark GLBs with 53,763 near triangles and the eight-pose, 1,222,088-vertex crowd bake.

## First-frame transfers and opening modes

For the 0c5d0e79 build, use `scripts/first-frame-bytes.mjs` and `scripts/first-frame-lib.mjs` from a2d3a56e (#573) with `node scripts/first-frame-bytes.mjs --preview --budget docs/perf/budget.json`. This run added the Low and Phone intro queries (replace `run=free` with `intro=1`), used ANGLE D3D11, and recorded player state on frame one. Each path ran in a fresh context with cache disabled. The table counts encoded bytes for every request started before `atl:first-frame`, including late completions. Desktop workers shared one 46,849-byte module transfer. Each Pixel 7 emulation included three worker requests, each estimated at 46,621 bytes by refetching the script as in #573. All requests were accounted for.

| Path | Free MiB / requests | Intro MiB / requests | Cap MiB |
| --- | ---: | ---: | ---: |
| High Nia | 4.6635 / 61 | 4.6648 / 62 | 5.0 |
| High Marcus | 4.8665 / 61 | 4.8678 / 62 | 5.0 |
| Low Nia | 4.4348 / 58 | 4.4361 / 59 | 4.8 |
| Low Marcus | 4.6379 / 58 | 4.6391 / 59 | 4.8 |
| Phone Nia | 3.8855 / 61 | 3.8868 / 62 | 4.3 |
| Phone Marcus | 4.2077 / 61 | 4.2089 / 62 | 4.3 |

All eight desktop paths drew the selected detailed skater on frame one. All four phone paths selected the compact skater, finished loading the 1024 GLB after the first draw and retained the compact model. Space advanced each intro through title into play. Free skate opened in play. W moved the player beyond 5 cm in every case, with zero page errors.
