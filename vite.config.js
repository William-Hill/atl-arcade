import { phoneModels } from "./tools/vite/phone-models.js";
import { defineConfig } from "vite";
import { resolve } from "node:path";
import { rapierWasmFile } from "./tools/vite/rapier-wasm-file.js";
import { textPage } from "./tools/vite/text-page.js";
import { shownVersion } from "./src/content/changelog.js";

export default defineConfig({
  // Rapier loads its WASM as a file (#74). The dev server must not prebundle
  // Rapier, so that the .wasm URL stays next to rapier.mjs.
  // The text page (#259): facts.html gets its facts from the level files.
  plugins: [phoneModels(), rapierWasmFile(), textPage({ root: import.meta.dirname })],
  // The version on screen (#453): the newest released entry of
  // src/content/changelog.js, the one version source. Only this text goes in
  // the first download; the list loads when "What is new" opens.
  define: { __GAME_VERSION__: JSON.stringify(shownVersion()) },
  optimizeDeps: { exclude: ["@dimforge/rapier3d-compat"] },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        skater: resolve(import.meta.dirname, "skater.html"),
        "anim-lab": resolve(import.meta.dirname, "anim-lab.html"),
        facts: resolve(import.meta.dirname, "facts.html"),
      },
    },
  },
  test: {
    include: ["src/**/*.test.js", "scripts/**/*.test.js"],
    environment: "node",
    testTimeout: 30000,
  },
});
