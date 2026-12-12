# Visual scorecard baseline: BeltLine Eastside

- Date: 2026-12-12
- Branch: `feat/realistic-nia-wheels`, with uncommitted changes. This is not `main`.
- Scorecard: `.claude/skills/threejs-aaa-graphics-builder/references/visual-scorecard.md` (threejs-game-skills commit `8cbda8bb`).
- Inspector: `.claude/skills/threejs-qa-release/scripts/inspect-threejs-canvas.mjs`, through `scripts/scorecard-inspect.mjs`.
- URL: `http://localhost:5174/?level=beltline-eastside&mute=1` (dev server, default look and quality).
- Browser: Playwright full Chromium channel, hardware GPU (Apple M4 Max, ANGLE Metal).

## Method

1. Start the dev server: `npm run dev -- --port 5174`.
2. Run `node scripts/scorecard-inspect.mjs http://localhost:5174 <outDir>`.
3. The script makes 4 captures:
   - `spawn`: wait for `__atl.ready`, more than 5 frames, and the props. Then wait 3 s.
   - `rolling`: the same, then hold `KeyW` (push) for 3.5 s.
4. Desktop is 1280 × 720 at device scale 1. Mobile is the Playwright "iPhone 13" device.
5. Claude scored the 4 images against the 3 calibration images of the skill.

Skate ATL has no pause hook. The capture follows the state at once, so the rolling captures show the skater in motion. The images in this folder are JPEG copies of the PNG captures.

## Measured results

| Capture | Result | Tier / look / post | Draw calls | Triangles | Entropy | Edges | Contrast | Dominant |
|---|---|---|---|---|---|---|---|---|
| desktop-spawn | FAIL (1 console 404) | high / pbr / full | 252 | 1,202,900 | 5.72 | 0.489 | 160.2 | 0.103 |
| desktop-rolling | PASS | high / pbr / full | 254 | 1,215,580 | 6.59 | 0.573 | 166.6 | 0.071 |
| mobile-spawn | PASS | phone / pbr / lite | 35 | 155,799 | 5.13 | 0.289 | 156.8 | 0.298 |
| mobile-rolling | PASS | phone / pbr / lite | 40 | 225,198 | 5.90 | 0.348 | 181.9 | 0.126 |

- All 4 pixel metrics are above the scorecard warning levels (entropy 3.0, edges 0.04, contrast 60, dominant 0.6).
- Desktop triangles are over the starting budget of 750,000 (1.2M). Draw calls are under the budget of 300. The skill calls these budgets "starting points". The governor stayed at rung 0, with a median frame of 16.7 ms.
- The inspector does not get `geometries` and `textures`, because `__atl.rendererInfo` gives only calls and triangles.
- The desktop-spawn 404: the console text has no URL. A second load in the preview browser showed no 404. The cause is not known.

## Scores

Scale: 0 no evidence, 1 basic, 2 premium stylized, 3 showcase. The genre names are for a skate game.

| Category | Score | Evidence |
|---|---|---|
| Art direction | 1.5 | Atlanta cues: brick lofts, crape myrtles, the trail, lamps. The desktop default is the pbr look and reads as a generic park. The phone tier has ink outlines and a different trail color. The 2 tiers do not look like one game |
| Hero (skater) | 2 | Nia has a clear silhouette, skates, and a contact shadow. She is small in the frame. No state cue shows in these captures |
| Obstacles (rails, ledges, cones, crowds) | 1 | No grindable rail or ledge is readable in any capture. The NPC skaters are far away |
| Interactables (fact cards, goals) | 0 | Not in any capture. The game has them; these captures do not show them |
| World | 2 | Foreground trees, midground lamps and benches, background lofts and sky. The desktop-spawn view has a large empty grass slope and lawn |
| Materials | 2 | PBR trail, grass, brick, and bark. The grass slope texture is noisy at this distance |
| Lighting | 2 | Strong sun, long tree shadows, sky with clouds, tone mapping |
| VFX / motion | 0 | Stills only. The scorecard needs motion evidence |
| UI / HUD | 1 | Overlaps on both viewports (see below) |
| Performance evidence | 2 | Renderer counts on 4 captures, GPU recorded, governor rung. No before/after yet |

Average: 13.5 / 10 = **1.35**. Premium needs every category at 2 or more and an average of 2.3 or more.

## Automatic failures

The scorecard rule "UI overlaps the play path, clips text, or breaks safe areas" applies:

1. Desktop: the source credit line at the top left runs over the score and the timer.
2. Desktop: the help text at the bottom runs under the PHOTO button. The words after "turn the camera" are hidden.
3. Mobile: the PHOTO button covers the "Nia" skater chip.
4. Mobile: the minimap covers part of the "Nia" chip. **Correction:** a box measurement shows no minimap overlap. The PHOTO button also covers the start hint and, with a long combo, the combo line.

A box measurement also found 2 more desktop overlaps: the credit covers both skater chips, and the beat pulse (top right) covers the Marcus chip once the beat starts.

The desktop-spawn 404 is `/favicon.ico`. The page had no icon link.

## After the HUD fix (same day)

Changes:

1. `index.html`: the key help and the credit are in one bottom left column (`#corner-info`). The column ends 16 px left of the photo button. An empty icon link stops the `/favicon.ico` request.
2. `src/shell.css`: the skater select moves up to the score line (top 16 px). The beat pulse moves to the top middle. A tablet (wide touch screen) keeps the credit on the top line, with the skater select under it.
3. `src/ui/photo-panel.js`: on a phone in portrait, the PHOTO button sits under the minimap.
4. `src/shell.css`: on a phone in portrait, the fact pop-up starts under the PHOTO button (248 px).
5. Tests: `e2e/desktop-layout.spec.js` (new, 1280 × 720 and 1024 × 640). `e2e/phone-layout.spec.js` now checks the timer, the PHOTO button, and a 390 × 664 portrait. `e2e/fact-cards.spec.js` checks the PHOTO button.

Inspector after the fix: 4 of 4 captures PASS, with no console error. The pixel metrics changed by less than 0.02. Desktop triangles are still over the starting budget. See `desktop-rolling-after.jpg` and `mobile-rolling-after.jpg`.

Score after the fix: UI / HUD goes from 1 to 2, because no HUD item overlaps another and the automatic failure is gone. The average goes from 1.35 to 1.45. The other categories do not change.

Tests: `desktop-layout`, `phone-layout`, `photo-mode`, `fact-cards`, `minimap`, `touch`, and `beltline` ran. 52 passed and 1 failed: "Nia skates north on the Eastside Trail and the run matches the pure controller" times out at 30 s. It also fails with the 3 layout files set back to `HEAD`, so the HUD fix did not cause it.

Not fixed: a tablet still shows the full credit on the top line. At 1024 px or less it can reach the score. The desktop-layout test does not cover a tablet.

## Next steps, in order of value

1. Fix the 4 HUD overlaps. This removes the automatic failure.
2. Add a third capture state at a grind rail, with a fact card in view. This gives evidence for Obstacles and Interactables.
3. Add a short motion capture (push, jump, grind) for VFX / motion.
4. Decide the default look for desktop (pbr or toon), so the tiers match.
5. Expose `geometries` and `textures` in `__atl.rendererInfo`.

Claude did not change any game code for this baseline.
