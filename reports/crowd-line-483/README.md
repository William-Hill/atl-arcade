# Crowd line on the Willoughby line and the west connector (#483)

December 13, 2026. Base: `main` at `1517d59`. Lane L5 of train 3 (#564).

## Method

`src/sim/npc/line-check.js` makes the passes. Nia rides a fixed line at 7 m/s, the cruise of the zone 3 replays. The crowd does not change her motion, so a pass with the same line, speed and seed is the same input before and after the change. The crowd (`src/sim/npc/crowd.js`) and the NPC skaters (`src/sim/npc/skaters.js`, `?skaters=1`) step at 60 Hz, as in `src/main.js`. The crowd steps for 3 s before Nia starts. The level is the full Eastside level from `src/level/levels.js`, with the zone 3 paths.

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
| 1 | willoughby | back | 309.5 | 1 | 5 | -0.17 | 0 | 4 | 0.20 |
| 1 | connector | out | 192.9 | 3 | 1 | -0.25 | 0 | 0 | 0.35 |
| 1 | connector | back | 192.9 | 3 | 0 | -0.25 | 0 | 0 | 0.35 |
| 2 | willoughby | out | 309.5 | 1 | 5 | -0.11 | 0 | 2 | 0.20 |
| 2 | willoughby | back | 309.5 | 0 | 3 | 0.20 | 0 | 1 | 0.20 |
| 2 | connector | out | 192.9 | 3 | 1 | -0.25 | 0 | 1 | 0.14 |
| 2 | connector | back | 192.9 | 3 | 2 | -0.25 | 0 | 1 | 0.18 |
| 3 | willoughby | out | 309.5 | 0 | 7 | 0.01 | 0 | 2 | 0.20 |
| 3 | willoughby | back | 309.5 | 1 | 4 | -0.30 | 0 | 0 | 0.20 |
| 3 | connector | out | 192.9 | 5 | 1 | -0.32 | 0 | 0 | 0.35 |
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
| 1 | willoughby | back | 31.77–32.25 rae, 32.15–32.27 tasha, 32.82–33.27 jalen, 39.55–39.58 rae |
| 2 | willoughby | out | 19.70–19.97 rae, 21.00 rae |
| 2 | willoughby | back | 25.75–26.05 jalen |
| 2 | connector | out | 0.00 kiana |
| 2 | connector | back | 25.55–26.42 jalen |
| 3 | willoughby | out | 19.20–19.53 rae, 21.20–21.25 rae |
| 3 | connector | back | 20.08–21.15 tasha |

These brakes are short. The NPC skaters brake behind crowd NPCs on the 4.3 m trail near the spawn, where the crowd is densest. The pilot does not brake for a moving Nia.

## Causes and changes

1. **The connector had too little room.** All walk lines got the width of the narrowest path of the level (1.8 m), so a walker on the 3 m connector stayed in a 1.8 m band in the middle, in Nia's line. Now each walk line gets the width of its own strips (`chainWidth`), and the walkers keep right at a quarter of the width.
2. **The crowd saw Nia only at 9 m.** At 7 m/s, she covers 9 m in 1.3 s, and the side step took longer. Now the crowd reads her motion (`src/sim/npc/give-way.js`). An NPC gives way when her line will come near it in the next 3 s, or within 9 m for a slow approach. It steps to the side of its line away from her line, and it keeps that side until she has passed. It crosses her line only when it can get to the far side first. It does not slow down for a Nia who has passed or who rides away.
3. **The NPC skaters saw Nia as a still obstacle.** They reacted late and braked hard in front of her. Now a moving Nia is an obstacle at the point where she will meet the NPC. The NPC steers clear of that point early, and it steers sharply when it is still in her line. It does not brake for her. A Nia who does not come within 3 m is no obstacle.

The change adds no walker pose and no draw call. Pose-count cost stays with #462.

## Screenshots

To do after the #475 PR merges: the crowd on the Willoughby line and the connector in the browser, at the times of the table.
