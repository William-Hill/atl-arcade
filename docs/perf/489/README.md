# #489: activation of the approach art, by stage

Date: 2026-12-13. Base: `main` at `1517d59` with PR #575 (#475, the approach loader).

## How to run

```bash
ACTIVATION_REPORT=before npx playwright test e2e/activation-trace.spec.js --trace off
```

The spec (`e2e/activation-trace.spec.js`) does 5 approaches. Each approach opens a new page (`level=beltline-eastside&quality=low&governor=0&run=free&mute=1&time=14&weather=clear&npcs=0&peds=0&cars=0&skaters=0&wind=0`, viewport 480x270) and rides the Eastside Trail north from about 140 m south of the Ralph McGill bridge onto the deck. The bridge package (`ralph-mcgill-bridge.glb`) loads on the way. The page keeps the stages of the package in `src/render/activation-trace.js`:

| Stage | Where | Wall time | Block |
|---|---|---|---|
| fetch | `src/render/approach-art.js` | download | none (the network) |
| decode | `approach-art.js` | GLB parse and Draco decode | the synchronous part of `parseAsync` |
| upload | `src/render/prepare-trail-art.js` | all the textures, one for each frame | the longest `initTexture` |
| compile | `prepare-trail-art.js` | `compileAsync` to its end | the synchronous part of `compileAsync` |
| attach | the zone view (`tracedAttach`) | add to the scene | the add |
| collider | none | the art adds no collider | the colliders are the geodata level |

Block: the longest time that one call of a stage holds the main thread. That time can make one frame late. Wall: start to end, with other frames in between.

The frame times are `requestAnimationFrame` to `requestAnimationFrame`. "Base" is the frames before the fetch starts. "Activation" is from the fetch start to 30 frames after the attach.

## Result (before; no change after)

Renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`. The cloud T4 was not available in this session, so this run uses the software GPU. On it a base frame takes about 300 ms, so the frame times are only useful in comparison with the base.

All times in ms.

| Approach | Fetch | Decode | Upload | Compile | Decode block | Upload block | Compile block | Attach block | Upload total block | Base p95 / worst | Activation p95 / worst | Partial frames | Ground gaps |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1104 | 1748 | 2321 | 577 | 1.8 | 2.6 | 6.0 | 0.0 | 19.7 | 283 / 316 | 333 / 349 | 17 | 0 |
| 2 | 1121 | 2125 | 2334 | 564 | 4.5 | 3.0 | 4.0 | 1.9 | 21.1 | 299 / 350 | 350 / 366 | 18 | 0 |
| 3 | 1209 | 2103 | 2421 | 579 | 2.4 | 3.6 | 4.9 | 0.3 | 24.1 | 350 / 399 | 350 / 366 | 18 | 0 |
| 4 | 1101 | 1944 | 2293 | 609 | 1.8 | 3.0 | 4.1 | 0.3 | 20.1 | 300 / 300 | 366 / 366 | 18 | 0 |
| 5 | 1152 | 2095 | 2497 | 604 | 1.8 | 3.3 | 4.8 | 0.1 | 23.2 | 316 / 333 | 350 / 366 | 18 | 0 |

Mean (worst) frame inside each stage's wall time:

| Approach | Base mean | Fetch | Decode | Upload | Compile |
|---|---|---|---|---|---|
| 1 | 275 | 279 (283) | 289 (300) | 288 (300) | 292 (300) |
| 2 | 277 | 279 (283) | 300 (333) | 294 (317) | 283 (283) |
| 3 | 292 | 304 (316) | 298 (317) | 304 (333) | 292 (300) |
| 4 | 280 | 275 (283) | 276 (300) | 288 (300) | 308 (317) |
| 5 | 285 | 287 (300) | 298 (317) | 312 (333) | 308 (317) |

## Reading

- No stage holds the main thread for more than 8 ms (half a 60 Hz frame) in one call. The longest block is the synchronous part of the compile call (4 to 6 ms). Each texture upload takes at most 3.6 ms, in its own frame. The decode call takes at most 4.5 ms, and the attach takes at most 2 ms. `overBudget` in the JSON is empty.
- The frames inside each stage are at the base frame time. The higher activation p95 comes from the frames after the attach: the bridge art then draws in each frame. That is the steady cost of the art, not a load hitch.
- So no stage gets a further spread in this change. The upload already does one texture for each frame (PR #500).
- While the package is only partly active (from the end of its download to its attach, 17 or 18 sampled frames for each approach), each frame has ground under the skater, a gap of 0, and the same 272 colliders. The spec checks this on each run.

## Remaining

- The same 5 approaches on the cloud T4 (`--gpu`). On a hardware GPU the frame is short, so a 4 to 6 ms compile block is a larger part of the frame. If the compile block is over the budget there, the next step is to compile the materials in groups across frames.
- The phone is out of scope (#469).

Data: `runs/before.json`.
