// Screen the actual player meshes at each authored key using #447's
// region membership and edge percentiles. Keep poses out of the report.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

async function measure({ name, small }) {
  const { loadSkaterModel } = await import("/src/render/skater-model.js");
  const { AnimationMixer, Vector3 } = await import("/node_modules/three/build/three.module.js");
  const player = await loadSkaterModel(name, null, { small, chase: true });
  const source = await loadSkaterModel(name, null, { small, sourceClips: true });
  const regions = {};
  const points = [];
  const meshes = [];
  for (const mesh of player.skinnedMeshes) {
    const { position, skinWeight, skinIndex } = mesh.geometry.attributes;
    const start = points.length;
    const groups = mesh.skeleton.bones.map(b => b.name.replace(/^mixamorig[:_]?/, "").match(
      /^(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg)/)?.[0]);
    const membership = [];
    for (let i = 0; i < position.count; i++) {
      const weights = {};
      for (let k = 0; k < 4; k++) {
        const region = groups[skinIndex.getComponent(i, k)];
        if (region) weights[region] = (weights[region] || 0) + skinWeight.getComponent(i, k);
      }
      membership.push(Object.keys(weights).filter(g => weights[g] >= 0.5));
      points.push(new Vector3());
    }
    meshes.push({ mesh, start, membership });
  }
  function pose() {
    player.root.updateMatrixWorld(true);
    for (const { mesh, start, membership } of meshes)
      for (let i = 0; i < membership.length; i++) {
        const p = points[start + i].fromBufferAttribute(mesh.geometry.attributes.position, i);
        mesh.applyBoneTransform(i, p).applyMatrix4(mesh.matrixWorld);
      }
  }
  pose();
  for (const { mesh, start, membership } of meshes) {
    const seen = new Set();
    const index = mesh.geometry.index;
    const vertex = i => index ? index.getX(i) : i;
    for (let i = 0; i < (index?.count ?? membership.length); i++) {
      const a = vertex(i), b = vertex(i % 3 === 2 ? i - 2 : i + 1);
      const key = Math.min(a,b) * membership.length + Math.max(a,b);
      if (seen.has(key)) continue;
      seen.add(key);
      const u = points[start+a], v = points[start+b], d = u.distanceTo(v);
      if (d <= 0.003) continue;
      for (const region of new Set([...membership[a], ...membership[b]]))
        (regions[region] ??= []).push({ u, v, d });
    }
  }
  const mixer = new AnimationMixer(player.root);
  function audit(model) {
    const clip = model.animations.find(c => c.name === "dance_sitspin");
    mixer.clipAction(clip).play();
    const stats = {};
    for (let i = 0; i < 36; i++) {
      mixer.setTime(clip.duration * i / 36);
      pose();
      for (const [name, edges] of Object.entries(regions)) {
        const ratios = Float64Array.from(edges, ({u,v,d}) => u.distanceTo(v)/d).sort();
        const percentile = p => {
          const x = (ratios.length-1)*p, j = Math.floor(x);
          return ratios[j] + (ratios[Math.ceil(x)]-ratios[j])*(x-j);
        };
        const row = stats[name] ??= { edges: edges.length, stretch: 0, crush: Infinity };
        row.stretch = Math.max(row.stretch, percentile(0.99));
        row.crush = Math.min(row.crush, percentile(0.01));
      }
    }
    mixer.stopAllAction();
    return stats;
  }
  const before = audit(source), after = audit(player);
  const missing = ["Left", "Right"].flatMap(side =>
    ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg"].map(part => side + part)).filter(k => !after[k]);
  const failures = Object.keys(after).filter(k => after[k].edges < 50 ||
    after[k].stretch > Math.max(2, before[k].stretch+0.05) ||
    after[k].crush < Math.min(1/3, before[k].crush-0.05));
  return { before, after, missing, failures };
}

const browser = await chromium.launch({ channel: "chromium" });
try {
  const report = {};
  for (const name of ["nia", "marcus"]) for (const small of [false,true]) {
    const page = await browser.newPage();
    await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://127.0.0.1:5416/blank.html");
    const key = name + (small ? "-phone" : "-high");
    const result = report[key] = await page.evaluate(measure, { name, small });
    console.log(key, result.missing, result.failures.map(k => [k, result.before[k], result.after[k]]));
    await page.close();
  }
  writeFileSync(process.argv[2], JSON.stringify(report, (_, x) => typeof x === "number" ? +x.toFixed(4) : x, 2)+"\n");
} finally {
  await browser.close();
}
