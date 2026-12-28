// Consume the #510 baseline rather than reimplementing its input scripts.
// Replay both sides through the actual URL flags, including player skinning.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const [baseline, out, player, camera] = process.argv.slice(2);
assert(["nia", "marcus"].includes(player) && ["chase", "fixed"].includes(camera),
  "Usage: node scripts/stride/trick-replay.mjs BASELINE NEW_DIRECTORY nia|marcus chase|fixed");
const hash = data => createHash("sha256").update(data).digest("hex");
const read = name => JSON.parse(readFileSync(join(baseline, name)));
const { checks, quality } = read("checks.json");
const { query, viewport, sources } = read("provenance.json");
const traces = read(player + "-traces.json");
const phone = quality === "phone";
const id = player + (phone ? "-compact" : "-desktop");
const folder = "assets/skaters/trick-preview/";
const file = id + ".glb";
const details = JSON.parse(readFileSync(folder + "provenance.json")).files[file];
const source = "/assets/skaters/" + details.base;
const patch = "/" + folder + file;
const report = {
  tool: "scripts/stride/trick-replay.mjs with Chromium, Vite and Playwright",
  date: new Date().toISOString(), credits: "Skate ATL, original player and Greybox credits",
  prompt: "Replay #510 inputs at 60 Hz. Save the rendered game canvas at 30 fps.",
  id, camera, viewport, query, source, patch, ...details, runs: {},
};
mkdirSync(out);
const save = (name, data) => writeFileSync(join(out, name), JSON.stringify(data) + "\n");
const server = await createServer({
  configFile: "e2e/vite-e2e.config.js", server: { host: "127.0.0.1", port: 5911, strictPort: true },
});
let browser;

// This function runs in the game page. Match the bind-space anchors in
// rail-motion.js. The controller travels down +x on the straight test rail.
function installProbe() {
  const a = window.__atl;
  a.capture.hold(60);
  const model = a.scene.getObjectByName("skater-model");
  const meshes = [];
  model.traverse(m => { if (m.isSkinnedMesh) meshes.push(m); });
  const { skeleton, bindMatrix } = meshes[0];
  const { name, small } = a.skaterModel;
  const anchors = name === "nia"
    ? small ? [[.201,.073,.055],[-.198,.072,.055]] : [[.136,.04,.035],[-.136,.04,.035]]
    : small ? [[.217,.078,.02],[-.228,.076,.04]] : [[.218,.059,.031],[-.218,.059,.031]];
  const joints = {};
  for (const b of skeleton.bones) joints[b.name.replace(/^mixamorig:?/, "")] = b;
  const feet = ["Left", "Right"].map((side, i) => {
    const foot = joints[side + "Foot"];
    const inverse = skeleton.boneInverses[skeleton.bones.indexOf(foot)];
    const plate = foot.position.clone().fromArray(anchors[i]).applyMatrix4(bindMatrix).applyMatrix4(inverse);
    // Same rigid foot geometry used by compactSkateHeight, split by foot.
    const points = [];
    for (const mesh of meshes) {
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
      for (let j = 0; j < position.count; j++) {
        const index = skinIndex.getX(j);
        if (skinWeight.getX(j) !== 1 || mesh.skeleton.bones[index] !== foot) continue;
        const p = foot.position.clone().fromBufferAttribute(position, j).applyMatrix4(mesh.bindMatrix)
          .applyMatrix4(mesh.skeleton.boneInverses[index]);
        points.push(p.x, p.y, p.z);
      }
    }
    return { foot, plate, points, inverse };
  });
  const pos = model.position.clone();
  const mm = v => v.toArray().map((n, i) => Math.round((n - a.skater.position[i]) * 10000) / 10);
  const wanted = ["Hips", "Head", "Spine2", ...["Left", "Right"].flatMap(side =>
    ["Leg", "Foot", "ToeBase", "Hand", "HandMiddle1", "Shoulder"].map(b => side + b))];
  window.poseSample = () => {
    const xyz = Object.fromEntries(wanted.map(b => [b, mm(pos.setFromMatrixPosition(joints[b].matrixWorld))]));
    const boots = feet.map(({ foot, plate, points, inverse }) => {
      const m = foot.matrixWorld.elements;
      let low = Infinity;
      for (let i = 0; i < points.length; i += 3) {
        low = Math.min(low, m[1]*points[i] + m[5]*points[i+1] + m[9]*points[i+2] + m[13]);
      }
      return {
        plate: mm(pos.copy(plate).applyMatrix4(foot.matrixWorld)),
        lowMm: Math.round(10000 * low) / 10,
        transform: foot.matrixWorld.clone().multiply(inverse).multiply(bindMatrix).toArray(),
      };
    });
    return { xyz, boots, weights: a.skaterModel.weights };
  };
}

async function run(after) {
  const variant = after ? "trial" : "control";
  const page = await browser.newPage({ viewport, hasTouch: phone, isMobile: phone });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const downloads = {};
  const pending = [];
  page.on("response", response => {
    const path = new URL(response.url()).pathname;
    if (path === source || path === patch) pending.push(response.body().then(data => { downloads[path] = hash(data); }));
  });
  const params = query + "&skater=" + player + (!phone ? "&skinpreview=1" : "")
    + (after ? "&trickpreview=1" : "") + (camera === "fixed" ? "&view=fixed" : "");
  await page.goto(server.resolvedUrls.local[0] + params);
  await page.waitForFunction(() => window.__atl?.ready && (__atl.skaterModel.loaded || __atl.skaterModel.error), null, { timeout: 90000 });
  assert.deepEqual(await page.evaluate(() => [__atl.skaterModel.name, __atl.skaterModel.small, __atl.skaterModel.error || null]),
    [player, phone, null]);
  await Promise.all(pending);
  assert.equal(downloads[source], details.source_sha256);
  assert.equal(downloads[patch], after ? details.sha256 : undefined);
  await page.evaluate(installProbe);
  report.runs[variant] = { params, downloads, cases: {} };
  for (const [clip, expected] of Object.entries(traces)) {
    const test = checks[player + "-" + clip];
    assert.equal(hash(JSON.stringify(expected)), test.traceSha256);
    const dir = join(out, clip, variant);
    mkdirSync(dir, { recursive: true });
    const images = [];
    const rows = [];
    const poses = [];
    await page.evaluate(({ script, start }) => { __atl.runScript(script, start); }, test);
    const frames = await page.evaluate(async ({ fixed, clip, count }) => {
      const frames = [];
      for (let i = 1; i <= count; i++) {
        const save = i >= 50 && i % 2 === 0;
        const a = window.__atl;
        if (fixed) {
          const [x, y, z] = a.skater.position;
          const focus = x + a.skater.speed / 60;
          const height = y + (clip.startsWith("air") ? 1.18 : .87);
          const side = clip.startsWith("manual");
          if (!a.setFixedCamera(focus + (side ? .25 : 1.8), height + .3, z + (side ? 2.4 : 2.25), focus, height, z)) {
            throw Error("Fixed camera required");
          }
        }
        await a.capture.step(1);
        const s = a.skater;
        const { score, pending, multiplier } = a.run.combo;
        const row = {
          tick: a.run.tick, position: [...s.position], speed: s.speed, yaw: s.yaw, state: s.state,
          trick: s.trick?.id ?? null, manualExit: s.manualEnd?.result ?? null, grindTime: s.grind?.time ?? null,
          clip: a.skaterModel.clip, score, pending, multiplier,
        };
        const image = save ? document.getElementById("stage").toDataURL("image/jpeg", .92).split(",")[1] : null;
        frames.push({ row, pose: window.poseSample(), image });
      }
      return frames;
    }, { fixed: camera === "fixed", clip, count: expected.length });
    for (const { row, pose, image } of frames) {
      rows.push(row);
      poses.push(pose);
      if (image) {
        const data = Buffer.from(image, "base64");
        assert(data.length > 5000, "Blank game canvas");
        writeFileSync(join(dir, images.length + ".jpg"), data);
        images.push({ tick: row.tick, sha256: hash(data) });
      }
    }
    // Match the baseline JSON encoding (rail yaw can be negative zero).
    assert.equal(hash(JSON.stringify(rows)), test.traceSha256, clip);
    assert.deepEqual(errors, []);
    save(clip + "/" + variant + "/poses.json", poses);
    report.runs[variant].cases[clip] = { traceSha256: test.traceSha256, sample: test.sample, images };
    save("provenance.json", report);
    console.log(id, camera, variant, clip, rows.length, images.length);
  }
  await page.close();
}

try {
  assert.equal(hash(readFileSync("." + sources[player + "-current"].path)), sources[player + "-current"].sha256);
  assert.equal(Object.keys(traces).length, 12);
  await server.listen();
  const renderer = process.env.METAL === "0" ? ["--enable-unsafe-swiftshader"] : ["--enable-gpu", "--use-angle=metal"];
  browser = await chromium.launch({ args: [...renderer, "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
  await run(false);
  await run(true);
} finally {
  await browser?.close();
  await server.close();
}
