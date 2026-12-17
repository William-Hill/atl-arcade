# Eastside landmark rewards · Pass 17 · [#263](https://github.com/William-Hill/atl-arcade/issues/263)

**One Freedom Parkway hop now shows 6,050 everywhere.** With 5,800 points and four prior claims seeded, the ride earned 200 for the fifth claim and 50 for the hop. Previously the HUD and results showed 5,850, the 6,000 goal stayed open and the medal said silver. Both builds awarded silver. The revised goal now clears on landing and the combo banks separately. Best combo stays 50.

| View | Before | After |
| --- | --- | --- |
| Desktop · 1920 × 1080 | [Claim](before-high-claim.jpg) · [Results](before-high-results.jpg) · [Guide](before-high-guide.jpg) | [Claim](after-high-claim.jpg) · [Results](after-high-results.jpg) · [Guide](after-high-guide.jpg) |
| Touch emulation · 360 × 640 | [Claim](before-phone-claim.jpg) · [Results](before-phone-results.jpg) · [Guide](before-phone-guide.jpg) | [Claim](after-phone-claim.jpg) · [Results](after-phone-results.jpg) · [Guide](after-phone-guide.jpg) |

## Collection

Open **Map → Guide** to download Skate ATL at 5 distinct claims, Rink at 10 and Shine at 13. These are [original ATL Arcade murals](../../../../assets/murals/provenance.json) in their intended wide format. [Provenance and cell numbers](provenance.json) cover all three. The existing v1 save keeps its highest earned tier even after Reset progress. Prior claims never add points to a replay. Reset clears current claim points, finds and claims. Fast travel keeps the bank and best combo.

The [audit](../../../../production/audits/2026-11-13-design-audit/REPORT.md) found the hidden credit. The [level file](../../../../levels/beltline-eastside/landmarks.json) and November 10 decision already support 13 challenges and two find-only markers. The [updated GDD](../../../../design/gdd/landmark-discovery.md) retains the 1,000 timed cap, uncapped Tour and 4,000 maximum across first claims before caps. A capped claim still earns a card and can unlock a print. Gold remains 12,000.

## Visual review

The first results capture caught the silver callout. The capture now waits for the panel to reach full opacity. At 360 × 640 the side controls obscured the score and goal list on the baseline. The first scoring revision also wrapped the checked goal chips to a third line, moving the style meter into the claim callout. Following [Pass 12](../pass-12-portrait-intro/README.md), the beat hint yields during the short portrait claim callout and chips step aside during the claimed banner. The score stays visible. Compact results hide the side controls until replay. The scrollable panel still leaves room for the minimap.


The final phone frame leaves 12.2 CSS pixels between style and the claim callout, up from 11.2 in the baseline. The score hit test found the Photo button above the original number and no control covering it after the change. Neither panel scrolls horizontally. On the short phone the credit adds 23 px of vertical scrolling, from 124 to 147 px, to reach the bottom controls. Replay and downloads worked by touch in Chromium. Visual review was a side-by-side inspection plus DOM and camera checks, with no independent playtester.

## Performance

[Driver](capture.mjs) · [Before samples](before-rides.json) · [After samples](after-rides.json) · [Pass 15 reference](../pass-15-car-detail/README.md)

One production run per build and viewport in headless Chromium 153 on an Apple M4 Max using ANGLE Metal. The phone tier emulates touch and a DPR of 1 on that same GPU. These are browser frame intervals, with no claim about a physical phone, thermal limits or spare GPU capacity. The default software browser trial was stopped and excluded. Runs shared an exclusive file lock with the other passes.

The driver records 120 startup intervals from the first observed game frame. Once the props and skater load, it warms up for 180 frames and starts the same five-second ride at (336, 45) facing north. The camera follows the skater for 300 rendered frames at a fixed 60 Hz simulation step. Camera and rider coordinates match exactly at ticks 0, 120, 211 and 300. The claim lands at 211 and the bank follows at 258. Both tiers use June 21 at 14:00, clear weather, HUD on, governor off and the landmark test route without vehicles, NPCs or walkers. The screenshots and results transition fall outside timing.

Before → after. The ride target is 60 FPS with a 55 FPS average floor. Percentiles use nearest rank.

| Phase and tier | Mean FPS | p95 ms | p99 ms | Worst ms | Frames >25 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ride · High | 60 → 60 | 16.8 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Ride · Phone | 60 → 60 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 0 → 0 |
| Startup · High | 57.6 → 56.7 | 16.8 → 16.8 | 50 → 33.4 | 50 → 49.9 | 3 → 6 |
| Startup · Phone | 51.8 → 51.8 | 16.8 → 33.2 | 83.3 → 83.4 | 183.3 → 150 | 6 → 7 |

Both rides met the target. Startup on Phone remained below 55 FPS and its p95 rose to 33.2 ms. High startup added three frames over 25 ms. First observed game frames arrived at 3,225 → 3,061 ms on High and 1,131 → 1,154 ms on Phone. One short pair cannot establish the cause of startup variation. No browser page errors occurred on the production rides.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). [Art and capture credits](provenance.json).

## Verification

- Node 24.22.2, 3,356 Vitest tests across 249 files with three workers, including a simultaneous fact card, overtime bank and landmark award. The production build passed with Vite’s large-chunk warning.
- Playwright checks include a first save, duplicate claims, a real bridge landing, the 1,000 timed cap, an uncapped 4,000 Tour, replay, settings reset, reload and three JPEG downloads. The 360 × 640 and 667 × 375 reward tests inject claims to exercise the boundaries. The matched rides use the actual controller.
- The older desktop ring tests expected one mesh, while High also renders a cone. They now pin Low as in the original software runs and wait for the requested visible banner. The phone checks use the Pass 12 side-control clearance. On the park route the old fixture started 0.58 m below the shipped terrain. The test now samples the loaded surface and checks its finish against a separate simulation. No park or route geometry changed.
- All 34 scoped Chromium cases passed across the runs. The final local review ran 3 reward, 12 first-impressions and 19 landmark cases. Two timing assumptions failed in the 34-case run. Check for a full simulation interval without progress using animation timestamps, and let the renderer draw the reset before measuring rings. All 7 affected cases passed on rerun. The full Playwright suite was outside this pass. Some development runs logged the existing procedural facade fallback after the 3 s load timeout.

## Reproduction

From this worktree, build the baseline at `54c915f2` before applying the pass and the revised game after applying it. The driver can also use a retained baseline directory. For a revised checkout the following rebuilds the original source modules in memory without switching branches.

```sh
export PATH="$HOME/.local/share/mise/installs/node/24.22.2/bin:$PATH" E2E_PORT=5417
report="$PWD/docs/art-loop/reports/pass-17-landmark-rewards"
tmp="$PWD/node_modules/.pass17"
export LANDMARK_SHOTS="$tmp/screens"
run_locked() {
  python3 -c 'import fcntl, subprocess, sys
with open("/private/tmp/atl-passes-1618.lock", "a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    sys.exit(subprocess.call(sys.argv[1:]))' "$@"
}
node --input-type=module - "$tmp/before" <<'JS'
import { build } from "vite";
import { execFileSync } from "node:child_process";
import { relative } from "node:path";
const paths = new Set(["main.js", "shell.css", "landmarks/play.js", "sim/landmarks.js", "sim/skate/run.js",
  "ui/hud.js", "ui/landmark-banner.js", "ui/landmark-guide.js", "ui/results.js", "ui/settings-menu.js", "ui/story-card.css"]);
await build({ build: { outDir: process.argv[2] }, plugins: [{
  name: "original-rewards", enforce: "pre",
  load(id) {
    const path = relative("src", id);
    if (paths.has(path)) return execFileSync("git", ["show", "54c915f2:src/" + path], { encoding: "utf8" });
  },
}] });
JS
npm run build -- --outDir "$tmp/after"
run_locked node "$report/capture.mjs" before "$tmp/before"
run_locked node "$report/capture.mjs" after "$tmp/after"
run_locked npm test -- --maxWorkers=3
for spec in landmark-rewards first-impressions landmarks; do
  run_locked npm run e2e -- "e2e/$spec.spec.js" --config "$report/playwright.config.mjs" --project chromium
done
```
