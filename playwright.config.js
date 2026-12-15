import { defineConfig, devices } from "@playwright/test";

// E2E_PORT lets two checkouts run the suite at the same time.
const PORT = Number(process.env.E2E_PORT ?? 5180);

// The title tag of the beat timing test in e2e/beat.spec.js.
const BEAT_TIMING = /@beat-timing/;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/.output",
  snapshotPathTemplate: "e2e/__screenshots__/{arg}{ext}",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    // Headless Chromium here renders WebGL through SwiftShader, so the GPU
    // sandbox is off and the software path is opted into explicitly.
    launchOptions: {
      args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"],
    },
  },
  // The beat timing test measures timer jitter in ms, so other tests and
  // other apps on the computer can make it fail (#63). It runs in its own
  // project with one retry. A real drift fails both attempts. With 1 worker,
  // Playwright runs the projects in config order, so this project runs last.
  // `dependencies` is not used: it skips the test when a chromium test fails.
  // The test writes the load average to its report.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, grepInvert: BEAT_TIMING },
    { name: "beat-timing", use: { ...devices["Desktop Chrome"] }, grep: BEAT_TIMING, retries: 1 },
  ],
  // e2e/vite-e2e.config.js: the game config with no file watch and no HMR,
  // so a change in the checkout during a run does not reload the page (#562).
  webServer: {
    command: `npm run dev -- --config e2e/vite-e2e.config.js --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 120000,
  },
});
