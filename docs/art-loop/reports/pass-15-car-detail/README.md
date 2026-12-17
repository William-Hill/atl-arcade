# Pass 15 · Fallback cars at 70 m

[Issue #287](https://github.com/William-Hill/atl-arcade/issues/287) · [Before, 1080p](before.png) · [After, 1080p](after.png) · [Pixel measurements](sheets.json) · [Provenance](provenance.json)

The toon pickup used to lose its bed, tires, trim and contact shadow as it crossed 70 m. The sedan and hatchback lost their sloping glass. The bus became a blank rectangle. The instance paint already worked. The change is where that paint, the fixed colors and the dark gaps appear.

| Eastside pickup, High | 70.01 m · LOD1 | 69.99 m · LOD0 |
| --- | --- | --- |
| Before | ![Pickup before the fix at 70.01 m](before-high-70.01.png) | ![Near baseline pickup](before-high-69.99.png) |
| After | ![Revised pickup at 70.01 m](after-high-70.01.png) | ![Near pickup after the fix](after-high-69.99.png) |

[Phone before, far](before-phone-70.01.png) · [Near](before-phone-69.99.png) · [Phone after, far](after-phone-70.01.png) · [Near](after-phone-69.99.png)

## Scope and tradeoffs

The [original pickup observation](../../../../reports/autopilot/lod-high-2026-11-14-report.json) predates the [GLB coverage change](https://github.com/William-Hill/atl-arcade/issues/287#issuecomment-7529906169). Toon uses the kit. With the default PBR look, loaded GLBs cover the 25, 70 and 140 m bands. The kit still draws beyond 140 m to 240 m and during fallback. The [issue reference](https://github.com/William-Hill/atl-arcade/issues/287#issuecomment-7257893476) suggested checking rooflines, wheels and lamps. All dimensions and designs come from the game's own LOD0. The measured shape comparisons follow [Pass 9](../pass-9-ground-and-vegetation/README.md) and the held camera timing follows [Pass 12](../pass-12-portrait-intro/README.md).

Both kit levels now use one set of blocks per kind. Distant wheels have an outer side and an end face each. Lamp faces, colored strips and windows keep their outward panels. The first trial omitted the pickup bed's inner walls. The front three-quarter view still lost 3.32% of the silhouette. Keeping both sides of those walls and the tailgate cost six triangles. The smaller wheel meshes still leave a few changed pixels under the car at oblique angles. The close-up template arrays matched the original for all seven kinds. The switch distances, fade, draw batches, traffic and collisions are unchanged.

## Controlled color and silhouette check

The [spec](../../../../e2e/car-detail.spec.js) uses the [production car view](../../../../src/render/car-view.js) in an isolated scene with fixed lights, a transparent background, 60° vertical FOV and a 1920 × 1080 buffer. Each pair shows 69.999 m and 70 m. The side, front and rear views use 0°, −65° and 75° yaw. Native crops retain the original pixel size and 2× crops repeat pixels. This isolates the car from terrain, traffic and postprocessing. The Eastside shots above include the full game rendering.

Count a change when any RGBA channel differs by more than 16/255. The outline measure counts gained or lost coverage. Divide both by pixels covered in either frame, including the contact shadow. Each row gives the worst of the three views. The test requires under 8% changed at half fade and at the settled switch, and under 3% outline change at the settled switch. These are regression limits for this fixture. They do not establish a human perception threshold.

| Kind | LOD0 tris | LOD1 before → cap | Changed, cut | Outline, cut | Changed, halfway through fade |
| --- | ---: | ---: | ---: | ---: | ---: |
| sedan | 122 | 20 → 62 | 37.68% → 3.41% | 18.84% → 1.56% | 19.06% → 1.78% |
| hatchback | 122 | 20 → 62 | 35.91% → 3.28% | 18.13% → 1.82% | 18.37% → 1.70% |
| pickup | 152 | 20 → 74 | 49.55% → 4.55% | 24.55% → 2.90% | 25.05% → 2.28% |
| van | 142 | 20 → 66 | 54.31% → 1.75% | 8.75% → 1.18% | 27.46% → 0.94% |
| taxi | 152 | 20 → 76 | 45.20% → 2.89% | 22.05% → 1.49% | 23.31% → 1.49% |
| box truck | 132 | 20 → 72 | 35.67% → 2.21% | 10.74% → 1.39% | 17.93% → 1.15% |
| bus | 182 | 10 → 62 | 55.52% → 1.71% | 10.44% → 0.51% | 28.06% → 0.85% |

## Eastside ride and default GLBs

[Before timings and poses](before-rides.json) · [After timings and poses](after-rides.json) · [Driver](capture.mjs)

The production builds use a fixed-camera ride aimed at parked pickup 350. The camera approaches from 90 to 50 m in 300 frames. Traffic is off to hold the scene still, with the default fade on. Both runs use clear summer daylight at 14:00, the governor off, DPR 1 and a 60 Hz simulation clock. The four logged camera positions match exactly on each tier. The 70.01 m and 69.99 m captures are separate from timing and settle for 45 frames per pose. All Eastside crops use map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

In the High crop, 892 → 113 pixels changed across the switch in an 86 × 45 region starting at (237, 98). On phone, 210 → 15 changed in a 36 × 21 region at (302, 139). These ImageMagick AE counts use 6.3% fuzz and include the background. Unlike the isolated check, the camera moves 2 cm and the scene keeps animating. The revised pickup keeps its raised bed and shadow in both frames.

With no look or vehicle override, the red GLB pickup kept its wheels, red panels and open bed at [16 m before](before-default-16.png) / [after](after-default-16.png) and [70.01 m before](before-default-70.01.png) / [after](after-default-70.01.png). No pixels exceeded that same fuzz in the vehicle regions at 16 m (322 × 166 at 159, 67) or 70.01 m (82 × 40 at 279, 130). The surrounding scene varied slightly. GLB instance counts held at 31 and 27 respectively. Overall car triangles still increased for kit vehicles outside GLB range.

### Timing

Headless Chromium on Apple M4 Max via ANGLE Metal. Startup samples 120 real animation-frame intervals from the first observed game frame. The ride follows 180 warmup draws. Rates use elapsed time and percentiles use nearest rank. The target is 60 FPS and the average floor is 55.

| Tier and phase | Average FPS | p95 ms | p99 ms | Worst ms | Over 25 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| High 1920 × 1080 startup | 58.07 → 58.07 | 16.8 → 16.8 | 33.4 → 33.4 | 33.4 → 33.4 | 4 → 4 |
| High ride | 60 → 60 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Phone 844 × 390 startup | 55.38 → 56.25 | 16.8 → 16.7 | 33.4 → 16.8 | 150.1 → 149.9 | 3 → 1 |
| Phone ride | 60 → 60 | 16.8 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |

The first observed frame arrived at 2,702 → 2,755 ms on High and 1,412 → 1,384 ms on phone. Startup stayed below target and included a roughly 150 ms phone stall on both builds. Both settled rides reached the target. At 70.01 m the 64 parked vehicles cost 2,268 → 4,670 triangles. At 69.99 m they cost 2,400 → 4,748. Both tiers retained one kit draw call. The car counter counts templates in range, including vehicles outside the frustum, and excludes temporary fade copies.

### Fixed cameras

[Unmodified prop benchmark](prop-perf.json) · [Car counters](counts.json) · [Counter driver](counts.mjs)

The shared script measures whole frames. A separate pass read `__atl.cars` with the same camera positions, URL parameters and browser launch flags and confirmed ANGLE Metal. The total frame count includes scene passes and culling. It need not change by the same number as the car counter.

| High 1280 × 720 | Cars in range | Car triangles | Frame triangles | Frame calls | Median FPS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Street | 19 | 482 → 1,254 | 782,847 → 783,803 | 301 → 301 | 59.9 → 59.9 |
| Storefront | 24 | 480 → 1,544 | 288,741 → 289,719 | 109 → 109 | 59.9 → 59.9 |

Two alternating six-second runs per build and camera yielded 355 measured intervals each. All eight runs had p90 of 16.7 ms and p99 of 16.8 ms. Frame triangles increased by 0.12% on the street and 0.34% at the storefront. Both views retained one car draw call. Short samples near the frame cap cannot establish GPU headroom.

## Verification and limits

The full Vitest suite passed 3,343 tests across 248 files with three workers. Both production builds passed with the existing Vite large-chunk warning. Only the new Playwright spec ran. Both tests passed under the project Chromium settings and again in headless Chromium with the Metal launch flags from [the capture driver](capture.mjs). The isolated before and after sheets used explicit SwiftShader. All ride timing used Metal. The camera moves past stationary cars to isolate the switch. No live moving-traffic replay, human or independent reviewer, physical phone, sustained thermal test or full browser suite. The default PBR check covered the pickup at two distances. The separate GLB-to-kit handoff at 140 m was outside this pass.

## Reproduction

Start in this worktree with its dependencies and Playwright Chromium installed. The timing builds used `npm run build -- --outDir "$before"` at `3dfeb615` and the equivalent `"$after"` command after the edit. The following equivalent baseline build supplies just the original car kit from Git in memory. Use the lock for each heavy run while other passes share the machine.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH" E2E_PORT=5405
report="$PWD/docs/art-loop/reports/pass-15-car-detail"
before="$PWD/node_modules/.pass15/before"
after="$PWD/node_modules/.pass15/after"
run_locked() {
  python3 -c 'import fcntl, subprocess, sys
with open("/private/tmp/atl-passes-1315.lock", "a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
node --input-type=module - "$before" <<'JS'
import { build } from "vite";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const file = "src/render/car-kit.js";
await build({ build: { outDir: process.argv[2] }, plugins: [{
  name: "original-kit", enforce: "pre",
  load(id) {
    if (id === resolve(file)) return execFileSync("git", ["show", "3dfeb615:" + file], { encoding: "utf8" });
  },
}] });
JS
npm run build -- --outDir "$after"
run_locked npm test -- --maxWorkers=3
run_locked npm run e2e -- e2e/car-detail.spec.js --project chromium
run_locked node "$report/sheets.mjs"
run_locked node "$report/capture.mjs" before "$before"
run_locked node "$report/capture.mjs" after "$after"
run_locked node "$report/counts.mjs" "$before" "$after"
run_locked node scripts/prop-perf.mjs --gpu --port 5780 --dist "before=$before" --dist "after=$after" \
  --repeat 2 --seconds 6 --quality high --cams street,storefront \
  --extra '&look=toon&carglb=0&traffic=0&time=14&weather=clear&governor=0&intro=0&buildin=0&teach=0' --out "$report/prop-perf.json"
```
