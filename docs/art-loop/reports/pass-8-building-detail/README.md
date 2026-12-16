# Irwin Street and Lake Avenue · Eastside pass 8

[Compare the same cameras](index.html) · [Measurements](measurements.json) · [Credits](provenance.json)

The street and trail faces of two storefronts now have projecting jambs, sills, transoms and divided lights on High. The original shader glass, windows, awnings, lettering, doors, mural and all ride geometry stay in place. Phone and Low omit the facade kit. Phone emulation is a control.

## Site check

- **660 Irwin Street NE** · [Market corner before](high-pbr-irwin-before.jpg) and [after](high-pbr-irwin-after.jpg). City address point 470541 falls in w211061296. OSM gives 145 Sampson Street for this footprint. The [market's own history](https://theirwinstreetmarket.com/about.html) confirms 660 Irwin and the warehouse conversion. [Keizers, May 5, 2012](https://commons.wikimedia.org/wiki/File:Irwin_street_market_o4w_atlanta.JPG), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), shows red divided lights, yellow accents and a change to blue at the end. The south faces and east return pick up those cues. The four GLB bays at the entrance stay clear. The setback wings previously had only the flat shader grid.
- **700 Lake Avenue NE** · [Trail side before](high-pbr-trail-before.jpg) and [after](high-pbr-trail-after.jpg). City point 369012 and OSM agree on w211061295. [MARTA’s May 2009 corridor study, p. 4-46](https://m.itsmarta.com/uploadedfiles/More/Future_and_Current_Projects/Current_Projects/Atlanta_Beltline/Beltline%20NE%20Zone%20Environmental%20Effects%20Report_Final%20v2-0_April%2030%202009.pdf#page=76) places this 1940 building in a commercial and industrial group. [BiteLines, December 30, 2020](https://www.bitelinesatlantafoodtours.com/post/welcome-to-weirdness-and-fun-on-the-atlanta-beltline) identifies a mural at the corner. The 3.04 m ground floor falls below the glass module’s scale range. A shorter steel transom fits beneath the signs and mural. This is an interpretation of the industrial frontage. No verified close-up establishes the actual Lake sash or color.

[Building records](../../../../data/buildings/beltline-eastside.json) · Both targets fall outside the landmark and zone replacement lists. The crossing, Gravel Building, market hall, Stove Works and pass 5 flags stay intact. No external images, logos or mural art were copied. The [kit](../../../../src/level/geo/facade-kit.js) leaves any rule-tagged footprint alone. The current rule file has no entries. No change to #435 entries, #520 validation, regeneration or baselines, or #408 labels. The open PRs reviewed (#580, #578, #573, #316) covered loading, tracing or mocap.

## What changed after review

The [first market](irwin-first.jpg) had long bars on both faces. The red street windows now have a lower rail. The blue return stays open below its transom. The [first Lake sill](lake-first.jpg) crossed the ends of the piers. The outer frames at Lake now stop 38 cm inside the wall edge. The opening and repeated sill line still read from [the southbound ride](high-pbr-south180-after.jpg). Fine bars disappear earlier than the frames. The toon shadow striping on the market return was already visible before this pass. This is the implementer's visual review, with [separate geometry checks](../../../../src/level/geo/crossing-sash.test.js). No independent human review.

High PBR adds 15 market bays and 18 Lake bays, 2,730 triangles across two existing depth tiles. Toon or procedural fallback adds three more market bays, 3,000 triangles total. All trim projects 5.5–20 cm. No new draw batch, texture, model, shader, update loop or collision mesh. Overall scene calls vary with streamed content and passersby. At Lake the added geometry stays through the GLB switches at 30 and 35 m from its bounds. At 119/121 m from its tile center the delta falls by 1,440 triangles. The base glass stays visible and the closer market tile remains. The cutoff is discrete.

## Matched PBR rides

| Tier | Revision | Ready / loaded s | Avg FPS | p95 ms | p99 ms | Worst ms | >25 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High | before | 4.24 / 5.43 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| High | after | 3.67 / 4.49 | 60.00 | 16.8 | 16.8 | 16.8 | 0 |
| Phone emulation | before | 1.86 / 2.58 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |
| Phone emulation | after | 1.82 / 2.53 | 60.00 | 16.7 | 16.8 | 16.8 | 0 |

Node 24.22.2, headless Chromium 153.0.8010.12, ANGLE Metal on Apple M4 Max, DPR 1, 1280 × 720 High and 844 × 390 touch emulation. Same hardware GPU for both. Clear 14:00, Nia, seed 1, adaptive quality and building animation off. Compare local 3f702c2e to this change. Startup is navigation to five frames and then to initial prop, skater, pedestrian and landmark readiness. Caches were uncontrolled. Later streaming can continue.

Each fresh benchmark page covers Irwin east, Lake west and the trail south at a target 10 m/s. Each location gets 110 warmup steps and a reset. The harness skips the first 60 ticks of 480, then measures 420 consecutive animation-frame intervals with one simulation step per frame. Each row pools 1,260 intervals. FPS is 1,000 divided by mean ms. Percentiles use nearest rank. No screenshot work during timing. Separate camera runs sample every 60 ticks. Fixed views use ground height plus 1.62 m.

All four timing runs reached the 60 FPS target and cleared the 55 FPS average floor on this host. Both High PBR benchmarks emitted the three-second warning. All six High PBR pages reported `__atl.level.facadeGlb.loaded === true` with 61,356 instances. Toon and phone correctly reported false. The [pair check](compare.mjs) matched camera and skater positions and GLB counts at all 44 fixed pairs and 48 moving pairs, plus timed endpoints. No page or console errors. Streamed scenery can differ, particularly on [phone before](phone-pbr-south180-before.jpg) and [after](phone-pbr-south180-after.jpg), where the background and crowd finish loading at different times. These short tests do not establish a speedup, thermal endurance or performance on a physical phone or software renderer.

## Reproduce

Serve each revision separately from the root. Retain the two scripts for the baseline. Use absolute output paths. The two first-iteration images are retained for critique only and are optional for the comparison script.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH"
export E2E_PORT=5378
npm run dev -- --port "$E2E_PORT" --strictPort
```

In a second terminal with the same exports, run the following for each revision. Set `rev=before` for 3f702c2e and `rev=after` for this branch.

```sh
report="$PWD/docs/art-loop/reports/pass-8-building-detail"
out="$PWD/node_modules/.pass8"
locked() {
  python3 -c 'import fcntl,subprocess,sys
with open("/private/tmp/atl-passes-789.lock","a") as f:
    fcntl.flock(f,fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
locked node "$report/capture.mjs" "$out/$rev" fixed high-pbr phone-pbr high-toon phone-toon
locked node "$report/capture.mjs" "$out/$rev" bench high-pbr phone-pbr
locked node "$report/capture.mjs" "$out/$rev" ride high-pbr phone-pbr
# Once both sets are present
node "$report/compare.mjs" "$out"
```

## Verification

`npm test -- --maxWorkers=3 --testTimeout=30000` passed all 3,301 tests in 244 files. `npm run build` passed including landmark validation. Vite warned about chunks over 500 kB. Playwright checks were limited to this pass’s [capture harness](capture.mjs) and local comparison page. All 36 gallery views decoded in Chromium. No existing Playwright specs changed or ran.
