# Handoff to Devin: GPU cloud work for Skate ATL (2026-12-08)

Repository: `William-Hill/atl-arcade`. Base: `main` at `252f697c` or later.
Read `AGENTS.md` first. It has the project rules and the political rules.

## 1. Why this handoff exists

Until now, each cloud session had 4 CPU cores, 15 GB of memory, and no GPU.
That caused three limits:

- Cascadeur did not run in the cloud. Its Linux build asks for an NVIDIA GPU (GTX 950 or better).
- Headless Chromium used SwiftShader. Each FPS value and each flicker check in `docs/decisions.md` is from a software GPU.
- Each Blender render and bake ran on the CPU.

The owner says that Devin cloud agents now have GPUs. No person verified this for this repository.
Task 0 is the check.

## 2. Rules for this work

- One issue for each pull request. Target `main`. Do not merge your own pull request.
- Write all text in ASD-STE100 Simplified Technical English, with American spelling.
- Do not add attribution lines to commits or pull request bodies.
- Record each decision in `docs/decisions.md`. This file conflicts on almost each branch. To resolve it, keep both sides, `main` side first.
- Put a `provenance.json` next to each generated asset (tool, prompt, credits, date).
- Keep each GLB under 10 MB. Commit no secrets and no license keys.
- Use dependency versions that are at least 7 days old.
- CI runs only the Vercel deploy and the smoke test. Run `npm test` and `npm run build` yourself before each push.
- State what you verified and what you did not verify, with exact numbers.
- Do not sign in to an account and do not accept a license. Stop and ask the owner.

## 3. Task 0: prove the GPU (do this first)

Record the output of each step in `reports/gpu-preflight/README.md`.

1. Run `nvidia-smi`. Record the GPU model, the memory, and the driver version.
2. Run Blender 5.3 with no screen and list the Cycles devices (`bpy.context.preferences.addons["cycles"].preferences.get_devices()`). Blender 5.2.4 crashed on the zone scripts; use 5.3.
3. Start headless Chromium through Playwright and read the WebGL renderer string (`WEBGL_debug_renderer_info`). It must not contain `SwiftShader` or `llvmpipe`. Record the launch flags that give a hardware GPU.
4. Load `/?level=beltline-eastside`. Record which quality tier `src/render/quality.js` selects. A hardware GPU gets the high tier.
5. Record the CPU count, the memory, and the disk space.

If step 1 or step 3 fails, stop. Report the failure to the owner. Tasks 1 and 2 need the GPU.

## 4. Task 1: Cascadeur in the cloud (issue #117, then #510)

### What is known

- Draco: the Cascadeur import cannot read a Draco GLB. Import a GLB without Draco, export without Draco, then compress in Blender (`docs/decisions.md`, "Cascadeur check for M1-02").
- Network: the owner allowed `cascadeur.com` and `www.cascadeur.com` on the `atl-arcade` environment on 2026-11-21. Confirm that this is true for the Devin environment.
- License: the download needs an accepted Nekki end-user license and a registered account. The app needs a sign-in. **The owner must do these steps.** Ask the owner; do not do them.
- Plan: the earlier test used the Free plan. Read the current Cascadeur license terms for export limits and for commercial use. Report what you find before you ship a clip.
- Screen: Cascadeur is a desktop application. A cloud machine needs a virtual display (for example Xvfb with the NVIDIA driver, or VirtualGL). This is not tested.
- Control: the Mac test from 2026-12-01 to 2026-12-03 used the script method. The Cascadeur MCP on the Mac failed with `ECONNREFUSED`. Find out which method works on Linux.

### What the Mac test found (2026-12-01 to 2026-12-03)

- Push: good. Wheel penetration went from 2.6 cm to 0.7 cm.
- Coast: replaced by an arcade glide.
- Jump: rejected. The arms moved past their limits.
- Landing: no real gain.
- The push clip had an ankle flip of 175 degrees before the fix.

### Steps

1. Get Cascadeur to start on the cloud machine, with the owner for the license and the sign-in.
2. Import `nia-nodraco.glb`. Make it from `assets/skaters/nia/skater.glb` in Blender (the steps are in `docs/decisions.md`).
3. Prove one round trip on the `push` clip: import, AutoPhysics, export, Draco in Blender, `scripts/assets/graft-clips.mjs`.
4. Run the gate. It is the acceptance for each clip:
   - `npm run gate:skaters` (set `BLENDER` to the Blender 5.3 program).
   - `npm run gate:skaters:self-test` is the control.
   - Limits: `scripts/blender/skater_joint_limits.json` (65 joints, 18 profiles).
5. Then do the clips of #510. On `main`, 39 of 67 clips fail the gate (`docs/characters/joint-gate/`). The blind scorecard is in `docs/characters/clip-scorecard/`.
6. For each clip, give a contact sheet before and after, and the gate result before and after.

### Done

- A document with the exact setup steps, so that a new cloud session can repeat them.
- The `push` clip passes the gate, and it shows in the game in a Playwright screenshot.
- A list of clips that Cascadeur made better, made worse, or did not change.

### Known trap

A local gate run changes `docs/characters/joint-gate/nia.json` because of ties between Blender versions. Do not commit that change unless the clips changed.

## 5. Task 2: checks that need a hardware GPU

Each item is a separate issue and a separate pull request.

| Issue | What to do on the GPU |
|---|---|
| #519 | 16 Playwright tests fail on `main` (`e2e/beltline.spec.js` 14 of 15, `e2e/npcs.spec.js:30`, `e2e/npc-skaters.spec.js:31`). Find the cause on an idle machine. Read the trace for the time when `landmarks.towers` becomes 2. |
| #484 | Zone decal flicker. The fix of PR #517 is not shown to work. Measure the changed pixels on a 1 mm camera move with a hardware GPU, and check in motion. Make `e2e/zone-seams.spec.js` assert the count. |
| #157 | The 55 FPS median on the high tier. No run on a real GPU exists. Run `npm run playtest:beltline` and record the result. |
| #518, #520 | Make the stored screenshots again (`e2e/__screenshots__/`, `reports/city-clipping-286/`, `e2e/__screenshots__/facade-rules/`). Planter 2 moved from 4.5 m to 5.5 m. |
| #514 | Zone 6 follow-ups, with the browser `scripts/zones/eastside-zone-6/verify.mjs`. |
| no issue | `scripts/zone7/routes.mjs` exits 1 on `main` (`crossingMarketSouth`). Create an issue, then fix it. |

Also propose a CI job that runs `npm test` on each pull request. Do not change the hosted workflows without the owner's approval; hosted CI is the owner's cost.

**Limit:** a cloud GPU is a desktop-class GPU. It does not replace a phone. Issues #469, #493, and #462 still need a physical phone.

## 6. Task 3: Blender work that a GPU makes practical

| Issue | Work |
|---|---|
| #506 | Nia from a Tripo sculpt wrapped on the MetaHuman donor mesh: fix the look. Continue PR #416 (conform PASS, cost PASS, look FAIL). The high-to-low texture bake is a GPU task in Cycles. Read PR #412 for the license result. |
| #507 | Garments as separate meshes on one common body, with cloth baked to bones. The cloth solver of Blender runs on the CPU; the GPU helps with the preview renders only. |
| #508 | Hair as a bone chain with follow-through. |
| #505 | Stepped clips on twos and beat retime in the Blender bake. |
| #484 | Bake the saw cut sheets to one side of the pavement, and fix the gray wedge at the north approach of the Ralph McGill bridge (`scripts/blender/`). |

## 7. Task 4: explore what else the GPU makes possible

These items have no issue yet. Do Task 0 first. For each item, do a small test (2 hours at most), then write a result in `docs/research/2026-12-gpu-cloud/<item>.md`: what you ran, the time, the cost, the result, and a recommendation (ADOPT, LATER, or NO). Create an issue only for an ADOPT result. Do not ship an asset from a test.

| Item | Test | Question to answer |
|---|---|---|
| High tier evidence | Run the Autopilot playtest and the screenshot specs on the high tier with the PBR look. | Can the cloud GPU be the standard machine for the stored screenshots and the FPS gate? How much do results vary between runs? |
| Video capture | Record 60 s of the game at full frame rate with hardware encode. | Can a cloud session make trailer clips and Autopilot evidence video? What is the frame rate with capture on? |
| Cycles bakes | Bake one zone package and one skater (high to low: normal, ambient occlusion, base color) on the GPU. | How long is a bake against the CPU time? Does the result fit the texture budget? |
| Lightmaps | Bake a lightmap for one zone in Cycles. | Does baked light look better than the current look at the same draw cost? The shadow map is off on the geodata level. |
| Music | Run ACE-Step 1.5 on the GPU. The 4 loops of the game came from a CPU run (`docs/decisions.md`). | Time for each loop, and can the full model with the 5 Hz LM run? |
| Texture and mural models | Run one open image model for a ground texture and for a mural concept. | Quality against the current sources. Murals, not graffiti. Read the model license. |
| Image to 3D | Run one open image-to-3D model on a prop. Compare with Meshy and Tripo, which cost credits. | Quality, triangle count, and the license for a commercial game. |
| Motion from video | Run one open pose model on a skate video that the owner supplies, and retarget to the Mixamo rig. | Does the result pass `npm run gate:skaters`? Real skaters must review the move set before release. |
| Cloth and hair bake | Simulate a garment and a hair chain in Blender, then bake to bones (#507, #508). | The solver runs on the CPU. Does the GPU help more than the preview renders? |
| Texture compression | Encode the game textures to KTX2 with a GPU encoder. | The decision log estimates a saving of about 30 MB of GPU memory. Measure it on the real GPU. |

Rules for each test:

- Read the license of each model and each dataset before you run it. Record it. A model that does not permit commercial use gets a NO.
- The MetaHuman license does not permit AI training on MetaHuman data (PR #412).
- Use no video and no image of a real person without the owner's approval.
- Record the GPU hours of each test. The owner pays for the machine.

## 8. State of `main` on 2026-12-08

Train 1 merged 11 pull requests: #430, #512, #460, #461, #511, #513, #516, #515, #465, #517, #466.

- New on `main`: `src/render/effects/skate-fx.js` (grind and carve sparks), the Blender joint gate, zone 6, the skate objects on the first Ponce block, the facade rules, the decal depth offset, the ground view test, the city clipping fix.
- Level chain: `src/level/levels.js`. `scripts/place-skate-objects.mjs` `baseLevel()` copies this chain. When you add a level step, add it in the two places, then run `node scripts/place-skate-objects.mjs --check`.
- Open follow-ups: #518, #519, #520, #484, #510, #514, #502, #503.
- Not on `main`: the realistic Nia with wheels (`b050f969`, branch `feat/realistic-nia-wheels`).
- No Playwright run covers `main` after these merges.
- Triage report: `docs/triage/2026-12-08-backlog-audit.md`.

## 9. Order

1. Task 0.
2. Task 1 step 1 (the owner must be available for the license) and Task 2 issue #519, at the same time.
3. Task 2, the other items.
4. Task 1, the clips of #510.
5. Task 3.
6. Task 4, one item at a time. Start with the high tier evidence and the Cycles bakes, because Tasks 2 and 3 use them.
