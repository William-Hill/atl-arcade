# Eastside discovery Guide · Pass 21 · [#265](https://github.com/William-Hill/atl-arcade/issues/265)

On the same 250-point pickup, results used to say **1 / 3**. The new results show the neighborhood fact and its City of Atlanta dataset. **Cards** on the HUD and **Collect 3 fact cards · Map** at results point to the nearest missing pickup. The numbered marker follows its position on the 2D and 3D maps. Distance and compass bearing are straight-line estimates. Once the set is complete, the goal opens the Guide.

| View | Before | After |
| --- | --- | --- |
| Phone · 360 × 640 | [Guide](before-phone-guide.jpg) · [One pickup](before-phone-finds.jpg) | [Guide](after-phone-guide.jpg) · [One pickup](after-phone-finds.jpg) |
| High · 1920 × 1080 | [Guide](before-high-guide.jpg) · [One pickup](before-high-finds.jpg) | [Guide](after-high-guide.jpg) · [One pickup](after-high-finds.jpg) |
| Phone · bridge hop | [Claim](before-phone-claim.jpg) · [Results](before-phone-results.jpg) | [Claim](after-phone-claim.jpg) · [Results](after-phone-results.jpg) |
| High · bridge hop | [Claim](before-high-claim.jpg) · [Results](before-high-results.jpg) | [Claim](after-high-claim.jpg) · [Results](after-high-results.jpg) |

## What belongs to a run

The [audit](../../../../production/audits/2026-11-13-design-audit/REPORT.md) recorded a ride that missed all three pickups. The goal now opens a map target even if the player never uses the Guide. Choose **Show on map** for a specific missing card. Each entry names the [recorded City dataset](../../../../src/facts/fixtures/beltline-eastside.json) before pickup and shows the fact after pickup. The City links use the game's HTTPS layer allowlist. [Landmark sources](../../../../docs/research/2026-11-10-landmark-facts.md) use the existing story link filter. Unsafe links fall back to text.

The Guide reads saved landmark progress and the current run's trail cards separately. Both collections use the ID `freedom-park`. The [model](../../../../src/ui/discovery.js) never joins them by ID. A new find gets its short line at results, including a find-only edge marker. A claimed spot appears once as a story card with the existing credit. Replay clears the run list. Reset progress clears landmark progress and preserves earned prints as in [Pass 17](../pass-17-landmark-rewards/README.md). The final scoring tick fixes the pickup list before the skater coasts to a stop. The scoring and movement modules are unchanged.

## Review

[Portrait start](portrait-fresh.jpg) · [Portrait target](portrait-pin.jpg) · [Portrait finds](portrait-collected.jpg) · [Landscape start](landscape-fresh.jpg) · [Landscape target](landscape-pin.jpg) · [Landscape finds](landscape-collected.jpg)

The first 360 × 640 map placed the Parks pin 190 m south of the rider. At a fixed zoom the rider was outside the frame and the S wrapped onto a line of its own. The revised map adjusts zoom using the projected separation and balances the label. The Guide keeps the downloads in its own scroll area with the facts and landmarks. Full sets need vertical scrolling. The compact results panel keeps the score at the top and scrolls to music and replay.

The portrait claim kept the [Pass 12](../pass-12-portrait-intro/README.md) spacing. The style meter ends 12.2 CSS px above the claim callout in both builds. The results score is unobstructed at y=293. The bridge panel still has 147 px of vertical scroll. The new single-pickup panel has 168 px on the phone and none on High. No horizontal overflow in these checks. Review used side-by-side inspection and independent DOM assertions. No independent player review.

## Measured rides

[Before](before-rides.json) · [After](after-rides.json) · [Capture driver](capture.mjs)

Headless Chromium 153 with ANGLE Metal on an Apple M4 Max. The phone tier uses mobile and touch emulation on the same GPU at DPR 1. Startup takes 120 browser intervals starting with the first observed game frame. Wait for props and skater, warm up for 180 frames, then follow the same five-second ride from (336, 45) for 300 frames with a fixed 60 Hz simulation. Clear weather, June 21 at 14:00, governor off, vehicles, walkers and NPCs off. Real requestAnimationFrame times and nearest-rank percentiles. Screenshots, replay and pickup checks are outside timing. All browser runs held the shared exclusive lock.

Before → after. Target 60 FPS, average floor 55.

| Phase · tier | Mean FPS | p95 ms | p99 ms | Worst ms | Frames >25 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ride · High | 60 → 60 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Ride · Phone | 60 → 60 | 16.7 → 16.8 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Startup · High | 58.54 → 58.07 | 16.8 → 16.8 | 33.3 → 33.3 | 33.3 → 50.1 | 3 → 3 |
| Startup · Phone | 51.06 → 51.8 | 33.3 → 33.3 | 83.3 → 83.4 | 183.3 → 150.1 | 7 → 8 |

Both rides reached the target. Phone startup stayed below the floor, with one more long frame despite a shorter worst interval. The first observed game frame arrived at 3,066.8 → 3,419.3 ms on High and 1,284.1 → 1,203.3 ms on Phone. The desktop startup spike warrants caution. This short comparison has uncontrolled caches and cannot attribute timing changes to this patch. No software-rendering, physical phone or thermal measurements.

Camera and rider positions match exactly at ticks 0, 120, 211 and 300. With four claims and 5,800 points seeded, the fifth claim awards 200 at tick 211. The 50-point combo banks at tick 258. HUD, goal, results and medal score agree at 6,050 with silver in each build. The pickup comparison resets to the first card on a separate run.

## Verification

- Node 24.22.2 passed **3,371 Vitest tests in 251 files** with three workers, including the [discovery cases](../../../../src/ui/discovery.test.js). Production build and validation passed with 13 claim spots and two edge markers. Vite still warns about chunks above 500 kB.
- All five [Guide browser cases](../../../../e2e/discovery-guide.spec.js) passed. Keyboard checks cover Tab, Space, Enter, Escape, layer switching, focus return, no pickups, a final-tick pickup, a late contact, and facts disabled. The source popup uses a locally intercepted City URL. The browser did not check live service availability. A development run logged the existing procedural facade fallback at 3 seconds.
- Pre-merge review caught a late contact that took the live score to 500 and the count to two while the panel still read 250 and one. The last playable tick now removes pickup triggers before coasting. The expanded Chromium check passed with 250 points, one pickup event, one collected and two still visible. The matched rides and stills above predate this end-of-round guard. The full local suite, build and Guide checks ran again with it in place.
- Touch checks use real taps, scripted placement and fast travel for pickups, and the development landmark helpers for tier boundaries. Three pickups and a repeat gave 750. Two attempts to award the same 200-point claim left the score at 950. After replay, the saved claim remained in the Guide and the run list cleared. After reaching thresholds 5, 10 and 13, all three JPEG downloads survived confirmed reset and reload in [portrait](portrait-prints.jpg) and [landscape](landscape-prints.jpg).
- The first test run selected two dialogs at once and triggered the quality governor with the artificial 15 Hz test clock. The revised test scopes the locator and pins quality. The landscape clock also held a bridge banner over the goal chips after reset. The test now uses the minimap after reload. This preserves the phone layout rule for the banner. No joystick, screen reader or physical-device checks.
- The explicitly requested [facade spec](../../../../e2e/facade-rules.spec.js) passed the sample rule check. Its baseline pixel comparison skipped on Metal because the stored renderer is an NVIDIA Tesla T4. No changes to facade rules, geometry, animation or the stored reference. No full Playwright run.

## Reproduce

Use Node 24.22.2 and the existing Chromium installation. Run the driver on the original production build at `5e07d6ecc60a3fb2119945fd5ed73cc60756938b` and again on the revised build. The following replays the original source files in memory from this worktree. The game assets and level data are unchanged. The [driver](capture.mjs) derives from Pass 17. [Provenance](provenance.json) includes credits. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH" E2E_PORT=5421
export DISCOVERY_SHOTS="$PWD/docs/art-loop/reports/pass-21-discovery-guide"
config="$PWD/docs/art-loop/reports/pass-17-landmark-rewards/playwright.config.mjs"
run_locked() {
  python3 -c 'import fcntl, subprocess, sys
with open("/private/tmp/atl-passes-1921.lock", "a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
node --input-type=module <<'JS'
import { build } from "vite";
import { execFileSync } from "node:child_process";
import { relative } from "node:path";
const paths = new Set(["main.js", "shell.css", "ui/fact-popup.js", "ui/fullmap.js", "ui/hud-goals.js",
  "ui/hud.js", "ui/landmark-guide.js", "ui/results.js", "ui/story-card.css"]);
await build({ plugins: [{
  name: "before-discovery", enforce: "pre",
  load(id) {
    const path = relative("src", id);
    if (paths.has(path)) return execFileSync("git", ["show", "5e07d6ec:src/" + path], { encoding: "utf8" });
  },
}] });
JS
run_locked node "$DISCOVERY_SHOTS/capture.mjs" before "$PWD/dist"
npm run build
run_locked node "$DISCOVERY_SHOTS/capture.mjs" after "$PWD/dist"
run_locked npm test -- --maxWorkers=3
run_locked npm run e2e -- --config "$config" --project=chromium e2e/discovery-guide.spec.js e2e/facade-rules.spec.js
```
