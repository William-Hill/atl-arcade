import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { withReplayPage } from "./browser.mjs";

const output = process.argv[2];
assert(output, "Usage: node scripts/stride/review-dances.mjs NEW_FILE.json");
const rows = [];
await withReplayPage(async page => {
  for (const name of ["nia", "marcus"]) {
    for (const small of [false, true]) {
      const run = reverse => page.evaluate(async args => {
        const { reviewDances } = await import("/scripts/stride/review-dances.js");
        return reviewDances(...args);
      }, [name, small, reverse]);
      const samples = await run(false);
      // Reversing all three loops exposes leakage through an unkeyed joint
      // even when the score and return to Coast look correct.
      await page.reload();
      const reversed = await run(true);
      assert.deepEqual(reversed.reverse(), samples, name + " dance measurements depend on case order");
      console.log(name, small ? "phone" : "desktop", samples.length);
      assert.equal(samples.length, 32);
      rows.push(...samples);
      await page.reload();
    }
  }
}, { port: Number(process.env.E2E_PORT || 5873) });

for (const row of rows) {
  const points = ["dance_spin", "dance_sitspin"].includes(row.clip) ? 160 : 150;
  assert.deepEqual(row.awards.map(a => a.points), [points, points], JSON.stringify(row));
  assert(row.first <= row.awards[0].tick && row.last > row.awards[0].tick);
  assert.equal(row.exit, "coast", JSON.stringify(row));
  assert(Number.isFinite(row.minSupport) && Number.isFinite(row.maxSupport));
}
writeFileSync(output, JSON.stringify(rows) + "\n", { flag: "wx" });
