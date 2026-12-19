// #724: no support of the Freedom Parkway bridge model stands on the Eastside
// trail line. The spec runs the ray sweep of the trail line
// (scripts/zones/ponce-krog-line-probe.mjs) in the game, from station 1,000 m
// to station 1,120 m. The bridge is from approximately 1,030 m to 1,085 m.
// The sweep has no people and no cars, so each hit is a part of the world.
//
//   npx playwright test e2e/freedom-pier-724.spec.js --project chromium --trace off
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("the ray sweep finds no world object on the trail line under the Freedom Parkway bridge", async ({ baseURL }) => {
  test.setTimeout(20 * 60000);
  const folder = test.info().outputPath();
  mkdirSync(folder, { recursive: true });
  const file = `${folder}/line-probe.json`;
  execFileSync("node", ["scripts/zones/ponce-krog-line-probe.mjs", file, "1000", "1120"], { env: { ...process.env, EASTSIDE_URL: `${baseURL}/` }, stdio: "inherit", timeout: 18 * 60000 });
  const { from, to, hits } = JSON.parse(readFileSync(file, "utf8"));
  expect([from, to]).toEqual([1000, 1120]);
  expect(hits).toEqual([]);
});
