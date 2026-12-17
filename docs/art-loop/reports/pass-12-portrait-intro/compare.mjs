// Run beside the two capture logs. Camera and projection checks use the
// precision recorded in the logs, down to 0.1 mm for camera coordinates.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const read = label => JSON.parse(readFileSync(new URL(label + "-measurements.json", import.meta.url))).cases;
const before = read("before");
const after = read("after");
assert.equal(before.length, 5);
assert.equal(after.length, before.length);
for (const base of before) {
  const now = after.find(c => c.name === base.name);
  for (const key of ["query", "viewport", "deviceScaleFactor", "gpu", "title", "safe"]) assert.deepEqual(now[key], base[key]);
  for (const phase of ["intro", "ride"]) {
    if (!base[phase]) continue;
    for (const key of ["position", "camera", "intervals"]) assert.deepEqual(now[phase][key], base[phase][key]);
    console.table([base[phase], now[phase]], ["intervals", "fps", "p95", "p99", "worst", "over25"]);
  }
  const { width, height } = now.viewport;
  assert.equal(now.frames.length, 8);
  const scale = now.deviceScaleFactor;
  const rows = now.frames.map((f, i) => {
    const old = base.frames[i];
    for (const key of ["seconds", "opacity", "camera", "skaterX", "skaterY", "skaterHeight"]) assert.deepEqual(f[key], old[key]);
    if (width >= height) assert.deepEqual(f, old);
    else {
      // Check independently against the design limits, with a taller head
      // proxy than the one recorded for Nia in the screenshots.
      assert.ok(f.left >= 0 && f.right <= .84 * width && f.top >= .14 * height && f.bottom <= .65 * height);
      assert.ok(f.skaterY - .75 * f.skaterHeight > f.bottom);
      assert.ok(f.skaterX > 0 && f.skaterX < width);
    }
    return { seconds: f.seconds, opacity: f.opacity, before: Math.round(old.gap * scale), after: Math.round(f.gap * scale) };
  });
  console.log(now.name, "gap in output pixels");
  console.table(rows);
}
