// Groups the request inventory of a `continuity.mjs bench` run (#477).
//   node scripts/zones/transfer-groups.mjs <bench.json> [more.json] [--budget docs/perf/budget.json]
// With --budget, the last inventory must be at or under the
// routes["beltline-eastside"].coldTransferBytes cap of the file, or the exit code is 1.
import { readdirSync, readFileSync } from "node:fs";

const key = path => path.split("/").pop().replace(/-[\w-]{8}(\.\w+)$/, "$1");
const names = folder => new Set(readdirSync("assets/" + folder, { recursive: true }).map(file => file.split("/").pop()));
const sets = Object.fromEntries(["eastside", "landmark-ride", "skaters", "landmarks", "people", "vehicles", "props", "trees", "kit", "facades", "skate-features", "murals", "textures", "ground"].map(f => [f, names(f)]));
export function group(path) {
  const name = key(path);
  if (path.endsWith(".wasm")) return "WASM";
  if (/\.(js|css|html)$/.test(path) || path === "/") return "JS, CSS and HTML";
  if (/\.(ogg|m4a|mp3)$/.test(path)) return "Audio";
  if (/^skater-/.test(name) || sets.skaters.has(name)) return "Skaters (player and NPC)";
  if (sets["landmark-ride"].has(name)) return "Landmark GLBs and their maps";
  if (sets.eastside.has(name)) return name.endsWith(".webp") ? "Eastside shared maps" : "Eastside ride packages";
  // A shared map of an older build of the packages.
  if (/^[0-9a-f]{24}\.webp$/.test(name)) return "Eastside shared maps";
  if (sets.people.has(name)) return "People";
  if (sets.vehicles.has(name)) return "Vehicles";
  if (sets.landmarks.has(name)) return "Landmark GLBs and their maps";
  if (sets.trees.has(name)) return "Trees";
  if (sets.props.has(name) || sets.kit.has(name) || sets.facades.has(name) || sets["skate-features"].has(name)) return "Props, kit and facades";
  if (/\.(webp|jpe?g|png)$/.test(path)) return "Textures (ground, murals, other)";
  return "Other";
}
if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--budget");
  const budgetFile = at >= 0 ? args.splice(at, 2)[1] : null;
  if (at >= 0 && !budgetFile) throw new Error("--budget needs a file");
  const runs = args.map(file => JSON.parse(readFileSync(file, "utf8")).files);
  const groups = new Map();
  for (const [i, files] of runs.entries()) for (const f of files) {
    const g = group(f.path);
    if (!groups.has(g)) groups.set(g, runs.map(() => ({ n: 0, bytes: 0 })));
    groups.get(g)[i].n += 1;
    groups.get(g)[i].bytes += f.bytes;
  }
  const rows = [...groups].sort((a, b) => b[1][0].bytes - a[1][0].bytes);
  for (const [g, cells] of rows) console.log("| " + g + " | " + cells.map(c => c.n + " | " + c.bytes.toLocaleString("en-US")).join(" | ") + " |");
  console.log("| **Total** | " + runs.map(files => files.length + " | " + files.reduce((n, f) => n + f.bytes, 0).toLocaleString("en-US")).join(" | ") + " |");
  if (budgetFile) {
    const cap = JSON.parse(readFileSync(budgetFile, "utf8")).routes?.["beltline-eastside"]?.coldTransferBytes;
    if (!Number.isFinite(cap)) throw new Error("The budget file has no routes[\"beltline-eastside\"].coldTransferBytes");
    const total = runs.at(-1).reduce((n, f) => n + f.bytes, 0);
    console.log(`${total.toLocaleString("en-US")} bytes, cap ${cap.toLocaleString("en-US")}: ${total <= cap ? "in the budget" : "OVER the budget"}`);
    if (total > cap) process.exit(1);
  }
}
