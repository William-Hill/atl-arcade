# Crowd line on the Willoughby line and the west connector (#483)

See [matched T4 rides](T4.md) for the December 15 steering replays after #615, including both riders, North Avenue, delayed loading and event timestamps.

December 14, 2026. Before: `main` at `1517d59`. After: this branch on `main` at `58cb8d1` (with the #475 work), with the fixes from the CodeRabbit review. Lane L5 of train 3 (#564).

## Method

`src/sim/npc/line-check.js` makes the passes. Nia rides a fixed line at 7 m/s, the cruise of the zone 3 replays. The crowd does not change her motion, so a pass with the same line, speed and seed is the same input before and after the change. The crowd (`src/sim/npc/crowd.js`) and the NPC skaters (`src/sim/npc/skaters.js`, `?skaters=1`) step at 60 Hz, as in `src/main.js`. The crowd steps for 3 s before Nia starts. The test also rides each pass with no warm-up, so Nia meets the crowd at its spawn places; it asserts no overlap, stop or turn in those passes too, but this report shows the 3 s passes. The level is the full Eastside level from `src/level/levels.js`, with the zone 3 paths.

The two lines (`src/sim/npc/line-check.test.js`):

- **willoughby** (309.5 m): north on the Eastside Trail from 80 m south of the spawn to the Willoughby turn, then the 3 m Willoughby access to the field walk.
- **connector** (192.9 m): south on the trail from 40 m north of the west Freedom connector, then the 3 m connector to its west end.

Each line has a pass in each direction (`out` and `back`) with the crowd seeds 1, 2 and 3. The game uses seed 1 (`?npcseed`).

The events:

- **overlap**: an NPC circle touches Nia's circle. In the game this is a soft bump.
- **brake**: an NPC skater within 15 m of Nia brakes, and it does not turn around.
- **stop**: a crowd NPC within 15 m of Nia stops at once because its move is blocked.
- **turn**: a crowd NPC within 15 m of Nia turns around before the end of its line, because it was stuck.

Events of one NPC that are less than 0.5 s apart are one event. `passes.json` has each event with its time (`t` and `until`, in s from the start of the pass), the NPC, and Nia's distance on the line (`s`, in m).

To make the after data again:

```bash
LINE_CHECK_REPORT=reports/crowd-line-483/after.json npx vitest run src/sim/npc/line-check.test.js
```

The before data comes from the same recorder and test on `main` at `1517d59`.

## Results

| Seed | Line | Direction | Length (m) | Overlaps before | Brakes before | Closest gap before (m) | Overlaps after | Brakes after | Closest gap after (m) |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | willoughby | out | 309.5 | 0 | 5 | 0.13 | 0 | 0 | 0.20 |
| 1 | willoughby | back | 309.5 | 1 | 5 | -0.17 | 0 | 2 | 0.10 |
| 1 | connector | out | 192.9 | 3 | 1 | -0.25 | 0 | 0 | 0.35 |
| 1 | connector | back | 192.9 | 3 | 0 | -0.25 | 0 | 0 | 0.35 |
| 2 | willoughby | out | 309.5 | 1 | 5 | -0.11 | 0 | 1 | 0.20 |
| 2 | willoughby | back | 309.5 | 0 | 3 | 0.20 | 0 | 1 | 0.20 |
| 2 | connector | out | 192.9 | 3 | 1 | -0.25 | 0 | 1 | 0.14 |
| 2 | connector | back | 192.9 | 3 | 2 | -0.25 | 0 | 1 | 0.18 |
| 3 | willoughby | out | 309.5 | 0 | 7 | 0.01 | 0 | 2 | 0.20 |
| 3 | willoughby | back | 309.5 | 1 | 4 | -0.30 | 0 | 2 | 0.20 |
| 3 | connector | out | 192.9 | 5 | 1 | -0.32 | 0 | 1 | 0.06 |
| 3 | connector | back | 192.9 | 3 | 2 | -0.25 | 0 | 1 | 0.35 |
| | | **Total** | | **23** | **36** | | **0** | **12** | |

Stops: 0 before and 0 after. Turns: 1 before (seed 2, connector out) and 0 after.

The closest gap is the smallest distance between Nia's circle and an NPC circle. A negative gap is an overlap.

### Overlap times before the change

| Seed | Line | Direction | Overlaps (s, NPC) |
| ---: | --- | --- | --- |
| 1 | willoughby | back | 34.22 NPC skater |
| 1 | connector | out | 25.43 jogger, 25.82 walker, 27.18 jogger |
| 1 | connector | back | 2.72 jogger, 4.70 walker, 8.63 jogger |
| 2 | willoughby | out | 1.82 NPC skater |
| 2 | connector | out | 16.23 jogger, 25.88 jogger, 26.08 jogger |
| 2 | connector | back | 2.40 jogger, 4.77 jogger, 7.73 jogger |
| 3 | willoughby | back | 41.58 NPC skater |
| 3 | connector | out | 1.35 NPC skater, 5.92 jogger, 10.02 jogger, 21.50 jogger, 25.98 jogger |
| 3 | connector | back | 1.15 jogger, 7.73 jogger, 15.25 jogger |

### Brake times after the change

| Seed | Line | Direction | Brakes (s, NPC skater) |
| ---: | --- | --- | --- |
| 1 | willoughby | back | 31.62–32.13 rae, 34.00–34.03 rae |
| 2 | willoughby | out | 19.60–20.73 rae |
| 2 | willoughby | back | 25.73–26.23 jalen |
| 2 | connector | out | 0.00 kiana |
| 2 | connector | back | 25.58–26.50 jalen |
| 3 | willoughby | out | 19.20–19.53 rae, 21.08–21.12 rae |
| 3 | willoughby | back | 34.35–34.53 rae, 38.02 rae |
| 3 | connector | out | 0.55–0.65 kiana |
| 3 | connector | back | 20.08–21.15 tasha |

These brakes are short. The NPC skaters brake behind crowd NPCs on the 4.3 m trail near the spawn, where the crowd is densest. The pilot does not brake for a moving Nia.

The closest gap after the change is 0.06 m (seed 3, connector out). This is a near pass, not an overlap.

## Causes and changes

1. **The connector had too little room.** All walk lines got the width of the narrowest path of the level (1.8 m), so a walker on the 3 m connector stayed in a 1.8 m band in the middle, in Nia's line. Now each walk line gets the width of its own strips (`chainWidth`), and the walkers keep right at a quarter of the width.
2. **The crowd saw Nia only at 9 m.** At 7 m/s, she covers 9 m in 1.3 s, and the side step took longer. Now the crowd reads her motion (`src/sim/npc/give-way.js`). An NPC gives way when her line will come near it in the next 3 s, or within 9 m for a slow approach. It steps to the side of its line away from her line, and it keeps that side until she has passed. It crosses her line only when it can get to the far side first. It does not slow down for a Nia who has passed or who rides away.
3. **The NPC skaters saw Nia as a still obstacle.** They reacted late and braked hard in front of her. Now a moving Nia is an obstacle at the point where she will meet the NPC. The point is on the route of the NPC, at her offset, so it stays correct on a curve. The NPC steers clear of that point early, and it steers sharply when it is still in her line. It does not brake for her. Her line comes first: the lane of the NPC stays on its own side of her line and does not cross it. A Nia who does not come within 3 m is no obstacle.
4. **Nia crossed the line of a crowd NPC at a junction.** When she turned from the trail onto a 3 m way, an NPC on that way stepped to the side, into her new line. Now an NPC holds its place and slows down when her motion goes more across its line than along it.
5. **The crowd stood under the ground.** Each crowd NPC stood at the flat height of its line (0.05 m to 0.15 m). The Eastside ground near the spawn is about 24 m high, so in the game the crowd was under the ground and not visible. The sim and the test did not show this, because they use only x and z. Now `createCrowd` takes the ground sampler of the level and gives each line a height profile, and `src/main.js` passes `env.sampleGround` (the hook of this change). The test `stands the crowd on the ground that Nia rides` checks the height near the spawn.
6. **Fixes from the CodeRabbit review.** The line width comes only from the strips that form the line. The height profile does not go onto a deck that is not a part of the line. The level sampler gives a bridge deck up to 2.5 m over the probe height, so each look under a deck probes 3 m under it. Before, 16 samples of one Eastside park path were on two street bridges over it. A crowd NPC that a moving Nia has passed does not slow down, but it keeps its spot at the side until the gap is open. Near her line, the NPC checks a crossing from the side that it is on. The meeting point of an NPC skater goes onto its route only when Nia rides along the route, not when she crosses it. With these fixes, the line check found two hard stops in the crowd, not near Nia's line: an NPC stepped into the side where a faster NPC came by. Now a crowd NPC does not step toward an NPC beside it, or toward a faster NPC that comes by from behind.

The change adds no walker pose and no draw call. Pose-count cost stays with #462.

## Browser rides

`browser/crowd-shots.mjs` plays the same four lines in the real game (headless Chromium, SwiftShader) with `?skaters=1&peds=0&cars=0`. It drives Nia with a scripted line (`window.__atl.runScript`), and it takes a screenshot when a crowd NPC is 4 m to 10 m ahead. The crowd uses the game seed (1). `browser/browser.json` has the results.

| Line | Direction | Soft bumps | Closest centers (m) | Page errors |
| --- | --- | ---: | ---: | ---: |
| willoughby | out | 0 | 1.30 | 0 |
| willoughby | back | 0 | 1.33 | 0 |
| connector | out | 0 | 1.09 | 0 |
| connector | back | 0 | 1.06 | 0 |

The crowd stands on the path, keeps to the side and leaves Nia's line clear:

| | |
| --- | --- |
| ![Willoughby line, out, 15.3 s: a jogger keeps to the side of Nia](browser/willoughby-out-3.jpg) | ![Willoughby line, back, 21.7 s: two NPCs keep right, Nia's line is clear](browser/willoughby-back-2.jpg) |
| Willoughby line, out, 15.3 s | Willoughby line, back, 21.7 s |
| ![Connector, out, 26.3 s: a walker waits at the side of the 3 m connector](browser/connector-out-2.jpg) | ![Connector, back, 9.1 s: a jogger keeps to the side near the skatepark](browser/connector-back-2.jpg) |
| Connector, out, 26.3 s | Connector, back, 9.1 s |
