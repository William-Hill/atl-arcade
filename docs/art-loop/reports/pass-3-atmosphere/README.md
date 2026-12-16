# Eastside lighting and planting · Pass 3

[Compare the images](index.html) · [Four candidate hours](light.jpg) · [Frame samples](rides.json) · [Reproduction script](capture.mjs)

Compared the integration commit `ca379814` with this pass on December 16, 2026. Clear October 15 light, summer vegetation, PBR, no adaptive quality. The viewer compares the same five cameras at 14:00 before and after, then lets you switch between 14:00 and 18:30 in the finished scene. The title comparison uses the finished scene at both hours.

## Light choice · #463

Use `?capture=1&light=golden` for 18:30, or `?intro=title&light=golden` to inspect the title. A clock override still wins. The regular title and gameplay keep their clear 14:00 default on the Atlanta date. Live time, automatic weather, rain, weather off and accelerated time remain available.

The portrait sheet uses the capture title orbit five frames after restart and the follow camera two seconds into the same scripted line at 60 Hz. At 18:15 the bridge catches some warm light. At 18:30 the skater's sleeves and skates pick up the side light and the path has long shadows with room to see walkers. At 18:45 much of the foreground goes dark. The face remains partly shaded under the bridge. In the landscape title, daylight gives the clearest separation between legs, pavement and the approaching dog and walker. Keep the warmer shot opt-in.

## Review and revision

I used the [PBR direction](../../../art-direction-pbr.md), [style sheet](../../../style-sheet-pbr.md), [phone cost study](../../../perf/246/README.md) and [integration views](../2026-12-16-integration/index.html) as references. The phone crape myrtle and willow oak exposed solid, round interiors most clearly. In the [first trial](first-iteration.jpg), openings in the oblique leaf projection stretched into diagonal streaks on the sides. Compare the [revised view](after/phone-14-myrtle.jpg). Projecting along the dominant face axis and increasing leaf overlap broke those streaks into smaller openings. Color now groups the summer flowers with leaves between them. The phone tier still has simpler rounded outlines and distant flat tree cards. No extra leaf cards were added.

All 3,821 clumps stay in the existing prop batch. The 1,736 shrubs draw from three paired shapes using their existing yaw. A wide band of grass blends into the soil under the trees. Contact shade shares the existing 993 × 1,967 RG8 light map (3,906,462 bytes), with one additional update as the shrubs arrive. Clumps stay inside their 0.78 × scale footprint. The 14 m flower and 24 m shrub switches, 58 m garden cutoff, tree placement, tree fades and seasonal color inputs are unchanged. Both tiers keep 11,753 prop instances, with 36 template kinds instead of 34. The high tier retains 18 tree impostor kinds. Phone retains baked leaves and PBR lite. Ponce is a control for the market frontage and rail. The path, nearby people and rail stay visible. People and traffic can differ between frames.

## Ride measurements · #476

Headless Chromium on Apple M4 Max, hardware ANGLE Metal. High ran at 1280 × 720. Phone used Chromium mobile and touch emulation at 844 × 390 on the same GPU. Both ran at 1×. No software-rendered timing is mixed in. The tests use short samples and cannot establish sustained physical-phone performance.

Ready is navigation to at least five game frames. Loaded waits for the player, props, pedestrians, NPC skaters and initial landmarks. Both are in milliseconds and include local Vite work. These are individual load observations with varying cache and shader warmup, unsuitable for a cold-load comparison. Later scenery can still stream. The ride resets at spawn and follows the longest trail line. The first 120 ticks are warmup. The next 240 steps are measured with real requestAnimationFrame intervals while the held clock advances exactly one 60 Hz tick per frame. All six runs start the sample at (338.07, 24.15, −12.93) and end at (337.94, 23.78, −45.75). The screenshot is taken after timing.

| Tier | Revision | Hour | Ready | Loaded | FPS | p50 ms | p95 ms | p99 ms | Max ms | >25 ms | Calls | Triangles | Textures |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| high | before | 14:00 | 4832 | 5921 | 60.00 | 16.7 | 16.7 | 16.8 | 16.8 | 0 | 292.8 | 1,158,818 | 241.0 |
| high | after | 14:00 | 5282 | 6214 | 60.00 | 16.7 | 16.8 | 16.8 | 16.8 | 0 | 292.8 | 1,158,815 | 241.0 |
| high | after | 18:30 | 3396 | 4235 | 60.00 | 16.7 | 16.7 | 16.8 | 16.8 | 0 | 296.8 | 1,161,489 | 241.0 |
| phone | before | 14:00 | 2907 | 3795 | 60.00 | 16.7 | 16.8 | 16.8 | 16.8 | 0 | 136.6 | 401,615 | 204.3 |
| phone | after | 14:00 | 2305 | 3114 | 60.00 | 16.7 | 16.7 | 16.8 | 16.8 | 0 | 136.6 | 401,608 | 204.3 |
| phone | after | 18:30 | 1910 | 2496 | 60.00 | 16.7 | 16.8 | 16.8 | 16.8 | 0 | 136.6 | 401,608 | 204.3 |

FPS is 1000 divided by mean frame time. Percentiles use nearest rank. Calls, triangles and texture counts are frame means from Three.js. The raw samples include geometry counts, clock state, GPU name, query parameters and camera endpoints.

Every sample met the 55 FPS floor and reached the 60 Hz cap. No frame exceeded 25 ms. At 14:00 both tiers kept the same average draw and texture counts, with fewer than eight triangles of mean change per frame. The 18:30 high-tier sample drew four more calls on average than daylight. There is no evidence of a steady-play hitch here. A capped run cannot show GPU headroom.

In both phone title frames a blocky yellow-shirted walker fills the right foreground. This limits the comparison on that side. I left the character path and camera alone. On high, the low sun also catches the far left of the Ponce frame. The main rail remains visible. Vite reported the existing facade kit timeout warning during the capture series. Its timer can log even after the kit wins the load race. The captures do not establish which facade template was used on every load.

## Verification

- Node 24.22.2. Full `npm test -- --maxWorkers=3 --testTimeout=30000` passed all 3,272 tests in 240 files on the isolated rerun. The first run timed out in the existing #479 simulation fuzz case while the default browser test was running. No simulation code or Vitest limits changed.
- `npm run build` passed, including landmark validation. Vite warned about chunks above 500 kB. The temporary build output was removed.
- `E2E_PORT=5313 npm run e2e -- e2e/atmosphere.spec.js --project=chromium` passed both garden toggle tests. The first browser launch timed out waiting for high-tier props. The final spec requests GPU acceleration and allows slower software fallback. No full Playwright suite was run.
- Verified all viewer comparisons in headless Chromium, including keyboard slider movement and 35 decoded images. Build, full Vitest runs and ride measurements each held the shared exclusive pass lock.

Review here was a second visual pass by the implementer. Independent art review and real skater feedback are outstanding. The Android Chrome and iPhone Safari ten-minute checks, thermal drift and touch latency belong to #597. This run offers no on-device bottleneck ranking.

## Reproduce

Run from the repository root with Node 24. Serve the checkout under test on localhost port 5213 with `npm run dev -- --config e2e/vite-e2e.config.js --port 5213 --strictPort`. Restart between revisions because this config disables file watching. Use the same script from the finished report against both revisions. Run each measurement alone under the shared pass lock when coordinating parallel work.

```sh
capture=docs/art-loop/reports/pass-3-atmosphere/capture.mjs
for tier in high phone; do
  node "$capture" /private/tmp/atl635-replay "$tier" 14 fixed ride title
  node "$capture" /private/tmp/atl635-replay "$tier" golden fixed ride title
done
for hour in 14 18.25 18.5 18.75; do
  node "$capture" /private/tmp/atl635-hours high "$hour" candidates
done
```

For the baseline, use the script's absolute path from the finished checkout, select only the daylight fixed and ride shots and rerun the hour candidates. The fixed cameras use absolute world heights and disable wind. The rides keep normal people, traffic and wind. The gallery and contact sheet use local screenshots. See [provenance](provenance.json).
