# Backlog audit, 2026-12-12

- Scope: the 81 open GitHub issues, the 10 open PRs, and `main` at `8d46dd4e`.
- Method: the `triage-backlog` skill, with the state roles of the Matt Pocock `triage` skill (`ready-for-agent`, `ready-for-human`, `needs-info`). Status comes from the merged PRs and their "What remains" sections, not from the issue text.
- Before this audit: `docs/triage/2026-12-08-backlog-audit.md` and the train 2 manifest #533.
- Not done: no test run. Claude did not check the acceptance of #514 and #520 item by item.
- Applied: on 2026-12-13, after owner approval. Section 8 records it.

## 1. What shipped after 2026-12-08

- Train 2 (#533): all 6 lanes merged (PRs #539 to #548). The Autopilot gate on `main` is **PROCEED** (PR #549): a 3-link combo after 5.32 s, 14 of 14 grind snaps, 0.55 rail falls a minute.
- Devin GPU lane: PRs #528, #531, #534, #535, #536, #537, #538 merged (#484, #157, #520, #518, #514).
- Characters: the reviewed Nia and Marcus are playable on desktop (PRs #550, #551, #553). The buildings land one by one on level load (PR #552).
- New regression: #561. The desktop skater models put the first-frame download at 7.11 MiB to 7.98 MiB on high/PBR. The limit is 5.0 MiB.

## 2. Status of the train 2 tickets

| # | Title | Merged PR | What remains | Verdict |
|---|---|---|---|---|
| 468 | Ponce playtest: grind-to-dance line | #549 | Human coverage (in #266) | **close**. Autopilot is the gate (owner rule, 2026-11-26) |
| 470 | Ponce playtest: time to first combo | #549 | Human coverage (in #266) | **close**. Same reason |
| 472 | Jump feel: coyote time, jump buffer | #543 | "Use #468 and #470 to find a bad window". The gate found none | **close** |
| 474 | Chase camera: next feature readable | #542, #549 | Phone turn-back ride at 0.50; carve gaps of 0.15 s; reduced-motion choice | **rescope** to P2, v1.1.0. Owner decision D3 |
| 478 | Grind feel: early taps, re-entry | #548 | A physical keyboard and phone check | **merge-into #469** |
| 480 | Momentum: push cadence, ramp carry | #548 | A real tap cadence on a keyboard and a touch screen | **merge-into #469** |
| 502 | Stepped effect time, hit stop | #547 | A settings menu row; ribbon joint gaps | **rescope**: the row goes to lane L6 of train 3; the ribbon gaps stay, P2 |
| 518 | Skate objects out of planting beds | #541, #535 | Open PR #556 (Devin) refreshes the screenshots | **close after #556 merges** |
| 302 | Menu and HUD style pass | #545 | 4 canvas files do not use the tokens | **rescope** to the canvas colors, P2, lane L6 |
| 533 | Train 2 manifest | - | Nothing | **close** |

## 3. Issues by group

State role: `agent` = ready-for-agent, `human` = ready-for-human, `info` = needs-info.

### 3.1 Train 3 candidates (cloud, agent work)

| # | Title | Type | P | Version | sp | State | Verdict |
|---|---|---|---|---|---|---|---|
| 561 | First-frame download of the desktop skaters | bug | **P0** | v1.0.0 | 5 | agent | keep. Add labels and milestone M2 |
| 519 | Playwright fails on main (remainders) | bug | P1 | v1.0.0 | 3 | agent | keep. 4 review findings of #525 remain |
| 562 | jump-windows spec: context destroyed in the 7-spec run | bug | P1 | v1.0.0 | 2 | agent | keep. Add labels |
| 477 | Ponce-to-Krog continuity | enhancement | P1 | v1.0.0 | 5 | agent | keep. Zone 6 landed, so the desktop part can run now. The phone part goes to #469 |
| 473 | Ralph McGill south landing | enhancement | P1 | v1.0.0 | 2 | agent | keep. Only item 2 remains (slope, normals, face checks) |
| 475 | Approach loading pilot | enhancement | P1 | v1.0.0 | 3 | agent | keep. The failed-load test remains; the phone part goes to #469 |
| 489 | Spread detail activation across frames | enhancement | P1 | v1.0.0 | 3 | agent | keep. Stage timings and p95 frames remain |
| 483 | Keep NPCs clear of the Willoughby line | enhancement | P1 | v1.0.0 | 3 | agent | keep |
| 287 | Car LOD1 reads as a flat slab | enhancement | P2 | v1.0.0 | 3 | agent | keep. The fault is still in the code (check of 12-08) |
| 288 | Far tree cards stop at 450 m | enhancement | P2 | v1.0.0 | 3 | agent | keep. Same |

### 3.2 Physical phone (local Mac, owner phone)

| # | Title | P | State | Verdict |
|---|---|---|---|---|
| 469 | Physical-phone baseline on Ponce and Ralph McGill | P0 | human | keep. Takes the remainders of #478, #480, #475 and #477. Candidate for `phone-harness` (D1) |
| 476 | Rank the phone bottlenecks | P1 | human | keep, after #469 |
| 487 | Phone and distant meshes, Ralph McGill | P1 | agent after #476 | keep |
| 493, 462 | Phone shader cost; background walkers | P2 | agent after #476 | keep |

### 3.3 Devin lane (open PRs, do not take)

#484 (PRs #554, #555, #557), #510 (PR #559), #505 (PR #558), #518 (PR #556), Marcus groom (PR #560), #117, #506 to #508, #532. Verify #514 and #520: their PRs merged on 2026-12-13. Close each one only after an acceptance check.

### 3.4 Discovery and front end (v1.0.0, a later train)

| # | Title | P | sp | State | Note |
|---|---|---|---|---|---|
| 223 | Epic: landmark discovery | P0 | epic | - | keep |
| 263 | Claim rewards count toward medals | P1 | 5 | agent | Needs one unlock with provenance |
| 265 | One Guide for fact cards and landmark facts | P2 | 3 | agent | Depends on #220 |
| 298 | Epic: intro and game graphics | P0 | epic | - | keep |
| 463, 464 | Golden-hour preset; intro logo safe area | P2 | 2 each | agent | Add milestone M2 |
| 373 | Per-run share card | P2 | 5 | human | Owner decision on the Vercel function first |
| 21 | Leaderboard | P1 | 5 | info | Needs the Rush client contract |
| 19 | Rink finale level | P1 | 8 | info | Needs a design pass |

### 3.5 Human and owner gates (no change)

#20 music licenses, #22 cultural review, #116 mocap of Atlanta skaters, #266 five cold-start playtests: all `human`, P0 or P1.

### 3.6 Other open work (no change)

- P1 art: #18 (the 25 MB load check remains; it follows #561), #106, #107, #329, #435 (per-building style files, now with the NYC agents method).
- P2 and v1.1.0: #93, #109, #114, #115, #117, #118, #319, #320, #321, #408, #411, #436, #437, #448, #451, #452, #458, #459, #482, #485, #486, #488, #491, #492, #494, #495, #496, #503, #505, #507, #508, #514, #520, #532.

## 4. Cross-item analysis

- **Duplicates and overlap.** #478, #480, and the phone parts of #475 and #477 all need one physical-phone session. Fold them into #469. #18 item "25 MB load" and #477 item 3 measure the same transfer; #477 owns the measurement.
- **Done or superseded.** #468, #470, #472, #533 are done. #518 is done when PR #556 merges. #514 and #520 need a check.
- **Stale (over 60 days).** None. The oldest open items (#18 to #22, created 2026-10-30) have activity after 2026-11-12.
- **Epic coverage.** #467 (Ponce feel): 9 of its children closed or done; the open children are the phone tickets and #483. #223 and #298 have no child in progress.
- **Order.**
  1. #561 first. Its fix changes the skater models that the other lanes load.
  2. #519 and #562 next, so that the browser specs give a clean signal.
  3. #477, #475, #489, #483 after #475 lands its failed-load test.
  4. #469 and the phone tickets when the owner can lend the phone.

## 5. Proposed train 3: Eastside hardening

Freeze: base `main` after the merge of this docs PR. The train 3 manifest issue records the exact SHA. One PR for each ticket. Each lane runs `npm test` and `npm run build`, and the Playwright specs that it owns, on the cloud T4.

| Lane | Tickets | Owns | Start |
|---|---|---|---|
| L1 first-frame bytes | #561 | Skater model load order and variants, `assets/skaters/*/` desktop files, the first-frame budget | at once |
| L2 spec health | #519, #562 | `e2e/beltline.spec.js`, `e2e/npc-skaters.spec.js`, `e2e/jump-windows*`, the Playwright CI decision | at once |
| L3 zone checks | #473 item 2, then #477 desktop part | New continuity spec and reports; no game code | at once |
| L4 load robustness | #475 failed-load test, then #489 | The approach loader and `src/render/prepare-trail-art.js` | at once |
| L5 crowd line | #483 | `src/sim/npc/`, `src/render/npc-view.js`, `src/render/npc-skaters-view.js` | after L4's #475 PR |
| L6 UI remainders | #302 canvas colors, #502 settings row | `src/ui/`, `src/shell.css` | at once |

Optional L7 far view: #287, #288 (`src/render/car-kit.js`, the tree impostor file).

Gate: an Autopilot run on the merged `main`, the same as #549, and the #561 byte table on the Vercel preview.

Not in train 3: the Devin lane (3.3), the phone tickets (3.2), the human gates (3.5), #435, the discovery and front-end group (3.4), and every v1.1.0 ticket.

Hosted CI: `test.yml` runs Vitest on each PR event (30 s limit) and `deploy-vercel.yml` makes a preview. No long hosted suite runs, so the PRs can open as ready.

Risk (resolved): the local branch `feat/realistic-nia-wheels` changes the same Nia files as L1. The owner parked it (section 8).

## 5a. Tools from the stars and likes sweep

Source: `docs/research/2026-12-12-github-stars-sweep.md`. Each tool goes to a ticket as a comment (proposed), not as a new ticket.

| Ticket | Tool | Use |
|---|---|---|
| #469 (+ #476, #487, #493, #462) | `phone-harness` | The agent drives the owner's iPhone from a local Mac session (D1) |
| #561, #475, #489 | `modern-web-guidance` | Load-order and cache guidance in lanes L1 and L4 |
| #302, #298 | `unslop` | A review pass on the menus and the title screen |
| #510, #451 | `reverse-animate-anything` | Retarget and video-match 2 clips below the bar, with a frame review |
| #507 | `NeDO-Web-Sim`, `three-drape` | Desktop WebGPU cloth spike, v1.1.0 |
| #458, #459 | GameRig | Only if the stretch comes from scaled deform bones |
| #484 | `mapng`, `opengeoworld` | Read their bridge-height methods |
| #106 | `glsl-studies` | Procedural ground and fabric, after a phone cost check |

## 6. Owner decisions

- D1: Use `phone-harness` to run #469 on the owner's iPhone from a local Mac session?
- D2: Start train 3 (Eastside hardening) now, or start the discovery and front-end train first?
- D3: #474 reduced-motion camera: keep the rail in the frame with no lead (now), or allow a small lead?
- D4: Add the state labels `ready-for-agent`, `ready-for-human` and `needs-info` to the repo?

## 7. Proposed changes

```bash
# Labels on new and unlabeled issues
gh issue edit 561 --add-label bug --add-label P0 --add-label v1.0.0 --milestone "M2 Version 1"
gh issue edit 562 --add-label bug --add-label P1 --add-label v1.0.0 --milestone "M2 Version 1"
gh issue edit 533 --add-label infra
for n in 462 463 464 482 488; do gh issue edit $n --milestone "M2 Version 1"; done

# Rescopes (comment with the remainder, then relabel)
gh issue edit 474 --remove-label P1 --add-label P2 --remove-label v1.0.0 --add-label v1.1.0
gh issue edit 302 --remove-label P1 --add-label P2
# 502: comment that the settings row moves to train 3 lane L6

# Fold into #469 (comment on #469 with the 4 remainders, then close each with a pointer)
# 478, 480: close as completed, remainder in #469
# 475, 477: comment only; they stay open for their desktop parts

# Closes: one approval for each
# 468, 470, 472, 533

# Train 3 manifest: a new issue with section 5, like #533
```

## 8. Applied (2026-12-13)

Owner answers: apply all 4 change groups; start train 3 (Eastside hardening); ship the Nia wheels branch first; try `phone-harness` in a local session.

- Labels: created `ready-for-agent`, `ready-for-human`, `needs-info`. Labeled #561 (bug, P0, v1.0.0, M2), #562 (bug, P1, v1.0.0, M2), #533 (infra). Milestone M2 on #462, #463, #464, #482, #488. #474 to P2 and v1.1.0; #302 to P2.
- State roles: `ready-for-agent` on #561, #519, #562, #473, #477, #475, #489, #483, #302, #502, #287, #288, #263, #265, #463, #464. `ready-for-human` on #469, #476, #20, #22, #116, #266, #373. `needs-info` on #21, #19.
- Agent briefs (comments) on #561, #519, #562, #473, #477, #475, #489, #483, #302. #287, #288, #263, #265, #463, #464 use the acceptance in the issue body.
- Rescope comments on #474, #302, #502. Fold comment on #469 (the remainders of #478, #480, #475, #477). Tool comments on #475, #302, #510, #507, #458, #484, #106, #469.
- Closed as completed, each with a reason: #468, #470, #472, #533, #478, #480. Open issues: 81 to 75.
- The Nia wheels branch: `feat/realistic-nia-wheels` is 932 commits behind `main`, and PR #550 put a different reviewed Nia on `main`. Second owner answer: park the branch, freeze train 3 on `main`. Lane L1 (#561) works on the reviewed Nia of PR #550. This docs PR carries only the research and triage notes, plus `2026-12-12-x-links-city-agents-and-skills.md` from that branch.
