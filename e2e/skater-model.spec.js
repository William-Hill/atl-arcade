import { expect, test } from "@playwright/test";

const VIEWS = ["front", "back", "left", "right", "three-quarter"];
import { SKATER_BODIES, SKATE_STACK } from "../src/sim/skate/body.js";

// The height range (m) of each skater, with the skates: the dossier height
// plus the skate (src/sim/skate/body.js), +-3 cm.
const SKATERS = Object.fromEntries(Object.entries(SKATER_BODIES).map(([n, b]) => [n, [b.height + SKATE_STACK - 0.03, b.height + SKATE_STACK + 0.03]]));

test("an NPC download cannot replace either player variant of Nia", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const result = await page.evaluate(async () => {
    const { cloneSkaterModel, fetchSkaterModel, loadSkaterModel } = await import("/src/render/skater-model.js");
    const npcBytes = fetchSkaterModel("nia", null, { npc: true });
    const first = await cloneSkaterModel("nia", npcBytes, { lod1: true });
    const hero = await loadSkaterModel("nia", fetchSkaterModel("nia"));
    const phone = await loadSkaterModel("nia", fetchSkaterModel("nia", null, { small: true }));
    const second = await cloneSkaterModel("nia", npcBytes, { lod1: true });
    const triangles = (m) => m.skinnedMeshes.reduce((sum, part) => sum + part.geometry.index.count / 3, 0);
    const durations = Object.fromEntries(phone.animations.map((clip) => [clip.name, clip.duration]));
    // A held first frame makes the groove fall behind on each repeat.
    const mistimed = hero.animations.filter((clip) =>
      !clip.tracks.every((track) => track.times[0] === 0) ||
      Math.abs(clip.duration - (durations[clip.name] ?? Infinity)) >= 1e-6
    );
    return {
      mistimed: mistimed.map((clip) => clip.name),
      triangles: [first, hero, phone, second].map(triangles),
      far: first.lod1Mesh?.skeleton === first.skinnedMesh.skeleton,
      shared: first.skinnedMesh.geometry === second.skinnedMesh.geometry,
      independent: first.skinnedMesh.skeleton !== second.skinnedMesh.skeleton,
      modeled: Boolean(hero.controls?.wheelGaps && hero.face && !phone.controls && phone.face),
    };
  });
  expect(result).toEqual({ mistimed: [], triangles: [23472, 172904, 23472, 23472], far: true, shared: true, independent: true, modeled: true });
});

for (const [name, [minH, maxH]] of Object.entries(SKATERS)) {

test(`the packed ${name} GLB loads skinned with no console errors`, async ({ page }) => {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  const cdn = [];
  const coils = [];
  const roots = [];
  const portraits = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname.endsWith("/nia/hero/roots.bin")) roots.push(url.pathname);
    if (url.pathname.endsWith("/nia/hero/portrait.glb")) portraits.push(url.pathname);
    if (url.pathname.endsWith("/marcus/coils.bin")) coils.push(url.pathname);
    if (url.protocol.startsWith("http") && url.hostname !== "localhost") cdn.push(req.url());
  });

  await page.goto(`/skater.html?skater=${name}`);
  await page.waitForFunction(() => window.__skater && (window.__skater.ready || window.__skater.error), null, {
    timeout: 30000,
  });
  const info = await page.evaluate(() => ({ error: window.__skater.error, ...window.__skater.info }));
  expect(info.error).toBeNull();
  expect(info.skinned).toBe(true);
  expect(info.bones).toBe(65);
  expect(info.triangles).toBe(name === "nia" ? 172904 : 199947);
  // The dossier height, wheels on the ground, centered on the origin.
  expect(info.min[1]).toBeCloseTo(0, 1);
  expect(info.max[1] - info.min[1]).toBeGreaterThan(minH);
  expect(info.max[1] - info.min[1]).toBeLessThan(maxH);
  // Face shaders and close-up attachments read bind positions before skinning.
  const bindHeight = await page.evaluate(async (name) => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { skinnedMeshes } = await loadSkaterModel(name);
    let top = 0;
    for (const { geometry } of skinnedMeshes) {
      const { position } = geometry.attributes;
      for (let i = 0; i < position.count; i++) top = Math.max(top, position.getY(i));
    }
    return top;
  }, name);
  expect(bindHeight).toBeCloseTo(SKATER_BODIES[name].meshHeight, 1);

  for (const view of VIEWS) {
    await page.evaluate((v) => window.__skater.setView(v), view);
    await page.waitForTimeout(100);
    await page.screenshot({ path: test.info().outputPath(`${name}-${view}.png`) });
  }

  expect(roots).toEqual([]);
  expect(portraits).toEqual([]);
  if (name === "nia") {
    const response = page.waitForResponse("**/nia/hero/roots.bin");
    const portrait = page.waitForResponse("**/nia/hero/portrait.glb");
    await page.evaluate(() => window.__skater.setView("face"));
    expect(await (await response).body()).toHaveLength(5820 * 8 * 3 * 2);
    expect(roots).toHaveLength(1);
    expect((await portrait).ok()).toBe(true);
    expect(portraits).toHaveLength(1);
  }

  expect(coils).toEqual([]);
  if (name === "marcus") {
    const response = page.waitForResponse("**/marcus/coils.bin");
    await page.evaluate(() => window.__skater.setView("face"));
    const samples = await response;
    expect(await samples.body()).toHaveLength(16000 * (6 + 8 * 3));
    expect(coils).toHaveLength(1);
  }

  expect(cdn, `requests off localhost: ${cdn.join(" | ")}`).toEqual([]);
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
}

test("Marcus swaps chase indices without changing the viewer or the pose", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const result = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const player = await loadSkaterModel("marcus", null, { chase: true });
    const viewer = await loadSkaterModel("marcus");
    const triangles = (model) => model.skinnedMeshes.reduce((n, part) => n + part.geometry.index.count / 3, 0);
    const camera = { position: player.root.position.clone(), zoom: 1 };
    const jacket = player.skinnedMeshes.find((mesh) => mesh.material.name.startsWith("Teal nylon,"));
    const sleeve = jacket.morphTargetDictionary["Sleeve.L"];
    jacket.morphTargetInfluences[sleeve] = 0.6;
    function drawAt(distance, zoom = 1) {
      camera.position.set(0, 1, distance);
      camera.zoom = zoom;
      player.updateDetail(camera, player.root);
      return triangles(player);
    }
    return {
      counts: [drawAt(4), drawAt(6), drawAt(4.8), triangles(viewer), drawAt(6, 2), drawAt(4.8)],
      fold: jacket.morphTargetInfluences[sleeve],
      finishes: player.skinnedMeshes.filter((mesh) => mesh.material.roughnessMap).length,
    };
  });
  expect(result.counts).toEqual([199947, 79702, 79702, 199947, 199947, 199947]);
  expect(result.fold).toBe(0.6);
  expect(result.finishes).toBeGreaterThanOrEqual(3);
});

test("switching after NPCs load uses the expressive Marcus player", async ({ page }) => {
  test.setTimeout(180000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && msg.text().includes("WebGLProgram")) errors.push(msg.text());
  });
  await page.goto("/?level=beltline-eastside&skater=nia&skaters=1&look=toon&quality=high&mute=1");
  await page.waitForFunction(() => {
    const skaters = window.__atl?.skaters;
    return window.__atl?.ready && skaters?.loaded === skaters?.count && skaters?.list.some((s) => s.model === "marcus");
  });
  await page.locator('#skater-select button[data-skater="marcus"]').click();
  await page.waitForURL(/skater=marcus/);
  const weights = await page.evaluate(async () => {
    const atl = window.__atl;
    const player = atl.scene.getObjectByName("skater");
    const meshes = [];
    player.traverse((o) => {
      if (o.isSkinnedMesh && !o.userData.outlineOf && o.morphTargetDictionary) meshes.push(o);
    });
    // Only the parts with a nonzero corrective carry that target.
    const peak = (name) => Math.max(...meshes.filter((m) => name in m.morphTargetDictionary).map((m) => m.morphTargetInfluences[m.morphTargetDictionary[name]]));
    async function pose(eyes, mouth) {
      atl.skaterModel.holdFace(eyes, mouth);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return [peak("Blink.L"), peak("Smile.R"), peak("Jaw"), peak("RLCheer")];
    }
    return [await pose("closed", "neutral"), await pose("happy", "open")];
  });
  expect(weights[0][0]).toBe(1);
  expect(weights[1][0]).toBeLessThan(0.2);
  expect(weights[1][1]).toBeGreaterThan(weights[0][1]);
  expect(weights[1][2]).toBeGreaterThan(0.5);
  expect(weights[0][3]).toBe(0);
  expect(weights[1][3]).toBe(1);
  expect(errors).toEqual([]);
});

test("automatic quality downloads compact Marcus on a two-core desktop", async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => Object.defineProperty(navigator, "hardwareConcurrency", { value: 2 }));
  const models = [];
  const meshopt = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/assets/skaters/marcus/") && /\.(glb|bin)$/.test(path)) models.push(path);
    if (path.includes("meshopt_decoder")) meshopt.push(path);
  });
  await page.goto("/?level=beltline&skater=marcus&skaters=0&look=toon&mute=1");
  await page.waitForFunction(() => window.__atl?.skaterModel.loaded);
  expect(models).toEqual(["/assets/skaters/marcus/skater-1024.glb"]);
  expect(meshopt).toEqual([]);
  expect(await page.evaluate(() => window.__atl.skaterModel.small)).toBe(true);
});

test("switching skaters mid-ATL Rydin keeps the dance running on the new rig", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const poses = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const { danceNamed } = await import("/src/sim/skate/tricks.js");
    const view = createSkaterView();
    const poses = [];
    for (const [from, to] of [["marcus", "nia"], ["nia", "marcus"]]) {
      const style = { ...danceNamed("ATL Rydin"), anim: "spin", time: 2.4, duration: 4.8 };
      // Replay a pre-stride Nia move across a player swap.
      if (from === "nia") style.clip = "dance_sitspin";
      const rolling = { state: "rolling", yaw: 0, speed: 6, position: [0, 0, 0], tick: 1, style };
      const model = await loadSkaterModel(to);
      view.attachModel(model);
      view.respawn(rolling);
      view.sync(rolling);
      const halfway = [view.clip, view.weights[view.clip], view.group.rotation.y, style.clip];
      // Between beats five and six, the new rig must be partway through
      // the stride even though it has just been attached.
      view.respawn({ ...rolling, style: { ...style, time: 2.7 } });
      const clip = model.animations.find((c) => c.name === view.clip);
      const hips = model.skinnedMesh.skeleton.bones.find((b) => b.name.endsWith("Hips"));
      const track = clip.tracks.find((t) => t.name === hips.name + ".position");
      const expected = track.createInterpolant().evaluate(3.6 % clip.duration);
      const gap = hips.position.distanceTo(hips.position.clone().fromArray(expected));
      poses.push({ halfway, gap });
    }
    return poses;
  });
  expect(poses.map((pose) => pose.halfway)).toEqual([
    ["dance_atlrydin", 1, 0, "dance_atlrydin"],
    ["dance_atlrydin", 1, 0, "dance_sitspin"],
  ]);
  for (const pose of poses) expect(pose.gap).toBeLessThan(1e-5);
});

for (const name of ["nia", "marcus"]) {
  test(`${name} rolls through both bars of ATL Rydin and repeats at 100 BPM`, async ({ page }) => {
    await page.goto("/skater.html?skater=" + name);
    const results = await page.evaluate(async (name) => {
      const { loadSkaterModel } = await import("/src/render/skater-model.js");
      const { createSkaterView } = await import("/src/render/skater-view.js");
      const { danceFor } = await import("/src/sim/skate/tricks.js");
      const results = [];
      for (const small of [false, true]) {
        const model = await loadSkaterModel(name, null, { small });
        const view = createSkaterView({ footIk: !small, sampleGround: () => ({ height: 0, normal: [0, 1, 0] }) });
        view.attachModel(model);
        const roll = { state: "rolling", speed: 6, yaw: 0, position: [0, 0, 0], tick: 0 };
        const style = { ...danceFor("style2", name, "u"), anim: "spin", duration: 4.8 };
        const bones = model.skinnedMesh.skeleton.bones;
        const point = (part) => bones.find((b) => b.name.endsWith(part)).getWorldPosition(view.group.position.clone());
        // Measure the rigid skate hull on compact and the urethane on desktop.
        const samples = [];
        for (const mesh of model.skinnedMeshes) {
          if (!small && !mesh.material.name.includes("urethane")) continue;
          const { skinIndex, skinWeight } = mesh.geometry.attributes;
          for (let i = 0; i < skinIndex.count; i++) {
            const bone = mesh.skeleton.bones[skinIndex.getX(i)].name;
            if (bone.endsWith("Foot") && skinWeight.getX(i) === 1) {
              samples.push([mesh, i, bone.includes("Left") ? 0 : 1]);
            }
          }
        }
        const dt = 1 / 30;
        const push = { ...roll, pushing: true };
        view.respawn(push);
        for (let i = 0; i < 21; i++) view.sync(push, dt);
        const pose = () => ["LeftFoot", "RightFoot", "LeftHand", "RightHand"].map(point);
        let last = pose();
        let peak = 0;
        let support = 0;
        let clearance = 0;
        let spin = 0;
        const accents = [];
        const p = view.group.position.clone();
        for (let frame = 1; frame <= 2 * 144 + 15; frame++) {
          const riding = frame <= 288;
          const time = ((frame - 1) % 144) * dt;
          view.sync({ ...roll, tick: frame * 2, style: riding ? { ...style, time } : null }, dt);
          const next = pose();
          peak = Math.max(peak, ...next.map((v, i) => v.distanceTo(last[i])));
          last = next;
          spin = Math.max(spin, Math.abs(view.group.rotation.y));
          if (!riding) continue;
          if (frame % 36 === 18) {
            const hips = point("Hips");
            const left = next[0].x - next[1].x;
            const weight = Math.abs(hips.z - next[1].z) - Math.abs(hips.z - next[0].z);
            accents.push({ left, weight });
          }
          view.group.updateMatrixWorld(true);
          const gaps = [Infinity, Infinity];
          for (const [mesh, index, side] of samples) {
            mesh.getVertexPosition(index, p).applyMatrix4(mesh.matrixWorld);
            gaps[side] = Math.min(gaps[side], p.y);
          }
          support = Math.max(support, Math.abs(Math.min(...gaps)));
          if (frame >= 18) clearance = Math.max(clearance, ...gaps);
        }
        results.push({ small, peak, spin, support, clearance, accents, exit: view.clip });
      }
      return results;
    }, name);
    for (const result of results) {
      const label = JSON.stringify(result);
      expect(result.support, label).toBeLessThan(0.002);
      expect(result.clearance, label).toBeLessThan(0.005);
      expect(result.peak, label).toBeLessThan(0.15);
      expect(result.spin, label).toBe(0);
      expect(result.exit).toBe("coast");
      for (const [i, { left, weight }] of result.accents.entries()) {
        const lead = (i % 2 === 0) === (name === "nia") ? 1 : -1;
        expect(lead * left, label).toBeGreaterThan(0.19);
        expect(lead * weight, label).toBeGreaterThan(0.2);
      }
    }
  });
}

test("Marcus changes cadence and resumes the same stroke after a glide", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const runs = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const { compactSkateHeight } = await import("/src/render/marcus-motion.js");
    const results = [];
    for (const small of [false, true]) {
      const model = await loadSkaterModel("marcus", null, { small });
      const view = createSkaterView({ footIk: !small, sampleGround: () => ({ height: 0, normal: [0, 1, 0] }) });
      view.attachModel(model);
      const lowest = compactSkateHeight(model.skinnedMeshes);
      const bones = model.skinnedMesh.skeleton.bones;
      const knees = bones.filter((b) => /(?:Left|Right)Leg$/.test(b.name));
      const foot = bones.find((b) => b.name.endsWith("LeftFoot"));
      const right = bones.find((b) => b.name.endsWith("RightFoot"));
      const fingers = bones.filter((b) => b.name.endsWith("HandIndex2"));
      const rest = fingers.map((b) => b.quaternion.clone());
      const curl = () => fingers.map((b, i) => rest[i].angleTo(b.quaternion.clone().normalize()));
      const roll = { state: "rolling", yaw: 0, position: [0, 0, 0], speed: 3, pushing: true };
      const step = (state) => view.sync(state, 1 / 30);
      const height = (bone) => bone.getWorldPosition(bone.position.clone()).y;
      // Count frames between successive recoveries of the same skate.
      function cycle(speed) {
        const push = { ...roll, speed };
        view.respawn(push);
        let first;
        let raised = true; // Skip any recovery already underway at respawn.
        for (let i = 0; i < 125; i++) {
          step(push);
          const up = height(foot) - height(right) > 0.04;
          if (up && !raised) {
            if (first !== undefined) return i - first;
            first = i;
          }
          raised = up;
        }
      }
      const slowCycle = cycle(3);
      const slowCurl = curl();
      const fastCycle = cycle(9);
      const fastCurl = curl();
      view.respawn(roll);
      const start = view.weights.push_relaxed;
      let gap = 0;
      let peak = 0;
      let previous;
      let fast;
      for (let i = 0; i < 156; i++) {
        roll.speed = Math.min(9, 3 + i * 0.17);
        if (i >= 60) roll.yaw += 0.048 * Math.sin(i * 0.08);
        roll.pushing = i < 60 || i % 52 < 35;
        step(roll);
        if (i === 59) fast = view.weights.push;
        gap = Math.max(gap, Math.abs(lowest()));
        const pose = knees.map((k) => view.group.worldToLocal(k.getWorldPosition(k.position.clone())));
        if (previous) peak = Math.max(peak, ...pose.map((p, j) => p.distanceTo(previous[j])));
        previous = pose;
      }
      // At 9 m/s, 20 pushing frames and 10 fading frames carry the
      // left foot into recovery. A reset would leave it on the floor.
      const push = { ...roll, yaw: 0, pushing: true };
      view.respawn(push);
      for (let i = 0; i < 20; i++) step(push);
      for (let i = 0; i < 30; i++) step({ ...push, pushing: false });
      for (let i = 0; i < 11; i++) step(push);
      const resumed = height(foot);
      view.respawn(push);
      for (let i = 0; i < 41; i++) step(push);
      const continuous = height(foot);
      results.push({ start, fast, slowCycle, fastCycle, slowCurl, fastCurl, gap, peak, resumed, continuous });
    }
    return results;
  });
  for (const run of runs) {
    expect(run.start).toBe(1);
    expect(run.fast).toBe(1);
    expect(Math.abs(run.slowCycle - 58)).toBeLessThanOrEqual(1);
    expect(Math.abs(run.fastCycle - 41)).toBeLessThanOrEqual(1);
    // Both index fingers hold the original 28° curl throughout each take.
    for (const angles of [run.slowCurl, run.fastCurl]) {
      expect(angles).toHaveLength(2);
      for (const angle of angles) expect(angle * 180 / Math.PI).toBeCloseTo(28, 1);
    }
    expect(run.gap).toBeLessThan(0.002);
    expect(run.peak).toBeLessThan(0.09);
    expect(run.resumed).toBeCloseTo(run.continuous, 2);
  }
});

test("Marcus eases out of Push and keeps his shoulders relaxed through ATL Rydin", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const { peaks, shoulders } = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const peaks = [];
    const shoulders = [];
    for (const small of [false, true]) {
      const model = await loadSkaterModel("marcus", null, { small });
      const view = createSkaterView({ footIk: !small, sampleGround: () => ({ height: 0, normal: [0, 1, 0] }) });
      view.attachModel(model);
      const hands = model.skinnedMesh.skeleton.bones.filter((b) => b.name.endsWith("Hand"));
      const pose = () => hands.map((b) => view.group.worldToLocal(b.getWorldPosition(b.position.clone())));
      // Enter on opposite strokes, including the original BeltLine hand snap.
      for (const [frames, speed] of [[20, 9], [35, 3], [36, 9], [37, 3]]) {
        const roll = { state: "rolling", yaw: 0, position: [0, 0, 0], tick: 1, speed };
        const push = { ...roll, pushing: true };
        view.respawn(push);
        for (let i = 0; i < frames; i++) view.sync(push, 1 / 30);
        let last = pose();
        let peak = 0;
        let firstWeight;
        let lowest = Infinity;
        for (let i = 0; i < 18; i++) {
          const style = { clip: "dance_atlrydin", time: i / 30, duration: 4.8 };
          view.sync({ ...roll, style }, 1 / 30);
          if (i === 0) firstWeight = view.weights.dance_atlrydin;
          if (i === 7) {
            // The compact boot used to sink into the floor mid-blend.
            view.group.updateMatrixWorld(true);
            const p = view.group.position.clone();
            for (const mesh of model.skinnedMeshes) {
              const { skinIndex } = mesh.geometry.attributes;
              for (let v = 0; v < skinIndex.count; v++) {
                if (!mesh.skeleton.bones[skinIndex.getX(v)].name.endsWith("Foot")) continue;
                mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld);
                lowest = Math.min(lowest, p.y);
              }
            }
          }
          const next = pose();
          peak = Math.max(peak, ...next.map((p, j) => p.distanceTo(last[j])));
          last = next;
        }
        peaks.push({ peak, firstWeight, lowest });
      }
      // A legal local shoulder rotation can still raise both sleeve caps
      // above the collar. Measure each clavicle against the moving torso.
      const bones = model.skinnedMesh.skeleton.bones;
      const point = (name) => bones.find((b) => b.name.endsWith(name)).getWorldPosition(view.group.position.clone());
      let minWidth = Infinity;
      let maxSlope = -Infinity;
      const ride = { state: "rolling", yaw: 0, position: [0, 0, 0], tick: 1, speed: 6, style: { clip: "dance_atlrydin", time: 0, duration: 4.8 } };
      view.respawn(ride);
      for (let i = 0; i < 144; i++) {
        ride.style.time = i / 30;
        view.sync(ride, 1 / 30);
        const up = point("Neck").sub(point("Spine")).normalize();
        minWidth = Math.min(minWidth, point("LeftArm").distanceTo(point("RightArm")));
        for (const side of ["Left", "Right"]) {
          const clavicle = point(side + "Arm").sub(point(side + "Shoulder")).normalize();
          maxSlope = Math.max(maxSlope, Math.asin(up.dot(clavicle)) * 180 / Math.PI);
        }
      }
      shoulders.push({ minWidth, maxSlope });
    }
    return { peaks, shoulders };
  });
  for (const { minWidth, maxSlope } of shoulders) {
    expect(minWidth).toBeGreaterThan(0.46);
    expect(maxSlope).toBeLessThan(2);
  }
  for (const { peak, firstWeight, lowest } of peaks) {
    expect(firstWeight).toBeGreaterThan(0);
    expect(Math.abs(lowest)).toBeLessThan(0.002);
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThan(0.13);
  }
});

test("Marcus enters all 14 dances off either skate and carries a spin through takeoff", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const samples = await page.evaluate(async () => {
    const { ONE_BUTTON_SETS } = await import("/src/input/one-button.js");
    const { danceNamed } = await import("/src/sim/skate/tricks.js");
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const { compactSkateHeight } = await import("/src/render/marcus-motion.js");
    const samples = [];
    const dt = 1 / 30;
    for (const small of [false, true]) {
      const model = await loadSkaterModel("marcus", null, { small });
      const view = createSkaterView({ footIk: !small, sampleGround: () => ({ height: 0, normal: [0, 1, 0] }) });
      view.attachModel(model);
      const height = small && compactSkateHeight(model.skinnedMeshes);
      const bones = model.skinnedMesh.skeleton.bones.filter((b) => /(Left|Right)(Hand|Leg|Foot)$/.test(b.name));
      const pose = () => bones.map((b) => view.group.worldToLocal(b.getWorldPosition(b.position.clone())));
      const rolling = { state: "rolling", position: [0, 0, 0], yaw: 0, tick: 1, speed: 9 };
      for (const { name } of ONE_BUTTON_SETS.marcus) {
        const dance = danceNamed(name, "marcus");
        const style = (i) => ({ ...dance, time: i * dt, duration: dance.beats * 0.6 });
        // Settled Coast, then two opposite phases of Push.
        for (const frames of [0, 20, 37]) {
          const source = { ...rolling, pushing: frames > 0 };
          view.respawn(source);
          view.resetFx();
          for (let i = 0; i < (frames || 18); i++) view.sync(source, dt);
          let last = pose();
          if (frames) {
            const footY = (side) => last[bones.findIndex((b) => b.name.endsWith(side + "Foot"))].y;
            if ((footY("Left") < footY("Right")) !== (frames === 20)) throw Error("Unexpected Push support");
          }
          const peak = { Hand: 0, Leg: 0, Foot: 0 };
          let gap = 0;
          let first;
          for (let i = 0; i < 18; i++) {
            view.sync({ ...rolling, style: style(i) }, dt);
            if (!i) first = view.weights[dance.clip];
            const next = pose();
            next.forEach((p, j) => {
              const part = bones[j].name.match(/(Hand|Leg|Foot)$/)[0];
              peak[part] = Math.max(peak[part], p.distanceTo(last[j]));
            });
            last = next;
            if (small) gap = Math.max(gap, Math.abs(height()));
          }
          samples.push({ name, frames, small, first, peak, gap, turn: view.group.rotation.y });
        }
      }
      // Drop the input while the supporting skate is still anchored.
      const push = { ...rolling, pushing: true };
      view.respawn(push);
      view.resetFx();
      for (let i = 0; i < 34; i++) view.sync(push, dt);
      for (let i = 0; i < 5; i++) {
        view.sync({ ...rolling, style: { clip: "dance_sitspin", time: i * dt, duration: 0.6 } }, dt);
      }
      const before = pose();
      view.sync(rolling, dt);
      pose().forEach((p, j) => {
        if (bones[j].name.endsWith("Foot") && p.distanceTo(before[j]) > 0.12) throw Error("Ankle snapped on release");
      });
      const spin = { ...rolling, style: { clip: "dance_spin", time: 0.3, duration: 0.6 } };
      view.respawn(spin);
      view.sync(spin, dt);
      const air = { ...rolling, state: "air", velocity: [9, 3, 0] };
      view.sync(air, dt);
      if (view.clip !== "jump" || Math.abs(view.group.rotation.y - Math.PI) > 0.36) throw Error("Spin cut at takeoff");
      for (let i = 0; i < 9; i++) view.sync(air, dt);
      if (Math.abs(view.group.rotation.y) > 1e-5) throw Error("Spin did not settle");
    }
    return samples;
  });
  expect(samples).toHaveLength(2 * 14 * 3);
  for (const { name, frames, small, first, peak, gap, turn } of samples) {
    const entry = JSON.stringify({ name, frames, small });
    expect(first, entry).toBeGreaterThan(0);
    // Swag Surf has its own hand limit (#704, owner decision 2026-12-20).
    // The entry lifts the 2 hands approximately 1 m into the arm wave
    // (decision 2026-12-15, #626), and the largest hand travel is 0.206 m in
    // a frame. See docs/decisions.md. The other 13 dances keep 0.2 m.
    expect(peak.Hand, entry).toBeLessThan(name === "Swag Surf" ? 0.22 : 0.2);
    expect(peak.Leg, entry).toBeLessThan(0.09);
    expect(peak.Foot, entry).toBeLessThan(0.18);
    expect(gap, entry).toBeLessThan(0.002);
    const spinning = name === "Toe Spin" || name === "Sit Spin";
    expect(turn, entry).toBeCloseTo(spinning ? 17 * Math.PI / 9 : 0);
  }
});

test("Marcus keeps the Bankhead fists, Snap Lean lift and both Stomp hops in gameplay", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const results = await page.evaluate(async () => {
    const { danceNamed } = await import("/src/sim/skate/tricks.js");
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const { truck } = await import("/scripts/stride/replay.js");
    const { bankheadHands } = await import("/scripts/stride/bankhead-hands.js");
    const results = [];
    for (const small of [false, true]) {
      const model = await loadSkaterModel("marcus", null, { small, chase: true });
      const bone = name => model.skinnedMesh.skeleton.bones.find(b => b.name.endsWith(name));
      const position = name => bone(name).getWorldPosition(bone(name).position.clone());
      const feet = ["Left", "Right"].map(side => truck(model, bone(side + "Foot")));
      const hands = bankheadHands(model, bone, false);
      const view = createSkaterView({ footIk: !small, sampleGround: () => ({ height: 0, normal: [0, 1, 0] }) });
      view.attachModel(model);
      const rolling = { state: "rolling", position: [0, 0, 0], yaw: 0, speed: 6, tick: 1 };
      const samples = [];
      for (const name of ["Bankhead Bounce", "Snap Lean", "A-Town Stomp"]) {
        const dance = danceNamed(name);
        view.respawn(rolling);
        for (let i = -30; i < dance.beats * 36; i++) {
          const style = i < 0 ? null : { ...dance, time: i / 60, duration: dance.beats * 0.6 };
          view.sync({ ...rolling, style }, 1 / 60, { time: (30 + i) / 60, bpm: 100 });
          if (i < 29) continue;
          const left = position("LeftHand");
          const right = position("RightHand");
          if (name === "Bankhead Bounce") samples.push({ ...hands(), span: right.z - left.z, x: (right.x + left.x) / 2 });
          if (name === "Snap Lean") samples.push({ lift: Math.max(left.y, right.y) - position("Head").y });
          if (name === "A-Town Stomp" && [65, 72, 137, 144].includes(i + 1)) {
            samples.push({ airborne: (i + 1) % 72 !== 0, gaps: feet.map(read => read(true).gap) });
          }
        }
      }
      results.push(samples);
    }
    return results;
  });
  for (const samples of results) {
    const bounce = samples.filter(s => s.span !== undefined);
    expect(bounce.every(s => s.extension < 0 && s.thumbGap < 0.03 && s.span > 0.2)).toBe(true);
    const depth = bounce.map(s => s.x);
    expect(Math.max(...depth) - Math.min(...depth)).toBeGreaterThan(0.1);
    expect(samples.some(s => s.lift > 0)).toBe(true);
    const stomp = samples.filter(s => s.gaps);
    expect(stomp).toHaveLength(4);
    for (const { airborne, gaps } of stomp) {
      expect(gaps.every(gap => airborne ? gap > 0.06 : Math.abs(gap) < 0.005)).toBe(true);
    }
  }
});

test("both Marcus player rigs transfer weight into dances and balance over the rail", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const results = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const results = [];
    for (const small of [false, true]) {
      const model = await loadSkaterModel("marcus", null, { small });
      const view = createSkaterView({ fxScale: 0 });
      view.attachModel(model);
      const rolling = { state: "rolling", yaw: 0, speed: 6, position: [0, 0, 0], tick: 1 };
      const entries = [];
      for (const clip of ["dance_crisscross", "dance_prep", "dance_jamstep"]) {
        view.respawn(rolling);
        view.sync({ ...rolling, style: { clip, time: 0.1, duration: 1.2 } }, 0.1);
        entries.push(view.weights[clip]);
      }
      const position = (name) => {
        const bone = model.skinnedMesh.skeleton.bones.find((b) => b.name.endsWith(name));
        return bone.getWorldPosition(bone.position.clone());
      };
      const grind = (balance) => {
        const state = { ...rolling, state: "grind", grind: { balance, time: 1 } };
        view.respawn(state);
        view.sync(state);
        return ["Hips", "LeftFoot", "RightFoot"].map(position);
      };
      const centered = grind(0);
      const drift = grind(0.9).map((p, i) => p.distanceTo(centered[i]));
      const ride = model.animations.find((c) => c.name === "dance_atlrydin");
      results.push({ entries, drift, duration: ride.duration });
    }
    return results;
  });
  for (const { entries, drift, duration } of results) {
    expect(duration).toBeCloseTo(6.4);
    for (const weight of entries) {
      expect(weight).toBeGreaterThan(0);
      expect(weight).toBeLessThan(1);
    }
    expect(drift[0]).toBeGreaterThan(0.07);
    expect(Math.max(...drift.slice(1))).toBeLessThan(0.002);
  }
});
