# The west entry of the Thomas Taylor skatepark pad is clear (#726)

Run on 2026-12-19. Design and root cause: `docs/decisions.md`, 2026-12-19, #726. Rule: `docs/skate-object-placement.md`, "Features of a skatepark pad".

## Result

The collider on the entry line was the pad feature `h4w-skatepark:planter` (model `ledge_planter`). The planter was in the wrong place; the entry line was correct. The planter moved from pad position [-2, -6.2] to [-13, -5.6], the northwest corner of the pad. The entry line did not change.

| Ride `3-original-entry` | Before (`main` at `2e244e7f`, from #727) | After (commit `1fefccc7`) |
| --- | ---: | ---: |
| Result | BREAK (stop, short) | CLEAN |
| Distance (m) | 273.5 | 292.0 |
| Game time (s) | 77.0 | 50.6 |
| Bonk ticks | 1,398 | 0 |
| End error (m) | 18.44 | 0.01 |

## Pictures

The skater stands on the entry line at (246.5, -0.6), 14 m before the old planter position, and looks along the line. Quality `phone`, look `pbr`, 960 x 540 at 2 device pixels for each pixel.

| Before | After |
| --- | --- |
| ![The planter is on the entry lane, in front of the skater](before.jpg) | ![The planter is at the corner of the pad, on the right of the lane](after.jpg) |

The end of the ride after the change: [3-original-entry-end.jpg](../ponce-krog-continuity/shots/3-original-entry-end.jpg).

## What ran

All browser runs used headless Chromium with the SwiftShader software renderer. This cloud machine has no real GPU.

| Check | Result |
| --- | --- |
| Vitest, full suite | 256 files, 3,522 tests passed, 1 skipped |
| `e2e/ponce-krog-continuity.spec.js` with `CONTINUITY_ONLY='^3-'` | 12 side rides of zone 3, each CLEAN |
| `e2e/skatepark.spec.js` (its ride helper changed) | 9 tests passed, in 2 runs: tests 1 and 2, then the container started again, then tests 3 to 9 |

Distance from the west entry line to each pad feature (m): line ledge 1.78, planter 1.97, end rail 2.27, long rail 2.70, each other feature 6.2 or more. The limit is 1.6.

## A fault of the check, found in the run of one zone

In the first run of zone 3 only, `3-park-return-to-trail` was a BREAK: the package `zone3/arboretum` started to load near the end of the ride (13.5 s of game time) and was not ready at the last tick. In the full run of #727 an earlier ride had loaded that package. The next ride of the same run showed the package as ready, so the load was not stopped. A package load takes wall time and the game clock is stepped, so the result came from timing. The spec now steps frames for a maximum of 20 s at the end of a ride until no package loads. A package that is not ready then is a break.

## Not verified

- A real GPU, a phone, and a human player. No frame rate was measured.
- The position of the planter in the real park. The pad is an approximate rectangle on the OpenStreetMap center of the park (`skatepark.json`, `placement.approximate`).
- The other rides of the continuity spec (zones 1, 2, 4, 5, 6, 7, the main legs, the turn-backs, the fallback rides) in the browser. The pure controller test replays all of them and finds 1 known break (`turn--275`, #725).
- The pictures of `e2e/claim-targets.spec.js` that show the pad. That spec was not run; its stored pictures show the planter at the old position.
- Quality `high` and the toon look for the entry pictures. Marcus. Other seeds. A deployed revision.
- The full Playwright suite.
