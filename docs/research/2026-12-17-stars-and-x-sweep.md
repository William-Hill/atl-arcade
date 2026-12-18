# Research: GitHub stars and X likes sweep, 2026-12-17

- Date: 2026-12-17
- Asked by: William
- Scope: items that the owner starred or liked after the last sweep of 2026-12-12 (`2026-12-12-github-stars-sweep.md`, `2026-12-12-x-links-city-agents-and-skills.md`).
- Method:
  - GitHub: `gh api user/starred` with `starred_at`. 8 stars are after 2026-12-12 (2026-12-14 to 2026-12-17).
  - X: the owner signed in to X in the in-app browser. Claude read 197 posts from `x.com/i/history/likes`. The page does not show the like date, so Claude used the list order. The newest 149 posts are new. The next 48 posts (posted 2026-12-09 to 2026-12-12) are in the last sweep.
  - Claude read the README, the license, the releases and the last push of each candidate repo with `gh api`, and the X post pages for links.
  - Claude compared each find with the 87 open issues and `docs/triage/2026-12-12-backlog-audit.md`.
- Not done:
  - Claude did not install a tool, run code, download weights or spend credits.
  - Claude watched 4 post videos later, as still frames from the in-app browser: Handcraft, mesh-2-hair, Humanoit, and the AnyMove tip. The section "Post videos" gives the results. Claude did not listen to the sound of the videos.
- 7-day rule: AGENTS.md wants versions published at least 7 days ago. Today is 2026-12-17, so the limit date is 2026-12-10. The "Earliest use" column gives the first date that the newest version passes the rule.

## Summary

The sweep found 5 strong candidates. 4 of them are for the skater animation pipeline. 1 is for audio.

1. **Handcraft** gives 64 MIT hand animations in glTF. It matches the 7 open grab tickets that need a hand on a shin or a skate.
2. **sfx-kit** gives 320 CC0 sound effects with sync and level data. sfx-kit and AnyMove are the 2 candidates that pass the 7-day rule today.
3. **kimodo-mlx** runs NVIDIA Kimodo text-to-motion on Apple Silicon. This changes the 2026-12-12 "skip" verdict for Kimodo, which was Windows and NVIDIA only.
4. **AnyMove** fits a rig to joints read from a 2-view AI video. It needs an NVIDIA GPU, so it fits the cloud T4 lane.
5. **mesh-2-hair** is now public (MIT). The 2026-12-12 sweep had it as "watch, no repo".

Most new repos are less than 7 days old. Do not pin any of them before the date in the table.

## Ranked table

| Rank | Candidate | What it is | License | Version and date | Earliest use | Game area and ticket | Cost or risk | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | [kevintngo/handcraft](https://github.com/kevintngo/handcraft) | 64 hand animations at 60 fps, left and right, with finger layers and joint masks. glTF, Blender and Unreal files | MIT | No release. Created 2026-12-17 | 2026-12-24 | Skater animation: grab hands in #658, #659, #661, #662, #665, #669, #674; #107 | Retarget to the Nia and Marcus hand bones. The clips are for props (rope, ball), so use the grip poses, not the full clips | **Trial** after 2026-12-24 |
| 2 | [wyzowl/sfx-kit](https://github.com/wyzowl/sfx-kit) | 320 sound effects (whooshes, impacts, pops, risers) with data: use, length, sync point, level | CC0-1.0 | v1.0.0, 2026-10-19 | Now | Audio: #503 (beat-timed effect peaks), #596 (audio cues), landing and grind sounds | Low. Made for video and UI, so check each sound in the game mix. Record the source in a `provenance.json` | **Adopt** as a sound source |
| 3 | [ch1ppyone/kimodo-mlx](https://github.com/ch1ppyone/kimodo-mlx) | NVIDIA Kimodo 1.2 text-to-motion on Apple Silicon (MLX). BVH, NPZ, JSON export. Blender BVH extension | MIT code. Weights: NVIDIA Open Model License. Text encoder: Meta Llama 3 Community License. Blender extension: GPL-3.0 | v0.1.2, 2026-12-14 | 2026-12-21 | Skater animation: #586, #621 to #627 (dance clips), #510, #329 | 17.5 GB download. SOMA 77-joint skeleton needs a retarget to our rigs. Read the 2 weight licenses before any clip ships. Draft clips only; real skaters still review the moves (#595) | **Trial** after 2026-12-21, on the local Mac |
| 4 | [patch-gg/anymove](https://github.com/patch-gg/anymove) | One AI video with 2 views (front, side) → a joint reader per creature → rig fitted per frame → GLB | Apache-2.0 | Tag `examples-v1`, 2026-10-27. Last push 2026-11-13 | Now | Skater animation: #116, #586, #510, #631 | NVIDIA GPU with 12 GB (cloud T4 has 16 GB, #568). A fal key. About $3 a move. AI video of a skater must not copy a real person | **Trial** in the cloud T4 lane on 1 dance clip |
| 5 | [vibegameengine/mesh-2-hair](https://github.com/vibegameengine/mesh-2-hair) | A Tripo or Meshy hair mesh → strand groom with 5 zones, sculpt brushes, WebGPU physics, Alembic and GLB export | MIT | No release. Created 2026-12-14 | 2026-12-21 | Skater: #508 (hair as a bone chain), the Marcus groom | Strands are too heavy for phones. Use it to author the groom, then bake to cards and a bone chain. WebGPU only | **Trial** after 2026-12-21 (was "watch" on 2026-12-12) |
| 6 | [bakboem/ai-3d-character-pipeline](https://github.com/bakboem/ai-3d-character-pipeline) (`charpipe`) | Tripo Studio MCP → Blender rig refine → Meshopt GLB (about 1.1 MB). `align_bones.ts`, Mixamo T-to-A bake, 19 motion repair tools (`foot_ground`, `in-place`, `mirror`, `wrist-align`) | MIT | No release. Last push 2026-12-13 | Pin a commit of 2026-12-10 or older now; the head after 2026-12-20 | Skater: #510 (foot slide, ground contact), #458, #459, #507 | Some steps use Mixamo, which needs an Adobe account. Use the repair tools only | **Trial** the motion repair tools on 2 #510 clips |
| 7 | [Prithvi-Web/cinematic-city-blender](https://github.com/Prithvi-Web/cinematic-city-blender) | A 10 s 8K city film made only with code in Blender, a 15-chapter guide and a Claude Code skill | MIT | v1.0, 2026-12-16 | 2026-12-23 | Trailer spike #437 | Blender 5.3. Long renders. Its key rule: fix the camera, lens and sun before detail | **Trial** the skill for #437 after 2026-12-23 |
| 8 | [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) | 82 game dev skills (three.js included) with a router and a "Game Loop" playtest flow | Apache-2.0 | v3.0.1, 2026-12-14 | 2026-12-21 (or an older 2.x now) | Testing and Autopilot; three.js skills | We already have 15 three.js skills. Overlap is likely | **Watch.** Compare its three.js and playtest skills with `.claude/skills/` before any copy |
| 9 | [azakhary/humanoit](https://github.com/azakhary/humanoit) | Browser character editor: body and face sculpt, strand hair, sewn garments with cloth simulation, animation, MCP server | MIT code only. Character models and rig data use the Unreal Engine publisher terms. Body rig: Apache-2.0 (Meta Momentum) | No release. Created 2026-12-15 | 2026-12-22 | Skater: #507 (garments), #506, #448 | Same MetaHuman content risk as #506 (see PR #412). Companion app must run locally | **Watch.** Read its garment code for #507. Ship no exported character |
| 10 | [directed-games/charbaby](https://github.com/directed-games/charbaby) | Reference photos → rigged, textured, realistic character. Three.js/WebGPU, Blender and Unreal output | MIT code. CC0 base meshes (MPFB2) | No release. Last push 2026-12-15 | 2026-12-22 | Skater: #448, #506 | Work in progress: no stage passed a human visual review. CUDA for the face fit | **Watch.** It is a CC0 path that avoids the MetaHuman terms |
| 11 | [portons/blueprintbin](https://github.com/portons/blueprintbin) | Guides to game-engine techniques, each tied to pinned lines of open-source code. Also an MCP server | MIT | No release. Created 2026-12-13 | 2026-12-20 | Performance: #486, #494, #496 | 20 stars. Small catalog | **Watch** |
| 12 | [Sandflow-ai/sand3d](https://github.com/Sandflow-ai/sand3d) and the Dust models (arXiv 2612.20963) | Small open models (2B to 9B) that write 3D assets as Python code | sand3d: Apache-2.0. Dust weights: research license (a reply says no commercial use; Claude did not read the license) | 2026-12-15 | 2026-12-22 | Atlanta city model: props, #115 | Weights may forbid commercial use. Our facade kit already builds assets in code | **Watch** |

## 1. GitHub stars (8 after 2026-12-12)

| Starred | Repo | Verdict |
|---|---|---|
| 2026-12-17 | Prithvi-Web/cinematic-city-blender | Rank 7 |
| 2026-12-17 | jordan-gibbs/QuasiRay | Skip (see below) |
| 2026-12-17 | azakhary/humanoit | Rank 9 |
| 2026-12-16 | midudev/midulive | Skip |
| 2026-12-16 | bakboem/ai-3d-character-pipeline | Rank 6 |
| 2026-12-15 | vibegameengine/mesh-2-hair | Rank 5 |
| 2026-12-15 | coder/coder | Skip |
| 2026-12-14 | ch1ppyone/kimodo-mlx | Rank 3 |

### Changes to the 2026-12-12 verdicts

- Kimodo: the 2026-12-12 sweep skipped `toyxyz-motion-ai-tool` because it needs Windows and an NVIDIA GPU. `kimodo-mlx` runs the same Kimodo 1.2 checkpoints on a Mac. The verdict for Kimodo moves from "skip" to "trial".
- Tripo mesh-to-hair (X8): it is now public as `mesh-2-hair`. The verdict moves from "watch" to "trial".
- Re-checks from the last sweep, scheduled after this report date:
  - `EL4CTEO/blender-skills` v2.0.0: scheduled for 2026-12-18, when it passes the 7-day rule.
  - `nedo-web-sim` 0.6.1: scheduled for 2026-12-19, when it passes the 7-day rule.

## 2. X likes (149 new posts, posted 2026-12-12 to 2026-12-17)

About 110 of the 149 posts are not about tools: sports analytics, events, hiring, prompts, and model news. The tools from the posts are in the ranked table:

| Post | Tool | Rank |
|---|---|---|
| @kevin_t_ngo, 2026-12-16 | Handcraft | 1 |
| @shuixingji1207, 2026-12-15 | sfx-kit | 2 |
| @pwnies, 2026-12-13 | AnyMove | 4 |
| @ptb_games, 2026-12-14 and 2026-12-15 | mesh-2-hair | 5 |
| @icebakbum, 2026-12-13 | charpipe | 6 |
| @AKhomssi, 2026-12-16 | awesome-gamedev-agent-skills | 8 |
| @azakhary, 2026-12-15 and 2026-12-16 | Humanoit | 9 |
| @jgrebski, 2026-12-14 | charbaby | 10 |
| @mosesbabychrist, 2026-12-13 | Blueprint Bin | 11 |
| @Sandflow_ai and @ThiboNeveu, 2026-12-15 | Dust, sand3d | 12 |

Techniques from the posts with no code to adopt:

- @pvncher (2026-12-15): give the agent a list of known costs (per-pixel shading, overdraw, GPU culling, allocations) and ask it to fix each one. Use this list as a checklist in #476 and #493.
- @CamilaQuirinoMH (2026-12-16): OSM buildings in Blender with the Blosm add-on, then Geometry Nodes facade generators. Our pipeline does the same job in JavaScript (`facade-kit.js`). No change.
- @jaredpalmer (2026-12-14): Devin trained a small motion model on a T4 overnight for a freeskiing game. No code was shared. It shows that the cloud T4 can train a small model, which supports the AnyMove trial.

## Skipped items

- `jordan-gibbs/QuasiRay` (MIT): needs `WebGPURenderer` and Three.js r187. The game uses WebGL and r186.1, and must run on phones.
- `midudev/midulive` (GPL-3.0): a live-stream app for macOS. Not for the game.
- `coder/coder` (AGPL-3.0): developer environments. Not for the game.
- `PostHog/tastelab`: the repo has no license, so we cannot use it.
- `NVIDIA/AutoFA` (license "Other", v0.1.0 of 2026-11-26): finds failure patterns in agent traces. Autopilot already reports its failures. Read the license first if the need comes.
- Barkley Hurdle Motion (@tokufxug): a demo with no code. It uses Ultralytics, which is AGPL-3.0.
- caramel-2 voice model (@naklecha via @WrongNebula): a preview with no public weights or license.
- Weftbox (@llennoco22): a Blender garment add-on that is not released.
- Voyager Cloud (@anvisha via @svpino): a paid cloud service for Blender and Unreal. Our cloud T4 lane covers this.
- GAME.md (@PJaccetturo), the game vocabulary lists (@ziwenxu_, @kewangx), the repo lists (@0xKense1, @0xnoonez, @Gal1an0, @JakerJoe1): prompt files and lists. `AGENTS.md` covers our rules. Claude checked the repos in the lists that match an open ticket.
- Unreal Engine items (Apple Silicon UE 5.9, AgentEditor, UEFN material skill, face rig workshop, Ezio EyeCast, MetaHuman blendshape plugin, openGroom for Houdini): the game runs in a browser.
- MengTo tutorial (@MengTo, 2026-12-16): the 2026-12-12 links report says that `MengTo/Skills` is already done. No new release changes the verdict.
- Recreations of characters from commercial games (@rewind02): not permitted.
- YC Astra Games gallery, the Jane Street Socratic tutor skill, evals guides, Gemini deep research skill, Paperclip: not for the game.
- EPIC cloth tangle research (@cutetoxicguy): research with no code.

## Recommended order

1. Use sfx-kit now. Pick the landing, grind and pop sounds for #503. Add a `provenance.json` with the source and the CC0 license.
2. On 2026-12-21, run kimodo-mlx on the local Mac for 2 dance clips of #621 to #627. Compare them with the current clips on the blind scorecard.
3. Run AnyMove on the cloud T4 for 1 ATL Rydin clip (#586). Compare it with the kimodo-mlx clip.
4. On 2026-12-24, retarget the Handcraft grip poses to Nia and fix the grab hands in #662 and #665 first.
5. Run the charpipe `foot_ground` tool on 2 clips of #510.
6. Give mesh-2-hair to the Devin lane for #508 after 2026-12-21.

## Post videos

| Post | Length | What the video shows |
|---|---|---|
| Handcraft (@kevin_t_ngo) | 0:42 | 64 motions for both hands on a robot hand rig: a pencil grip, a pull on a brake lever, a climb and recover, a move over a ledge edge, finger drumming, and a catch. The post tells an agent to adapt the motions to the rig of a character. |
| mesh-2-hair (@ptb_games) | 1:23 | A Three.js app in the browser. It imports a textured head mesh, the user marks the hair parts, and the tool makes hair strands that take their color from the texture. The output is strands, not game hair cards. |
| Humanoit (@azakhary) | 1:16 | A character editor in the browser: realistic hands, skin, eyes, hair, cloth, and a face. The look is realistic, not cel-shaded. |
| AnyMove tip (@pwnies) | 0:15 and 0:06 | A video model renders the character from the front and the side. AnyMove reads the 2 views and gives a bone motion. Its viewer marks each joint "Both views agree" or "No paired measurement". |

The charpipe post has an image and no video.

## Tickets

- #685 Handcraft hand poses for the grab tricks.
- #686 AnyMove spike in the cloud.
- #687 kimodo-mlx spike, with a license review first.
- #688 mesh-2-hair for the hair bone chain.
- #689 charpipe motion repair spike.
- #690 cinematic-city trailer camera paths.
- #691 Watch list, to check on 2027-01-15.
- PR #684 adds 4 sfx-kit sounds as beat accents for #503.

## Not verified

- The full text of the NVIDIA Open Model License and the Meta Llama 3 Community License for kimodo-mlx output in a commercial browser game.
- The Dust weight license. A reply on X says it forbids commercial use.
- Whether the sfx-kit sounds are AI-generated. The README says "original".
- Whether the Handcraft hand rig maps to the Nia and Marcus finger bones.
- Whether AnyMove can train its joint reader in the 16 GB of the T4.
- The post videos of sfx-kit, Dust, Barkley Hurdle, Voyager, and the other skipped items.

## Sources

- GitHub repos: the links in the ranked table and in section 1.
- X posts: kevin_t_ngo 2133386894805475346, shuixingji1207 2132738638601699537, pwnies 2132017162223251689, ptb_games 2132557518861631700, icebakbum 2132171828957511966, AKhomssi 2133255334353309738, azakhary 2133222828396724334, jgrebski 2132579816498925906, mosesbabychrist 2132331580542820789, Sandflow_ai 2132808165926285680, tokufxug 2133384826132774913, llennoco22 2132436004036616442, svpino 2133635269484327006, pvncher 2132941147471253768.
- Dust paper: https://arxiv.org/abs/2612.20963
