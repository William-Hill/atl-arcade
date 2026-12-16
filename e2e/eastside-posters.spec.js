import { test, expect } from "@playwright/test";

// Exercise the production atlas and both faces of the real banner mesh
// without loading the rest of the city. In-game replays live in #637.
test("each approach reads the right print in both directions on the shared atlas", async ({ page }) => {
  await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("/blank.html");
  const result = await page.evaluate(async () => {
    const { trailBanners } = await import("/src/render/trail-gardens.js");
    const labels = [];
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
      const p = new DOMPoint(x, y).matrixTransform(this.getTransform());
      labels.push({ text, u: p.x / this.canvas.width, v: 1 - p.y / this.canvas.height });
      return paint.call(this, text, x, y, ...args);
    };
    const poles = [[-112.84, -915.76], [56.43, -510.76], [-146.58, 787.24], [338, -12]];
    const mesh = trailBanners(poles.map(([x, z]) => ({ x, y: 0, z, yaw: 0 })));
    const { position, normal, uv } = mesh.geometry.attributes;
    const atlas = mesh.material.map.image;
    const faces = [];
    for (const [x, z] of poles) {
      for (const side of [1, -1]) {
        const corners = [];
        for (let i = 0; i < position.count; i++) {
          if (Math.abs(position.getZ(i) - z) > 0.02 || normal.getZ(i) !== side) continue;
          corners.push({ right: (position.getX(i) - x) * side, y: position.getY(i), u: uv.getX(i), v: uv.getY(i) });
        }
        const left = corners.toSorted((a, b) => a.right - b.right)[0];
        const right = corners.toSorted((a, b) => b.right - a.right)[0];
        const top = corners.toSorted((a, b) => b.y - a.y)[0];
        const bottom = corners.toSorted((a, b) => a.y - b.y)[0];
        faces.push(labels.filter(p => left.u < p.u && p.u < right.u && bottom.v < p.v && p.v < top.v).map(p => p.text));
      }
    }
    return { size: [atlas.width, atlas.height], faces };
  });
  expect(result.size).toEqual([1024, 512]);
  expect(result.faces).toEqual([
    ["PONCE"], ["PONCE"], ["FOURTH", "WARD"], ["FOURTH", "WARD"],
    ["KROG"], ["KROG"], ["ATL", "✦"], ["ATL", "✦"],
  ]);
});
