# Skate object placement on mapped features

Issues #14 (M1-04) and #518. This document gives the rules that put rails, ledges, and ramps on real mapped features of a level block.

- Rules and solver: `src/level/skate-placement.js`
- Script: `scripts/place-skate-objects.mjs`
- Output: `levels/beltline-eastside/skate-objects.json`
- Keep-out input: `levels/beltline-eastside/planting-beds.json`
- Level code: `src/level/skate-objects.js`
- Scripted lap: `src/playtest/skate-lap.js`

## How to run

```bash
node scripts/place-skate-objects.mjs
```

```bash
node scripts/place-skate-objects.mjs --check
```

The first command writes the two files and prints each object and each skipped feature. The second command fails in each of these conditions:

- A file is not the output of the rules.
- A block has fewer objects than its `least` counts. The first Ponce block must have 6 grindable objects and 1 ramp.
- An object stands in a planting bed.

A Vitest test does the same checks.

Do not edit a position in the output file. Change a rule or a constant, then run the script again.

## Inputs

- The mapped features are the OpenStreetMap nodes and ways in `levels/beltline-eastside/raw/overpass.json` and `raw/street-furniture.json`. The id of a feature is `n<node id>` or `w<way id>`.
- The skate models are the features of `assets/skate-features/features.json`.
- A block is a length of a trail way from a start point. The first block is 175 m of way `w83291378` from the Ponce City Market start of the baseline ride.
- A feature is a candidate when a point of its outline is by the block and 35 m or less from the trail center line.
- The planting beds are the keep-out input (#518). The script reads the bed meshes from `scripts/ponce-trial-geometry.mjs`. That script is the input of the art bake (`scripts/blender/ponce-trail.py`), which draws mulch, sedge, meadow grass, and shrubs on each bed. The script writes the outline of each bed to `planting-beds.json`: 26 rings. The art GLB has no collider, so the ground of the level does not show a bed.
- The prop colliders are circles (`propObstacles()` in `src/level/geo/props.js`). A tree or a lamp has the reach pad of the skater (0.15 m).

## Rules

The solver applies the rules in this order. Each object has the id `<rule>:<feature id>`.

| Rule | Mapped feature | Object | First position |
| --- | --- | --- | --- |
| `path-ledge` | Way with `highway=footway`, 10 m or less from the trail. Not a sidewalk, a mapped ramp, a bridge, or a deck with a `level` tag. | Concrete ledge, 3 m (a seat wall) | 0.65 m off the edge of the path, along the path, at the path point nearest to the trail. The edge that faces the trail comes first. |
| `rack-rail` | Node with `amenity=bicycle_parking` | Flat bar rail. 6 m for a capacity of 20 or more, then 3 m. | At the node, along the trail direction. The rail replaces the rack prop of that node. |
| `handrail-rail` | Way with `highway=steps` and a `handrail` tag | Round rail, 3 m | 1.5 m from the center line of the steps, along the steps |
| `stair-ledge` | Way with `highway=steps` and no handrail tag | Concrete ledge, 3 m | 1.5 m from the center line of the steps, along the steps |
| `walk-curb` | Way with `highway=footway` and `footway=sidewalk`, 10 m or less from the trail | Concrete ledge. 6 m for a way of 10 m or more, then 3 m. | 0.65 m off the trail edge of the sidewalk, along the sidewalk. Then the other edge. |
| `dock-ledge` | Building wall of 8 m or more, 12 m or less from the trail | Concrete ledge, 6 m, then 3 m | 1.2 m from the wall, along the wall, at the wall point nearest to the trail |
| `park-planter` | Area with `leisure=park` along the trail | Planter ledge. One for each 60 m of trail, at 30 m, 90 m, and 150 m. | 5.5 m from the trail center line, in the park. The side changes for each planter. |
| `access-ramp` | Way with `highway=footway` and `ramp=yes` or `ramp:wheelchair=yes` | Kicker ramp | 1.9 m from the center line of the way, to the trail side. The ride direction is the trail direction. |

The `path-ledge` rule is first, because a path has few clear positions and a rail at a bicycle parking node can move.

Each rule gives a list of candidate positions in a fixed order. For example, a rack rail moves from its node in steps of 0.5 m, to a maximum of 3 m. A planter moves along the trail in steps of 2 m, to a maximum of 12 m.

## Clearance checks

The solver takes the first candidate that passes all the checks.

1. **Block.** The object is by the block and 35 m or less from the trail center line.
2. **Open ground.** All the ground under the object, plus 0.3 m, is grass or park ground. It is not a trail, a path, a sidewalk, a street, a building, a bridge, or a prop.
3. **Flat ground.** The ground height under the object changes by 0.15 m or less. The object stands on the lowest ground under it.
4. **Planting beds.** The object is 0.3 m or more from each planting bed.
5. **Props.** The object is 1.2 m or more from each prop collider. Thus the skater (0.9 m wide with the reach pad) can go between the object and a tree.
6. **Free route.** The object is 0.75 m or more from the edge of each trail, and 0.2 m or more from the edge of each path and sidewalk. Thus the object cannot block the Ponce to Krog route.
7. **Run-up and roll-out.** A grind object has an 8 m lane at each end, in line with the object. A ramp has an 8 m lane at its front and an 8 m lane at its back. A lane is as wide as the object plus 0.3 m at each side. A lane has no prop, no building, no street, and no planting bed. A lane has no ground step larger than 0.12 m and no mean grade larger than 12 percent. The solver tests each prop circle against the lane rectangle, because a thin trunk can stand between two ground samples (the samples are 0.5 m apart).
8. **Other objects.** No object is in a lane of a different object.

The constants are in `PLACEMENT` in `src/level/skate-placement.js`. The output file records them.

A feature with no clear candidate is in the `skipped` list of the output, with the count of each failure reason.

## Objects that a decision keeps out

A block can have a `without` list in `BLOCKS` (`scripts/place-skate-objects.mjs`): `{ "<rule>:<feature id>": reason }`. The solver places no object for that rule and feature. The feature is in the `skipped` list of the output with the reason.

A rider cannot snap to an edge that is more than 60 degrees from the heading (`GRIND.minAlongDot`). The `path-ledge` rule puts a seat wall along its path, and a footpath frequently meets the trail almost square. Such a seat wall is not a grind target for a rider on the trail. `path-ledge:w310394974` (75.9 degrees) is in the `without` list of the first block. `path-ledge:w431795702` (89.0 degrees) stays: a rider gets to it from its path, and the Playwright rides use it as a curb.

## Features of a skatepark pad

The features of a skatepark pad are not placed by the solver. A data file gives each position (`levels/<level>/skatepark.json`). One rule of this page applies to them also (#726):

- **Entry lane.** No feature of the pad is nearer than 1.6 m to the center line of a mapped entry of the pad. 1.6 m is half the width of the 2.8 m entry path plus the 0.2 m path margin of the free route check. The constant is `SKATEPARK.entryClear` in `src/level/skatepark.js`.
- The west entry line of the Thomas Taylor Memorial Skatepark is `parkWestLine` in `src/level/geo/zone3/placements.js`. `lineClearance()` in `src/level/skatepark.js` measures the distance. `src/level/skatepark.test.js` does the check.
- When a feature is on an entry line, move the feature. Move the line only when the map path changes.

## Result for the first Ponce block

| Object | Model | Mapped feature | Along the block | From the trail |
| --- | --- | --- | --- | --- |
| `access-ramp:w431795703` | `ramp_kicker` | Accessible ramp to Ponce City Market, way 431795703 | 13.7 m | 14.1 m, west |
| `path-ledge:w431795702` | `ledge_concrete_3m` | Beltline Access Line footpath, way 431795702 | 16.2 m | 8.2 m, west |
| `rack-rail:n10226559258` | `rail_flatbar_3m` | Bicycle parking, node 10226559258 | 20.8 m | 4.4 m, west |
| `park-planter:w187954728:1` | `ledge_planter` | BeltLine corridor park, way 187954728 | 30.0 m | 8.5 m, west |
| `park-planter:w187954728:2` | `ledge_planter` | BeltLine corridor park, way 187954728 | 92.0 m | 6.5 m, west |
| `park-planter:w187954728:3` | `ledge_planter` | BeltLine corridor park, way 187954728 | 138.0 m | 9.5 m, west |
| `dock-ledge:w741961703` | `ledge_concrete_6m` | 725 Ponce, building way 741961703 | 157.4 m | 7.8 m, east |

The block has 6 grindable objects (1 rail and 5 ledges) and 1 ramp, on 5 mapped features. The park way has 3 of the 6 grindable objects.

Skipped features:

- `path-ledge:w310394974` (Beltline Access Line footpath loop). A decision keeps it out of the block (#695): the rule put the seat wall 75.9 degrees across the trail, over the 60 degree snap limit, and the path has no clear position along the trail. See "Objects that a decision keeps out".
- `rack-rail:n10226559253` (bicycle parking, capacity 46). The node is on a sidewalk junction on a slope.
- `handrail-rail:w431795700` (steps with three handrails). Paths are on each side of the steps.
- `stair-ledge:w1118174882` (steps to North Avenue). The ground is an embankment.
- `walk-curb:w1118174884` (a sidewalk). Its trail edge is a planting bed, and the ground at its other edge is not flat. Before #518 a ledge stood in the bed.
- `walk-curb:w1118174885` (a 6 m sidewalk). The ground is not flat.
- `dock-ledge:w182531217` (Ford Factory Lofts). The ground at the wall is an embankment.

The raw files have no more feature classes in reach of this block: 2 bicycle parking nodes, 2 ways with steps, 2 sidewalks, 2 footpaths, 1 mapped ramp, 4 buildings, and 1 park.

## Scripted lap

`planSkateLap()` makes a guide line from the block start through the grind edges, in the order of their place along the trail. The planner reads the edges from the level. It has no position of its own. A closed loop planner rides the guide line in the pure simulation with steer, push, grind, and brake only. The result is an input script, and the page replays it tick for tick.

An edge is on the lap when it is along the trail, when the skater can get to it from the edge before it, and when a clear line goes from its end back to the trail. When the direct line from the edge before is not clear, the guide line goes back to the trail center, along the trail, and out to the edge. When a prop is between the end of an edge and the trail, the guide line continues straight, to a maximum of 15 m, before it goes back.

The lap of the first block grinds 3 objects: the rack rail, planter 2, and planter 3. It has no fall, no wall contact, and no respawn.

## Limits

- The raw OpenStreetMap files have buildings, highways, parks, grass, and street furniture nodes. They do not have `barrier` ways, railings, planters, or loading docks. Thus the rules use the nearest mapped feature class: a sidewalk for a curb, a building wall for a dock, and a park for planters.
- The link between an object and its feature is by rule and by id. No photo was compared with the object positions.
- The models are rigid. An object on ground that is not level is in the ground at its high side, by 0.15 m or less.
- The planting beds come from the trail art of `ponce-trail.glb` only. Other art files have no bed list in this input.
- The lap planner does not read the planting beds. The guide line of the lap can cross a bed between the trail and an object.
- The level has no mesh for mapped steps. A rule for steps puts the object on the ground at the side of the steps.
