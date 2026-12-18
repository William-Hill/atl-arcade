# Eastside pre-check, run 2, 2026-12-17

Build: `main` at `8f43eb86`. Manifest: #564. Related: #692.

Player: Autopilot (the agent with the Jev decision model), keyboard only. No person played.

## Verdict: none. This run is a pre-check only

The gate verdict stays pending. The full Playwright run on the cloud T4 (#519) did not run.

## Method

The same method as `reports/autopilot/eastside-gate-2026-12-17/README.md`: the dev server on port 5191, the page script
`AP_PORT=8765 node reports/autopilot/ponce-gate-page.mjs 1 <scratch dir> 5191`, the fork `~/Development/autopilot`
(`feat/cost-estimate`, `af5ffeb`) with `AUTOPILOT_AGENT=claude`, `AUTOPILOT_FAST=0`, `AUTOPILOT_SHARE=0`, and the prompt
`reports/autopilot/ponce-gate-2026-12-10-prompt.txt` without change. The run used the owner's own keys.

Difference: Autopilot read its code index from the worktree `.claude/worktrees/silly-wescoff-6dd42e` (`5a147bcc`), not
from the build under test. The game page was the build under test.

| Item | Value |
|---|---|
| Cost | $1.36 (estimate $2.47 to $16.70) |
| Wall time | 1397 s; the headless game ran at about 0.4 of real time |
| Game time | 422 s in 5 episodes (60, 90, 90, 90 and 90 s) |
| Outcome | `achieved` (the agent's own word) |

## Numbers against the hypothesis (`gdump1.json`)

| Metric | Run 2 (`8f43eb86`) | Run 1 (`ee094b19`) |
|---|---|---|
| Active play | 426.3 s (7.1 min) | 472.5 s (7.9 min) |
| First grind | 140.93 s | 3.63 s |
| First 3-link combo | **251.32 s** | 5.22 s |
| Grinds / GRIND presses / missed | 2 / 6 / 4 | 14 / 16 / 2 |
| Rail falls | 1 (0.14 a minute) | 0 |
| Banks / 3-link banks / best links | 7 / 1 / 4 | 16 / 9 / 4 |

- Hypothesis "3-link combo within 3 minutes": **not met** in this run (251.32 s). The agent reports that harness faults
  lost about 135 s in episodes 1 and 2 (a U-turn option that started too late). That report is not verified.
- Hypothesis "fewer than 1 accidental rail fall per minute": met, 0.14 a minute.
- The first 3-link bank had no grind: a manual from a missed GRIND press, a hop, and two dances.

## Findings (from the agent's report, `run1-report.json`; positions are not verified against the level data)

1. **Head-on stops at the same places as run 1** (#692): stations 29 to 30, about (-114, -863) and (-102, -865),
   planter 1; stations 89 to 94, (-96.5, -800 to -806), planter 2; stations 150 to 152, about (-64 to -74, -747 to -753);
   and past the south end of the block at z of about -718 (356 bonks, a 17 s stop, gate slow span 88 s to 105 s).
2. **Path ledge `w310394974`** runs about 61 to 76 degrees across the trail, over the 60 degree snap limit. Each line-up
   ended "never lined up".
3. **A missed GRIND press near a rail becomes a manual.** Speed fell from 9.3 m/s to 4.9 m/s at 247.2 s, and the manual
   counted as a combo link. Missed presses were 1.16 m, 0.56 m and 3.85 m to the side of the target.
4. Planter 3 is 0.98 m high, over the +0.9 m snap limit (the same as run 1).

The page console (`game1.log`) has no page error. It has 2 error lines: the bridge WebSocket was refused twice before the Autopilot service started.

## Files

`run1-report.json`, `gdump1.json`, `game1.log`, `gstart1.jpg`, `gend1.jpg`, and 7 event screenshots (`g1-*.jpg`).
