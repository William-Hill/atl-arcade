// From repo root, node audit.mjs <output> [film] with Vite on 5226.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(process.cwd() + "/package.json")("@playwright/test");
const [out, film, only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  for (const skater of ["nia", "marcus"]) for (const small of [false, true]) {
    if (only && skater === "nia" && !small) continue;
    const page = await browser.newPage();
    const name = skater + (small ? "-phone" : "-high");
    await page.route("**/blank.html", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://127.0.0.1:5226/blank.html");
    await page.exposeFunction("save", (key, frame, jpg) => {
      if (typeof key !== "string" || !/^[a-z]+-(back|close)$/.test(key) || !Number.isSafeInteger(frame) || frame < 0) {
        throw new Error("Invalid capture name or frame");
      }
      mkdirSync(out + "/" + name + "/" + key, { recursive: true });
      writeFileSync(out + "/" + name + "/" + key + "/" + frame + ".jpg", Buffer.from(jpg, "base64"));
    });
    const result = await page.evaluate(async ({ skater, small, film, only }) => {
      const { loadSkaterModel } = await import("/src/render/skater-model.js");
      const { createSkaterView } = await import("/src/render/skater-view.js");
      const { createSkater, stepSkater } = await import("/src/sim/skate/skater.js");
      const { bodyFor, skateFor } = await import("/src/sim/skate/body.js");
      const { FLAT_GROUND } = await import("/src/sim/skate/controller.js");
      const { supportProbe } = await import("/scripts/stride/replay.js");
      const { replayStudio } = await import("/scripts/stride/video.js");
      const { CLIPS, ANIM } = await import("/src/render/skater-anim.js");
      const model = await loadSkaterModel(skater, null, { small, chase: true });
      const bones = model.skinnedMesh.skeleton.bones;
      const bone = suffix => bones.find(b => b.name.endsWith(suffix));
      const sides = ["Left", "Right"];
      const gaps = sides.map(side => supportProbe(model, bone(side + "Foot")));
      const view = createSkaterView({ footIk: !small, sampleGround: FLAT_GROUND.sampleGround,
        grindables: [{ id: "bar", total: 40, kind: "rail", radius: 0.025 }] });
      view.attachModel(model);
      const studio = film && (!small || (only && skater === "nia")) && replayStudio();
      if (studio) studio.scene.add(view.group);
      const vec = (...v) => view.group.position.clone().set(...v);
      const round = v => +v.toFixed(4);
      // Key endpoints, before procedural layers. Ignore the sign of a quaternion.
      const inventory = model.animations.map(({ name, duration, tracks }) => {
        let angle = 0, shift = 0;
        for (const track of tracks) {
          const n = track.getValueSize(), a = track.values.slice(0, n), b = track.values.slice(-n);
          if (track.name.endsWith(".quaternion")) {
            const dot = a.reduce((sum, v, i) => sum + v * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b));
            angle = Math.max(angle, 2 * Math.acos(Math.min(1, Math.abs(dot))) * 180 / Math.PI);
          }
          if (track.name.endsWith(".position")) shift = Math.max(shift, Math.hypot(...a.map((v, i) => v - b[i])));
        }
        return { name, duration: round(duration), beats: CLIPS[name]?.tempo ? round(duration / ANIM.clipBeat) : null,
          once: !!CLIPS[name]?.once, seamDegrees: round(angle), seamPosition: round(shift) };
      });
      // A 25 mm palm sphere against deformed torso and leg garment vertices.
      // Exclude cuffs and sleeves on the hand itself, using dominant skin weight.
      const clothing = model.skinnedMeshes.flatMap(mesh => {
        if (!small && !/joggers|bomber|nylon|twill|Rib knit/.test(mesh.material.name)) return [];
        const { skinIndex, skinWeight } = mesh.geometry.attributes;
        const indices = [];
        for (let i = 0; i < skinIndex.count; i++) {
          const k = i * 4;
          const weights = skinWeight.array.subarray(k, k + 4);
          const joint = mesh.skeleton.bones[skinIndex.array[k + weights.indexOf(Math.max(...weights))]];
          if (/(Hips|Spine[12]?|Leg)$/.test(joint.name)) indices.push(i);
        }
        return indices.length ? [{ mesh, indices }] : [];
      });
      function handClearance() {
        const hands = sides.map(side => {
          const wrist = bone(side + "Hand").getWorldPosition(vec(0,0,0));
          const middle = bone(side + "HandMiddle1");
          return middle ? wrist.lerp(middle.getWorldPosition(vec(0,0,0)), 0.7) : wrist;
        });
        const p = vec(0,0,0);
        let d2 = Infinity;
        for (const { mesh, indices } of clothing) for (const i of indices) {
          mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
          d2 = Math.min(d2, p.distanceToSquared(hands[0]), p.distanceToSquared(hands[1]));
        }
        return Math.sqrt(d2) - 0.025;
      }
      const cases = {};
      for (const key of only ? (skater === "nia" ? ["carve"] : ["manual"]) : ["toe", "sit", "rocket", "mute", "side", "tuck", "japan", "cross", "repeat", "surf", "carve", "rail"]) {
        const interrupted = key === "toe" || key === "sit";
        const dir = { rocket: "u", mute: "n", side: "r", tuck: "d", japan: "l" }[key];
        const spin = { toe: "l", sit: "d", repeat: "l", cross: "n" }[key];
        const surf = key === "surf";
        const bpm = 100;
        const env = { skater, bpm, skate: skateFor(bodyFor(skater)), tricks: true };
        let s = { ...createSkater(null), speed: 10 };
        view.respawn(s);
        const rows = [];
        const duration = interrupted || dir ? 72 : 216;
        let prev, prevRot, prevHead;
        for (let t = -36; t < duration; t++) {
          const input = { jump: interrupted ? t === 17 : !!dir && t === 0,
            style1: surf ? t >= 0 && t < 144 : !!dir && t >= 8 && t < 40,
            style2: !!spin && t >= 0 && t < (interrupted ? 17 : 144),
            steer: key === "carve" && t >= 0 && t < 155 ? -1 : 0,
            flick: spin && t === 0 ? { style2: spin } : dir && t === 8 ? { style1: dir }
              : surf && t === 0 ? { style1: skater === "nia" ? "u" : "n" } : null };
          s = stepSkater(s, input, 1/60, FLAT_GROUND, env);
          const state = key === "manual" && t >= 0 && t < 162 ? { ...s, manual: { balance: 0 } } : key === "rail" && t >= 0 && t < 165 ? { ...s, state: "grind", grind: {
            id: "bar", direction: 1, time: t/60, s: s.position[0], balance: 0.1 } } : s;
          view.sync(state, 1/60, { time: (t + 36)/60, bpm });
          view.group.updateMatrixWorld(true);
          const origin = vec(...s.position);
          const pos = name => bone(name).getWorldPosition(vec(0,0,0)).sub(origin).applyAxisAngle(vec(0,1,0), -s.yaw);
          const joints = ["LeftFoot","RightFoot","LeftHand","RightHand","Head"].map(pos);
          const [l,r,a,b] = joints;
          const rot = view.group.rotation.y - s.yaw;
          const [gl,gr] = gaps.map(read => read());
          const support = gl <= gr ? 0 : 1;
          if (t >= 0) {
            const dist = joints.map((j,i) => j.distanceTo(prev[i]));
            const delta = rot - prevRot;
            rows.push({ t, clip: view.clip, scoreBeat: !!s.justStyled, deg: round(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta))) * 180/Math.PI),
              foot: round(Math.max(...dist.slice(0,2))), hand: round(Math.max(dist[2],dist[3])), head: round(dist[4]),
              headDegrees: round(bone("Head").quaternion.clone().normalize().angleTo(prevHead) * 180/Math.PI),
              gap: round(Math.min(gl,gr)), balance: round(Math.abs(pos("Hips").z - joints[support].z)),
              drift: round(Math.abs(joints[support].z - prev[support].z)), span: round(r.z - l.z),
              separation: round(l.distanceTo(r)), wrists: round(a.distanceTo(b)), land: view.weights.land ?? 0,
              cloth: t % 4 === 0 || (dir && t >= 17 && t <= 34) ? round(handClearance()) : null });
          }
          prevHead = bone("Head").quaternion.clone().normalize();
          prev = joints;
          prevRot = rot;
          if (studio && only && key === "manual" && t >= 0 && t < 150 && t % 2 === 0) {
            const target = origin.clone().setY(0.94);
            await window.save("manual-back", t/2, studio.capture(target, vec(-4.9,0.84,0.45)));
            await window.save("manual-close", t/2, studio.capture(target.setY(1.43), vec(1.38,0.10,0.69)));
          }
          if (studio && only && key === "carve" && t >= 0 && t < 198 && t % 2 === 0) {
            const target = origin.clone().setY(0.88);
            await window.save("carve-back", t/2, studio.capture(target, vec(-4.9,0.84,0.45).applyAxisAngle(studio.scene.up,s.yaw)));
            await window.save("carve-close", t/2, studio.capture(target.setY(0.28), vec(1.55,0.12,0.85).applyAxisAngle(studio.scene.up,s.yaw)));
          }
          if (studio && t >= -12 && t < 72 && t % 2 === 0 && ["toe", "sit", "rocket", "side", "mute"].includes(key)) {
            const target = origin.clone().setY(0.97 + origin.y * 0.6);
            for (const [label, offset] of [["back",vec(-4.9,0.84,0.45)],["close",vec(1.92,0.24,3.14)]]) {
              await window.save(key + "-" + label, (t+12)/2, studio.capture(target, offset));
            }
          }
        }
        cases[key] = rows;
      }
      if (studio) studio.renderer.dispose();
      return { inventory, cases };
    }, { skater, small, film, only });
    writeFileSync(out + "/" + name + (only ? "-manual.json" : "-audit.json"), JSON.stringify(result));
    console.log(name, result.inventory.length, Object.entries(result.cases).map(([k,v]) => [k, ...new Set(v.map(r => r.clip))]));
    await page.close();
  }
} finally { await browser.close(); }
