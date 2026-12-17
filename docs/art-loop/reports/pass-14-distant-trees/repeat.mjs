// Replay the first station in reverse version order without editing the checkout.
import { createServer } from "vite";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { relative } from "node:path";
import assert from "node:assert/strict";

const base = "3dfeb6158cef225435d1859f697983a1a4bf3b9f";
const files = ["src/main.js", "src/render/geo-view.js", "src/render/far-trees.js"];
for (const version of ["after", "before"]) {
  const loaded = new Set();
  const server = await createServer({
    configFile: "e2e/vite-e2e.config.js",
    server: { port: Number(process.env.E2E_PORT), strictPort: true },
    plugins: [{
      name: "pass14-baseline", enforce: "pre",
      load(id) {
        const path = relative(process.cwd(), id);
        if (!files.includes(path)) return;
        loaded.add(path);
        if (version === "before") return execFileSync("git", ["show", base + ":" + path], { encoding: "utf8" });
      },
    }],
  });
  try {
    await server.listen();
    const child = spawn(process.execPath, [
      "docs/art-loop/reports/pass-9-ground-and-vegetation/capture.mjs",
      process.argv[2] + "/repeat-" + version, "high", "bench", "225",
    ], { stdio: "inherit" });
    const [code] = await once(child, "exit");
    assert.equal(code, 0);
    assert.deepEqual([...loaded].sort(), files.slice().sort());
  } finally {
    await server.close();
  }
}
