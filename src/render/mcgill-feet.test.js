import { expect, it } from "vitest";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { BufferAttribute, BufferGeometry, Mesh } from "three";
import sites from "../../assets/landmarks/sites.json";
import { loadLevel } from "../level/levels.js";
import { terrainOf } from "../level/geo/terrain.js";
import { seatMcGillFeet } from "./landmark-models.js";

it("seats just the downhill seam copies in both packed Ralph McGill LODs (#820)", async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });
  const doc = await io.read("assets/landmark-ride/bridge-ralph-mcgill.glb");
  const levels = doc.getRoot().listMeshes().map(mesh => {
    const concrete = mesh.listPrimitives().find(p => p.getMaterial().getName() === "lm_concrete");
    const position = new BufferAttribute(concrete.getAttribute("POSITION").getArray().slice(), 3);
    const node = new Mesh(new BufferGeometry().setAttribute("position", position));
    node.material.name = "lm_concrete";
    return { node, position, before: position.clone() };
  });
  expect(levels).toHaveLength(2);
  const level = await loadLevel("beltline-eastside");
  const origin = sites.bridges["bridge-ralph-mcgill"].origin;
  const [ox, oy, oz] = origin;
  const bank = (x, z) => terrainOf(level).height(x, z) + (level.surfaces.ground ?? 0);

  // A changed LOD or grade must leave even the matching LOD untouched.
  levels[1].node.material.name = "other";
  seatMcGillFeet(levels, origin, bank);
  levels[1].node.material.name = "lm_concrete";
  seatMcGillFeet(levels, origin, (x, z) => bank(x, z) + 0.01);
  for (const { position, before } of levels) expect(position.array).toEqual(before.array);

  seatMcGillFeet(levels, origin, bank);
  for (const { position, before } of levels) {
    let changed = 0;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      expect(x).toBe(before.getX(i));
      expect(z).toBe(before.getZ(i));
      const gap = oy + before.getY(i) - bank(ox + x, oz + z);
      if (Math.abs(oy + before.getY(i) - 19.36048) < 0.001 && gap > 0) {
        changed++;
        const depth = bank(ox + x, oz + z) - oy - position.getY(i);
        expect(depth).toBeGreaterThan(0);
        expect(depth).toBeLessThan(0.0002);
      } else expect(position.getY(i)).toBe(before.getY(i));
    }
    expect(changed).toBe(8);
  }
});
