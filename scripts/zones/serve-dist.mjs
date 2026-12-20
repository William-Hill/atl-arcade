// Serve a production build for the transfer measurement (#477).
//   node scripts/zones/serve-dist.mjs [folder] [port]
// Each file but the images, the audio and the fonts goes out with Brotli
// quality 4, as in scripts/first-frame-bytes.mjs. The encoded sizes are near
// the sizes of the public host, not equal to them.
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import zlib, { brotliCompressSync } from "node:zlib";

const root = resolve(process.argv[2] ?? "dist");
const port = Number(process.argv[3] ?? 4173);
const types = {
  ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json",
  ".wasm": "application/wasm", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".webp": "image/webp",
  ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".woff2": "font/woff2",
  ".ktx2": "image/ktx2", ".bin": "application/octet-stream",
};
const cache = new Map();
createServer((req, res) => {
  let path;
  try {
    path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = resolve(root, "." + (path.endsWith("/") ? path + "index.html" : path));
  try {
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw new Error("no file");
  } catch {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", types[extname(file)] ?? "application/octet-stream");
  const packed = /\.(png|jpe?g|webp|avif|gif|mp3|ogg|m4a|woff2|ktx2)$/.test(file);
  if (packed || !/\bbr\b/.test(req.headers["accept-encoding"] ?? "")) {
    res.end(readFileSync(file));
    return;
  }
  if (!cache.has(file)) {
    cache.set(file, brotliCompressSync(readFileSync(file), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }));
  }
  res.setHeader("Content-Encoding", "br");
  res.end(cache.get(file));
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/ serves ${root} (Brotli quality 4)`));
