import { expect, it } from "vitest";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { packageGaps } from "./decal-gaps-lib.mjs";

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

// This is the one support mesh repacked at source position precision.
// Draco can reorder vertices and rotate the starting corner of a triangle.
// Compare the oriented faces, including each corner's mapped UV and color.
it("keeps the Inman paving intact through its second encode (#762)", async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });
  async function faces(folder) {
    const doc = await io.read(`assets/${folder}/eastside-zone-6/inman-village.glb`);
    const mesh = doc.getRoot().listMeshes().find(m => m.getName() === "Trail_Zone6 Inman weathered concrete");
    const result = [];
    for (const prim of mesh.listPrimitives()) {
      const attrs = ["POSITION", "TEXCOORD_0", "COLOR_0"].map(name => prim.getAttribute(name));
      const index = prim.getIndices().getArray();
      for (let i = 0; i < index.length; i += 3) {
        const corners = Array.from(index.subarray(i, i + 3), j => attrs.flatMap(a => a.getElement(j, [])).join(","));
        const first = corners.indexOf(corners.toSorted()[0]);
        result.push([...corners.slice(first), ...corners.slice(0, first)].join("|"));
      }
    }
    return result.sort();
  }
  const source = await faces("landmarks");
  expect(source.length).toBeGreaterThan(0);
  expect(await faces("eastside")).toEqual(source);
});
