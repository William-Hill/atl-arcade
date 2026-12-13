# Backlog audit, 2026-12-08

Source: `gh issue list` and `gh pr list` on 2026-12-08, `origin/main` at `6e236b5c`. 83 open issues, 8 open pull requests.
Version scheme: labels `v1.0.0` and `v1.1.0` (last tag `v0.9.0`). This audit keeps that scheme.

**Limit of this audit.** A status of `partial` or `verify` comes from pull request text and commit messages. No person or agent checked each acceptance item against the code. Do that check before a close.

## 1. What shipped after the last audit (2026-11-12)

- Eastside zones 1, 3, 7 in PBR: PR #497 (2026-12-06). Zones 2, 4, 5: PR #498 (2026-12-06).
- Populated PBR budgets: PR #499. Frame stalls at Ponce and Freedom Parkway: PR #500 (2026-12-08).
- Zone 6 (Inman Village and Lake Avenue east blocks) is not integrated. The trail passes in that band are in `docs/decisions.md` (Montag, Inman Way, Inman Village Curve, Ladybird Grove), but no zone 6 report exists.
- The realistic Nia with spinning wheels (`b050f969`) is only on `feat/realistic-nia-wheels`. That branch is 5 commits ahead of `main` and 871 behind.
- The MetaHuman wrap of Nia exists as 2 open spikes: PR #412 (cost PASS, license allowed) and PR #416 (conform PASS, cost PASS, look FAIL).

## 2. Open pull requests

| PR | Age | State | Verdict |
|---|---|---|---|
| #466 clip into trees, lamps, cars, walls (#286) | 6 days | checks pass, no review | review, then merge |
| #465 facade rule file (#318) | 6 days | checks pass, no review | review, then merge |
| #460 capture mode | 6 days | checks pass, no review | review, then merge |
| #461 intro reveal (stacked on #460) | 6 days | mergeable | merge after #460 |
| #430 facade kit tests in `beforeAll` | 10 days | checks pass | merge (20 lines) |
| #412 MetaHuman spike 1 | 11 days | conflicts | owner decision (section 6, D1) |
| #416 MetaHuman spike 2 (stacked on #412) | 11 days | mergeable | owner decision (section 6, D1) |
| #316 GVHMR video mocap (draft) | 16 days | no checks | keep as draft for #116 |

## 3. Issues by train

Status: `open`, `partial`, `verify` (likely done, check the acceptance), `human` (needs the owner or a real person).

### Train A: Eastside finish (v1.0.0)

| # | Title (short) | P | Status | Verdict |
|---|---|---|---|---|
| 14 | M1-04 skate objects on real features | P1 | open | keep. First in the train. The Ponce block has no ledge and no ramp. |
| 18 | M2-01 full neighborhood, 5 to 10 landmarks | P1 | partial | keep. Zone 6 and the 25 MB load check remain. |
| 473 | Ralph McGill south landing, Willoughby | P1 | verify | PR #497 zone 3 covers it. Check 3 acceptance items, then close. |
| 475 | Approach loading pilot | P1 | partial | PR #498 streams by proximity. The failed-load test and the phone comparison remain. |
| 477 | Ponce-to-Krog continuity | P1 | partial | Matched ride of 2.05 km is done. Keep until zone 6 lands. |
| 484 | Bridge and trail depth seams | P1 | open | keep |
| 487 | Phone and distant meshes, Ralph McGill | P1 | open | keep |
| 489 | Spread detail activation across frames | P1 | verify | PR #500 spreads texture uploads. Check the p95 record, then close or rescope. |
| 476 | Rank phone bottlenecks | P1 | partial | Laptop profiles exist (#499, #500). A physical phone remains (#469). |
| 483 | Keep NPCs clear of the Willoughby line | P1 | open | keep |
| 286 | Skater clips into props | P2 | open | PR #466 closes it |
| 318 | Facade rule file | P1 | open | PR #465 closes it |
| 435 | Style files for hero streets | P1 | open | keep, after #318 |
| 485, 486, 488, 490, 491, 493, 494, 496 | Pilot budgets and checks | P2 | open | keep. Do each only if its measure fails. |
| 287, 288 | Car LOD1, far tree cards | P2 | verify | Written before the PBR remodel. Check that each fault still shows. |
| 106 | Neighborhood material sets and murals | P1 | partial | PBR kits shipped. Rescope to murals only. |
| 319, 436 | Street cross-sections, roof colors | P2 | open | keep |
| 92 | Landmark prompt template | P2 | verify | The zone method replaces it. Close candidate. |
| 114 | Style frames | P2 | verify | `docs/art-direction-pbr.md` exists. Close candidate. |
| 115 | Generated props, signs, murals | P2 | open | keep |
| 437 | Trailer spike | P2 | open | keep, after PR #460 |

### Train B: Skate feel and effects (v1.0.0)

| # | Title (short) | P | Status | Verdict |
|---|---|---|---|---|
| 467 | Epic: Ponce feel, systems, phone | P1 | epic | keep |
| 468, 470 | Ponce playtests | P0 | open | keep. Autopilot evidence is the gate (owner rule). |
| 469 | Physical-phone baseline | P0 | human | owner only |
| 471, 472, 474, 478, 479, 480, 481 | Ponce feel and verification | P1 | open | keep |
| 482 | Style input forgiveness | P2 | open | keep, v1.1.0 |
| 492 | Cap and reuse effect emitters | P2 | open | fold into N1 as its budget rule |
| 495 | Effect and outline overdraw on phones | P2 | open | fold into N1 as its budget rule |
| 411 | Cinematic camera shots | none | open | add `P2`, `v1.1.0` |
| 118 | World moves on the beat | P2 | open | keep, v1.1.0. N3 is its first step. |

### Train C: Characters and animation (v1.0.0 and v1.1.0)

| # | Title (short) | P | Status | Verdict |
|---|---|---|---|---|
| 458, 459 | Nia and Marcus stretch | P2 | open | keep. N4 and N6 feed them. |
| 448 | Turnaround views for the realistic Nia | P2 | open | keep. Input to N6. |
| 449 | Smart Mesh P2.0 against H3.5 | P2 | open | superseded by N6 if the owner selects the wrap route (D1) |
| 451 | Blind clip scorecard | P2 | partial | Baseline merged. 26 clips are below the bar of 5. No follow-up issue exists: N10. |
| 329 | 10 new trick clips | P1 | verify | PR #400 merged the clips. Check the clip table, then close. |
| 107 | Clip blends, slide and bonk, foot IK | P1 | partial | Blends and `src/render/foot-ik.js` shipped. Check the slide and bonk clips. |
| 317 | Physics pass follow-ups | P2 | open | fold into N4 (same Blender run) |
| 117 | Cascadeur polish | P2 | partial | Codex ran it on the Mac (2026-12-01 to 12-03). Add the results. Rescope: Mac only, Indie license. |
| 116 | Mocap of Atlanta skaters | P0 | human | keep. PR #316 is its draft tool. |
| 452 | Skater select 3D stage | P2 | open | keep, v1.1.0 |

### Train D: Release gates and front end (owner or human)

| # | Title (short) | P | Verdict |
|---|---|---|---|
| 22 | Cultural and political review | P0 | human |
| 20 | Music with written licenses | P0 | human |
| 259 | WCAG 2.1 AA | P0 | keep. An agent can do the check and the text page. |
| 266 | Five cold-start playtests | P1 | human |
| 298, 223 | Epics: intro graphics, landmark discovery | P0 | keep |
| 302, 263, 265, 373, 462, 463, 464 | Menu, rewards, guide, share card, intro items | P1/P2 | keep. #373 needs `v1.0.0`. |
| 19, 21 | Rink finale, leaderboard | P1 | keep |
| 93, 109, 320, 321, 408 | v1.1.0 items | P2 | keep |

## 4. Cross-item analysis

- **Overlap.** #492 and #495 are the budget half of the new effects ticket N1. #449 and PRs #412/#416 are 3 answers to one question (the mesh route for Nia). #317 and N4 use the same Blender run.
- **Stale or done.** Close candidates after a check: #473, #489, #329, #92, #114. Fault check: #287, #288.
- **Epic coverage.** #467 has 30 children, all open, created 2026-12-04, with no comment on any of them. PRs #497 to #500 did part of that work with no issue link.
- **Sequence.** #14 comes first (roadmap, step 2). #318 (PR #465) comes before #435. N4 comes before N5, N10, #458, #459. D1 comes before N6, N7, N8. #469 (a real phone) gates each phone budget ticket.

## 5. New tickets (proposed)

| ID | Title | Labels | Acceptance (short) |
|---|---|---|---|
| N1 | Grind sparks, carve sparks, and skate trails | gameplay, enhancement, P1, v1.0.0 | Pooled in `src/render/effects/`, inside `FX.burst.max`. Off on the low tier, reduced on the phone tier, off with reduced motion. Playwright screenshots of a grind and a carve. Includes #492 and #495. |
| N2 | Hit-stop on trick peaks and stepped effect time (12 fps) | gameplay, enhancement, P2, v1.0.0 | Effects step at `floor(t * 12) / 12`. Skate input stays continuous. Vitest on the pure clock. |
| N3 | Beat-timed effect peaks and onomatopoeia sprites | gameplay, design, P2, v1.1.0 | Peak frame lands on the beat. Words pass the banned word list. First step of #118. |
| N4 | Blender pass: joint limits and the ankle and wheel flip gate | art-pipeline, P1, v1.0.0 | `scripts/blender/skater_physics_pass.py` fails a clip on a flip or a limit break. Runs headless. Includes #317. |
| N5 | Stepped clips on twos and beat retime in the Blender bake | art-pipeline, prototype, P2, v1.1.0 | 2 trick clips each in smooth and stepped form. Blind scorecard compares them. |
| N6 | Nia from a Tripo sculpt wrapped on a donor mesh | art-pipeline, prototype, P1, v1.0.0 | Starts from PR #416 (look FAIL). Fix the look. Run the 8 base clips. Compare with the shipped Nia in Playwright. Needs D1. |
| N7 | Garments as separate meshes on one common body, cloth baked to bones | art-pipeline, P2, v1.1.0 | 1 jacket fits Nia and Marcus with no edit. After N6. |
| N8 | Hair as a bone chain with baked or runtime follow-through | art-pipeline, P2, v1.1.0 | Hair does not touch the body. After N6. |
| N9 | Zone 6: Inman Village and Lake Avenue east blocks in PBR | art-pipeline, data, P1, v1.0.0 | Same done rule as zones 1 to 5 and 7 in the world roadmap. |
| N10 | Fix the clips below the bar of 5 on the scorecard (#451) | art-pipeline, P1, v1.0.0 | One issue with a checklist of the 26 clips. After N4. |

## 6. Owner decisions

- **D1. Mesh route for the skaters.** PR #416 already wraps a MetaHuman onto a bare Tripo Nia. That is the method in the Tripo H3.5 video, with a donor that the license permits in a Three.js game. Recommended: continue #416 as N6, and close #449.
- **D2. The realistic Nia with wheels.** It is not on `main`. Recommended: decide after N6, because N6 can replace that mesh.
- **D3. Hosted CI.** Each push to a pull request starts a Vercel preview and a smoke run (`.github/workflows/deploy-vercel.yml`). A train with 5 open pull requests starts that for each push.

## 7. Train plan

No local delivery adapter exists in this repository (no `ship-local` skill, no delivery document). The first step of a train is to write one: `npm test`, `npm run build`, the Playwright subset for the changed area, and `npm run perf:check`.

**Train 1 (proposed freeze).** Base: `origin/main` at `6e236b5c`.

| Lane | Ticket | Owns | Where |
|---|---|---|---|
| 0 | PRs #430, #465, #466, #460, #461 | review and merge, in this order | coordinator |
| 1 | N1 (+ #492, #495) | `src/render/effects/` | cloud |
| 2 | #14 | placement script, `levels/beltline-eastside/` skate data | cloud |
| 3 | #484, #490 | `src/render/geo-view.js`, overlay loader | cloud |
| 4 | N4 (+ #317) | `scripts/blender/` | cloud (Blender headless) |
| 5 | N9 zone 6 | zone 6 Blender source, exports, evidence | Mac. The zone 7 script needed Blender 5.3; Blender 5.2.4 crashed. |

`src/main.js` has one owner at a time: the coordinator applies each lane's hook.

Not in train 1: N6 (needs D1), #469 and each ticket that it gates, the human gates in train D.

## 8. Proposed changes (none applied)

```bash
# Labels
gh issue edit 411 --add-label P2 --add-label v1.1.0
gh issue edit 373 --add-label v1.0.0
# Comments (status notes, no close)
gh issue comment 473 --body "PR #497 (zone 3) covers this. Check the 3 acceptance items before a close."
gh issue comment 489 --body "PR #500 spreads texture uploads. Check the p95 record before a close."
gh issue comment 475 --body "PR #498 streams the art by proximity. The failed-load test and the phone comparison remain."
gh issue comment 18  --body "Zones 1 to 5 and 7 are on main (#497, #498). Zone 6 and the 25 MB load check remain."
gh issue comment 117 --body "Codex ran Cascadeur on the Mac, 2026-12-01 to 12-03: push good, coast replaced, jump rejected, landing no gain."
# Closes: one approval for each, after its check
# 473, 489, 329, 92, 114, 449 (449 only after D1)
```

## 9. Result of the check (2026-12-08, code and reports only, no test run)

| # | Verdict | What remains |
|---|---|---|
| 473 | partial | Acceptance item 2: slope, normals, coplanar and duplicate face checks |
| 489 | partial | Timings by stage, p95 frames, collision during partial activation |
| 329 | partial | Review by a real skater; `dance_atlrydin` is in no GLB |
| 114 | partial | The owner selects the style frames |
| 287, 288 | open | The fault is still in the code |
| 92 | obsolete | Close candidate; the zone scripts replaced the template |

No candidate is complete. Only #92 and #449 stay as close candidates.

## 10. Applied on 2026-12-08

Issues #501 to #510 created (N1 to N10 in order). Labels on #411 and #373. Status comments on #18, #92, #114, #117, #287, #288, #317, #329, #449, #473, #475, #489, #492, #495. PR #430 merged. Owner decision D1: continue PR #416 (#506).

Closed on 2026-12-08 with owner approval: #92 (obsolete), #449 (superseded by #506). Reviews of PRs #460, #461, #465, #466: FIX FIRST (rebase on main, then the medium findings).
