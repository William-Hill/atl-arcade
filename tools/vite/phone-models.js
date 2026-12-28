import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Extra opt-in representations of the existing embedded GLBs. Keep the
// original hashed URLs intact for desktop, unsupported browsers and retries.
const models = new Set([
  "assets/skaters/nia/skater-1024.glb",
  "assets/skaters/marcus/skater-1024.glb",
  ...["walker_sundress", "elder_polo", "jogger", "dog_walker", "stroller_dad", "dog", "stroller"].map(
    (name) => "assets/people/" + name + ".glb",
  ),
]);
const suffix = ".gz.bin";
export function phoneModels() {
  return {
    name: "phone-models",
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "asset" || !file.originalFileNames.some((name) => models.has(name))) continue;
        this.emitFile({ type: "asset", fileName: file.fileName + suffix, source: gzipSync(file.source, { level: 9 }) });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url.split("?")[0].slice(1);
        const original = path.slice(0, -suffix.length);
        if (!path.endsWith(suffix) || !models.has(original)) return next();
        const bytes = gzipSync(readFileSync(resolve(server.config.root, original)), { level: 9 });
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": bytes.length });
        res.end(bytes);
      });
    },
  };
}
