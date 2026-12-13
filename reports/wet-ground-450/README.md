# Wet streets: puddles in gutters, low spots, and wheel tracks (#450)

Evidence for the wet ground change. The pictures come from `e2e/wet-ground.spec.js`:

- `before/`: the build of `main` at `e9293dc` (the spec copied into a worktree), `WET_SHOTS=before`.
- `after/`: this branch, `WET_SHOTS=after`.

The spec saves PNG files. They are kept here as JPEG (quality 85), so the folder is 4.5 MB and not 27 MB. All pixel numbers below come from the PNG files.

Settings: BeltLine Eastside, `quality=high`, `look=pbr`, `date=11-29`, no cars, people or skaters, fixed camera, 1280 x 720. Headless Chromium with SwiftShader (a software GPU on the CPU). This cloud machine has no GPU.

## The views

| View | Camera | What it shows |
| --- | --- | --- |
| `street` | Ralph McGill Blvd, on the road, 1.7 m | The full street: gutters, tracks, low spots |
| `gutter` | Same street, 1.1 m from the south edge, 1.2 m | The gutter along the curb |
| `trail` | BeltLine Eastside trail, 1.7 m | Low spots on the trail |
| `move-00`, `move-11` | The gutter view at 0.5 m | First and last frame of the camera move |

Each view has three conditions: `dry-day` (14:00, clear), `rain-day` (14:00, rain), `rain-dusk` (17:36, rain). Rain sets `uWet` to 1.

## 1. Dry pictures do not change

With `uWet` at 0 the shader skips all the water work (`if (uWet > 0.0)`), and the code before it is the same.

The two builds are separate page loads, so the clouds, the wind in the trees, and the leaf shadows move between them. The changed pixels are there and not on the ground (see `diff-dry-gutter.jpg` and `diff-dry-trail.jpg`, where black means no change).

Lower part of the picture (rows 460 to 720, the near ground), before against after:

| View | Changed pixels | Over 8 levels | Mean change (0..255) |
| --- | --- | --- | --- |
| gutter | 3200 of 332800 (1.0 %) | 31 | 0.012 |
| street | 5014 of 332800 (1.5 %) | 34 | 0.025 |
| trail | 46611 of 332800 (14 %) | 191 | 0.23 |

On the trail the changes are on the grass and the fences, under moving leaf shadows. The trail pavement itself has no change. The new code does not touch grass in any weather.

## 2. Rain, by day and at dusk

Compare `before/rain-*.jpg` with `after/rain-*.jpg`. Before, the wet street is one even dark sheen. After:

- **Gutters**: a band of standing water along the street edge, 0.35 to 1.1 m wide, wider in some stretches.
- **Wheel tracks**: thin bands of water half a lane apart, in stretches (`after/rain-day-street.jpg`, right lane).
- **Low spots**: puddles from world noise. A street holds the most water, the trail a little less, and sidewalks and brick less again. Grass holds none.
- **Raised aggregate**: stays out of the water at the puddle edges and stays rougher when damp.
- Standing water reflects the sky: grey by day, warm at dusk (`after/rain-dusk-street.jpg`).
- Lane lines, crosswalks and the curb band are drawn on top and stay readable.

On the light trail concrete the water reflects a light sky. So the trail puddles are faint by day and show better at dusk.

## 3. Puddles stay in the world, with no shimmer at a low angle

- All water terms use the world position (`vGroundXZ`) only. A unit test checks that the puddle code reads no screen or view position.
- The gutter and the tracks come from a world map (`src/render/wet-map.js`) that gives one value at each point. A per-vertex value would differ between the street quads and the joint disks that overlap them at each bend, and would flicker.
- The thin wheel tracks fade out where their screen size gets under about a pixel (`fwidth`). Standing water has a flat normal, so there is no normal map sparkle in it.
- Camera move test: 12 frames, 3 cm apart, at 0.5 m over the wet gutter. The shimmer number is the mean change of a grey pixel from one frame to the next in the lower half of the picture:

| Build | Mean | Max |
| --- | --- | --- |
| before (uniform wetness) | 13.50 | 13.71 |
| after (puddles) | 13.25 | 13.54 |

The puddles add no frame-to-frame change. Most of the number is the real motion of the near ground, and the random rain streaks add to it.

## 4. Cost

- Draw calls: the same in all 9 views (for example 342 in `rain-day-street`, before and after). No new pass.
- Textures: +1, the street depth map (R8, 994 x 1969, 1.96 MB of GPU memory on the high tier). Before the first rain it is a 1x1 map. It is baked at the first rain only, in 41 ms in the browser.
- Frame time on SwiftShader (ms per frame, `before` / `after`). These are software frame times: about 4 to 6 seconds per frame, and the noise between runs is about 10 %.

| View | dry-day | rain-day | rain-dusk |
| --- | --- | --- | --- |
| street | 5665 / 6318 | 6119 / 6163 | 4994 / 5150 |
| gutter | 3986 / 4205 | 4160 / 4085 | 4039 / 4114 |
| trail | 3808 / 3771 | 3937 / 4241 | 3515 / 3701 |

The dry path adds only one uniform branch, so the dry differences are noise. **The GPU frame time is not verified**: it needs a run on a machine with a real GPU (`npm run perf -- --gpu`).

- `npm run perf:check` on this branch: `budget: PASS`, exit 0. High pbr: 362 draw calls, mean 4411 ms per frame (SwiftShader), first download 4.82 MB. The perf ride is the clear first load, so it runs the dry path.

## 5. No hazard

- The physics does not change: no geometry change, and the map is visual only.
- Rails, ledges and the skatepark features are separate GLB meshes with their own materials. The water is on the flat ground under them and cannot cover them.
- Water collects only on faces that point up. The curb side walls and the curb band do not get water.

## Tiers

- High: puddles.
- Phone and low (the small ground tier, also pbr lite): the uniform wetness of before, the same shader text.
- `?groundcuts=noPuddles` gives the uniform wetness on the high tier too.
