# Train 3 gate: Eastside hardening, 2026-12-17

Build: `main` at `ee094b19` (all train 3 lane pull requests merged). Manifest: #564.

Player: Autopilot (the agent with the Jev decision model), keyboard only. No person played.

## Verdict: provisional PROCEED for the Autopilot part; the gate is not complete

- The Autopilot evidence meets the hypothesis of the train 2 gate on the same block, with the same method.
- The #561 byte table on the deployed build passes on all 8 paths.
- The full Playwright run on the cloud T4 (#519) did not run. The gate is not complete until it runs.
- Order: `AGENTS.md` and the 2026-12-13 decision (#519) put the full suite on `main` before the Autopilot playtest.
  This Autopilot run came first, because no T4 was available (the Claude cloud environment has no GPU). So the
  verdict is provisional. When the T4 suite runs on `ee094b19`: if a fault needs a change to game code, run the
  Autopilot gate again on the fixed build; if no game code changes, this run stands for `ee094b19`.

## 1. Autopilot (same method as PR #549)

Setup: the dev server (`npm run dev -- --port 5191`), the page script
`AP_PORT=8765 node reports/autopilot/ponce-gate-page.mjs 1 <scratch dir> 5191`, and the fork `~/Development/autopilot`
(`feat/cost-estimate`, `af5ffeb`) with `AUTOPILOT_AGENT=claude`, `AUTOPILOT_FAST=0`, `AUTOPILOT_SHARE=0`. The prompt is
`reports/autopilot/ponce-gate-2026-12-10-prompt.txt`, without change. The page flags and the start point are the same as
in train 2 (`look=toon&quality=low`, SwiftShader, no NPCs, no cars). The run used the owner's own Anthropic and TypeSafe
keys (not Aura).

| Item | Value |
|---|---|
| Command | `autopilot play --port 8765 --yes --max-usd 17 "<prompt>"` |
| Agent | Claude Opus 5.5 (reading model Claude Sonnet 5.5), Jev 1.13.0 |
| Cost | $1.45 (estimate $2.54 to $16.70) |
| Wall time | 1491 s; the headless game ran at about 0.25 of real time |
| Game time | 468 s in 6 episodes (60, 60, 75, 90, 90 and 90 s) |
| Outcome | `achieved` |

### Numbers against the hypothesis (gate log, `gdump1.json`)

| Metric | Train 3 (`ee094b19`) | Train 2 (`18d9f553`, all 4 segments) |
|---|---|---|
| Active play | 472.5 s (7.9 min) | 218 s (3.6 min) |
| First grind | 3.63 s | 3.4 s to 3.8 s |
| First 3-link combo | **5.22 s** | 5.32 s (1 of 4 segments) |
| Grinds / GRIND presses / missed | 14 / 16 / 2 | 14 / 14 / 0 |
| Rail falls | **0** (0 a minute) | 2 (0.55 a minute) |
| Banks / 3-link banks / best links | 16 / 9 / 4 | not reported / 1 / 3 |
| Respawns / resets | 0 / 1 | not reported |

- Hypothesis "3-link combo within 3 minutes": met at 5.22 s, and 9 banks had 3 links or more.
- Hypothesis "fewer than 1 accidental rail fall per minute": met, 0 falls in 7.9 min.
- The 2 missed presses (`presses` in `gdump1.json`, `snapped: false`): at 296.72 s the skater was already in a grind
  at (-60.53, -746.62); at 346.18 s the skater rolled at (-98.39, -804.34), and the agent reports 2.59 m beside planter
  ledge 2, so the press gave a Manual. The two presses are about 50 s and 69 m apart. The log does not show the cause of
  the first count. The agent's report (`run1-report.json`, kept as written) puts both in one line-up; the log does not
  support that.

### Findings

1. **Head-on stops beside the trail.** The skater hit solid objects 3 m to 9 m off the trail line 19 times. Each hit
   stopped the skater (the bonk keeps no speed). In episode 1 the harness could not turn away, and the skater stayed
   at (-94.4, -804.4) for 45 s (slow span 18 s to 63 s). Repeat places: about (-75, -750) (stations 146 to 150),
   (-111, -864) and (-101, -865) (stations 28 to 30), (-103.4, -844.8), and the lawn next to planter 2. The agent found
   no skate object at these points. Its background reader found some on the edges of the planting beds. The pictures
   show tree trunks on the lawn next to the trail (`g1-01-first-3-link-bank.jpg`). This report does not identify the
   colliders.
2. **Planter ledge 3 is too high to snap while rolling.** It is 0.98 m above the trail where the skater comes in, and
   the rolling snap limit is +0.9 m. A hold of F next to it gives a Manual unless the skater jumps first.
3. **The lawn planters are hard to reach.** They are 6.5 m to 9.5 m off the trail. A line-up from the trail crosses the
   lawn, where the skater can hit solid objects or arrive off the axis of the ledge.
4. **Lines out of view.** The harness logged 70 moments with a rail or ledge within 30 m at 60 degrees or more from the
   heading. This is a heading-angle estimate, not a check of the frames (`atl.cameraFeature` was not read).

The game logged no page error in any episode (`game1.log`).

Files: `run1-report.json` (the agent's report), `gdump1.json` (gate log), `game1.log` (page console), `gstart1.jpg`,
`g1-00-first-grind.jpg`, `g1-01-first-3-link-bank.jpg`, `g1-02-missed-grind-press.jpg`, `g1-03-missed-grind-press.jpg`,
`gend1.jpg`.

## 2. First-frame bytes on the deployed build (#561)

Command: `node scripts/first-frame-bytes.mjs --base https://skate-atl.vercel.app --paths all --gpu --budget docs/perf/budget.json`.
The deploy of `ee094b19` passed its smoke test at 18:46 UTC; the run started at 19:11 UTC. Headless Chromium on a Mac
(not the T4), one run for each path, empty cache.

| Path | Before the first frame | Cap | Requests | Load screen clear (ms) |
|---|---:|---:|---:|---:|
| High/PBR Nia free skate | 4.72 MiB | 5.0 MiB | 61 | 17905 |
| High/PBR Nia intro | 4.72 MiB | 5.0 MiB | 62 | 17315 |
| High/PBR Marcus free skate | 4.92 MiB | 5.0 MiB | 61 | 17006 |
| High/PBR Marcus intro | 4.92 MiB | 5.0 MiB | 62 | 15711 |
| Low/PBR Nia free skate | 4.49 MiB | 4.8 MiB | 58 | 10513 |
| Low/PBR Marcus free skate | 4.69 MiB | 4.8 MiB | 58 | 8240 |
| Phone/PBR Nia free skate | 3.93 MiB | 4.3 MiB | 61 | 4409 |
| Phone/PBR Marcus free skate | 4.25 MiB | 4.3 MiB | 61 | 4214 |

Result: every path is under its download cap.

The table counts the bytes of requests that start before the `atl:first-frame` mark. It does not show when the skater
model is in the scene. In all 8 runs the model became ready (`__atl.skaterModel.loaded`, polled every 50 ms) after the
first frame:

| Path | First frame (ms) | Skater model ready (ms) | Delay (s) |
|---|---:|---:|---:|
| High Nia free / intro | 4929 / 4298 | 24504 / 24637 | 19.6 / 20.3 |
| High Marcus free / intro | 5788 / 4461 | 23873 / 21670 | 18.1 / 17.2 |
| Low Nia / Marcus | 4386 / 3337 | 11286 / 8887 | 6.9 / 5.6 |
| Phone Nia / Marcus | 2925 / 2848 | 7720 / 6563 | 4.8 / 3.7 |

So this run does not support the claim of the 2026-12-17 #561 decision that "the detailed skater is on the first
frame". The download of `skater-transfer.glb` starts before the first frame (801 ms in `high-nia-free`), but the
model is ready later. #561 stays open until a measurement shows the model in the scene at the first frame, or the
decision is changed. Issue #561 gave 7.11 MiB (high Nia) and 7.98 MiB (high Marcus) before #573, measured on the T4.
High Marcus has 0.08 MiB of margin and phone Marcus 0.05 MiB. Files: `first-frame-deployed.json`, `first-frame-deployed.md`.

## Not verified

- The full Playwright suite on the cloud T4 (#519). The app did not start a cloud session (the app window was not on
  screen).
- The #561 screenshots of the first frame and the desktop skaters in play, and the clip and face checks.
- When the skater model is in the scene relative to the first frame on a deployed build with a hardware GPU.
- The byte table on the T4; this run used a Mac.
- A person, a physical phone, sound, and the NPCs and cars (the Autopilot page turns them off, as in train 2).
- 10 minutes of play: the run played 7.9 min of game time.
