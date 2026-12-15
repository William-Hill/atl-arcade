# Research: GitHub stars sweep for Skate ATL tools

- Date: 2026-12-12
- Asked by: William
- Method:
  - Claude read the 60 newest GitHub stars (2026-11-13 to 2026-12-11) with `gh api user/starred`.
  - Claude read the license, the last push and the README of the 12 best matches with `gh api`.
  - Claude compared each match with the open backlog (81 issues) and the earlier research in `docs/research/`.
- X likes (added 2026-12-13): the owner signed in to X in the in-app browser. Claude read 114 liked posts (posted 2026-11-19 to 2026-12-12) from `x.com/i/history/likes`, then read the linked repos with `gh`. See section 5.
- Not done:
  - Claude did not watch the post videos.
  - Claude did not install a tool, run code, or spend credits.
- Already covered by earlier research: `citygen`, `map-anything`, `earthonline`, `angelo`, `toyxyz_RGBMocap`, `skill-distill`, `3dstreet`, `dream-loop`.

## Summary

| Rank | Repo | License | What it is | Backlog match | Verdict |
|---|---|---|---|---|---|
| 1 | [phone-harness/phone-harness](https://github.com/phone-harness/phone-harness) | MIT | An agent drives a real phone: iPhone through the Mac's iPhone Mirroring window, Android over adb | #469, #476, #487, #493, #462, and the physical-input remainders of #478 and #480 | **Try it.** It can unblock the 7 tickets that wait for a physical phone. Local Mac only, not cloud |
| 2 | [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) | Apache-2.0 | Web platform skills from the Chrome, Edge, Firefox and MDN teams | #561 (first-frame bytes), #475, #489, #259 | **Try it** in the load lanes. Pin a version that is 7 days old or more |
| 3 | [heydamir/unslop](https://github.com/heydamir/unslop) | CC-BY-4.0 | A Claude skill that finds and removes the "AI look" in a UI | #302, #298, #463, #464 | **Try it** on the menu and title screens |
| 4 | [Arminando/GameRig](https://github.com/Arminando/GameRig) | GPL-2.0 (the add-on only) | A Rigify feature set for games: one deform hierarchy, no bone scale, no bendy bones | #458, #459 (joint stretch), #510 | **Spike.** Check first if the stretch comes from the weights or from scaled deform bones |
| 5 | [Gourav2609/photo-to-game-car](https://github.com/Gourav2609/photo-to-game-car) | MIT | Tripo + Blender skill: one photo to a 33k-triangle glTF car with wheels that turn | Parked cars (v1.1.0). Not #287, which is a code-built LOD | **Later.** Uses our Tripo MCP |
| 6 | [Statecraft-Labs/isometric-cities](https://github.com/Statecraft-Labs/isometric-cities) | MIT | Agent-made isometric pixel-art maps of real areas, on Apple Silicon (about 9 GB of weights) | #93 (neighborhood select map) | **Later**, for v1.1.0 |
| 7 | [nikkiluzader/mapng](https://github.com/nikkiluzader/mapng) | MIT | OSM + lidar to a BeamNG level: terrain, roads, bridge heights from lidar | #484 (bridge and trail seams), #18 | **Read** its bridge-height method. Copy no art |
| 8 | [TREE-Ind/MetahumanMaker](https://github.com/TREE-Ind/MetahumanMaker) | MIT code; MetaHuman content keeps the Epic terms | Blender add-on: wrap a sculpt or scan onto MetaHuman topology | #506 | **Read only.** The MetaHuman content terms apply (see PR #412). Do not ship MetaHuman content in a browser game without a license check |
| 9 | [khelevaster-ship-it/MeshTailor](https://github.com/khelevaster-ship-it/MeshTailor) | MIT, beta | Browser tool that fits garments and gear onto a body | #507 | **Later**, v1.1.0 |
| 10 | [c2g-dev/city2graph](https://github.com/c2g-dev/city2graph) | BSD-3-Clause | OSM and Overture to street and building graphs (Python) | #488 (NPC routing at trail branches) | **Later**, v1.1.0 |
| 11 | [toyxyz/toyxyz-motion-ai-tool](https://github.com/toyxyz/toyxyz-motion-ai-tool) | GPL-3.0 | Kimodo, ARDY and MotionBricks motion in Blender | #510, #116 | **Skip for now.** Windows and an NVIDIA GPU only |
| 12 | [dylantarre/animation-principles](https://github.com/dylantarre/animation-principles) | MIT | 144 skills on the 12 animation principles | #510, #503 | **Skip.** No update since 2025-12-30 |

Skip: `helix-foundry`, `any-hair`, `demolab`, `mantis`, `Game-Anything`, `ohmygame`, `opengame`, `scarlet`, `Recordly`, `ThreeRT`, `TokenEconomizer`, `SkillEvaluator`, `driver.js`, `SculptForge`, `estella`, `cityengine-sdk`, `openlayers`, `OmniFabric`, `BlenRig`, `BlenderGameRig`, `Blender-Animation-Assist`, `Kimodo-Houdini-APEX`, `last30days-skill` and the 20 non-game repos. None of them matches an open ticket better than the 12 above.

## 1. phone-harness (rank 1)

- An agent taps, scrolls, types and reads the screen of a real phone. Nothing installs on the phone.
- iPhone: through the iPhone Mirroring window on the Mac. Android: over adb.
- Match: 7 open tickets wait for a physical phone. Train 2 left them out for that reason.
- Limits:
  - The session must run on the Mac that mirrors the phone. A cloud session cannot use it.
  - iPhone Mirroring shows the phone screen; the FPS and the frame times must still come from the page (the `atl:first-frame` mark and the playtest report), not from the mirror.
  - The owner must approve each phone session, because the agent controls the owner's phone.

## 2. Web and UI skills (ranks 2 and 3)

- `modern-web-guidance`: a search tool and skills on current web APIs. Use it in the #561 and #475 lanes for preload, compression, fetch priority and cache rules.
- `unslop`: a review pass for the menus and the title screen. Use it with the art bible, not in place of it.

## 3. Character and rig tools (ranks 4, 8, 9, 11)

- GameRig solves 3 Rigify export faults: deform bones in many hierarchies, scaled deform bones, bendy bones. If the Nia and Marcus stretch (#458, #459) comes from one of these, GameRig is the fix. If it comes from the weights, GameRig does not help.
- MetahumanMaker matches the #506 route. The add-on code is MIT. MetaHuman content stays under the Epic terms.

## 4. City and map tools (ranks 6, 7, 10)

- `mapng` samples bridge heights from lidar. That matches the bridge and trail seams of #484.
- `isometric-cities` and `city2graph` fit v1.1.0 tickets only.

## 5. X likes (114 posts, 2026-11-19 to 2026-12-12)

About 70 of the 114 posts are not about tools (sports, hiring, comedy, startup news). The table lists the posts that match the backlog and are not in sections 1 to 4 or in earlier research.

| Rank | Tool (post) | License | What it is | Backlog match | Verdict |
|---|---|---|---|---|---|
| X1 | [scottstts/NeDO-Web-Sim](https://github.com/scottstts/NeDO-Web-Sim) (`nedo-web-sim` on npm; posts by @scottstts, @rauchg) | Apache-2.0 | Learned (NeDO) cloth and soft-body solver on WebGPU, with kinematic character colliders | #507 (garments), the Marcus jacket drape (PR #553) | **Spike on desktop only.** It needs WebGPU. Version 0.6.1 is from 2026-12-12: pin 0.6.0 or older until 2026-12-19 (7-day rule) |
| X2 | [serdarozturk/three-drape](https://github.com/serdarozturk/three-drape) (@dextune) | Apache-2.0 | A Three.js cloth package on NeDO, with skinned-mesh colliders | Same as X1 | **Compare with X1** in the same spike. 19 stars, very new |
| X3 | [GameFXAI/reverse-animate-anything](https://github.com/GameFXAI/reverse-animate-anything) (@GamefxAI) | MIT | Retarget clips from a rigged source to a generated mesh; foot IK; a video-to-rig motion match with a frame review and a regression gate | #510 (26 clips below the bar), #451, #116 | **Try it** on 2 of the #510 clips. Its frame review matches our blind scorecard |
| X4 | [gokayfem/glsl-studies](https://github.com/gokayfem/glsl-studies) (@gokayfem) | MIT | 307 procedural GLSL shaders: water, terrain, textiles, minerals | #106 (material sets), #493 (phone shader cost) | **Read** for procedural ground and fabric. Measure the phone cost before use |
| X5 | [perezjoan/opengeoworld](https://github.com/perezjoan/opengeoworld) (@perez__joan) | MIT | A browser-built 3D city from USGS and OSM, with bridges, quay walls and Rapier physics | #484 (bridge seams), #109 (next neighborhood) | **Read** its bridge and terrain method. It does the same job as our offline bake, but at load time |
| X6 | Maplark (@berttemme, maplark.com) | Service | A planet-scale Overpass alternative that returns GeoJSON | #109 | **Later.** Overpass is enough for the offline bake |
| X7 | Cascadeur local AI inbetweening (@3DxDEV7) | Commercial | AI inbetweening and physics tools that run locally | #117 | **Note** in #117. Cascadeur work runs in a cloud session (owner rule) |
| X8 | Tripo mesh-to-hair tool (@ptb_games, @AikoDai_) | Not found | Tripo hair mesh to a groom with glossy cards, in Three.js | #508 | **Watch.** Claude found no public repo on 2026-12-13 |

Skip, with the reason:

- Blender + Google Maps city (@simplifyinAI, @oliviscusAI): the Google 3D tiles terms do not permit extraction for a game.
- Miami 799,380 buildings (@Kaiven_official), Tokyo one-shot map (@HamidoAI1), Mapbox replacement (@Az1992Albert): demos with no code. The NYC agents method (`2026-12-12-x-links-city-agents-and-skills.md`) covers the idea.
- game-autoresearch (@kzdagoof): reinforcement-learning bots on rented GPUs. Autopilot already plays the game for the gate.
- Clay Graph, NativeCAD IK, Layer Mesh Builder, TERZI, Proteus, DiffNeuSim, Gaussian avatars: new tools or papers with no match to an open ticket yet.
- Jasonifier: it uses characters from a commercial game.
- MetaHuman plugins and tutorials for Unreal: the game runs in a browser.
