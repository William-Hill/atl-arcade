# Marcus Reid portrait and movement workflow

Use the approved desktop player from [PR #551](https://github.com/William-Hill/atl-arcade/pull/551) as the likeness, stance and motion reference. The full-resolution inputs, editable scenes and offline scripts live in the **Marcus-Portrait** archive pinned in the [review session](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab). Its README lists the exact commands. Extract the three sibling folders beside a checkout of the game at the reference commit when reproducing the original comparisons. The review adapters were specific to that revision. Current game code loads the model directly.

## Fit the face

1. Open the approved and detail-pass masters in Blender 5.3. Compare orthographic front, three-quarter and profile views in the same neutral pose. Preserve the eye rims, brow, jaw, lip seal, beard boundary and silhouette of the high-top. Keep measurements in source metres until the game applies its body scale.
2. In Marcus-Wrap, run the pinned download and build scripts. They verify the Poly Hammer conformed topology FBX, default DNA and Epic OpenRigLogic source against SHA-256 before use. The local C++ evaluator reads the named controls in poses.txt and produces joint transforms and corrective weights. Reconstruct the skinned head in Python and verify the neutral space against the FBX. The asset provenance records the source revisions and terms.
3. Use 62 paired landmarks for a thin-plate spline initialization. Relax the mesh with its graph Laplacian and project toward the closest sculpt triangles. Preserve the DNA vertex indices and UV loops. Measure both directions and read the clay sheets. On this fit the facial 95th percentile was 0.494 mm and hair was 6.148 mm. The fitted head softened the brows and lost the curl detail.
4. Keep Marcus's sculpt as the visible surface. Interpolate the displacement of each fitted triangle onto the approved vertices using barycentric weights. Smooth the delta across the sculpt. Subtract the existing expression contribution and attenuate the correction around the lips and lid edges. Preserve the left and right blink shapes separately. Compare the neutral basis, triangle order and UVs against the reference. All 37,040 portrait vertices above the 1.523 m collar cutoff matched.
5. Inspect rest, half-smile, grin, blink, focus and cheer. Sweep all pairs of six mouth poses in 5% steps against the oral cavity and upper teeth using triangle intersection tests. Recheck each frame of the browser performance. The reviewed master cleared 315 blend samples and 300 captured frames.

## Skin, hair and lighting

Render the offline reference using the studio script at expression frame 48, a 13° turn and an 85 mm lens. Inspect skin scattering, pore frequency, wet highlights and individual hair roots in Cycles. Regenerate the static groom when changing this pose. Keep the full-density curves in the studio master.

For Three.js, build the eye reprojection from the morphed lid opening and a per-player gaze uniform. Ease gaze toward a turn and let the focus shape follow it. Use the approved blink and smile timing in the shared player controller. Evaluate the skin grain in bind space and suppress high frequencies at pixel footprints too large to resolve them. Check shader compilation with both the toon and PBR material hooks.

The portrait and gear archives use 16,000 dark crown roots with normals and tangents as nine signed 16-bit integers. The performance pass below uses these as input. Keep the sculpted silhouette for distant views and failed downloads. Check portrait lighting in the character viewer and neighborhood lighting in the game.

## Export and review

Export one skinned mesh with sparse position morphs, 65 joints and all 35 NLA tracks using Blender's Draco and WebP options. Keep both jacket controls, rigid wheel geometry and all four facial correctives (RLHalf, RLGrin, RLFocus and RLCheer). Compare hashes of the animation samplers and inverse bind data. Draco can reorder compressed cavity data, so also compare the decoded geometry. Preserve the reviewed binary and record its hash in the adjacent provenance.

Run the skater joint gate at native and half frames. Check grip distance, skate clearance, the neckline, both hem extremes and the 11.1 cm right-foot lead in Coast. Review a portrait under the viewer's lighting, then test Push, Coast, turns, both jam accents, full repeats, Japan, Mute and landings on the game mixer. Time the released game clock on the same route, quality preset and GPU. A fixed-step movie alone cannot measure live frame rate.

Use the full Vitest suite, the production build and the skater-model Playwright spec. Verify a desktop switch after NPCs load and automatic phone selection. The desktop player target is below 200,000 triangles and 10 MB. Use the compact models for mobile, NPCs and distant skaters.

## Jacket and quad skates

Use the **Marcus-Gear** archive in the same review session for the clothing revision. The starting point is the packed Marcus-Wrap master from the portrait pass. The archive includes the finished editable master, painted atlases, rebuild scripts and sampled checks. The desktop provenance records the source revisions, licenses and checksums.

1. Run the Blender extraction on the jacket and the combined tee, shorts and guards. Use AC9 Cloth Sim's mesh-to-pattern island extractor on the triangle corners and UVs. Rasterize a garment position per covered pixel at 4096 square. Work in millimetres so the piping, stitch spacing and waistband follow the garment through UV cuts.
2. Use OmniFabric's gap mask to find pixels within seven texels of a panel. Extend the nearest panel's color change into the margin over the original bleed. Check the shoulder seam and guard edges again after WebP compression. This uses only the UV utility.
3. Feed the jacket to MeshTailor's drape solver. Request a 6,200-point proxy, bind the full mesh and pin the upper body, arms and centre front. Run 24 steps at 60 Hz with four substeps, once with gravity and once with a rearward load. Smooth the resulting displacements, damp sideways motion and blend into the existing hem targets with a lower-back mask. The maximum source displacements are 12.7 mm for HemDrop and 31.1 mm for HemTrail. The game blends these shapes using speed, acceleration and landing state.
4. Unwrap the high-top quarters, laces, welt, stops and wheels by ring. Paint leather grain, seams, a Tempo badge and urethane sidewalls. Each wheel has one UV turn with opposite winding on opposite axle ends. Advance the print by travel divided by the 58 mm wheel circumference. This approximates rolling during slides and airborne moves. Foot IK still samples the rigid mesh.
5. In the packed clothing master, cut the neck mesh at 1,488 and 1,508 mm. Shape a shallow oval that widens from 113 mm at mid-neck to 122 mm at the rib in the rest pose. Check the silhouette with the shoulders in frame. Widen the knit to match, trim the old jacket opening and fit a curved stand with a rolled outer edge. Seat the white rib over a tee inset. Weight these edges to the neck and preserve the original sculpt and all expression shapes above 1,523 mm in Blender.
6. Run the Base audit in the archive. Check the jacket opening against the neck and exposed knit, and the exposed knit against the neck, every half frame. The inner edge of the rib tucks into the neck. Inspect the back, both lapels and the underside of the jaw in the viewer, including Push and Japan.
7. Compare the decoded asset and all animation sampler hashes with the portrait build. The gear GLB uses 199,947 triangles and 8,558,108 bytes. Check the base and each hem extreme against the moving hands, sleeves and thighs. Also watch the intermediate blends, clips and transitions in the normal follow camera.

## Crown, skating and facial timing

Start from the packed gear master in the **Marcus-Performance** archive pinned in the [review session](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab). Run its rebuild script with Blender 5.3 and the included flow data. The README covers the optional native solve and the checks. Use the desktop provenance to match the source revision and hashes.

1. Extract the sculpt above 1.699 m. Run [AnyHair](https://github.com/baitouwuya/any-hair) offline with ultra-fine flow and seed 519201. The solver generated 7,025 guide curves. Space 1,081 centers among the existing roots and project the nearest solved segments onto the surface tangent planes. Vary radius, sweep, lift and flyaways around the group axes. Attach the 16,000 nine-point curves to the head bone. Bake root shadows and tip highlights onto the dark crown so they survive the follow camera.
2. Store each glTF-space root relative to (0, 1.74, 0) m in three little-endian signed 16-bit integers at 200,000 units per metre. Append eight XYZ displacements from that root as signed bytes at 10,000 units per metre. Fetch the 480,000 bytes inside 1.85 m. Draw 128,000 lit segments with normals that follow the curl over an approximate dome. Check that the line count drops to zero at full-body distance.
3. Shift the hips laterally by up to 39 mm during Push and 17 mm during Coast. Raise the pelvis through the crossover in each carve. Solve thigh and shin rotations in the knee plane to preserve each boot transform. Stagger the chest, neck, shoulder and hand rotations. Swing each upper arm out by up to 3.1 degrees as its hand passes the thigh in Coast. Bake linear keys into the four NLA actions. Compare all durations, inverse binds, and the other 31 clips against the gear GLB. Sample at 60 Hz to catch ankle limits between keys.
4. Shape the jacket in the bind pose. Lower the shoulder ridge by up to 31.25 mm with a smooth falloff between the neck and sleeve. Apply the same displacement to all jacket shape keys. Transfer up to 64% of the local chest weight to the corresponding collarbone within this falloff, respecting the four-influence limit. Check the neckline, sleeves, shorts and fingers at half frames, including both hem extremes.
5. Hand-time the existing OpenRigLogic correctives against the shared face state. Reduce the smile as the eyes focus into the turn. Compress the lids on a clean landing, then lift the cheeks and part the lips over the 0.7-second smile. During the 1.2-second cheer, blend from grin to open jaw and ease back over the last 0.48 seconds. Test held viewer expressions separately. Check the changing mouth against the teeth and oral cavity.
6. Match the camera, light and clip frame between builds. Use the game mixer on the BeltLine for transitions, wheel gaps and live timing. The revised desktop GLB is 8,579,916 bytes with 199,947 triangles. The extra close-up download is 192,000 bytes larger than the gear version.

## Unreal skating and MetaHuman cheer

The **Marcus-Tempo** archive in the [review session](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab) starts from the packed [#560](https://github.com/William-Hill/atl-arcade/pull/560) master. Its README covers the clean rebuild and comparison commands. The desktop provenance records the input, solve and output hashes.

1. Sample Push, Coast, both carves, Land and Land Stumble at 30 Hz in Blender 5.3, including the end keys. Export rest transforms, parent indices and 223 poses. Map Blender metres to Unreal centimetres with `100 * (-y, -x, z)`. Map quaternion XYZW to `(y, x, -z, w)`.
2. Build the 65 bones in Unreal Engine 5.9 Control Rig. Set the Full Body IK root to Hips with PinToInput. Offset the input pose toward the support skate, moving the pelvis back 54–73 mm and lowering it up to 57 mm as the skates pass in Push. Alternate the forward hand with each drive. In Coast, let one hand rise with the sway. In each carve, reach into the turn with the inside arm and bring the outside hand across the chest. Drive both foot goals from the original transforms. Offset Spine2 and both hands with staggered phases and position strengths of 0.86 and 0.82 respectively. Evaluate Forwards Solve with 100 iterations and 20 sub-iterations. In Push, the lateral hip-to-foot gap at each hip excursion fell from 46 and 41 mm to 10 and 5 mm.
3. Convert the solutions to parent-relative rotations on the original rest axes. Apply the knee and ankle pass below, then blend the neck orientation 62% toward the input. Blend local rotations toward the input by 86% on Spine, 38% on Spine1 and 65% on both collarbones. This shifts the bend up the back to clear the jacket hem and limits shoulder twist during the wider reach. Bake the hip translation and linear quaternion keys in the six NLA actions. Check the jacket stripe and sleeve in a carve and overhead in Mute. The existing collarbone weights carry the shoulder motion.
4. In the separate face project, enable MetaHuman Animator and run the Python commandlet with `-AllowCommandletRendering -d3d12`. Process Epic's bundled Color sequence as monocular footage at 30 Hz. Use the first jaw opening, frames 30–57, as a timing reference for a banked combo. Take the 13 frame indices listed in provenance. Average left and right channels before normalizing each curve to its own range. Sample linearly over the 1.2-second cheer. Drive Jaw, LipLift, smile and eyelid compression on the existing face, adding up to 0.65 mm of vertical gaze lift. The turn and landing still use the authored game timing.
5. Verify joint limits and anatomy at 60 Hz, including between keys. Check the collar in all 35 actions, both hem extremes in the edited loops and hand contacts in the grabs. For the comparison only, zero the local groove clock and idle action when the capture starts. Compare the 313 fixed-step BeltLine samples for position, speed, state, clip, action times and wheel gaps. Benchmark separately with the clock running. The desktop export is 9,800,220 bytes and 199,947 triangles.

### Knee tracking and boot flex

The ankle pivot sits about 3 cm above the high top. With the whole skate bound to the foot, Marcus bent sharply above a vertical cuff. Compare the side and front views of Push, then the knee pads as the feet cross in a turn.

1. Sit the hips farther back in the Unreal targets to take some of the bend out of the ankle. After the solve, project the knee direction onto the plane perpendicular to the hip-to-ankle line. Smooth it cyclically with a Gaussian of 1.6 frames and rotate the leg around that line. Keep 45% of shin twist after smoothing it with a width of 1.7 frames. Exclude the duplicate end key from both filters.
2. Start from the original skate orientation. Above 15 mm of estimated wheel clearance, ease the lifted skate toward the shin by up to 35% in Push and 19% in the other loops. Keep the ankle targets. In the exported clips at 30 Hz, the largest adjacent knee twist in the turns fell from 14.0° to 1.8°. Peak shin tilt relative to the foot in Push fell from 55.5° to 45.9°.
3. Sculpt forward and lateral shapes on each boot upper, laces, eyelets and lower calf. Blend the displacement back to zero at the sole and up the calf. The metal eyelets share a material with the trucks, so select by bind height. The wheel, truck and toe stop geometry stays rigid.
4. Use the foot's rotation relative to the shin and their inverse binds to express the shin's rest vertical in boot space. Its X and negative Z components drive the signed lateral and pitch weights in Three.js. Evaluate after terrain IK and wheel settling, including during blends. Blender uses equivalent drivers in Z-up space. A standalone GLB viewer needs the same driver to show the cuff flex.

### Turn lead, landing recovery and chase detail

1. In the carves, offset neck yaw into the turn by 12–18°. The neck, chest and hip weight shifts peak in that order, with offsets of 0.62, 0.20 and 0 radians in the crossover cycle. Solve the 10 clean landing keys and 21 stumble keys separately. Start 5 and 7 cm higher respectively. On the stumble, shift the pelvis sideways and sweep the right hand out for balance. Apply the cyclic knee filter only to the four rolling loops.
2. In Blender, run folds.py through transfer.py. Shape the jacket at the elbow and the twill above the knee pads. Limit the ridges to 8 and 6 mm. Drive each side by the cosine of the bend relative to rest, clamping (0.94 − cosine) / 0.92 to [0, 1]. Three.js evaluates the same shapes alongside cuff flex after IK. Check the jacket in all three hem settings.
3. After export run lod.mjs, then pack.py. Sample the shared clothing atlas and the leather map to generate two 512 px WebP roughness maps, with fine grain and scuff strokes on the guards and leather. PBR uses the green channel. Toon uses the painted color and its own lighting.
4. Use meshoptimizer 1.3.0 on the Draco-decoded vertices with normals and UVs as attributes. Preserve texture seams to prevent pale areas in the curls. Store the three alternate index accessors by material in `extras.chaseIndices`. The animation deduplication script must count and renumber those references when it compacts the accessor list. The chase model draws 8,800 jacket, 5,099 shorts and guard, 44,913 portrait and 20,890 other triangles. The game selects 79,702 triangles past 5 m and restores 199,947 within 4.5 m, accounting for zoom. The viewer uses full detail. Drop empty morph layers on the game copy to reduce GPU texture storage.
5. With shadows enabled, project eight feathered patches onto the local terrain planes in a single transparent draw. Use final wheel hub transforms and a 29 mm wheel radius. Fade from 3 to 115 mm of clearance and hide during grinds. Verify the fade on a jump and check that the outline and ambient occlusion passes skip the patches.

## Dance rhythm at 100 BPM

Extract **Marcus-Groove** from the [review session](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab) beside the game checkout. Its README covers the clean Unreal replay and the cached solve. Use the [dance references](atl-dance-references.md) to check the silhouette and the order of the steps.

1. Sample the 12 dance tracks from the packed Tempo master at 30 Hz. The game plays 24 source frames per beat, or 40 frames per second at 100 BPM. Check a two-beat tap as well as the full clip. A held dance continues through the longer animation.
2. Run the UE 5.9 Control Rig on 488 keyed poses. Lead Drumline Count with the knee opposite the swinging hand, lower the arms in Jam Step, and let them follow the sway in Jam Groove. Draw the elbows in on Bankhead Bounce and bring the hands together on The Prep. Blend the solved arm rotations in parent space.
3. Filter the local quaternions on a continuous hemisphere around each loop. Average the two end poses, exclude the duplicate from the filter, then restore it. Tune widths separately for the footwork, torso and arms in `groove.py`. Use a wider window for Swag Surf than for Bankhead Bounce. Ease into the solved clap around frame 24. Set hip height from the lowest point on the two skate hulls with 0.6 mm clearance at the keys.
4. Bake the 12 NLA tracks and export with the Tempo settings. Compare decoded mesh attributes, morph targets, textures, inverse binds, durations and the 23 other animations. Sample joint limits, clothing and boot intersections at 60 Hz in source time. Check the exported first and last hand and foot positions. The largest foot gap fell from 73.7 mm to below 0.01 mm.
5. Compare the full clips in the viewer and the nine distinct directional slot clips on the BeltLine. Check that Cross Step and Smooth Quad face down the line and both one-beat spins rotate once. The Groove master uses Sit Spin for ATL Rydin. The Ride pass below replaces it on both Marcus players. Jam Groove, Bankhead Bounce and Snap Lean are additional Marcus clips outside the standard directional slots.

## Support changes, ATL Rydin and reactions

Extract **Marcus-Ride** from the [review session](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab) beside the checkout. The kit includes the Groove master and both input players from the revision recorded in provenance. In a scratch copy, move `Content/MarcusRide.uasset` out of Content and run `bash replay.sh` with UE 5.9.0, Blender 5.3.0 and Python with NumPy and SciPy. Use `bash replay.sh --cached` to reuse the included solve. Check both files in review against the SHA-256 values in provenance.

1. Sample the original global poses in Blender. In `solve.py` adjust `step` for each loaded skate and `glide` for the two bars. Pin Hips to the input and solve the feet, chest and hands. The side pushes peak on beats 1, 3, 5 and 7. Drop the hips 5 cm, then recover on each even count. The [Skate Towne stills](https://www.youtube.com/watch?v=oAk30CzZ1TE) informed the stance. Confirm the pattern with an Atlanta rink skater before release.
2. Inspect the result on MarcusRig in Ride.blend. Unmute one NLA track. The entry tracks hold left and right support at frames 0 and 1. The stride has 192 intervals and a repeated endpoint. The packer reads the same solve directly, storing the lower-body entries on Hips and sampling the stride every third frame. This keeps both original skins and all prior animation buffers intact.
3. At 100 BPM, verify that 6.4 seconds of source time play in 4.8 seconds. On each foot, compare Push to Cross Step to Coast and check knee and ankle travel relative to the root. Measure individual wheel gaps after terrain IK. For each grind compare both ankles to an identical frame at zero balance while sweeping drift in both directions.
4. Run `python reactions.py` to reproduce the brow, squint and mouth corner timing from the MetaHuman Animator curves. Use the portrait viewer to check gaze, focus, wince and grin at normal and half speed. Verify the real input path with a jump, a grab held through touchdown and a banked combo.

## ATL Rydin shoulder and entry check

Use **Marcus-Entry** in the same review session for the revised stride. Rebuild with the Ride procedure above. In the stride rig, set clavicle rotation stiffness to 0.55 and guide both upper arms as the hips sway. Lower the hand targets and narrow the reach. The other three dance entries use the original rig.

Measure the playable skeleton after blending. Use Spine to Neck for the torso axis and Shoulder to Arm for the clavicle. The signed angle above the plane perpendicular to that axis is the arcsine of the two unit vectors’ dot product. Measure joint span from LeftArm to RightArm. On the desktop player, Idle spans 48.5 cm and slopes down 7–9°. ATL Rydin went from 37.0–45.4 cm and 9–42° upward to 47.8–48.0 cm and 2–17° downward. These are pose measurements for this character.

For the transition, sample the hands, knees and ankles relative to the player root at 30 Hz. Sweep both support feet at 3 and 9 m/s, a Coast entry and a return to Coast. Sample the lowest wheel against the floor separately in world space. Compare the matching BeltLine frames in the follow camera and check the active clip time through a player swap.

## Dance transfers

In a scratch checkout, put the two Marcus-Entry outputs from the previous step in `assets/skaters/marcus`. The same inputs ship in `ca11252`. Check their hashes against `desktopPlayer.danceTransfers` in provenance. Install the dependencies listed in `scripts/assets/graft-clips.mjs` and run `node scripts/assets/marcus-dances.mjs` from the repository root. It writes both players in place. The script keys the low seat against the left wheel and extends the free leg from bind. It copies the twelve Groove loops into compact and lifts four of them by 4 mm for the compact skate hull. Both runs from the Entry inputs and a second pass on the outputs matched the recorded hashes.

Run `npx playwright test e2e/skater-model.spec.js --project=chromium` for the regression cases. For the wider #591 sweep, enumerate Marcus’s 13 one-button moves at 100 BPM on each player. Sample 45 Push phases and settled Coast at 3 and 9 m/s. For short Coast, roll one frame after Push frames 20 and 37 to cover both skates. At 9 m/s interrupt at frames 1, 5 and halfway, jump at frame 4 and halfway, and start a manual halfway. For a retap, play three frames, coast one and restart. Test a full exit and all 169 ordered pairs including repeats. These are forced view states. Score the actual input sequences separately in the follow camera.

Peak root-relative travel in cm per 30 Hz frame across 3,042 cases, before → after. Each column takes its own maximum across both skates and models. The lowest wheel stayed 0.44–0.58 mm above the flat floor in rolling samples. Airborne samples only measure travel and rotation.

| Transition | Hand | Knee | Ankle |
| --- | ---: | ---: | ---: |
| Push | 66.4 → 18.7 | 29.1 → 7.7 | 72.1 → 17.0 |
| Settled Coast | 54.1 → 14.9 | 17.8 → 6.6 | 37.9 → 11.6 |
| Short Coast | 62.6 → 16.8 | 24.0 → 6.9 | 52.3 → 13.8 |
| Retap | 52.9 → 14.6 | 15.7 → 8.0 | 16.8 → 11.9 |
| Repeat | 44.0 → 13.6 | 15.2 → 8.5 | 20.7 → 14.1 |
| Chain | 78.2 → 23.1 | 34.2 → 12.7 | 74.2 → 19.5 |
| Complete to Coast | 29.7 → 16.1 | 11.8 → 8.5 | 17.0 → 12.0 |
| Interrupt to Coast | 31.8 → 19.2 | 12.6 → 6.4 | 17.9 → 9.0 |
| Manual | 26.6 → 16.0 | 8.9 → 8.5 | 11.8 → 11.8 |
| Jump | 76.4 → 30.0 | 27.1 → 10.5 | 41.7 → 17.5 |

The three largest entry peaks before tuning were Snap Lean, Toe Spin and Swag Surf for hands, Sit Spin, Smooth Quad and Jam Groove for knees, and Sit Spin, Smooth Quad and Toe Spin for ankles. The largest remaining entry peaks are Sit Spin for hands and ankles and Cross Step for knees. Both spins turn once per beat. An interrupted turn now settles at up to 20° per frame instead of cutting by 160°.

Review the BeltLine sequences at full and quarter speed on both players. Two blind AI reviewers scored sampled frames against #451. Swag Surf into Smooth Quad improved from 8 to 10, Sit Spin into Drumline Count from 8–9 to 9–10, and interrupted Toe Spin from 6–7 to 9. The compact supporting heel looks high and the toe pivot is hard to see from behind. Check both with a rink skater before release.

Blender’s joint gate passed all 36 desktop clips and all 13 dances on compact. The compact input had eight failing dances. The 16 other compact failures matched the input reports exactly across Push, carves, air, rail, bail and landing clips.

## Relaxed push and power stroke

Start a scratch checkout with the two players produced by Dance transfers (also in `3c5cc49`). Check both SHA-256 values against `desktopPlayer.pushCycles` in the adjacent provenance. With Node 24 and the project dependencies installed, run `node scripts/assets/marcus-strides.mjs` from the repository root. It writes both players in place. Always start from the input pair when editing. The rebuilt desktop and compact files matched the published hashes byte for byte, including the desktop sparse morphs and chase indices.

Edit the reach, drive, lift, hip height, sway and arm blend on the two takes in that script. It uses the existing Unreal Push and Coast keys, aims the feet along the rolling path, then solves the knees with a forward pole. The heading calculation uses 3 and 10 m/s as design speeds. The two feet run 22 keys apart. Each 44-frame cycle has a closing key identical to the first. Both clips passed the Blender joint and floor gate on both players. In **Marcus-Strides** in the [review session](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab), open the packed Blender 5.3 scene and solo either `push_relaxed` or `push` on the armature in the NLA editor, frames 1–45. The script is the source for deterministic exports.

At 3 and 9 m/s, the previous cycle lasted 1.47 s. The new cycles take 1.93 and 1.36 s respectively. Peak ankle spacing grows from 47.8 to 56.3 cm, peak fore-aft hand separation from 53.2 to 78.9 cm, and average hip height drops from 94.9 to 88.2 cm. The renderer eases between the takes over the 3–9 m/s range.

Sample the live Three.js pose on a flat floor at 30 Hz. Measure each knee in player space. Track the centroid of rigid vertices within 6.5 cm of the bottom of each wheel mesh (or compact skate). Estimate slip as the component of its world displacement perpendicular to the average horizontal wheel heading. Include the skate when it stays within 1 cm of contact in both frames. Record the lowest wheel separately. For every change of supporting side with a wheel height difference above 2 cm, inspect five frames either side. The review archive includes 724 such windows across both revised players. The table gives peaks over entire runs in cm per frame, taking the larger value across both players for each metric.

| Run | Slip before → after | Knee travel before → after |
| --- | ---: | ---: |
| 3 m/s | 3.49 → 0.16 | 8.09 → 2.90 |
| 6 m/s | 5.78 → 0.41 | 8.07 → 4.36 |
| 9 m/s | 8.83 → 0.46 | 8.07 → 6.93 |
| Accelerate 3–12 m/s | 11.91 → 0.84 | 8.09 → 6.92 |
| Push through turns | 10.82 → 3.92 | 8.90 → 7.06 |
| Release for 17 frames and resume | 9.97 → 5.35 | 8.93 → 8.12 |
| Release for four frames and resume | 9.60 → 3.40 | 8.15 → 7.44 |
| Carve and resume at 44 starting offsets | 22.06 → 7.64 | 14.91 → 8.05 |

For the offset sweep, accelerate to 9 m/s, then vary the start of the turn from frame 60 through 103. Steer up to 0.048 radians per frame and release for 17 of each 52 frames. Worst penetration went from 191 mm on compact to 0.5 mm clearance on both rigs. A separate repeated-carve run starting on frame zero reached 8.60 cm of knee travel. Hard turns still show more sideways travel than straight pushes. Review the bank and trailing skate with a rink skater before release.

For the BeltLine comparison, hold the follow camera at 30 Hz and run two input sequences on each player. Accelerate past 12 m/s, coast, push through a left turn and release into a right turn. Then take two short pushes, build speed again and enter Swag Surf. Position, heading, speed, move, simulation tick, combo and run clock matched main at `f3742da` on all 592 frames. In a separate live keyboard run on each rig, hold Shift until speed passes 9 m/s, release to Coast, then press Shift and A together before releasing again.

Keep the two-key rotations when editing Push. They carry 28 held finger curls. The graft step prunes rest poses, and the browser test checks the 28° curl of each index finger at both speeds.

On the NVIDIA T4 in Chromium at 1280×720, warm up once, then replay the first route three times per variant with the live clock and NPCs. Average FPS and GPU draw time (WebGL timer queries) went from 60.00 FPS and 8.617 ms to 59.94 FPS and 8.454 ms on High. The phone preset went from 60.00 FPS and 3.594 ms to 60.01 FPS and 3.735 ms. Both revised presets had a 17.2 ms p95 frame interval and zero intervals over 50 ms. Physical phone testing belongs to #597.

## Rail approach and landing recovery

Run `npx playwright test e2e/rail-balance.spec.js` for both rigs. The view predicts contact from height and fall speed, then uses the measured impact to retime the authored action. The first frame of the landing pose can play during a grab. The grab still scores through the controller. Tune the timing and extra hip drop in `src/render/rail-motion.js` and the approach and descent in `src/render/skater-view.js`.

For the flat-floor comparison against `58cb8d1`, play from the apex at 6 m/s horizontally with effects off. Measure the lowest hip height and peak knee flexion on either side. Tick zero is touchdown. Count to the first Coast pose at 60 Hz, excluding hit stop.

| Impact | Desktop hip / knee | Compact hip / knee | First Coast tick, before → after |
| --- | ---: | ---: | ---: |
| 2.5 m/s clean | 78.8 cm / 121.0° | 74.8 cm / 122.3° | 20 → 16 |
| 11 m/s clean | 69.3 cm / 135.8° | 65.3 cm / 136.9° | 20 → 27 |
| 11 m/s stumble | 64.7 cm / 142.6° | 61.5 cm / 143.4° | 26 → 33 |

At 8 m/s with Mute held through a stumble, the lowest wheel at contact went from 241.2 to 0.51 mm on desktop and 386.5 to 0.50 mm on compact. Across 2.5, 5, 8 and 11 m/s, the lowest wheel stayed within 0.52 mm of the floor through uninterrupted recovery. Samples include a late grab four ticks before contact and a five-frame pause on impact. Jump interrupted the recovery immediately and respawn returned to Coast.

Try Frontside, Soul, Royale, Makio and Unity at 6 m/s on a bar with a 25 mm radius. Start 40 cm below the bar and 30 cm to either side, with balance at ±0.9. On the 0.6 m bar and after 24 ticks on the 3 m bar, the supporting plate was within 0.06 mm vertically and laterally of the bar axis. On the longer ride the largest knee step during the first 12 ticks of the hop fell from 12.9 to 7.0 cm per 60 Hz frame. The shortest bar still needs a fast reach, up to 36.8 cm of hand travel in a frame. Jumping after just three ticks interrupts the approach before the skate seats. In that case the plate can still be 24.6 cm off the axis as Marcus takes off.

On the BeltLine in Chromium, start at `[-112.85681040935425, 13.99248485050504, -880.9479162461375]` with yaw −1.3578. Push for 70 ticks, hold grind for 34 ticks, steer 0.4 for the last 16 and jump. For the clean line, wait 48 ticks and tap Swag Surf. For the stumble, wait eight ticks and hold Mute through touchdown. Also run off the end of the bar, hop at spawn and stage a drop by raising the rail approach start to y = 16.15 m.

Across 1,186 matched chase-camera frames at 30 Hz on both rigs, position, yaw, speed, state, the last two events, impact speed, combo and run clock matched the baseline. The five lines scored 1,708, 912, 900, 50 and 0. Measure the larger step of the two hands or ankles in player space, in cm per frame.

| Window | Desktop before → after | Compact before → after |
| --- | ---: | ---: |
| Frontside entry, hand | 31.3 → 14.7 | 30.6 → 14.6 |
| Hop into grab, hand | 47.4 → 40.0 | 61.1 → 45.7 |
| Stumble recovery, hand | 100.6 → 25.4 | 106.2 → 22.6 |
| Stumble recovery, ankle | 50.3 → 5.5 | 53.8 → 5.2 |

For the keyboard check at the same approach, hold Shift for 70 ticks and F for 30. Press Space for ten ticks and hold Q through the stumble. Release Q and check for Coast. The [review session](https://app.devin.ai/sessions/87f3b27f1cfa46de83f01ef78aec48ab) includes both full-speed and quarter-speed comparisons.

For live timing on the T4, use the held-grab run with the crowd and zone assets on at 1280×720. Warm up once, then measure three runs in Chromium per rig and version. Average FPS went from 47.12 to 48.22 on High and 60.00 to 59.76 on the phone preset. The p95 frame interval went from 33.8 to 33.9 ms and 17.1 to 17.2 ms respectively. Mean GPU draw time went from 10.29 to 9.93 ms and 4.12 to 4.09 ms. High had two intervals just above 50 ms in the revised runs, peaking at 50.3 ms. The other runs had zero. Physical phone testing is tracked in #597.

## Dedicated reaction timing (#594)

The three performances in `assets/skaters/marcus/reactions` are hand-keyed previews. Performer capture, credit, consent and approval are pending. The 1.2 s cheer still follows Epic's Color reference described above. The desktop rig supplies the six extra timing curves to `stepFace`. The compact Marcus model has a painted face.

### Replace the previews

1. Record three separate, evenly lit takes with the whole face visible. For focus, look down before drawing the brows together. For a wince, squeeze the eyes before pressing the lips. For a grin, start at the end of a cheer, close to a broad smile and let the cheeks relax last. Return to rest at the end of each take. Confirm permission to process the video and publish the curves and chosen credit. Keep footage, releases and full solves in private storage.
2. Solve each take separately in MetaHuman Animator as monocular footage. Use the source frame rate and square pixels. For each completed MetaHuman Performance asset, export one JSON array in Unreal Python. Here `performance` is the loaded asset and `path` is a private output path.

   ```python
   import json
   from pathlib import Path

   frames = [dict(row.animation_data) for row in performance.get_animation_data()]
   Path(path).write_text(json.dumps(frames, allow_nan=False), encoding="utf-8")
   ```

3. Trim the lead-in and trailing hold by selecting zero-based inclusive frame bounds. Keep enough of the release for the targets to return to rest. Write a private JSON manifest with three keys, `focus`, `wince` and `grin`. Each value has the following form. Use public-safe take and consent references, the actual credit and recording date. Set `approved` to true only once the take has been approved.

   ```json
   {
     "file": "focus.json",
     "frames": [12, 35],
     "source": "<take ID>",
     "credit": "<performer credit>",
     "consent": "<release reference and permitted use>",
     "date": "YYYY-MM-DD",
     "approved": false
   }
   ```

4. Run `python scripts/assets/marcus_reactions.py ../private/takes.json ../private/review` from the repository root. Solve paths resolve from the manifest. The output directory must be new. Review the two output files together, then copy them into `assets/skaters/marcus/reactions/`. Provenance records each solve's SHA-256 and the exact window. The importer rejects repeated solves, missing metadata, non-finite samples and flat channels.
5. For every `CTRL_expressions_` channel, average L and R. Subtract up from down for the gaze. Normalize each resulting channel independently over the window and interpolate linearly on the gameplay clock. Marcus's existing shape weights and easing set the amplitude.

| Window | MetaHuman channels | Marcus controls |
| --- | --- | --- |
| Focus, 240 ms | eyeLookDown − eyeLookUp, browDown | gaze lock, Focus and RLFocus |
| Wince, 360 ms | eyeSquintInner, mouthLipsPress | stronger of blink or squint, Concern, Purse |
| Grin, 620 ms | mouthCornerPull, eyeCheekRaise | Smile and RLGrin, lid compression and LipLift |

### Review

Run `npx playwright test e2e/skater-face.spec.js` and replay the Eastside sequence at 60 Hz. In the PBR viewer, hold the body still and keep lighting, lens and head position fixed. Compare straight on and at 38° with the previous build. Sample 60 ticks of Coast, 11 Jump, 25 Land Stumble, 45 Coast, then trigger a bank and advance 132 Coast ticks. Compare to the same neutral face after a reset. Check iris direction, lid edges, brows, lip closure, jaw travel and exposed teeth. For the compact model, check the painted portrait and the body transitions.

Against `c768638`, the preview's downward gaze at 100 ms increased from 0.89 to 1.04 mm. At 117 ms into the wince the left lid weight rose from 0.37 to 0.85 while lip press reached 0.23. The grin begins with raised corners as the jaw closes. The jaw peaked at the same point during the cheer. Applying the browser's shape weights to the desktop GLB in Blender gave zero triangle intersections between the lower face and either upper teeth or oral cavity across 273 frames per version.

Chromium on a Tesla T4, 1280×720, clear afternoon on BeltLine Eastside. Push 42 ticks, jump, wait 8 ticks, hold TRICK 34 ticks through impact, wait 28 ticks, jump, wait 8 ticks, hold TRICK 7 ticks and coast 200 ticks. Warm up once and pool three live runs per build with five other skaters. Both builds finished at the same position with 280 points on each run.

| Preset | GLB bytes | FPS before → preview | p95 interval (ms) | Mean GPU draw (ms) | Intervals over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| High | 9,823,472 | 51.99 → 53.91 | 33.6 → 33.1 | 8.090 → 8.615 | 2 → 4 |
| Phone | 2,738,952 | 59.81 → 59.94 | 17.1 → 17.1 | 2.896 → 3.048 | 0 → 0 |

The GLBs match the baseline byte for byte. The six curves total 463 bytes as source JSON. Both presets load the same skater-model JavaScript chunk, which grew from 102,152 to 102,768 bytes (+289 bytes with gzip level 6). The GPU queries cover the whole scene. Physical phone measurements belong to #597.
