# Pass 19 · Animation scorecard coverage

[Register and drafts](../../../characters/clip-scorecard/follow-ups.md) · [Original #451 scorecard](../../../characters/clip-scorecard/README.md) · [Raw judges](../../../characters/clip-scorecard/scores.json) · [#510 snapshot](510.md) · [Provenance](provenance.json)

At `5e07d6ec` the [#451](https://github.com/William-Hill/atl-arcade/issues/451) baseline had nine grouped proposals and [#510](https://github.com/William-Hill/atl-arcade/issues/510) had 26 unchecked rows. This report preserves the original verdicts and the intake checklist.

| Measure | Before | After |
| --- | --- | --- |
| Scores below 5 | 26 of 45 | 26 of 45 |
| Explicit pair → follow-up links in the scorecard | 0 | 26 |
| Pairs with dedicated GitHub coverage | 8 across 6 dance issues | 26 across 24 issues |
| Individual drafts retained as historical templates | 0 | 10 air, 6 grind, 2 manual |
| Linked full-size reconstructions | 0 | 26 |
| Fresh #510 verdicts recorded by this pass | 0 | 0 |

The lower totals put four pairs at 1–2 and 22 at 3–4. The other 19 meet or exceed the bar of 5. The 14 old Mute anchor totals range from 3 to 4. The mean absolute difference is 20/45 ≈ 0.44 points. A one-point gap gives no ordering. Jam Groove has the largest split (7 vs 4). Keep its partial verdict and compare the arm amplitude and timing against Smooth Quad.

## Duplicate check and overlap

Checked both issues, their comments and the six dance tickets on GitHub on December 16–17, 2026. Searched open and closed issues by clip identifiers and move names, including Side Grab for `air_liukang`, Frontside for the neutral grind and Toe Roll for `manual_toe`. Also checked open issues mentioning clips or Manual and reviewed open PRs. No dedicated air, grind or manual readability issue surfaced in the initial search. After the drafts were published separately, each new issue was checked against its skater, clip and cited frame. The offline test checks the recorded inventory, without polling GitHub.

- [#329](https://github.com/William-Hill/atl-arcade/issues/329) owns shared rig and contact verification. [#458](https://github.com/William-Hill/atl-arcade/issues/458) and [#459](https://github.com/William-Hill/atl-arcade/issues/459) own deformation. None gives an individual readability verdict.
- [#632](https://github.com/William-Hill/atl-arcade/pull/632) changed Swag Surf. [#644](https://github.com/William-Hill/atl-arcade/pull/644) changed transitions and Marcus’s Manual. [#653](https://github.com/William-Hill/atl-arcade/pull/653) and [#654](https://github.com/William-Hill/atl-arcade/pull/654) changed Toe and Sit Spin. All four are in the assigned base. The [earlier inventory](../pass-6-character-polish/scope.md) distinguishes the historical clips from later runtime additions.
- Open PRs #316, #573, #578 and #580 covered capture tooling, loading or telemetry. Neither parallel local pass owns clip review.

## Full-size checks

The repository keeps reduced JPEG sheets. The judges’ original PNGs are unavailable here. To inspect the actual sample sizes, I used a temporary export of `be2c02da` (the film hook and script on top of the unchanged `e9293dc5` inputs) and the worktree’s installed dependencies. No historical file was checked out over the working tree. Each register timestamp links to the corresponding uncropped PNG. The hash list pins this run, without asserting pixel identity to the judges’ machine.

To reproduce a sample, serve that export locally on port 5419 and run `node scripts/skater-clip-frames.mjs` from that revision with `--base http://127.0.0.1:5419 --skaters <skater> --clips <clip> --views three-quarter,game --strip 10 --close 4 --out <scratch>`. Serialize browser runs with the shared Python `fcntl.flock(LOCK_EX)` on `/private/tmp/atl-passes-1921.lock`. This run reused the original viewer, greybox setup and drawing functions, requesting only the cited times to limit storage.

- Fixed and play samples use the labeled second rounded to the nearest 30 Hz frame. The fixed camera is 480 × 480. Play is 1280 × 720 at the jump apex or on the straight rail.
- Close samples use the matching eighth of the actual clip duration at 1000 × 1000 before cropping. For instance 0.38 s is 0.375 s on Manual. The original sheets provide adjacent frames and coast context.
- The original checks comprise 17 C, four C* and five P. A fixed view cannot prove a physical rail gap, hand contact or ground clearance. The spin films omit rotation, and the air clips omit takeoff. The register separates visible cues from tests that require other angles or measurements.

## Verification

Run `npm test -- --maxWorkers=3 scripts/clip-scorecard.test.js` from the repository root for the [offline audit](../../../../scripts/clip-scorecard.test.js). It recomputes judge sums and lower totals, compares the historical table and checklist, checks one owner per pair, resolves references and verifies each full-size frame by SHA-256.

On Node 24.22.2 with `E2E_PORT=5419`, all three dedicated checks passed. Six isolated negative trials each failed the intended check for a missing pair, duplicate pair, raised lower score, swapped owner, broken frame link or wrong neutral ID. A separate Python sum of criteria from the base commit matched all 15 Nia and 11 Marcus pairs.

- `npm test -- --maxWorkers=3` passed 3,371 tests in 251 files (68.32 s).
- `npm run build` passed with Vite’s warning about chunks larger than 500 kB.
- The initial historical export could not serve Rapier’s WASM from the installed dependency directory. The locked retry allowed that local directory and captured 18 close, five fixed and three play frames with zero browser errors. Both rail shots retain the paused HUD’s Manual label. The film hook selects the pose independently of the HUD, so use the rail and boots for this check.

Gameplay and assets are unchanged. No Playwright spec changed. The historical replay is the only browser run for this pass. There was no current-build FPS comparison, device test, independent scoring or human review. AI judges cannot replace real Atlanta skaters or authenticate a dance. [#22](https://github.com/William-Hill/atl-arcade/issues/22) and [#116](https://github.com/William-Hill/atl-arcade/issues/116) remain open. The 18 individual issues were filed separately and link to the frame evidence at `6b2e0361`. The [original checklist](510.md) preserves the intake state.
