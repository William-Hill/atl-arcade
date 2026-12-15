import { expect, test } from "@playwright/test";

// A cold program can cost hundreds of milliseconds on the first near draw.
// Check the shader submissions directly so this also runs on a software GPU.
test.use({ viewport: { width: 480, height: 270 } });

for (const quality of ["high", "phone", "low"]) {
  test(`Eastside prewarms close-up outfit shaders and textures on ${quality}/pbr`, async ({ page }) => {
    test.setTimeout(240000);
    await page.addInitScript(() => {
      window.outfitShaders = 0;
      const gl = WebGL2RenderingContext.prototype;
      window.uploads = new WeakSet();
      for (const method of ["texImage2D", "texSubImage2D"]) {
        const upload = gl[method];
        gl[method] = function (...args) {
          const image = args.at(-1);
          if (image instanceof ImageBitmap) window.uploads.add(image);
          return upload.apply(this, args);
        };
      }
      const shaderSource = gl.shaderSource;
      gl.shaderSource = function (shader, source) {
        if (source.includes("uniform vec4 uOutfit")) window.outfitShaders++;
        return shaderSource.call(this, shader, source);
      };
    });
    // Start outside the draw distance so no NPC can upload maps by drawing.
    await page.goto(`/?level=beltline-eastside&quality=${quality}&look=pbr&governor=0&view=fixed&cam=0,300,0,0,301,1&run=free&mute=1&skaters=1&npcseed=1`);
    await page.waitForFunction(() => window.__atl?.skaters?.settled, null, { timeout: 180000 });
    const result = await page.evaluate(async () => {
      const game = window.__atl;
      const nextDraw = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const images = new Set();
      game.scene.getObjectByName("npc-skaters").traverse((mesh) => {
        if (!mesh.isMesh) return;
        for (const material of [mesh.material].flat()) {
          for (const map of [material.map, material.normalMap, material.roughnessMap]) {
            if (map) images.add(map.image);
          }
        }
      });
      const pending = () => [...images].filter((image) => !window.uploads.has(image)).length;
      for (let i = 0; i <= images.size && pending(); i++) await nextDraw();
      const missing = pending();
      const drawn = game.skaters.drawn;
      const initial = window.outfitShaders;
      const close = [];
      for (const id of ["tasha", "rae"]) {
        const npc = () => game.skaters.list.find((skater) => skater.id === id);
        const [x, y, z] = npc().position;
        game.setFixedCamera(x + 5, y + 2, z + 3, x, y + 1, z);
        await nextDraw();
        const { visible, lod } = npc();
        close.push({ id, visible, lod });
      }
      return { initial, late: window.outfitShaders - initial, close, failed: game.skaters.failed, images: images.size, missing, drawn };
    });
    expect(result.failed).toBe(0);
    expect(result.drawn).toBe(0);
    expect(result.images).toBeGreaterThan(0);
    expect(result.missing).toBe(0);
    expect(result.initial).toBeGreaterThan(0);
    expect(result.close).toEqual([
      { id: "tasha", visible: true, lod: 0 },
      { id: "rae", visible: true, lod: 0 },
    ]);
    expect(result.late).toBe(0);
  });
}
