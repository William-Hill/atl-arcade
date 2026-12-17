# #489: activation of the approach art by stage, software GPU

This report is the in-repo trace spec on the software GPU of a cloud session. The five-approach T4 comparison is in [README.md](README.md).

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
- **Main-thread gap:** the spec runs a message loop next to the ride. A gap is the time between two messages, so it holds every task in between: a frame, or the continuation of a stage. A gap counts in each window that it overlaps (also across the edge of a window). The report gives the base window (before the fetch), the activation window (fetch start to attach end, with the work between stages), and each stage window. The upload window starts with the scan for the textures.
- **Frame times:** from `requestAnimationFrame` to `requestAnimationFrame`. "Base" is the frames before the fetch starts. "Activation" is from the fetch start to 30 frames after the attach.
- **Attempts:** each attempt of a package has its own record (`bridge`, `bridge#2`, ...). The report uses the attempt that went into the scene. In this run, each approach used its first attempt.
- **Colliders:** the live count of the Rapier world (`__atl.physics.liveColliderCount`), on each frame.

## Result (before; no change after)

Renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`. The cloud T4 was not available in the session of #578, so this run uses the software GPU. On it a base frame takes about 280 to 420 ms, so the frame times are only useful in comparison with the base. The message loop of the gap probe also takes CPU time, so the frames of this run are slower than without the probe.

All times in ms.

| Approach | Fetch | Decode | Upload | Compile | Decode call | Upload call | Compile call | Attach call | Base p95 / worst | Activation p95 / worst | Partial frames | Ground gaps |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1193 | 2299 | 2534 | 586 | 2.0 | 3.4 | 4.9 | 0.2 | 366 / 416 | 350 / 416 | 18 | 0 |
| 2 | 1177 | 2083 | 2373 | 585 | 2.4 | 3.6 | 6.1 | 0.1 | 316 / 333 | 350 / 383 | 18 | 0 |
| 3 | 1240 | 2136 | 2457 | 559 | 2.6 | 3.3 | 4.1 | 0.1 | 383 / 416 | 350 / 366 | 18 | 0 |
| 4 | 1170 | 2060 | 2478 | 312 | 2.0 | 5.9 | 5.3 | 0.1 | 366 / 366 | 333 / 366 | 17 | 0 |
| 5 | 1123 | 2012 | 2438 | 581 | 2.2 | 3.6 | 4.8 | 0.1 | 300 / 316 | 333 / 366 | 18 | 0 |

Worst main-thread gap in each window ("activation": from the fetch start to the attach end):

| Approach | Base | Activation | Fetch | Decode | Upload | Compile | Attach |
|---|---|---|---|---|---|---|---|
| 1 | 422 | 371 | 322 | 371 | 371 | 316 | 279 |
| 2 | 330 | 314 | 306 | 314 | 309 | 300 | 292 |
| 3 | 409 | 347 | 338 | 316 | 347 | 284 | 282 |
| 4 | 375 | 378 | 318 | 318 | 335 | 378 | 378 |
| 5 | 317 | 330 | 302 | 302 | 330 | 304 | 285 |

Mean (worst) frame inside each stage's wall time:

| Approach | Base mean | Fetch | Decode | Upload | Compile |
|---|---|---|---|---|---|
| 1 | 303 | 296 (317) | 326 (350) | 319 (383) | 300 (317) |
| 2 | 287 | 296 (300) | 295 (317) | 298 (317) | 292 (300) |
| 3 | 301 | 308 (333) | 302 (317) | 308 (350) | 283 (283) |
| 4 | 295 | 292 (300) | 293 (317) | 310 (333) | 317 (317) |
| 5 | 284 | 283 (283) | 283 (300) | 306 (333) | 292 (300) |

## Reading

- No measured call block holds the main thread for more than 8 ms (half a 60 Hz frame). A call block is the synchronous call that the trace wraps; the decode work in later promise continuations is not in it (see the gap probe below). The longest calls are the compile call (4 to 6 ms) and one texture upload (5.9 ms in approach 4). Each upload is in its own frame. `overBudget` in the JSON is empty.
- On this GPU each main-thread gap holds a full frame (about 280 to 420 ms). The probe measures the total gap, not the activation work inside it.
- In approaches 1, 2 and 3, no gap in the activation window is longer than the worst base gap of that approach. In approaches 4 and 5, the worst activation gap is a little longer (approach 4: 378 ms against 375 ms (+3 ms); approach 5: 330 ms against 317 ms (+13 ms)). These differences are small against the frame and smaller than the spread of the worst base gap between approaches (317 to 422 ms). So no increase in the worst observed gap was as large as a frame. This does not show that the activation has no stall: a stall of up to a frame can be inside a gap that stays in the base range.
- The brief asks to spread a stage that puts a frame over the budget. On this GPU every frame is far over a 16.7 ms budget, so the frame test cannot be applied here. The call blocks are under the budget, so this change spreads no stage further. The upload already does one texture for each frame (PR #500). The cloud T4 run decides the frame test (see Remaining).
- While the package is only partly active (from the end of its download to its attach, 17 or 18 sampled frames for each approach), each rolling frame has ground under the skater with a gap of 0, and the same live collider count (272). The spec requires an absolute gap below 0.05 m on each rolling frame, and at least one rolling frame, on each run.

## T4 result

PR #609 ran the 5 approaches on the cloud T4 with this stage trace (see [README.md](README.md)). The longest synchronous call there was 7.4 ms (a compile), below a 16.7 ms frame. The long pauses came from the first use of the near NPC outfits, not from the bridge package. PR #609 fixed them. The phone is out of scope (#469).

Data for the SwiftShader tables above: `runs/before.json`.
