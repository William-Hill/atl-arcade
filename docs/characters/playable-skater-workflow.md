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
- Check the join under a bright room reflection in the PBR viewer. On Nia, the face and chest share bind coordinates with an untextured strip at the neck. Sample skin detail in that common space and match roughness and reflection strength across the strip. Turn the head under a moving light to check that the pores follow the skin. Pull back to skating distance and check that fine detail fades before it shimmers.
- Trace the hairline all the way around the scalp. Fit roots to the surface, preserve volume above part lines and attach rigid regions to Head. Nia's twelve rear rows taper to the ears and nape, feed into a braided wrap and use fine strands at the edges. For short hair, check temple and nape transitions and beard motion over the jaw. Orbit the head through expression and turn cycles. Measure rigid hair in head-local space to catch sliding.
- Sculpt left and right Smile, Arch and Blink, plus Concern, Focus, Purse, Wide, Jaw and LipLift where appropriate. Check partial weights and combinations. Drive them from `stepFace` with the model's own bindings. Inspect focus, smile, blink, dance, air, cheer, landing and bail. Recalibrate shader coordinates and material names for each head. [Nia's bindings](../../src/render/nia.js)

## 4. Fit the clothes and bake secondary movement

Fit the garment layers separately. Weld geometric seams while preserving UV seams. Check collar, zipper, underarms, cuffs and hem. Nia's sewn trial separated at the shoulders. Her fitted bomber is independent of the tank and joggers. Fit pads, wristwear, hoops and skate hardware. Weight boots, plates, eight wheels and toe stops to maintain their shape.

Measure the same dressed waist and hip vertices at fixed bind-height bands in Idle, Push and Coast. Review side, rear and front views. Nia's waist span went from 206 to 226 mm and hip span from 349 to 340 mm. Extending the tank covered a gap seen only in the rear Push view. Move every affected shape key consistently, verify key deltas and recheck normals and weights.

Pin the fitted bomber above its free hem. Run Blender Cloth with gravity and a second run with backward acceleration. Nia used two six-frame bakes. Smooth and mask their deltas into `HemDrop` and `HemTrail`. Blend by speed, acceleration, flight and landing with a combined weight at most one. Sleeves and inner layers follow the skeleton. Refit and rebake after a silhouette change.

## 5. Animate around contact

Keep the 65-joint order, names, bind matrices, clip names and lengths. Normalize skin weights. Isolate one NLA track at 30 fps and compare exported channel times and values against the prior revision. Record which tracks were intentionally edited. The first desktop Nia preserved all 6,240 animation channels from the arm-swing build. Sections 8 and 9 cover the later motion edits.

- Alternate the shoulder with the pushing skate. Let the elbow open behind the hip and delay the wrist. Review front, profile, rear and follow camera at full and half speed. Nia's in-game Push elbow bend measured about 24–65° from straight. Choose the next skater's range from their motion reference. [Coaching guide, page 21](https://media.specialolympics.org/soi/files/sports/Roller_Skating/Teaching_Rollerskating_Skills.pdf#page=21) · [Dun Beezy's ATL Ryde lesson](https://www.youtube.com/watch?v=oUeLJ5qbyoc) · [Skate style references](skate-style-references.md)
- Check both sides of every loop boundary and play beat-driven dances for two beats through the return to Coast. Marcus's Drumline and Jam Step needed specific repeat-boundary fixes.
- Start the exported timeline at zero. Compare each loaded clip's duration with its source and run groove loops for at least 24 repeats against the beat clock. Nia's desktop export began at frame 1, adding a held frame on every repeat. The loader shifts that shared time origin to zero before creating actions.
- Check limb angles, knee tracking, wheel flips and ground penetration. For grabs, sample at half frames against the moving boot or shin. Record minimum distance, intersecting triangle pairs and the worst frame. Review the hand silhouette too. Japan and Liu Kang can look like fingertip touches even with a small gap.
- Sample hands, sleeves, collar, hem and raised thighs for intersections in the base pose, both cloth extremes and intermediate blends. Keep the mesh regions and sampling interval with the results. Nia's review covered 8,760 sampled poses across three hem states. Include Toe Manual, Walk It Out, Rocket, Sit Spin, Tuck Knee and Liu Kang.
- In game, sample both skates against terrain after blending, lean and foot IK. During glides check both feet, during pushes allow the free skate to lift. Restore procedural bone changes before advancing the mixer. Check jumps, landings, respawns and transitions between turns for accumulating root offsets.

## 6. Export and verify the actual game

Export one skin with the NLA actions, Draco geometry, WebP maps and sparse position morphs. Reimport the GLB. Check wheel plane, scale, joint order, targets, animations and texture dimensions. Count every material primitive. Nia's Unreal-assisted desktop player has 172,904 triangles and 7,707,112 bytes, within the desktop targets of 200,000 triangles and 10 MB. Within 1.85 m, the desktop player loads 279,360 bytes of braid fibers and a 624,308-byte portrait mesh with 8,110 triangles, for 181,014 triangles in close-up. The compact art goals are 20,000 triangles and 3 MB. Each committed GLB must be under 10 MB. Keep `provenance.json` beside generated assets.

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

## 8. Polish an approved player

Start with the packed fitted scene, the shipped GLB and the current render bindings. Record their hashes. Capture neutral, grin, cheer, half blink and full closure at matching front, three-quarter and profile angles. Use the same light and exposure for both revisions. Check the head against the neck and tank again in game. The [Marcus study](marcus-portrait.md) describes the template and solver setup. The following numbers are specific to Nia.

### Facial motion and gaze

1. Fit the head template with 58 paired landmarks in millimeters. Follow a thin-plate spline with six nearest-surface passes, smoothing displacements along mesh edges. Inspect distances by region. Nia's broad facial 95th percentile was 7.42 mm, so fade the transfer from full strength at 1 mm to zero at 3 mm. Preserve the approved neutral vertices.
2. Interpolate the evaluated OpenRigLogic offsets with barycentric weights on each fitted triangle. Smooth the field, subtract the motion already present in the local smile, arch, jaw and lip lift, then apply a 57% blend capped at 3.5 mm. Mask the silhouette, lids, lips and interior. Nia's grin gains about 2 mm of cheek lift. Bake four residual shapes and a smaller brow contribution to the existing blinks.
3. Calibrate each iris center on the eye surface. Correct UVs for lid deformation before projecting gaze onto a 14 mm globe. Shade a narrow highlight from the directional light. Check both eyes singly at the corners of the gaze range. Use bind coordinates for fine grain and roughness, fading detail as each pixel covers more skin. The Blender studio skin uses a 0.085 subsurface weight and 1.6 mm scale. The web material uses the shared skin fill, roughness and color variation.
4. Share turn and speed inputs across skaters and give each face its own fixation state. Compress lids on landing, then lift the cheeks. Bring in the grin before the cheer jaw and release the jaw first. Test at 30, 60 and 120 Hz and hold each viewer expression without a clock. [Gaze](../../src/render/skater-gaze.js) · [Timing tests](../../src/render/nia.test.js)

### Clothing, grooming and hardware

- Use AC9 panel islands and the OmniFabric gap mask to place stitching and pad the UV gutters. Pin the upper bomber, sleeves and zipper edges on the MeshTailor proxy. Run 24 steps of 1/60 second under gravity and again under backward acceleration. Limit the added displacement to 6 mm before mixing at up to 55% into the free portion of each existing hem shape. The raw solve overextended the hem. Lower the shoulder ridge by up to 9 mm across the basis and both shapes. Move up to 36% of the upper chest influence to the same-side clavicle and normalize the strongest four weights.
- Follow the approved cornrow and nape guides. Enhance baked groove contrast, then average across each ribbon and sample eight points along its length. Add two seeded strands per guide with anchored ends. Nia's fitted guides already follow the scalp. Use the AnyHair flow step in the Marcus study for a groom that needs new guide directions. Pack signed 16-bit XYZ offsets around 1.6 m at 180,000 units per meter. Check for a single 279,360-byte request inside 1.85 m, visibility on the moving head and removal from view when backing away.
- Check leather, lace, welt, toe stop and sidewall UVs separately. Center the wheel artwork on each hub and mirror the horizontal axis across the two boots. Advance the print by signed distance divided by the 29 mm rolling radius. Verify each wheel at a quarter revolution. A mark at the ground moves to the rear going forward and to the front in reverse. Keep wheel geometry available to foot IK.

### Preserve contact and rhythm

Use the lower skate and double-contact windows to set the lateral shift. Nia leads left. Push shifts up to 21 mm and Coast up to 39 mm. Solve both legs at each key using the original ankle targets, segment lengths and projected knee poles. Compute the rest hinge from the hip-to-knee joint centers. The Blender thigh tail can point off that line. Twist about the solved thigh by up to four degrees in Push, compensate at the shin and restore the boot orientation. Delay shoulder and wrist motion behind the chest and check sleeve and hand clearance at the thigh.

For the first Blender detail pass run `python rebuild.py --qa` with Blender 5.3 on PATH. Compare channels by clip, joint and property. Give restored samples independent buffer views where the exporter shared data. That intermediate export retained 6,182 of 6,240 channels byte for byte. The 58 edits cover Push, Coast and both carves. Each carve's Spine1 rotation now uses 49 samples between the same two endpoints. Verify the browser's normalized start times and loop lengths against the compact rig. Review every repeat seam separately from the joint limits, including inherited motion such as Smooth Quad.

## 9. Bake an Unreal performance into the desktop player

### Facial controls

Start with the packed detail scene and its exported GLB. In Unreal 5.8.4, bind the assembled Nia V3 face to the MetaHuman Face Control Board in Sequencer. In a 30 Hz take, key neutral, half smile, grin, cheer, focus, impact and release ten frames apart. Key each side independently. Allow the editor to tick after opening the sequence and after keying the controls. Export the evaluated sequence to an AnimSequence and sample world-space facial joint positions with `AnimPoseExtensions`. Check movement against neutral on both sides before accepting a take. An export in the same editor tick can produce seven identical poses. Direct transform reads on a temporary preview actor can return a static pose.

In Blender, subtract the neutral sample, convert centimeters to millimeters and flip the second axis. Blend paired forehead, cheek, nasolabial and mouth-corner offsets into the four fitted corrective shapes. Limit each extra displacement to 2.4 mm and fade at the lids, lips and silhouette. Isolate the face material to protect teeth and the mouth interior. The existing jaw, lip lift and blink shapes still control the openings. Sample the impact expression for timing reference. In Three.js let brow tension and lid compression peak before the smile develops.

### Surface and lighting

Compare both players in the portrait viewer with the same lens, exposure and lights anchored at each face height. Check the game separately under neighborhood light. For Nia, set the open lid weight to 0.21. Center the brown iris textures under those lids. Keep corner occlusion and lid shadow fixed to the socket as the iris moves.

High-pass a cheek patch from Nia V3's LOD1 normal and SRMF textures, mirror the patches for tiling and combine them with the original normal and a 512 px roughness map. Register the frontal color study to the head UVs by projecting triangles from the held neutral view. Separate broad pigment from fine detail. Mask the eyes, reduce the nose-tip glint and bound the residual before adding brow and lip detail. Sample fine grain in bind space and fade it with pixel footprint. Approximate skin scattering with a warm directional wrap in the browser. Keep braid groove shading in the atlas and reduce hidden braid geometry before export.

Check the neutral face with unlit color, plain clay and normal visualization. A highlight in unlit color belongs to the atlas. A ridge that persists in clay calls for checking the normals. In Blender, use `surface_fit.py` to average nearby head normals with less smoothing near the lids and lips. Offset the eye surfaces in depth across the basis and every blink shape. Inspect both corners from either side at rest, half blink and full closure.

For the desktop eyes, project the live aperture onto a 15 mm virtual globe and rotate its sampling axes with gaze. Apply the resulting UVs to both color and emissive maps. Leaving the emissive texture in its original coordinates produces a second iris edge on turns. Anchor the lid shadow to the socket and calculate the reflection from the light and view directions. Check a held gaze, a moving turn and a cheer in the viewer and under Eastside light.

Fit upper and lower margins to each eye separately at the resting closure (0.21). In the Blender kit, `groom.py` sweeps a rounded cross section along each edge, fans short tapered lashes in groups and projects the brows and temple hairs onto the skin. Transfer brow motion from the same triangle using barycentric coordinates. Drive each lower rim and its lashes with both the smile and blink on that side. Inspect the raised cheek in three-quarter view for a second line below the eye.

Export these parts together as `portrait.glb` in bind space. Attach the near group using the head inverse bind and bind each part’s morph weights by name on every render, including the first frame after loading a held expression. Test the full-body view before entering the portrait to catch early requests. Back away again to verify the entire group drops out.

In `surface_fit.py`, taper the lip correction into both smile targets. Spread the lips and draw their center back as the corners rise. Apply a common field to both lips through the seam. Compare rest, cruising smile, grin and cheer from the front and both sides. Watch for a protruding center, sharp V, exposed enamel at rest or a sudden change when the jaw opens. Sweep the key light during a head turn to check the transition from the lower lid into the cheek and changes in shine over the forehead, nose, cheeks and lips.

### Motion, export and checks

Export the existing joint centers and orientations at each key with the rig in pose mode. In Unreal, shift the hips, project the knee pole onto the plane perpendicular to the hip-to-boot line and use `AnimGraphLibrary.two_bone_ik` with stretch disabled. Reject a missed boot target at 0.001 cm. Raise the hips by 24 mm at touchdown, then settle over three frames. Check ankle extension through recovery. Convert the result to local Blender rotations, restore foot orientation and layer the chest, shoulder, elbow and hand delays. Round the sleeve caps across all garment shapes. Check both hem extremes.

Run `verify.py` in Unreal to compare the saved take and the five IK solves against the archived samples. To rebuild from those samples, extract the Blender kit, put Blender 5.3 on PATH and install its pinned Python dependencies with `python -m pip install -r requirements.txt`. Run `python rebuild.py --verify --qa` followed by `python compare_tracks.py`. Restore untouched channels after export, remove sparse deltas at or below one micrometer and compare the final GLB and fiber hashes with [provenance](../../assets/skaters/nia/hero/provenance.json). Against the original desktop release, 6,150 of 6,240 channels match byte for byte. Push, Coast, both carves and Land each change 18 channels. All start and end times match.

Check all 32 clips at half frames and record the model digest with each report. Review the loop endpoints for each repeating clip. Smooth Quad retains its 13.6° endpoint difference. Verify all eight wheel prints in both directions, a dance into Coast, an aerial grab into a stumble and a clean landing in Chromium. Profile the populated ride separately from the standard budget run. Report the actual drawing-buffer dimensions, median FPS, p95 time and gaps of at least 100 ms. A compact model substitution measures the cost of the existing phone player with simpler expressions.
