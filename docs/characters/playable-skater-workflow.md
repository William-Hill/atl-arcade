# Skate ATL · Build a playable skater

Use this guide for a new character or a revision. Start with the character dossier and approved artwork. Finish with a packed Blender master, a rigged GLB for each supported tier, a matching provenance record, and evidence from the actual game loader. Keep editable masters and review footage in the character archive. The repository carries the runtime assets.

## 1. Record the starting point

Copy this table into the work log. Fill it out before generating parts. Use one row per skater and device tier in the performance report.

| Record | What to capture |
| --- | --- |
| Identity | Name, game ID, dossier, hero portrait, front, profile and rear views, source owner and permitted use |
| Fit | Barefoot height, skate stack, bind height, build, face landmarks, hairline, garment layers, wheel diameter |
| Motion | Lead foot, rhythm, characteristic gestures, reference videos, clip names, durations and intended contact surfaces |
| Baseline | Git revision, GLB SHA-256, joint order and inverse binds, animation tracks, camera, lighting and held pose times |
| Budget | Bytes, triangles across **all** primitives, draw calls, texture and morph memory, target devices and frame rate |
| Delivery | Blender and exporter versions, packed inputs, scripts, output hashes, open rights checks, skater review and device results |

Read the character dossier alongside `src/sim/skate/body.js`, `src/render/skater-anim.js` and `src/render/skater-model.js`. Save the current game model as the comparison baseline. Work in a separate directory until the candidate passes review.

For example, Nia has a regular stance and 32 clips. Marcus leads with the right foot, stands 1.98 m on skates and has 35 clips including Drumline, Jam Step and Jam Groove. Preserve his musical accents, lean silhouette, fade, beard and continuous sleeve stripes. Use his own bind pose, garment masks, measurements and joint targets. [Marcus dossier](marcus-tempo-reid.md)

## 2. Align the references and generate parts

1. Match neutral head views to the hero portrait. Align gaze, brow, lips, chin, ears, hairline, camera and light. Keep a clean body study and separate outfit views.
2. Project the game's bind skeleton over the body study. Align crown, shoulders, elbows, wrists, hips, knees, ankles and floor with a smooth landmark warp. Check wrists and ankles again after fitting. Use the project's rig as the pose reference.
3. Generate the head, body, hair and outerwear separately. Nia used Tripo H3.5 `v3.5-20261108`, image alignment, detailed geometry and texture, and PBR. Her head used front, left and back views. The body, jacket and hair each used a front view. Face limits were 5M for head and body, 650k for the jacket and 450k for hair. Inspect the hidden sides of every single-view result.
4. Save job IDs, input SHA-256 values, prompt, settings, tool versions, credits, date and output hashes. Reuse completed jobs when the inputs and settings match. Document licenses and any outstanding review for each source. [Nia's export record](../../assets/skaters/nia/hero/provenance.json)
5. Render the raw sculpt, reduced proxy, wrapped clay, textured and dressed character at identical angles. Fix the first stage that introduces a likeness or silhouette error. Nia's early Unreal and MetaHuman studies informed the art review. Her browser build uses Blender 5.3 and the Skate ATL skeleton.

## 3. Fit animation topology and hair in Blender

- Wrap clean loops around eyelids and lips with landmarks and surface projection. Nia used Blender Studio base topology and a roughly 240k-triangle head proxy. Bake color and normals from the high-resolution source. Blend from head weights through the neck to the chest, then turn and tilt the head to inspect the join.
- Fit the eyes behind the moving lids. Put lashes on the lids, fit iris size and catchlights under daylight and shade, and check the waterline from both profiles. Carry any eye depth correction through the basis and blink keys. Check inward-facing polygons if a fleck appears. Nia needed backface culling on the facial skin.
- Match face, neckline and exposed chest in the atlas and in their light response. Mask shared clothing textures before blending. Inspect a fixed pose under the BeltLine bridge and in sunlight. Compare the same skin areas at matching angles.
- Trace the hairline all the way around the scalp. Fit roots to the surface, preserve volume above part lines and attach rigid regions to Head. Nia's twelve rear rows taper to the ears and nape, feed into a braided wrap and use fine strands at the edges. For short hair, check temple and nape transitions and beard motion over the jaw. Orbit the head through expression and turn cycles. Measure rigid hair in head-local space to catch sliding.
- Sculpt left and right Smile, Arch and Blink, plus Concern, Focus, Purse, Wide, Jaw and LipLift where appropriate. Check partial weights and combinations. Drive them from `stepFace` with the model's own bindings. Inspect focus, smile, blink, dance, air, cheer, landing and bail. Recalibrate shader coordinates and material names for each head. [Nia's bindings](../../src/render/nia.js)

## 4. Fit the clothes and bake secondary movement

Fit the garment layers separately. Weld geometric seams while preserving UV seams. Check collar, zipper, underarms, cuffs and hem. Nia's sewn trial separated at the shoulders. Her fitted bomber is independent of the tank and joggers. Fit pads, wristwear, hoops and skate hardware. Weight boots, plates, eight wheels and toe stops to maintain their shape.

Measure the same dressed waist and hip vertices at fixed bind-height bands in Idle, Push and Coast. Review side, rear and front views. Nia's waist span went from 206 to 226 mm and hip span from 349 to 340 mm. Extending the tank covered a gap seen only in the rear Push view. Move every affected shape key consistently, verify key deltas and recheck normals and weights.

Pin the fitted bomber above its free hem. Run Blender Cloth with gravity and a second run with backward acceleration. Nia used two six-frame bakes. Smooth and mask their deltas into `HemDrop` and `HemTrail`. Blend by speed, acceleration, flight and landing with a combined weight at most one. Sleeves and inner layers follow the skeleton. Refit and rebake after a silhouette change.

## 5. Animate around contact

Keep the 65-joint order, names, bind matrices, clip names and lengths. Normalize skin weights. Isolate one NLA track at 30 fps and compare exported channel times and values against the prior revision. Record which tracks were intentionally edited. For Nia, all 6,240 animation channels matched the arm-swing build after the portrait and outfit edits.

- Alternate the shoulder with the pushing skate. Let the elbow open behind the hip and delay the wrist. Review front, profile, rear and follow camera at full and half speed. Nia's in-game Push elbow bend measured about 24–65° from straight. Choose the next skater's range from their motion reference. [Coaching guide, page 21](https://media.specialolympics.org/soi/files/sports/Roller_Skating/Teaching_Rollerskating_Skills.pdf#page=21) · [Dun Beezy's ATL Ryde lesson](https://www.youtube.com/watch?v=oUeLJ5qbyoc) · [Skate style references](skate-style-references.md)
- Check both sides of every loop boundary and play beat-driven dances for two beats through the return to Coast. Marcus's Drumline and Jam Step needed specific repeat-boundary fixes.
- Start the exported timeline at zero. Compare each loaded clip's duration with its source and run groove loops for at least 24 repeats against the beat clock. Nia's desktop export began at frame 1, adding a held frame on every repeat. The loader shifts that shared time origin to zero before creating actions.
- Check limb angles, knee tracking, wheel flips and ground penetration. For grabs, sample at half frames against the moving boot or shin. Record minimum distance, intersecting triangle pairs and the worst frame. Review the hand silhouette too. Japan and Liu Kang can look like fingertip touches even with a small gap.
- Sample hands, sleeves, collar, hem and raised thighs for intersections in the base pose, both cloth extremes and intermediate blends. Keep the mesh regions and sampling interval with the results. Nia's review covered 8,760 sampled poses across three hem states. Include Toe Manual, Walk It Out, Rocket, Sit Spin, Tuck Knee and Liu Kang.
- In game, sample both skates against terrain after blending, lean and foot IK. During glides check both feet, during pushes allow the free skate to lift. Restore procedural bone changes before advancing the mixer. Check jumps, landings, respawns and transitions between turns for accumulating root offsets.

## 6. Export and verify the actual game

Export one skin with the NLA actions, Draco geometry, WebP maps and sparse position morphs. Reimport the GLB. Check wheel plane, scale, joint order, targets, animations and texture dimensions. Count every material primitive. Nia's detailed player has 196,206 triangles and 7,288,512 bytes. The compact art goals are 20,000 triangles and 3 MB. Each committed GLB must be under 10 MB. Keep `provenance.json` beside generated assets.

Use explicit player, phone, NPC and far-LOD paths. Keep the compact family available while optimizing a replacement. Verify matching LOD joint order, NPC colors, character switches and both load orders. Test the normal Vite loader without file replacement, request interception or shader injection. Compare the browser response hash with the export record.

Run these commands from the repository root with Node 24, Blender and Chromium available. Substitute the candidate path and the Playwright specs changed by your PR.

```sh
npm ci
blender -b --factory-startup --python-exit-code 1 -P scripts/blender/skater_joint_gate.py -- --in assets/skaters/nia/hero/skater.glb --out .cache/nia-gate
npm test
npm run build
npm run e2e -- --project=chromium e2e/skater-model.spec.js e2e/skater-face.spec.js e2e/nia.spec.js
```

With `npm run dev`, compare `/skater.html?skater=nia&view=face` with `&small=1` appended for the phone. Hold the same camera, pose, time and light for both revisions. Use Idle at 0.20 s and Push at 0.50 s, then inspect turns and a dance. Check `/?skater=nia&quality=high` for the actual ride. Record resolution, traffic, crowd, GPU, frame times, draw calls, shader warnings and fallback assets. Profile physical target devices separately.

## 7. Package the handoff

Archive the packed master, rebuild inputs, scripts and pinned versions, source manifest, GLBs, comparison images, gameplay video, per-clip reports and exact commands. Rebuild in a clean folder. Compare hashes or explain the specific differences. Test archive integrity, read back the embedded GLB digest and reject stale captures from earlier exports.

Record the selected tiers and tradeoffs in `docs/decisions.md`. Include the matched comparison, measured gaps, outstanding warnings, device coverage and source rights status in the PR. Have real skaters review stance, grip, timing and revised trick poses before release. Nia's Countess bind-pose reference still requires a distribution-terms check.
