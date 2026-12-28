// Decode a packed desktop GLB to a metric scratch GLB for Blender audits.
import { writeFileSync } from "node:fs";
import { Matrix4, Vector3 } from "three";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.decoder":MeshoptDecoder});
export async function decodeTransfer(transfer, decoded) {
  const doc = await io.read(transfer);
  const model = doc.getRoot();
  const names = model.listAnimations().map(a=>a.getName());
  for (const ext of model.listExtensionsUsed()) if (ext.extensionName === "EXT_meshopt_compression") ext.dispose();
  await doc.transform(dequantize());
  // Restore metric rest positions and undo the corresponding transform
  // in the inverse bind matrices. The skin deformation remains unchanged.
  const decode = new Matrix4().fromArray(model.getExtras().positionDecode);
  const inverse = decode.clone().invert();
  const adjusted = new Set();
  function scalePositions(accessor, delta) {
    if (!accessor || adjusted.has(accessor)) return;
    adjusted.add(accessor);
    const vec = new Vector3();
    const map = delta ? decode.clone().setPosition(0,0,0) : decode;
    for (let i=0;i<accessor.getCount();i++) {
      vec.fromArray(accessor.getElement(i,[])).applyMatrix4(map);
      accessor.setElement(i,vec.toArray());
    }
  }
  for (const mesh of model.listMeshes()) for (const p of mesh.listPrimitives()) {
    scalePositions(p.getAttribute("POSITION"), false);
    for (const m of p.listTargets()) scalePositions(m.getAttribute("POSITION"), true);
  }
  const binds = model.listSkins()[0].getInverseBindMatrices();
  for (let i=0;i<binds.getCount();i++) binds.setElement(i,new Matrix4().fromArray(binds.getElement(i,[])).multiply(inverse).toArray());
  model.setExtras({});
  writeFileSync(decoded,await io.writeBinary(doc));
  return names;
}
