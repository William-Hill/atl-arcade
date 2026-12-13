# Research: 7 links on city models, characters, and Three.js skills

- Date: 2026-12-12
- Asked by: William
- Method:
  - Claude read the 5 X posts through the public fxtwitter API.
  - Claude read the arXiv abstract and the 2 project pages (NYC agents, MetroMesh).
  - Claude read 5 GitHub repos through `gh api`: metadata, file trees, READMEs, and the main `SKILL.md` files.
  - Claude compared the findings with `src/level/geo/`, `src/render/`, `.claude/skills/`, and the 2026-11-28 and 2026-11-29 research.
- Not done: Claude did not watch the post videos. Claude did not install a skill or run any code. No credits were spent. The `t.co/WdGV49ooYQ` link goes to the NYC agents project page (link 7 = link 5 = link 6).

## Summary

| # | Link | What it is | Verdict |
|---|---|---|---|
| 5, 6, 7 | Building New York City with Agents (Stanford, Google), arXiv 2612.07444 | Coding agents write one executable program per real building, from map + photos + web facts | **Copy the method into #435.** No code released |
| 3 | MetroMesh (KAIST, NAVER), arXiv 2612.13005 | A few aerial photos → a textured city mesh at metric scale | Skip for the game. Watch |
| 4 | majidmanzarpour/threejs-game-skills | 10 Three.js game skills: director, graphics, VFX, UI, QA, profiler, Tripo, Gemini, ElevenLabs | **Adopt 3 in part:** visual scorecard, canvas inspector, debug profiler |
| 2 | MengTo tutorial post | A 27-min video plus 4 skill repos. Only 2 matter: `dream-loop` and `blender-skills` | **Adopt `blender-skills` in part.** Try `dream-loop` once |
| 1 | softpoo culling post | A prompt for portal culling of enterable buildings | **Later, for the Rink level.** Not for the outdoor levels |

Main result: the NYC agents paper is the best match for our open issue #435 (per-building style files and kit scripts). It adds 3 parts that #435 does not have: a level hierarchy for each building, automatic verifier checks, and "harness evolving" to make the work cheap at city scale.

## 1. Building New York City with Agents (links 5, 6, 7)

- Source: https://arxiv.org/abs/2612.07444, https://kyleleey.github.io/city_agent_web/. Authors from Stanford, Google Research, and Google DeepMind.
- Code: the project page links only the paper. Claude found no code repository on 2026-12-12.
- Input: a building map location. Output: an executable `building.py`, compiled to a URDF with meshes. Each part has a name. Doors and windows sit on real joints.

### The method

1. **Evidence.** The harness collects the footprint, OSM tags (height, levels, roof shape), aerial images, posed street views, and web facts with quotes. The agent vets each image. Example: it rejects a construction photo.
2. **Coarse spec.** The map gives a draft. The agent revises it from the photos and facts.
   - L0: the site.
   - L1: the vertical mass zones.
   - L2: the storey bands.
   - Example (Flatiron): 22 storeys became 21, and 1 band became 13 bands, from a cited landmark report.
3. **Program and verify.** The agent writes the building with a hierarchical SDK, in rounds.
   - L3: the facade system (rhythm of windows and bays).
   - L4: element families (cornice, arcade, kiosk).
   - L5: shapes (an arch with a keystone).
   - Each round runs a compile check, a geometry check (for example a floating part 6.9 m from the plan), and a visual check against a reference photo in the same pose.
4. **Harness evolving.** Strong runs from a frontier model on a few buildings are distilled into tested skill functions. A cheap model then uses those functions for the whole district.

### Use for Skate ATL

Our pipeline already has L0 to L2: `building-sources.js`, `extrude.js`, `roof-plan.js`, and the LiDAR heights from #434. `facade-kit.js` is a fixed L3/L4 kit. The paper shows how to make #435 scale.

1. Keep one spec file per hero building, as #435 plans. Add the paper's fields: the evidence list with sources, and a reason for each change from the map draft.
2. Give the agent our facade kit as the SDK. Write the hero buildings as short kit programs, not as free meshes.
3. Add the 3 verifier checks to the bake:
   - The program compiles.
   - No part floats off the footprint, and the height matches the LiDAR height within a tolerance.
   - A Playwright screenshot from a street pose, next to a cleared reference photo, for a reviewer.
4. Use harness evolving for cost. Run a strong model on 5 to 10 Ponce and Krog buildings. Promote the repeated parts into tested kit functions in `facade-kit.js`, with Vitest tests. Then run a cheaper model on the rest of the street.

### Limits

- The paper uses Google Street View and aerial images. Our 2026-11-22 decision forbids Google data in the pipeline. Use our own photos, cleared Wikimedia photos, and public-domain NAIP aerials (#436).
- The NYC output is realistic and has interiors and joints. We need cel-shaded exteriors with simple colliders. Doors on joints are not needed.
- The page has no license and no code. Copy the method only.

## 2. MetroMesh (link 3)

- Source: https://metro-mesh.github.io/, arXiv 2612.13005, https://github.com/naver-ai/metro-mesh (Apache-2.0; the repo has only a README, "code coming soon").
- It makes a complete textured city mesh, with PBR materials, from 4 to 16 aerial views per chunk. It fills in walls that the aerial views do not show. One run took about 33 min on one NVIDIA H100.
- Why skip for the game:
  - It needs oblique aerial photos with camera poses. We have no open oblique set for Atlanta, and Google data is forbidden.
  - The output is a scanned surface. A skater needs clean edges for rails and ledges. The 2026-11-28 research gave the same verdict for MapAnything.
  - The style is photographic. Our style is cel-shaded.
- Watch it for the trailer spike (#437): their own demo renders street depth from the mesh, then a video model restyles it.

## 3. threejs-game-skills (link 4)

- Source: https://github.com/majidmanzarpour/threejs-game-skills. MIT. 3,715 stars. Last push 2026-12-10.
- 10 skills. `threejs-game-director` routes to the other 9. The project already has 12 reference skills from `CloudAI-X/threejs-skills` in `.claude/skills/`. Those teach the API. This pack teaches a production process.

| Skill | Verdict | Use for us |
|---|---|---|
| `threejs-aaa-graphics-builder` | **Adopt the scorecard** | `visual-scorecard.md`: 10 categories, scores 0 to 3, calibration images, and automatic failures. Use it to score each level pass |
| `threejs-qa-release` | **Adopt the canvas inspector** | It measures color entropy, edge density, and contrast from a screenshot, plus a render budget. These are numbers for the Playwright evidence |
| `threejs-debug-profiler` | **Adopt** | A playbook for draw calls, triangles, textures, and NaN bloom blackouts. It fits `governor.js` and `quality.js` |
| `threejs-aaa-vfx-builder` | Later | A TypeScript VFX kit. Useful for trick and landing effects. We are in JavaScript, so port, do not import |
| `threejs-3d-generator` | Skip | It calls the Tripo API with a key. The `tripo-studio` MCP already does this |
| `threejs-audio-generator` | Later | ElevenLabs SFX and music. Needs a key. Political rules apply to all lyrics and voice lines |
| `threejs-image-generator` | Skip | Gemini images. Higgsfield and Meshy MCPs already cover this |
| `threejs-gameplay-systems`, `threejs-game-ui-designer`, `threejs-game-director` | Skip | Built for new TypeScript games. Our controller, scoring, and HUD exist |

- Install rule: AGENTS.md wants versions published at least 7 days ago. Pin to commit `8cbda8bb` (2026-11-27), not the head. Copy only the 3 skill folders into `.claude/skills/`, with a source note like `THREEJS-SKILLS-SOURCE.md`.
- Note: the scorecard rewards "AAA" density. Our style is clean cel shading. Keep the scorecard rule that "deliberately minimal art can score well". Do not add clutter to raise the metrics.

## 4. MengTo tutorial post (link 2)

The post links a 27-min video (https://youtu.be/aSYzO2FGMpU) and 4 resources.

| Resource | Verdict | Why |
|---|---|---|
| `MengTo/Skills` | Already done | See `2026-11-29-mengto-game-skills.md` |
| `EL4CTEO/blender-skills` (MIT, 5,766 stars, 32 skills) | **Adopt 3 skills** | See below |
| `achimala/dream-loop` (MIT, 2,770 stars) | Try once | Generate a target screenshot from the current screenshot, then iterate the scene until it matches, with a critic subagent |
| `morluto/rea` | Skip | Reverse engineering of apps and devices. Not related to the game |

### blender-skills: the 3 for our character pipeline

1. `blender-interchange-qa`: re-imports a GLB in a clean Blender and compares skin, morph targets, and animated vertex positions with the source. It reports the worst deformation error. This fits the Nia export (`assets/skaters/nia/skater.glb`) and `scripts/blender/skater_build.py`.
2. `blender-character-rigging`: `stress_poses.py` and `rig_check.py`. They find joints that collapse in extreme poses, for example a deep crouch or a grind.
3. `blender-stylized-npr`: toon bands, rim light, and inverted hulls in Blender. Use it to make the Blender preview match `toon.js`.

- Version: v2.0.0 was published on 2026-12-11. Use v1.4.2 (2026-12-04) until 2026-12-18, then re-check.

### dream-loop

- It fits a single scene polish, for example one BeltLine block. It does not fit the city data pipeline.
- The target image must stay true to the real place. Generate the target from our own screenshot, as the skill says. Never accept invented buildings in the target.
- The skill warns that it uses many tokens without a time budget. Give it a time budget.

## 5. Portal culling (link 1)

- The post is a prompt, not code. It splits each enterable building into a shell, an interior group, and the exterior world. It culls the interior from outside and the exterior from inside, with no loading screen.
- Our levels are outdoors. `prop-batch.js` and `car-view.js` already use `BatchedMesh` with distance hide. `facade-kit.js` already draws the depth tiles only near the camera. Interior culling adds nothing there now.
- Use it for the Rink level in the concept: skate in from the street with no loading screen.
- Copy its verification step now: a "culling ON/OFF" toggle and a HUD with FPS, draw calls, and triangles. The two views must be pixel-identical. `main.js` already counts draw calls, so this is a small step.

## Recommended order

1. Update #435 with the NYC method: L0 to L5 spec, 3 verifier checks, and harness evolving.
2. Copy 3 Three.js skills (scorecard, canvas inspector, profiler) at commit `8cbda8bb`. Run the scorecard on the Eastside level as a baseline.
3. Install 3 `blender-skills` at v1.4.2. Run `blender-interchange-qa` on the Nia GLB.
4. Try `dream-loop` once on one BeltLine block, with a time budget.
5. Keep portal culling and MetroMesh as notes for the Rink level and the trailer (#437).

## Done on 2026-12-12

1. Step 1: Claude posted the NYC method on #435: https://github.com/William-Hill/atl-arcade/issues/435#issuecomment-7655975486
2. Step 2: Claude copied `threejs-aaa-graphics-builder`, `threejs-qa-release`, and `threejs-debug-profiler` at commit `8cbda8bbfeb9b47b4c683bc32edb9bf04e3e16e2` into `.claude/skills/`. See `.claude/skills/THREEJS-GAME-SKILLS-SOURCE.md` for the 2 local changes and the limits.
   - Claude read the inspector script in full before the copy. It only starts Playwright on a given URL and writes reports.
   - The inspector needs `pngjs`. The project does not have it. Claude did not add it.
   - The inspector reads `window.__THREE_GAME_TEST_HOOKS__` and `window.__THREE_GAME_DIAGNOSTICS__`. Skate ATL does not expose these names.
3. Baseline: Claude added `pngjs` 7.0.0 (dev dependency) and `scripts/scorecard-inspect.mjs`. The script maps `window.__atl` to the inspector hooks. The Eastside baseline scores **1.35 of 3**, with an automatic failure for HUD overlaps on desktop and mobile. See `docs/art-loop/reports/2026-12-12-scorecard-baseline/README.md`. The same day, a HUD fix removed the overlaps. The score went to 1.45.

## Not verified

- Whether the NYC agents code will be released, and under which license.
- The MetroMesh code and model license (the repo has only a README).
- The quality of the culling result. Claude did not watch the video.
- Whether the `blender-skills` 1.x scripts run on our Blender version.
- The 27-min MengTo video. Claude did not watch it.

## Sources

- https://arxiv.org/abs/2612.07444 and https://kyleleey.github.io/city_agent_web/
- https://metro-mesh.github.io/ and https://github.com/naver-ai/metro-mesh
- https://github.com/majidmanzarpour/threejs-game-skills
- https://github.com/EL4CTEO/blender-skills
- https://github.com/achimala/dream-loop
- https://github.com/morluto/rea
- X posts: softpoo 2130424523019395552, MengTo 2130548559766593564, minkyungkwonxd 2130602134140043305, majidmanzarpour 2130516370546721279, zizhang_li 2130399697215115509
