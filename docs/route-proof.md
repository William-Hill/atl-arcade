# Eastside route checks for #18, #467, #477 and #564

Build on the revision being checked. Use one browser at a time. Keep a fresh directory per build and host. The commands below use Bash on a Mac with the project dependencies and Playwright Chromium installed. The rendered proof accepts Apple Metal, NVIDIA Tesla T4 Vulkan (`CONTINUITY_GPU=vulkan`, as in the [GPU preflight](../reports/gpu-preflight/README.md)) or Tesla T4 D3D11 (unset `CONTINUITY_GPU`). The separate desktop FPS harness uses Metal.

## Pin the build and inspect the art

```bash
set -euo pipefail
out="$(mktemp -d)"
echo "$out"
git rev-parse HEAD > "$out/revision"
git status --short > "$out/status"
npm run build
export E2E_PORT=5914
export EXPECT_BUNDLE="$(basename dist/assets/main-*.js)"
export EASTSIDE_URL=https://skate-atl.vercel.app/
curl -fsS "${EASTSIDE_URL}assets/$EXPECT_BUNDLE" | cmp - "dist/assets/$EXPECT_BUNDLE"
node scripts/zones/landmark-review.mjs "$out/views"
```

Review the three sheets for recognizability, lettering, gaps, rooflines and bridge supports. The first four columns face the model from 0°, 90°, 180° and 270° at 12° elevation. The fifth looks down from 45° at 38° elevation. All first LOD sections appear together. The game supplies the other buildings, bridge decks, signs and scene lighting separately. The script checks all eight GLBs against the build and records source digests for those models and the two templates. Camera fit and isolated models do not establish in-game visibility.

## Ride the public build

```bash
export CONTINUITY_OUT="$out/public" CONTINUITY_GPU=metal  # use vulkan on Linux T4
for rider in nia marcus; do
  for leg in south north; do
    CONTINUITY_LEG="$leg" node scripts/zones/continuity.mjs proof "$rider"
    CONTINUITY_LEG="$leg" node scripts/zones/continuity.mjs proof "$rider" fallback
  done
done
node scripts/zones/transfer-groups.mjs "$CONTINUITY_OUT"/{nia-south,nia-north,marcus-south,marcus-north}/result.json
```

Each command opens one cold high PBR page with the normal crowd, pedestrians, traffic and NPC skaters. The entry bundle must match on every run. Keep the query, machine, viewport, renderer and inputs identical across a pair. Each leg plays one input script without a mid-ride reset. The browser draws five simulation ticks per frame. No FPS conclusion is valid from this clock.

Each result includes transition times in 60 Hz ticks, sampled positions, the 75 m review stations, three extra views of the former Freedom pier, off-screen projections, nearby pedestrians or skaters within 0.55 m and soft bumps. Inspect the 640 × 360 canvas stills and the contact list. A projected point inside the view can still be hidden by scenery. Canvas stills omit the HUD. Distinguish a nearby actor from confirmed physical contact. Compare the original [#615 observations](../reports/eastside-continuity/README.md) by location. Keep separate checks for the HUD, minimap, ground grade, depth order and human free skating.

The loaded run checks CDP responses and Resource Timing, including the inline worker assumption of the existing benchmark. It requires the 30 main location GLBs and eight landmarks. The fallback run aborts only location GLBs. It requires all 30 interceptions, identical tick coverage and ground IDs, and less than 1 cm maximum 3D drift from the loaded run. The measured camera separation is reported independently. A failed run can leave partial output. Check process exits before interpreting receipts.

## Turns, side paths and off-trail skating

Use the two-skater planner from #477. The original single-skater planner cannot supply Marcus’s inputs. The command rejects a file labeled with the wrong skater. Preserve the input files with the results.

```bash
node scripts/zones/verify-v1-rides.mjs "$out/controller"
node scripts/zones/fault-recheck.mjs "$out/crossings"
for rider in nia marcus; do
  node scripts/zones/ponce-krog-plans.mjs "$out/$rider.json" "$rider"
  CONTINUITY_PLANS="$out/$rider.json" CONTINUITY_LEG=branches \
    node scripts/zones/continuity.mjs proof "$rider"
done
```

Each skater takes 11 turns and 68 side paths in free mode. A reversal must cross the boundary and return. Each line saves three stills. The full sweep checks all 35 location files. For a short diagnostic, set `CONTINUITY_ONLY='^(turn--275|ralph-deck|1-approach|3-original-entry|7-crossingMarketSouth)$'` on the browser command. A subset reports missing files for inspection and leaves the full-sweep gate open. The scripts are deterministic controls. Separately record an unscripted off-trail session.

## Independent measurements

```bash
uptime
node scripts/perf.mjs --gpu --no-build --tiers high --looks pbr,toon --port "$E2E_PORT" --out "$out/desktop.json"
node scripts/first-frame-bytes.mjs --base "${EASTSIDE_URL%/}" --paths all --budget docs/perf/budget.json --out "$out/first.json" --md "$out/first.md"
```

Check each desktop row for a finished ride, no errors, the pinned bundle and median FPS strictly above 55. Retest with other heavy runs idle. Confirm that the first-frame table lists the expected bundle in every run's encodings. Keep the byte table with the same revision’s Autopilot and merged-suite results for #564.

Run the canonical transfer gate separately. Start `node scripts/zones/serve-dist.mjs dist 5914` in another terminal after the other local servers finish. Stop that server when done.

```bash
CONTINUITY_GPU=software CONTINUITY_OUT="$out/cold" CONTINUITY_LEG=south \
  EASTSIDE_URL=http://127.0.0.1:5914/ node scripts/zones/continuity.mjs bench nia
node scripts/zones/transfer-groups.mjs "$out/cold/nia-bench.json" --budget docs/perf/budget.json
```

The 34,000,000-byte limit applies to that local Brotli quality 4 southbound Nia run. Drawing is suppressed there. Public transfers use the host’s actual encoding and have no separate cap in the budget. Physical phones (#469, #476, #597), camera and audio feedback (#596), five first-time players (#266), and Atlanta skater review (#22, #116) remain independent.
