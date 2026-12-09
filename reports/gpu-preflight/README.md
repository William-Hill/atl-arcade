# GPU preflight (Task 0 of the handoff of 2026-12-08)

Date: 2026-12-09. Machine: a Devin cloud session with one attached GPU. Base: `main` at `d2c636d7`.

Result: **PASS.** Step 1 and step 3 pass. Tasks 1 and 2 can use the GPU.

## Setup that was necessary

The session started with no GPU. The owner approved a GPU (an NVIDIA T4, the only type that is available). The machine restarted with the card, but with no driver. The driver was installed with the `setup-nvidia-driver` action (`github.com/CognitionAI/actions/setup-nvidia-driver`, Ubuntu packages `nvidia-driver-580-server` and `nvidia-utils-580-server`). The repository blueprint now has this action and Blender 5.3.0 in its `initialize` section, so a new session gets both.

Blender 5.3.1 was released on 2026-12-08, less than 7 days ago. This report uses Blender 5.3.0 (released 2026-11-10). It is at `~/tools/blender-5.3.0-linux-x64/blender`, and `~/tools/blender` points to it. Blender 5.2.3 stays installed.

## 1. `nvidia-smi`

| Item | Value |
|---|---|
| GPU | Tesla T4 |
| Memory | 15360 MiB |
| Driver | 580.196.07 |
| CUDA version of the driver | 13.0 |

## 2. Cycles devices in Blender 5.3.0 (no screen)

Command: `~/tools/blender -b --factory-startup --python <script>`. The script calls `bpy.context.preferences.addons["cycles"].preferences.get_devices()`.

| Type | Device |
|---|---|
| CUDA | Tesla T4 |
| OPTIX | Tesla T4 |
| CPU | Intel Xeon Platinum 8259CL CPU @ 2.50GHz |

HIP and oneAPI have no device (`HIPEW initialization failed`). This is correct for an NVIDIA card.

## 3. WebGL renderer of headless Chromium

Script: `node reports/gpu-preflight/webgl-probe.mjs`. Playwright 1.63.0, the Chromium of Playwright. The results are the same for the headless shell and for the new headless mode.

| Launch flags | `UNMASKED_RENDERER_WEBGL` |
|---|---|
| (none) | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) |
| `--use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist --enable-gpu` | **ANGLE (NVIDIA, Vulkan 1.4.312 (NVIDIA Tesla T4 (0x00001EB8)), NVIDIA)** |
| `--use-angle=gl-egl --ignore-gpu-blocklist --enable-gpu` | ANGLE (Mesa, llvmpipe (LLVM 15.0.7 256 bits), OpenGL ES 3.2) |
| `--use-angle=gl --ignore-gpu-blocklist --enable-gpu` | ANGLE (Mesa, llvmpipe (LLVM 15.0.7 256 bits), OpenGL 4.5) |
| `--use-gl=egl --ignore-gpu-blocklist --enable-gpu` | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) |

The flags that give the hardware GPU: `--use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist --enable-gpu`. The OpenGL paths of ANGLE give llvmpipe (a software GPU), because the NVIDIA EGL path is not selected. `playwright.config.js` and `scripts/playtest.mjs` still use `--enable-unsafe-swiftshader`. This report does not change them; the change of the test flags is a separate pull request (#519, #157).

## 4. Quality tier on `/?level=beltline-eastside`

Script: `node reports/gpu-preflight/tier-probe.mjs [default|hardware]`, with `npm run dev -- --port 5180`. No `?quality` flag. Viewport 1280 x 720. The script waits for `__atl.ready` and 5 frames, then reads `__atl.render.quality` and the time of 300 animation frames.

| Flags | Renderer | Tier | Time to ready | Median rate of 300 frames |
|---|---|---|---|---|
| default (the flags of `playwright.config.js`) | SwiftShader | low | 16.0 s | 0.81 FPS |
| hardware (ANGLE Vulkan) | NVIDIA Tesla T4 | **high** | 16.4 s | 59.9 FPS |

The 59.9 FPS is the frame rate of the animation-frame callbacks with the default camera at the spawn. It is not the FPS gate of #157. The headless browser can limit the rate to 60. The playtest of #157 is a separate measurement.

## 5. CPU, memory, disk

| Item | Value |
|---|---|
| CPU | 8 cores, Intel Xeon Platinum 8259CL @ 2.50GHz |
| Memory | 31 GiB |
| Disk | 124 GB, 72 GB free |
| OS | Ubuntu 22.04.5 LTS, kernel 6.8.0-1060-aws |

## Problem found: empty files after the restart

After the restart that attached the GPU, the 132 tracked files that changed between the snapshot commit `1f7f88b5` and `main` were 0 bytes in the checkout. The dev server served the empty files, and `window.__atl` was not defined. `git checkout -- <files>` restored them. A new session that restarts should run `git status` before a test.

## Not verified

- Cascadeur, Xvfb, and VirtualGL (Task 1).
- The GPU time of this check. The session had the GPU for about 25 minutes when this report was written.
