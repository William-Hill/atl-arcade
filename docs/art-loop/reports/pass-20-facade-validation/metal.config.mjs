// Run against the already serving worktree on the pass port.
import config from "../../../../playwright.config.js";
import { resolve } from "node:path";

export default {
  ...config,
  testDir: resolve(import.meta.dirname, "../../../../e2e"),
  outputDir: resolve(import.meta.dirname, "../../../../node_modules/.pass20/results"),
  webServer: undefined,
  use: {
    ...config.use,
    channel: "chromium",
    launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] },
  },
};
