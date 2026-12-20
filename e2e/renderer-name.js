// The WebGL renderer name that the page reads, for a test of the auto
// quality tier (#713). src/render/quality.js gives the tier `low` to a
// software renderer and `high` to a hardware GPU, so a test of the auto tier
// has a different result on each computer. `setRendererName` makes the name
// the same on each computer. It changes the name only: the real renderer
// still draws each frame.
//
// Use: await setRendererName(page, SOFTWARE_RENDERER) before page.goto().

export const SOFTWARE_RENDERER = "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)";
// The name from the hardware run of 2026-12-20 (reports/playwright-519).
export const HARDWARE_RENDERER = "ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)";

const UNMASKED_RENDERER_WEBGL = 0x9246;

export async function setRendererName(target, name) {
  await target.addInitScript(
    ({ name, pname }) => {
      for (const proto of [globalThis.WebGLRenderingContext?.prototype, globalThis.WebGL2RenderingContext?.prototype]) {
        if (!proto) continue;
        const getParameter = proto.getParameter;
        proto.getParameter = function (p) {
          return p === pname ? name : getParameter.call(this, p);
        };
      }
    },
    { name, pname: UNMASKED_RENDERER_WEBGL },
  );
}
