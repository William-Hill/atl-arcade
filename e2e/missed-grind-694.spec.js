import { expect, test } from "@playwright/test";
import { world } from "./skate-objects-ride.js";
import { yawFromHeading } from "../src/sim/skate/controller.js";
import { GRIND } from "../src/sim/skate/constants.js";
import { createSkater, stepSkater } from "../src/sim/skate/skater.js";

// #694: a GRIND hold that misses a ledge by a small distance starts no
// manual. The page plays two scripted rides on the Eastside trail level:
// - beside the dock ledge (dock-ledge:w741961703), 2 m to the side of its
//   front edge (0.8 m outside the snap range), with GRIND held from 3 m
//   before the ledge;
// - on the trail south of the Ponce start, far from every rail, with the
//   same hold: the manual starts as before.
// The pure tests are in src/sim/skate/missed-grind-694.test.js.

const shot = (name) => `e2e/__screenshots__/missed-grind-694-${name}.jpg`;
const SCRIPT = [
  { frames: 108, input: { push: true } },
  { frames: 40, input: { push: true, grind: true } },
];

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// The same ride in the pure simulation.
function simulate(from) {
  const { level, env, skaterEnv } = world();
  let s = createSkater(level, from);
  const seen = { manual: 0, missed: 0, snaps: 0 };
  for (const entry of SCRIPT) {
    for (let i = 0; i < entry.frames; i += 1) {
      s = stepSkater(s, entry.input, 1 / 60, env, { ...skaterEnv, tricks: true });
      if (s.manual) seen.manual += 1;
      if (s.grindMissed) seen.missed += 1;
      if (s.state === "grind") seen.snaps += 1;
    }
  }
  return { end: s, seen };
}

async function ride(page, from) {
  return page.evaluate(
    async ({ script, from }) => {
      const end = await window.__atl.runScript(script, from);
      return { state: end.state, position: end.position, speed: end.speed, stats: end.stats, manual: end.manual, pushing: end.pushing, grindNeedsRepress: end.grindNeedsRepress, links: end.combo?.links?.length ?? 0 };
    },
    { script: SCRIPT, from },
  );
}

test("a GRIND hold beside the dock ledge starts no manual; far from a rail the manual starts (#694)", async ({ page }) => {
  test.setTimeout(300000);
  const errors = collectErrors(page);
  const { env } = world();
  const at = (x, z, yaw) => ({ position: [x, env.sampleGround(x, z).height, z], yaw });

  // 14 m before the front edge of the dock ledge and 2 m to its side, in line with it.
  const edge = env.grindables.find((g) => g.id.endsWith("dock-ledge:w741961703:front"));
  const [a, b] = [edge.points[0], edge.points[edge.points.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const t = [(b[0] - a[0]) / len, (b[2] - a[2]) / len];
  const side = 2;
  expect(side).toBeGreaterThan(GRIND.snapRadius);
  expect(side).toBeLessThan(GRIND.nearRadius);
  const beside = at(a[0] - t[0] * 14 + t[1] * side, a[2] - t[1] * 14 - t[0] * side, yawFromHeading(t[0], t[1]));
  const far = at(-111.13, -893.97, 1.5);

  // The pure simulation: one miss and no manual beside the ledge; a manual far from it.
  const wantMiss = simulate(beside);
  expect(wantMiss.seen).toEqual({ manual: 0, missed: 1, snaps: 0 });
  const wantManual = simulate(far);
  expect(wantManual.seen.manual).toBeGreaterThan(20);
  expect(wantManual.seen.missed).toBe(0);

  await page.goto("/?level=beltline-eastside&mute=1&governor=0&weather=clear&time=14&teach=0&facts=0&cars=0&npcs=0&peds=0");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__atl.level.props && (window.__atl.level.props.loaded || window.__atl.level.props.error), null, { timeout: 180000 });

  const miss = await ride(page, beside);
  await page.screenshot({ path: shot("beside-ledge"), type: "jpeg", quality: 85 });
  expect(miss.state).toBe("rolling");
  expect(miss.manual).toBe(null);
  expect(miss.pushing).toBe(true);
  expect(miss.grindNeedsRepress).toBe(true);
  expect(miss.links).toBe(0);
  expect(miss.stats.snaps).toBe(0);
  expect(miss.stats.bonks).toBe(0);
  // Push stayed on: the speed is that of the pure ride (11.4 m/s), not that of a manual.
  expect(miss.speed).toBeGreaterThan(wantMiss.end.speed - 0.3);
  expect(Math.hypot(miss.position[0] - wantMiss.end.position[0], miss.position[2] - wantMiss.end.position[2])).toBeLessThan(0.5);

  const manual = await ride(page, far);
  await page.screenshot({ path: shot("far-manual"), type: "jpeg", quality: 85 });
  expect(manual.state).toBe("rolling");
  expect(manual.manual).not.toBe(null);
  expect(manual.pushing).toBe(false);
  expect(manual.speed).toBeLessThan(wantManual.end.speed + 0.3);

  expect(errors).toEqual([]);
});
