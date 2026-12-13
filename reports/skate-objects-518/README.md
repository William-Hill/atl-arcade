# Skate objects out of the planting beds (#518)

Evidence for issue #518. Date: 2026-12-09.

## How the pictures were made

```bash
SKATE_OBJECTS_SHOTS=reports/skate-objects-518 npx playwright test e2e/skate-objects.spec.js --project chromium --trace off
```

- Headless Chromium on SwiftShader (no hardware GPU), `quality=high&look=pbr`, 960 x 540, clear weather, 14:00.
- The follow camera, at skate height. The page replays the rides of the pure simulation tick for tick.
- Result: 1 test passed in 22.0 minutes, with no console error.

## Pictures

| Object | Run-up | On the object |
| --- | --- | --- |
| `access-ramp:w431795703` | `skate-objects-access-ramp-w431795703.jpg` | `skate-objects-air-access-ramp-w431795703.jpg` |
| `path-ledge:w431795702` | `skate-objects-path-ledge-w431795702.jpg` | `skate-objects-grind-path-ledge-w431795702.jpg` |
| `rack-rail:n10226559258` (lap) | `skate-objects-rack-rail-n10226559258.jpg` | `skate-objects-lap-rack-rail-n10226559258.jpg` |
| `park-planter:w187954728:1` | `skate-objects-park-planter-w187954728-1.jpg` | `skate-objects-grind-park-planter-w187954728-1.jpg` |
| `path-ledge:w310394974` | `skate-objects-path-ledge-w310394974.jpg` | `skate-objects-grind-path-ledge-w310394974.jpg` |
| `park-planter:w187954728:2` (lap) | `skate-objects-park-planter-w187954728-2.jpg` | `skate-objects-lap-park-planter-w187954728-2.jpg` |
| `park-planter:w187954728:3` (lap) | `skate-objects-park-planter-w187954728-3.jpg` | `skate-objects-lap-park-planter-w187954728-3.jpg` |
| `dock-ledge:w741961703` | `skate-objects-dock-ledge-w741961703.jpg` | `skate-objects-grind-dock-ledge-w741961703.jpg` |

`skate-objects-lap-end.jpg` shows the end of the lap.

## What the pictures show

- Each object stands on lawn or on the apron of a building. No object stands in a planting bed. `skate-objects-lap-park-planter-w187954728-2.jpg` shows planter 2 on the lawn, with the meadow grass beds at the trail edge behind it.
- `skate-objects-grind-path-ledge-w310394974.jpg` shows the seat wall at the edge of the footpath loop, 0.3 m or more from the bed of the loop island.

## Faults that the pictures show

- `skate-objects-path-ledge-w310394974.jpg`: the run-up of this ride starts on the timber steps of the art at Ford Factory Lofts. The art has no collider, and the keep-out input has the planting beds only.
- `skate-objects-park-planter-w187954728-1.jpg`: the crown of a low tree hangs in front of planter 1. The trunk is 1.34 m from the planter.

## Triangles

| Tier | 3 planters | All 8 objects |
| --- | --- | --- |
| High (LOD 0) | 11,868 | 12,140 |
| Phone and low (LOD 1) | 4,605 | 4,877 |

The numbers come from `assets/skate-features/features.json`. On the page with `quality=phone&look=pbr`, `__atl.level.skateObjects.view` reports 4,877 triangles and 1 draw call. No physical phone was available.

## Stale stored pictures

These stored pictures show the old positions. They need a GPU run:

- `e2e/__screenshots__/skate-objects-*.jpg` (15 files). Delete `skate-objects-walk-curb-w1118174884.jpg`, `skate-objects-lap-walk-curb-w1118174884.jpg`, `skate-objects-lap-park-planter-w187954728-1.jpg`, and `skate-objects-grind-park-planter-w187954728-3.jpg`: the new run does not make them.
- `reports/city-clipping-286/*.jpg` (from the review of #466).
