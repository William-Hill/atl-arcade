import { expect, test } from "@playwright/test";

// #431: a landmark template loads only when the camera comes within the far
// plane + LANDMARK_LOAD_MARGIN of its model. Both models stand more than
// 940 m from the BeltLine Eastside spawn, so a ride from the spawn does not
// download them. The specs use ?look=toon: the pbr look (the default since
// #497) draws the Ponce City Market GLB in place of its template (#519).

// The waits below allow 120 s; the test timeout matches them. With ?fog=0 the
// overview view takes more than 30 s in SwiftShader (#519).
test.describe.configure({ timeout: 120000 });

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function open(page, query) {
  const templates = [];
  page.on("request", (req) => {
    if (/(ponce-city-market-tower|krog-street-market-front)[^/]*\.js/.test(req.url())) templates.push(req.url());
  });
  await page.goto(`/?level=beltline-eastside&mute=1&time=14&weather=clear&look=toon&${query}`);
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.frames > 30, null, { timeout: 120000 });
  await page.waitForFunction(() => window.__atl.level.landmarks?.loaded, null, { timeout: 120000 });
  return templates;
}

test("the spawn loads no landmark template", async ({ page }) => {
  const errors = collectErrors(page);
  const templates = await open(page, "");
  const lm = await page.evaluate(() => window.__atl.level.landmarks);
  expect(lm).toMatchObject({ towers: 0, loading: 0, failed: 0, signs: 1, loaded: true });
  expect(templates).toEqual([]);
  expect(errors).toEqual([]);
});

test("a camera near Ponce City Market loads that template only", async ({ page }) => {
  const errors = collectErrors(page);
  const templates = await open(page, "view=fixed&skater=capsule&cam=-120,70,-760,-219,48,-915");
  const lm = await page.evaluate(() => window.__atl.level.landmarks);
  expect(lm).toMatchObject({ towers: 1, loading: 0, failed: 0, loaded: true });
  expect(templates).toHaveLength(1);
  expect(templates[0]).toMatch(/ponce-city-market-tower/);
  expect(errors).toEqual([]);
});

test("?landmarkload=all loads both templates at the spawn", async ({ page }) => {
  const errors = collectErrors(page);
  const templates = await open(page, "landmarkload=all");
  const lm = await page.evaluate(() => window.__atl.level.landmarks);
  expect(lm).toMatchObject({ towers: 2, loading: 0, failed: 0, loaded: true });
  expect(templates).toHaveLength(2);
  expect(errors).toEqual([]);
});

test("with ?fog=0 (a 4000 m far plane), an overview camera loads both templates", async ({ page }) => {
  const errors = collectErrors(page);
  const templates = await open(page, "view=fixed&skater=capsule&fog=0&cam=900,900,1100,0,0,0");
  const lm = await page.evaluate(() => window.__atl.level.landmarks);
  expect(lm).toMatchObject({ towers: 2, loading: 0, failed: 0, loaded: true });
  expect(templates).toHaveLength(2);
  expect(errors).toEqual([]);
});
