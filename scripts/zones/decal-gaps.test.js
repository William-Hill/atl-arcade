import { expect, it } from "vitest";
import { packageGaps } from "./decal-gaps.mjs";

// Compare the packed geometry with the source, including any authored
// exceptions. Sampling only the surviving triangles hid a flattened sawcut.
it.each([
  ["eastside-zone-1/north-approaches", "Trail_Zone1 recessed control joints"],
  ["eastside-zone-1/ponce-approaches", "Trail_Zone1 recessed control joints"],
  ["eastside-zone4/highland-current", "Trail_Highland center sawcut"],
  ["eastside-zone-5/dobbs", "Trail_Zone5 concrete scoring"],
  ["eastside-zone-6/inman-village", "Trail_Zone6 concrete scoring"],
  ["zone7/irwin-krog", "Trail_Z7 crossing bars"],
  ["zone7/irwin-krog", "Trail_Z7 tactile plates"],
])("%s keeps the depth order and coverage of %s after packing (#762)", async (file, mesh) => {
  const read = async folder => (await packageGaps(`assets/${folder}/${file}.glb`)).find(row => row.mesh === mesh);
  const source = await read("landmarks");
  expect(source.overPavement).toBeGreaterThan(0);
  const { side, triangles, overPavement, above, below } = source;
  expect(await read("eastside")).toMatchObject({ side, triangles, overPavement, above, below });
});
