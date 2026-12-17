import { fileURLToPath } from "node:url";
import base from "../../../../playwright.config.js";

// Keep the project's one worker and local server. Use the same headless
// Chromium Metal backend as capture.mjs for these graphics-heavy checks.
const cwd = fileURLToPath(new URL("../../../../", import.meta.url));
export default {
  ...base,
  testDir: cwd + "e2e",
  outputDir: cwd + "e2e/.output",
  webServer: { ...base.webServer, cwd },
  use: {
    ...base.use,
    channel: "chromium",
    launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--autoplay-policy=no-user-gesture-required"] },
  },
};
