# ATL Arcade

Atlanta games on real open data, in one Three.js shell. The first game is Skate ATL.

- Agent guide: `AGENTS.md`
- Concept: `docs/games/2026-10-30-skate-atl-concept.md`
- Decisions: `docs/decisions.md`
- Session state: `production/session-state/active.md`
- Prototypes: `prototypes/` (history; never imported by production)

## Run

```sh
npm install
npx playwright install chromium   # only for `npm run e2e`; the agent container already has it
npm run dev
```

Open http://localhost:5173 for the shell.

## Checks

```sh
npx playwright install chromium   # once per machine, before the first e2e run
npm test     # Vitest, pure simulation modules
npm run e2e  # Playwright, headless browser, screenshots to e2e/__screenshots__
npm run build
```

## Layout

| Path | What |
|---|---|
| `src/sim/` | Pure simulation. No Three.js, no DOM. Tested with Vitest. |
| `src/render/` | Three.js rendering. Reads simulation output, never the other way. |
| `e2e/` | Playwright tests and committed screenshot evidence. |
| `prototypes/` | Throwaway history. Never imports `src/`, and `src/` never imports it. |

## Rules

- Prototype code never imports production code, and production never imports prototypes.
- Use versions of npm and pip packages that were published at least 7 days ago. This rule does not apply to art, animation files, agent skills or desktop tools.
- Record decisions in `docs/decisions.md`.

## Release

There is no other release routine document; this section is it. A release is the owner's decision. Each push to `main` deploys (`.github/workflows/deploy-vercel.yml`), but a deploy is not a release. The project keeps its milestone versions (v0.9.0, v1.0.0, v1.1.0); there is no version bump for each deploy. The `package.json` version is not used by the build.

`src/content/changelog.js` is the one version source. The newest released entry gives the version that the player sees (the version button in the settings menu, #453). The "What is new" list loads only when the player opens it.

1. While the work for a release goes on, add its entry at the top of `CHANGELOG` with `pending: true`, `date: null`, and `revision: null`. A pending entry stays off the screen and does not change the version.
2. Write the notes for the player: what changed in the game. No issue numbers, commit ids, file names, or code words. The banned word list (`src/content/banned-words.js`) applies. `npm test` checks this.
3. When the owner decides to release: set `pending: false`, the release date (`YYYY-MM-DD`), and the source revision (the commit on `main` that the release tests ran on, as for v0.9.0). Merge this change to `main`, then tag that merge.
4. The owner makes the tag and the GitHub release. The release notes can keep issue numbers; the in-game notes cannot.
