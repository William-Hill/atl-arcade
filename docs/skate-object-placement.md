# Skate object placement on mapped features

Issue #14 (M1-04). This document gives the rules that put rails, ledges, and ramps on real mapped features of a level block.

- Rules and solver: `src/level/skate-placement.js`
- Script: `scripts/place-skate-objects.mjs`
- Output: `levels/beltline-eastside/skate-objects.json`
- Level code: `src/level/skate-objects.js`
- Scripted lap: `src/playtest/skate-lap.js`

## How to run

```bash
node scripts/place-skate-objects.mjs
```

```bash
node scripts/place-skate-objects.mjs --check
```

The first command writes the output file and prints each object and each skipped feature. The second command fails when the file is not the output of the rules. A Vitest test does the same check.

Do not edit a position in the output file. Change a rule or a constant, then run the script again.

## Inputs

- The mapped features are the OpenStreetMap nodes and ways in `levels/beltline-eastside/raw/overpass.json` and `raw/street-furniture.json`. The id of a feature is `n<node id>` or `w<way id>`.
- The skate models are the features of `assets/skate-features/features.json`.
- A block is a length of a trail way from a start point. The first block is 175 m of way `w83291378` from the Ponce City Market start of the baseline ride.
- A feature is a candidate when a point of its outline is by the block and 35 m or less from the trail center line.

## Rules

The solver applies the rules in this order. Each object has the id `<rule>:<feature id>`.

| Rule | Mapped feature | Object | First position |
| --- | --- | --- | --- |
| `rack-rail` | Node with `amenity=bicycle_parking` | Flat bar rail. 6 m for a capacity of 20 or more, then 3 m. | At the node, along the trail direction. The rail replaces the rack prop of that node. |
| `handrail-rail` | Way with `highway=steps` and a `handrail` tag | Round rail, 3 m | 1.5 m from the center line of the steps, along the steps |
| `stair-ledge` | Way with `highway=steps` and no handrail tag | Concrete ledge, 3 m | 1.5 m from the center line of the steps, along the steps |
| `walk-curb` | Way with `highway=footway` and `footway=sidewalk`, 10 m or less from the trail | Concrete ledge. 6 m for a way of 10 m or more, then 3 m. | 0.65 m off the trail edge of the sidewalk, along the sidewalk |
| `dock-ledge` | Building wall of 8 m or more, 12 m or less from the trail | Concrete ledge, 6 m, then 3 m | 1.2 m from the wall, along the wall, at the wall point nearest to the trail |
| `park-planter` | Area with `leisure=park` along the trail | Planter ledge. One for each 60 m of trail, at 30 m, 90 m, and 150 m. | 5.5 m from the trail center line, in the park. The side changes for each planter. |
| `access-ramp` | Way with `highway=footway` and `ramp=yes` or `ramp:wheelchair=yes` | Kicker ramp | 1.9 m from the center line of the way, to the trail side. The ride direction is the trail direction. |

Each rule gives a list of candidate positions in a fixed order. For example, a rack rail moves from its node in steps of 0.5 m, to a maximum of 3 m. A planter moves along the trail in steps of 2 m, to a maximum of 12 m.

## Clearance checks

The solver takes the first candidate that passes all the checks.

1. **Block.** The object is by the block and 35 m or less from the trail center line.
2. **Open ground.** All the ground under the object, plus 0.3 m, is grass or park ground. It is not a trail, a path, a sidewalk, a street, a building, a bridge, or a prop.
3. **Flat ground.** The ground height under the object changes by 0.15 m or less. The object stands on the lowest ground under it.
4. **Free route.** The object is 0.75 m or more from the edge of each trail, and 0.2 m or more from the edge of each path and sidewalk. Thus the object cannot block the Ponce to Krog route.
5. **Run-up and roll-out.** A grind object has an 8 m lane at each end, in line with the object. A ramp has an 8 m lane at its front and an 8 m lane at its back. A lane is as wide as the object plus 0.3 m at each side. A lane has no prop, no building, and no street. A lane has no ground step larger than 0.12 m and no mean grade larger than 12 percent.
6. **Other objects.** No object is in a lane of a different object.

The constants are in `PLACEMENT` in `src/level/skate-placement.js`. The output file records them.

A feature with no clear candidate is in the `skipped` list of the output, with the count of each failure reason.

## Result for the first Ponce block

| Object | Model | Mapped feature | Along the block | From the trail |
| --- | --- | --- | --- | --- |
| `access-ramp:w431795703` | `ramp_kicker` | Accessible ramp to Ponce City Market, way 431795703 | 13.7 m | 14.1 m, west |
| `rack-rail:n10226559258` | `rail_flatbar_3m` | Bicycle parking, node 10226559258 | 14.9 m | 6.4 m, west |
| `park-planter:w187954728:1` | `ledge_planter` | BeltLine corridor park, way 187954728 | 30.0 m | 7.5 m, west |
| `walk-curb:w1118174884` | `ledge_concrete_3m` | Concrete sidewalk, way 1118174884 | 61.4 m | 3.4 m, east |
| `park-planter:w187954728:2` | `ledge_planter` | BeltLine corridor park, way 187954728 | 86.0 m | 4.5 m, east |
| `park-planter:w187954728:3` | `ledge_planter` | BeltLine corridor park, way 187954728 | 138.0 m | 9.5 m, west |
| `dock-ledge:w741961703` | `ledge_concrete_6m` | 725 Ponce, building way 741961703 | 157.4 m | 7.8 m, east |

The block has 6 grindable objects (1 rail and 5 ledges) and 1 ramp.

Skipped features:

- `rack-rail:n10226559253` (bicycle parking, capacity 46). The node is on a sidewalk junction on a slope.
- `handrail-rail:w431795700` (steps with three handrails). Paths are on each side of the steps.
- `stair-ledge:w1118174882` (steps to North Avenue). The ground is an embankment.
- `walk-curb:w1118174885` (a 6 m sidewalk). The ground is not flat.
- `dock-ledge:w182531217` (Ford Factory Lofts). The ground at the wall is an embankment.

## Scripted lap

`planSkateLap()` makes a guide line from the block start through the grind edges, in the order of their place along the trail. The planner reads the edges from the level. It has no position of its own. A closed loop planner rides the guide line in the pure simulation with steer, push, grind, and brake only. The result is an input script, and the page replays it tick for tick.

An edge is on the lap when the skater can get to it from the edge before it, and when a clear line goes from its end back to the trail. The lap of the first block grinds 4 objects: the rack rail, planter 1, the sidewalk curb, and planter 2. It has no fall, no wall contact, and no respawn.

## Limits

- The raw OpenStreetMap files have buildings, highways, parks, grass, and street furniture nodes. They do not have `barrier` ways, railings, planters, or loading docks. Thus the rules use the nearest mapped feature class: a sidewalk for a curb, a building wall for a dock, and a park for planters.
- The link between an object and its feature is by rule and by id. No photo was compared with the object positions.
- The models are rigid. An object on ground that is not level is in the ground at its high side, by 0.15 m or less.
- The level has no mesh for mapped steps. A rule for steps puts the object on the ground at the side of the steps.
