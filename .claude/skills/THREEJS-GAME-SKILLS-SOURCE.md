# Source of the 3 threejs game-process skills

- Repository: https://github.com/majidmanzarpour/threejs-game-skills
- Commit: `8cbda8bbfeb9b47b4c683bc32edb9bf04e3e16e2` (2026-11-27). The head was less than 7 days old on 2026-12-12, so the project rule in AGENTS.md selects this commit.
- License: MIT. A copy of the LICENSE file is in each skill folder.
- Copied on 2026-12-12. Research: `docs/research/2026-12-12-x-links-city-agents-and-skills.md`, section 3.

## Installed

| Skill | Use for Skate ATL |
|---|---|
| `threejs-aaa-graphics-builder` | The visual scorecard (`references/visual-scorecard.md`) and its 3 calibration images |
| `threejs-qa-release` | The canvas inspector (`scripts/inspect-threejs-canvas.mjs`): pixel metrics and a render budget per screenshot |
| `threejs-debug-profiler` | The triage and profile playbook (`references/debug-playbook.md`) |

## Local changes

1. `threejs-qa-release/references/evidence-manifest.md` is a copy of `threejs-game-director/references/evidence-manifest.md` from the same commit.
2. `threejs-qa-release/SKILL.md` points to that local copy, not to `threejs-game-director/`.

No other file was changed.

## Not installed

- `threejs-game-director`, `threejs-gameplay-systems`, `threejs-game-ui-designer`: built for new TypeScript games.
- `threejs-3d-generator`, `threejs-image-generator`, `threejs-audio-generator`: the Tripo, Higgsfield, and Meshy MCPs cover generation.
- `threejs-aaa-vfx-builder`: later, for trick and landing effects.

The installed skills still name these skills in some text. Ignore those references.

## Rules for this project

- The scorecard rewards dense "AAA" scenes. Skate ATL is clean cel shading. Keep the scorecard rule that deliberate minimal art can score well. Do not add clutter to raise a metric.
- The inspector needs `@playwright/test` and `pngjs`. Both are dev dependencies (`pngjs` 7.0.0, added 2026-12-12).
- The inspector reads `window.__THREE_GAME_TEST_HOOKS__` for `--state` and `--seed`, and `window.__THREE_GAME_DIAGNOSTICS__.renderer` for the render budget. Skate ATL does not expose these names. Run `scripts/scorecard-inspect.mjs`: it maps `window.__atl` to them.
- Use the full Chromium channel (`npx playwright install --no-shell chromium`). The headless shell renders in software, and its FPS numbers are not valid.
