// Hash the actual Eastside buildings and all detailed body and kit mesh buffers.
import { createHash } from "node:crypto";
import { baseLevel } from "../../../../scripts/place-skate-objects.mjs";
import { buildGeoMeshes } from "../../../../src/level/geo/geo-mesh.js";
import { facadeKit } from "../../../../src/level/geo/facade-kit.js";

const level = baseLevel();
function digest(data) {
  const hash = createHash("sha256");
  const metadata = JSON.stringify(data, (_, value) => {
    if (!ArrayBuffer.isView(value)) return value;
    hash.update(value);
    return [value.constructor.name, value.length];
  });
  return hash.update(metadata).digest("hex");
}
const body = buildGeoMeshes(level).filter(m => ["building", "claimed"].includes(m.material));
const kit = facadeKit(level);
console.log(JSON.stringify({
  buildings: digest(level.buildings), bodies: digest(body), kit: digest(kit.tiles),
  detail: digest(kit.depthTiles), counts: kit.counts,
}, null, 2));
