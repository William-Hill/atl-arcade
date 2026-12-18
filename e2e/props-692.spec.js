import { expect, test } from "@playwright/test";
import { world } from "./skate-objects-ride.js";
import { yawFromHeading } from "../src/sim/skate/controller.js";

// #692: a head-on hit of a street prop beside the Eastside trail does not
// stop the skater dead, and a low curb on a grade is not a wall. The page
// plays two scripted rides with the push held and no steer:
// - into the tree at (-110.84, -863.99), stations 28 to 30;
// - onto the sidewalk w741961718 past the south end, where the Autopilot
//   run of 2026-12-17 stood for 17 s.
// The pure tests are in src/sim/skate/props-692.test.js.

const shot = (name) => `e2e/__screenshots__/props-692-${name}.jpg`;

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function ride(page, script, from) {
  return page.evaluate(
    async ({ script, from }) => {
      const end = await window.__atl.runScript(script, from);
      return { state: end.state, position: end.position, speed: end.speed, stats: end.stats };
    },
    { script, from },
  );
}

test("the skater glances off a tree and rolls up a curb on a grade, with no bonk (#692)", async ({ page }) => {
  test.setTimeout(300000);
  const errors = collectErrors(page);
  const { env } = world();
  const at = (x, z, yaw) => ({ position: [x, env.sampleGround(x, z).height, z], yaw });

  await page.goto("/?level=beltline-eastside&mute=1&governor=0&weather=clear&time=14&teach=0&facts=0&cars=0&npcs=0&peds=0");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.props && (window.__atl.level.props.loaded || window.__atl.level.props.error), null, { timeout: 180000 });

  // 8 m east of the tree, heading west at it.
  const tree = await ride(page, [{ frames: 150, input: { push: true } }], at(-102.84, -863.99, yawFromHeading(-1, 0)));
  await page.screenshot({ path: shot("tree"), type: "jpeg", quality: 85 });
  expect(tree.stats.bonks).toBe(0);
  expect(tree.stats.glances).toBeGreaterThan(0);
  expect(tree.speed).toBeGreaterThan(3);
  expect(Math.hypot(tree.position[0] + 110.84, tree.position[2] + 863.99)).toBeGreaterThan(2);

  // Below the curb of the sidewalk, heading up the grade at it.
  const curb = await ride(page, [{ frames: 150, input: { push: true } }], at(-76.06, -717.11, 1.75));
  await page.screenshot({ path: shot("curb"), type: "jpeg", quality: 85 });
  expect(curb.stats.bonks).toBe(0);
  expect(curb.position[2]).toBeLessThan(-718.7);

  expect(errors).toEqual([]);
});
