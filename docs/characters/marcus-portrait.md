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

Sample 16,000 dark crown roots on the evaluated surface. Encode root relative to (0, 0, 1.74) m scaled by six, normal and tangent as nine little-endian signed normalized 16-bit integers. Reconstruct eight segments per coil on the head bone. Fetch this optional file when the camera approaches within 1.85 m. Keep the silhouette in the base mesh so distant shots and failed downloads still have hair. The character viewer supplies soft portrait lighting. Check the player separately under neighborhood lighting.

## Export and review

Export one skinned mesh with sparse position morphs, 65 joints and all 35 NLA tracks using Blender's Draco and WebP options. Keep both jacket controls, rigid wheel geometry and all four facial correctives (RLHalf, RLGrin, RLFocus and RLCheer). Compare hashes of the animation samplers and inverse bind data. Draco can reorder compressed cavity data, so also compare the decoded geometry. Preserve the reviewed binary and record its hash in the adjacent provenance.

Run the skater joint gate at native and half frames. Check grip distance, skate clearance, the neckline, both hem extremes and the 11.1 cm right-foot lead in Coast. Review a portrait under the viewer's lighting, then test Push, Coast, turns, both jam accents, full repeats, Japan, Mute and landings on the game mixer. Time the released game clock on the same route, quality preset and GPU. A fixed-step movie alone cannot measure live frame rate.

Use the full Vitest suite, the production build and the skater-model Playwright spec. Verify a desktop switch after NPCs load and automatic phone selection. The desktop player target is below 200,000 triangles and 10 MB. Use the compact models for mobile, NPCs and distant skaters.
