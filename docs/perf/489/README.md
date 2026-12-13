# #489: activation of the approach art, by stage

Date: 2026-12-13. Base: PR #575 (#475, the approach loader) on `main` at `1517d59`.

## How to run

```bash
ACTIVATION_REPORT=before npx playwright test e2e/activation-trace.spec.js --trace off
```

The spec (`e2e/activation-trace.spec.js`) does 5 approaches. Each approach opens a new page (`level=beltline-eastside&quality=low&governor=0&run=free&mute=1&time=14&weather=clear&npcs=0&peds=0&cars=0&skaters=0&wind=0`, viewport 480x270). Then it rides from about 140 m south of the Ralph McGill bridge onto the deck. The bridge package (`ralph-mcgill-bridge.glb`) loads on the way. The page keeps the stages of the package in `src/render/activation-trace.js`:

| Stage | Where | Wall time | Call block |
|---|---|---|---|
| fetch | `src/render/approach-art.js` | download | none (the network) |
| decode | `approach-art.js` | GLB parse and Draco decode | the first, synchronous call of `parseAsync` |
| upload | `src/render/prepare-trail-art.js` | all the textures, one for each frame | the longest `initTexture` |
| compile | `prepare-trail-art.js` | `compileAsync` to its end | the synchronous call of `compileAsync` |
| attach | the zone view (`tracedAttach`) | add to the scene | the add |
| collider | none | the art adds no collider | the colliders are the geodata level |

- **Call block:** the longest synchronous call of a stage. It does not include the work that a stage does in later promise continuations (the decode builds its meshes after the Draco worker replies).
- **Main-thread gap:** the spec runs a message loop next to the ride. A gap is the time between two messages, so it holds every task in between: a frame, or the continuation of a stage. For each stage, the report gives the gaps that end inside the stage's wall time. The base gaps are from before the fetch.
- **Frame times:** from `requestAnimationFrame` to `requestAnimationFrame`. "Base" is the frames before the fetch starts. "Activation" is from the fetch start to 30 frames after the attach.
- **Attempts:** each attempt of a package has its own record (`bridge`, `bridge#2`, ...). The report uses the attempt that went into the scene. In this run, each approach used its first attempt.
- **Colliders:** the live count of the Rapier world (`__atl.physics.liveColliderCount`), on each frame.

## Result (before; no change after)

Renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`. The cloud T4 was not available in this session, so this run uses the software GPU. On it a base frame takes 300 to 470 ms, so the frame times are only useful in comparison with the base. The message loop of the gap probe also takes CPU time, so the frames of this run are slower than without the probe.

All times in ms.

| Approach | Fetch | Decode | Upload | Compile | Decode call | Upload call | Compile call | Attach call | Base p95 / worst | Activation p95 / worst | Partial frames | Ground gaps |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 997 | 2351 | 2562 | 632 | 2.0 | 3.7 | 4.9 | 0.1 | 383 / 433 | 433 / 566 | 18 | 0 |
| 2 | 1331 | 2297 | 2645 | 664 | 2.0 | 3.7 | 5.6 | 0.0 | 366 / 416 | 450 / 466 | 18 | 0 |
| 3 | 1383 | 2319 | 2999 | 699 | 1.9 | 3.8 | 5.7 | 0.1 | 433 / 433 | 449 / 500 | 18 | 0 |
| 4 | 1267 | 2124 | 2394 | 592 | 2.2 | 3.2 | 4.1 | 0.1 | 450 / 466 | 450 / 550 | 18 | 0 |
| 5 | 1254 | 2448 | 2521 | 867 | 2.1 | 3.9 | 7.1 | 0.3 | 466 / 533 | 433 / 450 | 18 | 0 |

Worst main-thread gap in each window:

| Approach | Base | Fetch | Decode | Upload | Compile |
|---|---|---|---|---|---|
| 1 | 434 | 344 | 364 | 365 | 345 |
| 2 | 404 | 371 | 357 | 426 | 361 |
| 3 | 437 | 387 | 376 | 441 | 376 |
| 4 | 468 | 363 | 330 | 316 | 307 |
| 5 | 535 | 324 | 367 | 334 | 453 |

Mean (worst) frame inside each stage's wall time:

| Approach | Base mean | Fetch | Decode | Upload | Compile |
|---|---|---|---|---|---|
| 1 | 311 | 333 (333) | 333 (383) | 321 (367) | 325 (350) |
| 2 | 309 | 333 (367) | 324 (350) | 333 (433) | 333 (367) |
| 3 | 307 | 346 (383) | 329 (383) | 377 (450) | 350 (383) |
| 4 | 321 | 321 (367) | 300 (333) | 300 (317) | 300 (300) |
| 5 | 369 | 317 (333) | 345 (367) | 317 (333) | 433 (450) |

## Reading

- No synchronous call of a stage holds the main thread for more than 8 ms (half a 60 Hz frame). The longest call is the compile call (4 to 7 ms). Each texture upload takes at most 3.9 ms, in its own frame. `overBudget` in the JSON is empty.
- On this GPU each main-thread gap is as long as a frame, so the probe sees only stalls that are as long as a frame or longer. In each approach, no gap in a stage window is longer than the worst base gap. So the decode continuations (and the other stages) add no stall that this GPU can show.
- The frames inside each stage are near the base frame time. The higher activation p95 comes from the frames after the attach, when the bridge art draws in each frame. That is the steady cost of the art, not a load hitch.
- So no stage gets a further spread in this change. The upload already does one texture for each frame (PR #500).
- While the package is only partly active (from the end of its download to its attach, 18 sampled frames for each approach), each frame has ground under the skater, a gap of 0, and the same live collider count (272). The spec checks this on each run.

## Remaining

- The same 5 approaches on the cloud T4. On a hardware GPU the frame is short, so the gap probe can see stalls shorter than a frame, and a 4 to 7 ms compile call is a larger part of the frame. If a stage is over the budget there (a call block, or main-thread gaps in its window above the base), the next step is to spread that stage. For the compile, that is to compile the materials in groups across frames.
- The phone is out of scope (#469).

Data: `runs/before.json`.
