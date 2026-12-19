# BRAKE and steer turn-back on the grade south of Ralph McGill (#725)

The run of the turn-back rides after the controller change. Design: `docs/decisions.md`, 2026-12-19.

Command (headless Chromium, SwiftShader software renderer, no real GPU):

```
CONTINUITY_ONLY=turn CONTINUITY_OUT=reports/brake-hold-725 npx playwright test e2e/ponce-krog-continuity.spec.js --project chromium --trace off
```

`CONTINUITY_ONLY=turn` also selects the 10 side paths with "turn" in the name (the `-return` paths). Result: 4 tests passed, 7 skipped, 20 rides, 0 breaks.

| Ride | Result | Distance | End error |
|---|---|---|---|
| `turn--670` | CLEAN | 74.0 m | 0.14 m |
| `turn--275` | CLEAN (before: BREAK, 82.10 m) | 74.5 m | 0.25 m |
| `turn-195` | CLEAN | 74.8 m | 0.21 m |
| `turn-470` | CLEAN | 74.7 m | 0.24 m |
| `turn-760` | CLEAN | 74.6 m | 0.14 m |
| `turn--670-carve` | CLEAN | 81.9 m | 0.96 m |
| `turn--275-carve` | CLEAN | 83.3 m | 0.97 m |
| `turn-195-carve` | CLEAN | 83.5 m | 0.96 m |
| `turn-470-carve` | CLEAN | 82.8 m | 0.95 m |
| `turn-760-carve` | CLEAN | 83.1 m | 0.98 m |

Pictures of the ride of the issue: [start](shots/turn--275-start.jpg) · [turn](shots/turn--275-turn.jpg) · [end](shots/turn--275-end.jpg). The data of each ride is in `results.json`.

A second run with `CONTINUITY_ONLY='^ralph-deck$'` gave `ralph-deck` CLEAN (93.0 m, end error 0.25 m). Its output is not in this directory.

NOT verified: the feel has no playtest (no person played the change); a phone and a real GPU; touch input; quality `high`; Marcus; the main legs and the other side paths in the browser (the pure controller rides them in `src/playtest/ponce-krog-routes.test.js`); the full Playwright suite.
