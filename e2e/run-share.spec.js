import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import sharp from "sharp";
import handler from "../api/run.js";
import { SITE } from "../src/run-link.js";

test("copy a completed run with Enter without replaying", async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: (text) => { window.copied = text; } } });
  });
  await page.goto("/?level=greybox&mute=1&name=private");
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.frames > 5);
  await expect(page.locator(".results-copy")).toHaveCount(0);
  await page.evaluate(() => window.__atl.goals.setTimeLeft(0));
  const button = page.getByRole("button", { name: "Copy run link" });
  await expect(button).toBeVisible({ timeout: 60000 });
  expect(await page.evaluate(() => window.copied)).toBeUndefined();
  await button.press("Enter");
  await expect(page.getByText("Run link copied")).toBeVisible();
  expect(await page.evaluate(() => window.copied)).toBe(SITE + "/api/run?level=greybox&score=0");
  await page.screenshot({ path: test.info().outputPath("results.png") });
});

// RUN_SHARE_URL selects the deployment. Request its own image path even
// though the public metadata always uses the trusted production origin.
test("run preview HTML and JPEG", async ({ page, request, baseURL }) => {
  let origin = process.env.RUN_SHARE_URL;
  let server;
  if (!origin) {
    server = createServer(handler).listen(0, "127.0.0.1");
    await once(server, "listening");
    origin = "http://127.0.0.1:" + server.address().port;
  }
  try {
    const path = "/api/run?level=beltline-eastside&score=987654321";
    await page.goto(new URL(path, origin).href);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /987,654,321.*BeltLine Eastside/);
    for (const attr of ['property="og:image"', 'name="twitter:image"']) {
      await expect(page.locator("meta[" + attr + "]")).toHaveAttribute("content", SITE + path + "&image=1");
    }
    await expect(page.getByRole("link")).toHaveAttribute("href", "/?level=beltline-eastside");
    const jpeg = async (query) => {
      const response = await request.get(new URL("/api/run?" + query + "&image=1", origin).href, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("image/jpeg");
      const bytes = await response.body();
      expect(await sharp(bytes).metadata()).toMatchObject({ width: 1200, height: 630, format: "jpeg" });
      return bytes;
    };
    const art = await jpeg("level=beltline-eastside&score=987654321");
    expect(art.equals(await jpeg("level=beltline-eastside&score=1"))).toBe(false);
    expect(art.equals(await jpeg("level=greybox&score=987654321"))).toBe(false);
    expect(art.equals(await jpeg("level=rink&score=1500"))).toBe(false);
    await page.screenshot({ path: test.info().outputPath("preview.png") });
    for (const url of [new URL("/", server ? baseURL : origin), new URL(path + "&private=yes", origin)]) {
      await page.goto(url.href, { waitUntil: "commit" });
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", SITE + "/share/skate-atl-card-1200x630.jpg");
    }
  } finally {
    server?.close();
  }
});

test("the rink preview starts a new gated rink run without importing a score", async ({ page, baseURL }) => {
  test.setTimeout(120000);
  let origin = process.env.RUN_SHARE_URL;
  let server;
  if (!origin) {
    server = createServer(handler).listen(0, "127.0.0.1");
    await once(server, "listening");
    origin = "http://127.0.0.1:" + server.address().port;
  }
  try {
    await page.goto(origin + "/api/run?level=rink&score=1500");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", SITE + "/api/run?level=rink&score=1500&image=1");
    expect(await page.locator("img").evaluate(img => img.naturalWidth)).toBe(1200);
    await page.screenshot({ path: test.info().outputPath("rink-share.png") });
    const play = page.getByRole("link");
    await expect(play).toHaveAttribute("href", "/?level=rink&rink=1");
    // Route only the local fixture across the two loopback ports.
    if (server) await page.route(origin + "/?level=rink&rink=1", route =>
      route.fulfill({ status: 302, headers: { location: baseURL + "/" + new URL(route.request().url()).search } }));
    await play.click();
    await page.waitForFunction(() => window.__atl?.level.name === "rink" && window.__atl.ready, null, { timeout: 90000 });
    expect(await page.evaluate(() => window.__atl.goals.json.score)).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem("atl.leaderboard.rink"))).toBeNull();
  } finally {
    server?.close();
  }
});
