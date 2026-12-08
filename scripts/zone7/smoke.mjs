import assert from "node:assert/strict";
import { join } from "node:path";
import { launchBrowser, openCapture, startRide, stepRide } from "./capture-session.mjs";

const out = process.argv[2];
const browser = await launchBrowser();
try {
  let samples;
  for (const label of ["a", "b"]) {
    const { page, errors } = await openCapture(browser);
    await startRide(page, [{ frames: 60, input: { push: true } }]);
    const ride = [];
    for (let i = 0; i < 30; i++) {
      const { ticks, ...sample } = await stepRide(page, 2);
      ride.push(sample);
      if (out) await page.screenshot({ path: join(out, label + String(i).padStart(3, "0") + ".jpg"), quality: 94 });
    }
    assert.equal(ride.at(-1).clip, "push");
    assert.deepEqual(errors, []);
    if (samples) assert.deepEqual(ride, samples);
    samples = ride;
    await page.close();
  }
  console.log(JSON.stringify({ browser: browser.version(), frames: samples.length, first: samples[0], last: samples.at(-1) }));
} finally {
  await browser.close();
}
