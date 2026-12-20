import base from "./playwright.config.js";

// The suite of playwright.config.js on the Apple GPU of a Mac (#519).
// The headless shell of Playwright draws WebGL with SwiftShader by default.
// `--use-angle=metal --enable-gpu` gives "ANGLE Metal Renderer" (see
// reports/playwright-519/metal-probe.mjs). No test and no limit changes.
// Usage: E2E_PORT=5196 npx playwright test --config playwright.metal.config.js
const args = [...base.use.launchOptions.args, "--use-angle=metal", "--enable-gpu"];

export default {
  ...base,
  reporter: [["list"], ["json", { outputFile: process.env.E2E_JSON ?? "e2e/.output/results.json" }]],
  use: { ...base.use, trace: "retain-on-failure", launchOptions: { ...base.use.launchOptions, args } },
};
