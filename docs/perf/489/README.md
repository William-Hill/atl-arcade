# Eastside frame pacing at Ralph McGill (#489)

Five populated rides with Nia produced ten frames over 100 ms on c7686382 and zero with the outfit warm-up. The worst frame fell from 416.0 to 72.8 ms. Median frame rate ranged from 58.8 to 59.2 FPS before and held at 59.2 FPS after.

## Where the pauses came from

At Freedom, the browser compiled near-model outfit shaders about 5.5 and 14 seconds into each ride, while Ralph McGill was idle. A Chromium trace showed waits for GPU program information. Compiling against the scene render target removed both late submissions but left ten frames over 100 ms across five intermediate runs. WebGL calls showed batches of texture uploads and mipmap generation at the first close-ups. Spreading the shared maps across frames brought the worst frames in seconds 5–6 and 14–15 down to 65.9 and 66.0 ms respectively.

NPC skaters are opt-in via `skaters=1`. These results apply to that populated route. The first game frame took 15.0 s before and 14.7 s after on the first runs. Subsequent runs took 8.7–9.1 s before and 8.8–9.2 s after. The ride clock starts after loading.

## Five approaches before and after

All times are milliseconds. Ride and bridge columns give **p95 / worst frame**. Fetch gives wall time. The other stages give **wall time / longest synchronous call**. The calls are the initial parse submission, each texture upload, shader submission and scene attachment. Asynchronous decoding and driver work can span many frames. Values round to 0.1 ms.

| Run | Ride | Bridge | Fetch | Decode | Upload | Compile | Attach |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before 1 | 17.3 / 416.0 | 34.0 / 34.0 | 68.5 | 222.8 / 2.0 | 162.2 / 3.8 | 178.8 / 6.4 | 0.2 / 0.1 |
| Before 2 | 33.0 / 201.0 | 49.4 / 50.0 | 67.4 | 251.2 / 2.4 | 244.6 / 3.8 | 48.4 / 7.4 | 0.1 / 0.1 |
| Before 3 | 17.4 / 149.8 | 49.9 / 50.0 | 92.5 | 206.2 / 2.4 | 232.1 / 4.3 | 35.1 / 6.6 | 0.2 / 0.2 |
| Before 4 | 17.3 / 166.9 | 50.0 / 50.6 | 92.0 | 258.3 / 2.2 | 271.6 / 4.2 | 28.2 / 6.4 | 0.2 / 0.2 |
| Before 5 | 17.3 / 150.6 | 34.0 / 66.3 | 69.1 | 219.6 / 2.4 | 187.0 / 3.8 | 26.2 / 6.3 | 0.2 / 0.2 |
| After 1 | 17.3 / 66.6 | 34.3 / 50.1 | 86.4 | 221.3 / 2.4 | 197.7 / 3.7 | 228.0 / 6.5 | 0.0 / 0.0 |
| After 2 | 17.4 / 72.8 | 50.1 / 50.1 | 98.6 | 216.9 / 2.5 | 213.2 / 4.2 | 25.3 / 6.4 | 0.2 / 0.1 |
| After 3 | 17.2 / 67.0 | 34.0 / 51.2 | 87.4 | 197.8 / 2.4 | 169.0 / 3.8 | 22.8 / 6.4 | 0.1 / 0.1 |
| After 4 | 17.3 / 67.1 | 50.0 / 50.0 | 99.9 | 258.4 / 2.3 | 245.5 / 3.9 | 24.2 / 6.2 | 0.1 / 0.1 |
| After 5 | 17.2 / 67.0 | 34.0 / 34.1 | 68.4 | 204.5 / 2.3 | 169.2 / 3.9 | 21.4 / 6.5 | 0.1 / 0.1 |

The bridge already uploads nine textures on separate frames. The longest measured synchronous call was 7.4 ms, below a 16.7 ms frame. Frames overlapping activation still reached 51.2 ms after the change. These samples measure the whole frame, including drawing the rest of the scene. The trace gives no evidence that splitting attachment further would address those frames.

The collider stage is absent by design. Geodata supplies all 272 live colliders throughout each ride. During fetch through attachment, every sampled skater state was rolling, with zero measured ground gap and a heading range of 0.015–0.023 radians per approach. The delayed-load test in `e2e/approach-load.spec.js` also holds the first request past timeout, blocks the corridor, checks the fallback bridge and steering, and verifies a single visible replacement after retry.

## Production build checks

The 15-second populated rides below used the same T4 with the stage probe removed. Each pair gives p95 / worst frame in milliseconds. Each baseline and High result covers one ride. The Phone results after the fix cover three rides per skater, with 45 pedestrians on that preset.

| Skater | High before | High after | Phone before | Phone after |
| --- | ---: | ---: | ---: | ---: |
| Nia | 17.2 / 416.6 | 17.3 / 83.0 | 17.1 / 366.0 | 17.2 / 66.8, 17.2 / 50.0, 17.2 / 67.2 |
| Marcus | 33.1 / 466.7 | 33.0 / 67.0 | 17.1 / 400.1 | 17.2 / 83.2, 17.2 / 67.1, 17.1 / 67.4 |

With only the outfit fix, Phone still hit 116.5 ms for Nia and 116.1 ms for Marcus. A separate WebGL trace caught a program link on the first draw of `street-signs-1,-2` at 10.68 s. Preparing the shared sign material after the first frame as on High removed that late link. All six revised Phone runs held 59.2 FPS median. End-of-ride draws (165–173) and triangles (404,148–472,254) still exceeded the Phone limits of 125 and 397,000. Physical Android and iOS performance remains unmeasured.

## Repeat the measurement

Use a production build, headless Chromium via ANGLE D3D11 on a Tesla T4, 1280 × 720 at DPR 1, HTTP cache disabled. Use one browser per set, with a fresh context for each run. The High comparison uses the Eastside spawn, default Nia, seed 1, governor off, five NPC skaters, 90 pedestrians, 40 crowd members, 68 moving and 450 parked cars.

1. In a local copy of `scripts/perf.mjs` on Windows, replace `--use-angle=metal` with `--use-angle=d3d11` and set Playwright's `executablePath` to Chrome. Save `data.frameMs.slice(5)` alongside each row to compute the worst frame and count frames above 100 ms using the harness's five-frame trim.
2. For the stage columns only, use the stage trace (`activationTrace` in `src/render/activation-trace.js`, from #578). Expose it to the harness and save the `ralph-mcgill-bridge` record from `activationTrace.snapshot()` at ride end. Before #578 the T4 runs applied the same code from [#578 at d859262f](https://github.com/William-Hill/atl-arcade/tree/d859262f9371b541f4119a0bd74caf412f16aec6/src/render) as a local change.
3. Record consecutive animation-frame timestamps during the ride, ground samples, yaw and live collider count. Include every interval overlapping fetch start through attachment end in the bridge column and use nearest-rank p95. Count fragment sources containing `uniform vec4 uOutfit` submitted during the ride to detect late shader compilation.
4. Run `node scripts/perf.mjs --gpu --populated --tiers high --looks pbr --seconds 28 --repeat 5` with those local edits. For the shorter Phone comparison use `--tiers phone --seconds 15 --repeat 3` and pass `--extra '&skater=marcus'` for the Marcus run.

## In-repo stage trace (#578)

`e2e/activation-trace.spec.js` rides the same 5 approaches to the Ralph McGill bridge in headless Chromium and writes `docs/perf/489/runs/<name>.json`:

```bash
ACTIVATION_REPORT=t4 npx playwright test e2e/activation-trace.spec.js --trace off
```

It fails when a package does not reach `ready`, when the stages do not end in order, or when a rolling frame between the end of the download and the attach has no ground, an absolute ground gap of 0.05 m or more, or a change of the live collider count. Its result on the software GPU of a cloud session is in [software-gpu.md](software-gpu.md).

