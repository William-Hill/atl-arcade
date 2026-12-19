# Research: GitHub stars and X likes sweep, 2026-12-19

- Date: 2026-12-19
- Asked by: William
- Scope: items that the owner starred or liked after the sweep of 2026-12-17 (`2026-12-17-stars-and-x-sweep.md`), and the re-checks that are now due.
- Method:
  - GitHub: `gh api user/starred` with `starred_at`, at 15:04 UTC.
  - X: the owner signed in to X in the in-app browser. Claude read `x.com/i/history/likes` from the top. The page does not show the like date. 33 posts are above the first post that the last report cites (@svpino). A few of the 33 can be in the last sweep, for example the YC Astra Games gallery.
  - Claude read the README, the license, the releases and the commits of each candidate with `gh api`. A subagent read the 2 OpenAI guides.
- Not done: Claude did not install a tool, run code, spend credits or watch the post videos.
- 7-day rule: the limit date is 2026-12-12. The "Earliest use" column gives the first date that the version passes the rule.

## Summary

This is a small sweep. There are 0 new stars, and the new likes name 1 new tool for the game pipeline: Angelo 3.0. The useful results are updates to tools that we already track.

1. **mesh-2-hair** now exports hair cards. #688 says that the output is strands only, so #688 can drop its manual conversion step if the cards are good.
2. **Angelo 3.0** adds planted-foot locks, knee-pop repair and garment tools to a Blender fork. These match #510, #458, #459 and #507.
3. **blender-skills v2.0.0** passes the 7-day rule. The 2026-12-12 report recommends 3 of its skills. They are not in this repo or in the user skills folder.

## Ranked table

| Rank | Candidate | What is new | License | Version and date | Earliest use | Ticket | Cost or risk | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | [vibegameengine/mesh-2-hair](https://github.com/vibegameengine/mesh-2-hair) | Hair cards export and preview | MIT | Commit `2d76354a`, 2026-12-16 22:42 UTC | 2026-12-23 for `2d76354a` | #688, #508 | No release, so pin the commit. The exporter is 3 days old. The head commit `c60789fc` (2026-12-18) adds a submodule that Claude did not review | **Trial** `2d76354a` on 2026-12-23, not an older commit on 2026-12-21 |
| 2 | [Angelo](https://github.com/call-me-sensei-app/angelo) | Blender 5.3.1 fork. Knee-pop repair that keeps planted feet locked, root motion match, layered garments, 2D patterns with GPU cloth, hair mesh to cards, cage bake, LODs | GPL-3.0 or later for the program | 3.0.0, 2026-12-17 | 2026-12-24 | #510, #458, #459, #507 | The owner has 2.1.0 in `/Applications`. The feature claims come from the author | **Trial** on 2 clips of #510, next to the charpipe tools of #689 |
| 3 | [EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills) | Interchange QA, rig checks, camera framing | MIT | v2.0.0, 2026-12-11. v2.1.1, 2026-12-16 | v2.0.0 now. v2.1.1 on 2026-12-23 | #458, #459, #510 | v2.1.0 moves Interchange QA into Export Pipelines, so the skill names change | **Adopt** the 3 skills of the 2026-12-12 report at v2.0.0 |
| 4 | OpenAI game guides ([Void Explorer](https://developers.openai.com/blog/how-to-build-games-with-astra), [Afterlight](https://developers.openai.com/blog/building-afterlight-with-astra)) | Techniques for Three.js games that agents build and test | Articles, no code license | No date on the pages | Now | #692, #694, #487, #493, #494 | No phone numbers. The Void Explorer timings come from software rendering | **Use the ideas** (see below) |
| 5 | [nedo-web-sim](https://github.com/scottstts/NeDO-Web-Sim) | 0.6.1 passes the 7-day rule | Apache-2.0 | 0.6.1, 2026-12-12 15:20 UTC | Now | #507 | WebGPU, desktop only | **No change**: a spike on desktop only |
| 6 | [azakhary/humanoit](https://github.com/azakhary/humanoit) | v1.1: foot anatomy, and 12 agent skills (hair, clothing, hands, Tripo fit) | MIT for code and docs. Character models use the Unreal publisher terms. Photo hair (SAFE-Hair) is noncommercial research only | v1.1, 2026-12-18 | 2026-12-25 | #506, #507, #691 | Mixed asset licenses. Some local packages have no redistribution right | **Watch.** Read the clothing and Tripo skills as method notes. Ship no export |
| 7 | [NVIDIA/NOCA](https://github.com/NVIDIA/NOCA) | Computer-use agent for desktop, browser and terminal on a separate machine | Apache-2.0 | v0.0.1, 2026-12-16 | 2026-12-23 | None | An experimental research toolkit. It needs a VM, a sandbox and a model endpoint | **Skip.** Autopilot already plays the game |

## 1. GitHub stars

0 new stars. The newest star is `Prithvi-Web/cinematic-city-blender` (2026-12-17 13:28 UTC), which is in the last report.

## 2. Ideas from the OpenAI game guides

| Idea | What we have | Where to use it |
|---|---|---|
| Fixed test scenes plus separate "journey" tests that use the real controls and record state over time | `window.__atl`, Playwright specs and Autopilot | #692 and #694: a journey test along the trail that records speed and each head-on stop |
| A screenshot as a bug report, with the position and the view direction, then the same movement after the fix | Autopilot logs the position | #692: replay the 19 stops from their recorded positions |
| Select detail by the size on the screen | `THREE.LOD` with distance | #487, #494: compare the two methods on the Ralph McGill pilot |
| Bake the indirect light offline into lightmaps and light probes. The browser does only the view-dependent part | `pbr-ground.js` has a ground light map | #493: an option if the facade shader cost is too high on phones. A bake adds download bytes, so check the #561 caps |
| A cap on the render resolution | `pixelRatioFor` has a cap for each tier | No change |

## 3. X likes

| Post | Subject | Result |
|---|---|---|
| @juminoz, 2026-12-18 | Angelo 3.0 | Rank 2 |
| @dabit3, 2026-12-18 | Resource list for realistic browser games | Rank 4 |
| @azakhary, 2026-12-18 | Humanoit 1.1 | Rank 6 |
| @ThinkersLens, 2026-12-19 | NVIDIA NOCA | Rank 7 |
| @xikhar, 2026-12-18 | Tripo mesh fitted to a MetaHuman in Unreal, from a character concept | No code. It uses the same method as #506. It does not solve the look failure of #506 |
| @addyosmani, 2026-12-18 | Article: tests for coding agents (one step, clear pass or fail, deterministic, fast) | No tool. It supports the fix of the failing specs (#519, #697 to #704) before new gates |
| @kostyniuk00, 2026-12-18 | Prompt: replace agent text with lints, types and tests | Low value now: `AGENTS.md` has 33 lines. One candidate is a lint for the rule that `src/` and `prototypes/` do not import each other |
| @GrantSlatton, 2026-12-17 | Prompt: list the workarounds for one deeper problem in the code | Optional. Not tied to a ticket |

Skipped, not for the game: RaySynapse (@Dimillian, a C++ renderer), Capy Swarms (@capydotai), general prompts (@mattshumer_, @nateberkopec, @timourxyz, @hnshah), evals guides (@aparnadhinak, @BHolmesDev), the graphics vocabulary list (@usfadd; the last sweep skipped similar lists), the Tripo credits giveaway (@AikoDai_), and the sports, hiring, event, course, deal and humor posts.

## Re-checks of earlier candidates

| Candidate | State on 2026-12-19 |
|---|---|
| Handcraft (#685) | No new push since 2026-12-17. The date 2026-12-24 is correct |
| kimodo-mlx (#687) | No new release. v0.1.2 passes on 2026-12-21 |
| AnyMove (#686) | No change |
| charpipe (#689) | No new push since 2026-12-13. The head passes on 2026-12-20 |
| cinematic-city-blender (#690) | No change. v1.0 passes on 2026-12-23 |
| sand3d (#691) | v1.8.0 on 2026-12-18. Stay on watch |
| awesome-gamedev-agent-skills, charbaby, blueprintbin (#691) | No new release. Stay on watch |

## Recommended order

1. Now: install `blender-interchange-qa`, `blender-character-rigging` and `blender-stylized-npr` at v2.0.0. Run Interchange QA on the Nia GLB.
2. 2026-12-23: run mesh-2-hair at `2d76354a` for #688 and test the hair cards export first.
3. 2026-12-24: update Angelo to 3.0.0 and repair 2 clips of #510. Compare the result with charpipe (#689) on the blind scorecard.

The P0 work does not need a new tool: #692, #519 and the T4 suite of #564 come first.

## Not verified

- Whether the mesh-2-hair cards meet the limits of #688 (1 draw call or fewer for each character, the phone triangle budget).
- Whether the Angelo foot lock works on our rigs, and whether a `.blend` file from Angelo opens in stock Blender with no loss.
- The license of the Angelo program is GPL. Claude did not find a term that covers exported assets, and did not do a legal review.
- The post videos, and the dates of the OpenAI guides.

## Sources

- GitHub repos and guides: the links in the ranked table.
- X posts: juminoz 2133797118527918484, dabit3 2133968616542326813, azakhary 2133998121222836352, ThinkersLens 2134205421871354015, xikhar 2133849848478847445, addyosmani 2133821323004760171, kostyniuk00 2134001238177939492, GrantSlatton 2133592681939173458.
