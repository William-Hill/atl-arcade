import { chromium } from "@playwright/test";
import { createServer } from "vite";

export async function withReplayPage(run, { port = 0 } = {}) {
  const server = await createServer({ server: { host: "127.0.0.1", port, strictPort: port !== 0 }, logLevel: "error" });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
    const page = await browser.newPage();
    page.on("console", msg => {
      if (msg.type() === "error") console.error(msg.text());
    });
    await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!DOCTYPE html>" }));
    await page.goto(server.resolvedUrls.local[0] + "blank.html");
    await run(page);
  } finally {
    await browser?.close();
    await server.close();
  }
}
