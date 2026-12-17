import { expect, test } from "@playwright/test";

// The detailed player has modeled expressions. The phone uses decals.
const FACES = [
  ["open", "neutral"],
  ["half", "neutral"],
  ["closed", "smile"],
  ["happy", "open"],
  ["open", "smile"],
  ["open", "open"],
];

for (const small of [false, true]) {
test(`Nia's ${small ? "phone decals" : "modeled expressions"} change the eyes and mouth`, async ({ page }) => {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto(`/skater.html?skater=nia&view=face&small=${Number(small)}`);
  await page.waitForFunction(() => window.__skater && (window.__skater.ready || window.__skater.error), null, { timeout: 30000 });
  expect(await page.evaluate(() => window.__skater.error)).toBeNull();
  expect(await page.evaluate(() => window.__skater.info.face)).toBe(true);
  expect(await page.evaluate(() => window.__skater.info.triangles)).toBe(small ? 23472 : 172904);

  // The eyes and the mouth in the 1280 x 720 close-up.
  const eyes = small
    ? { x: 440, y: 230, width: 400, height: 110 }
    : { x: 525, y: 325, width: 230, height: 65 };
  const mouth = small
    ? { x: 520, y: 400, width: 240, height: 110 }
    : { x: 550, y: 425, width: 180, height: 75 };
  const shots = {};
  for (const [e, m] of FACES) {
    await page.evaluate(([a, b]) => window.__skater.setFace(a, b), [e, m]);
    await page.waitForTimeout(150);
    await page.screenshot({ path: test.info().outputPath(`${e}-${m}.png`) });
    shots[`${e}-${m}`] = { eyes: await page.screenshot({ clip: eyes }), mouth: await page.screenshot({ clip: mouth }) };
  }
  expect(shots["closed-smile"].eyes.equals(shots["open-neutral"].eyes)).toBe(false);
  expect(shots["half-neutral"].eyes.equals(shots["open-neutral"].eyes)).toBe(false);
  expect(shots["happy-open"].eyes.equals(shots["closed-smile"].eyes)).toBe(false);
  expect(shots["open-smile"].mouth.equals(shots["open-neutral"].mouth)).toBe(false);
  expect(shots["open-open"].mouth.equals(shots["open-smile"].mouth)).toBe(false);
  // The eye state does not touch the mouth.
  expect(shots["half-neutral"].mouth.equals(shots["open-neutral"].mouth)).toBe(true);
  await expect(page.evaluate(() => window.__skater.setFace("wink", "smile"))).rejects.toThrow(/Unknown eye state/);
  expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
});
}

test("Nia's neck has no bright band where the PBR materials meet", async ({ page }) => {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto("/skater.html?skater=nia&view=face&look=pbr");
  await page.waitForFunction(() => window.__skater?.ready);
  const [above, below] = await page.evaluate(() => {
    window.__skater.setFace("open", "neutral");
    const gl = document.querySelector("canvas").getContext("webgl2");
    // Two small patches left of the chin in the 1280 x 720 portrait.
    // Average the green channel to smooth out pores. WebGL starts at the bottom.
    function patch(y) {
      const pixels = new Uint8Array(7 * 3 * 4);
      gl.readPixels(594, gl.drawingBufferHeight - y - 3, 7, 3, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let sum = 0;
      for (let i = 1; i < pixels.length; i += 4) sum += pixels[i];
      return sum / 21;
    }
    return [patch(489), patch(495)];
  });
  expect(errors).toEqual([]);
  expect(below).toBeGreaterThan(70);
  expect(Math.abs(above - below)).toBeLessThan(6);
});

test("in the game Nia smiles while she stands and blinks", async ({ page }) => {
  await page.goto("/?level=greybox&mute=1");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.skaterModel.loaded, null, { timeout: 30000 });
  const seen = await page.evaluate(async () => {
    const out = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 7000) {
      out.push(window.__atl.skaterModel.face);
      await new Promise((r) => setTimeout(r, 15));
    }
    return out;
  });
  expect(seen.every((f) => f && f.mouth === "smile")).toBe(true);
  const eyes = new Set(seen.map((f) => f.eyes));
  expect(eyes.has("open")).toBe(true);
  expect(eyes.has("closed") || eyes.has("half")).toBe(true);
});

// The toon material must keep the eyelid shader without an opaque hull across the face.
// A fixed camera looks at Nia's face. Each held face state must change the
// pixels of the head.
test("in the game the toon skater keeps the modeled face", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto("/?level=greybox&skater=nia&capture=1&view=fixed");
  await page.waitForFunction(() => window.__atl && window.__atl.ready && window.__atl.skaterModel.loaded, null, { timeout: 30000 });
  const key = await page.evaluate(() => window.__atl.skaterModel.materialKey);
  expect(key).toContain("skater-face-nia-eyelids");
  expect(key).toContain("skater-toon-rim");

  // The model faces the yaw direction: +x at yaw 0, so forward is (cos, -sin).
  await page.evaluate(() => {
    const a = window.__atl;
    const [x, y, z] = a.skater.position;
    const yaw = a.skaterRotation.y;
    const fx = Math.cos(yaw);
    const fz = -Math.sin(yaw);
    const h = y + 1.6;
    a.setFixedCamera(x + fx * 0.55, h, z + fz * 0.55, x, h, z);
  });
  // The idle clip moves the head. Stop it, so that only the face changes.
  await page.evaluate(async () => {
    __atl.capture.hold(30);
    await __atl.capture.step(12);
    __atl.skaterModel.freezePose(true);
  });
  // Both close-up downloads must settle before comparing held poses.
  await page.waitForFunction(() =>
    __atl.scene.getObjectByName("Nia root fibers") && __atl.scene.getObjectByName("Nia portrait")
  );
  // Compare brow to chin. The bun above the face showed single-level
  // color changes between frames with the same expression.
  const faceRegion = { x: 450, y: 360, width: 350, height: 200 };
  const states = [
    ["open", "neutral"],
    ["closed", "smile"],
    ["happy", "smile"],
    ["happy", "open"],
    ["open", "neutral"],
  ];
  const shots = {};
  for (const [e, m] of states) {
    const face = await page.evaluate(async ([eyes, mouth]) => {
      __atl.skaterModel.holdFace(eyes, mouth);
      await __atl.capture.step();
      const portrait = __atl.scene.getObjectByName("Nia portrait");
      const lashes = portrait.getObjectByName("Lashes_L");
      const blink = lashes.morphTargetInfluences[lashes.morphTargetDictionary["Blink.L"]];
      const rimLift = ["L", "R"].map((side) => {
        const rim = portrait.getObjectByName("Wet_rim_" + side);
        return rim.morphTargetInfluences[rim.morphTargetDictionary["Smile." + side]];
      });
      return { ...__atl.skaterModel.face, blink, rimLift };
    }, [e, m]);
    expect(face).toMatchObject({ eyes: e, mouth: m });
    expect(face.blink).toBeCloseTo({ open: 0.21, closed: 1, happy: 0.32 }[e]);
    if (e === "happy" && m === "smile") {
      expect(face.rimLift[0]).toBeCloseTo(0.74);
      expect(face.rimLift[1]).toBeCloseTo(0.74 * 0.92);
    }
    const name = shots[`${e}-${m}`] ? `${e}-${m}-again` : `${e}-${m}`;
    await page.screenshot({ path: test.info().outputPath(`game-${name}.png`) });
    shots[name] = await page.screenshot({ clip: faceRegion });
  }
  await page.evaluate(() => {
    window.__atl.skaterModel.holdFace();
    window.__atl.skaterModel.freezePose(false);
    window.__atl.capture.release();
  });
  // The portrait detail follows the head and drops out at gameplay distance.
  await page.waitForFunction(() => __atl.scene.getObjectByName("Nia close details")?.visible);
  await page.evaluate(() => {
    const [x, y, z] = __atl.skater.position;
    __atl.setFixedCamera(x + 4, y + 1.6, z, x, y + 1.6, z);
  });
  await page.waitForFunction(() => __atl.scene.getObjectByName("Nia close details")?.visible === false);
  // The control: the same state gives the same pixels.
  expect(shots["open-neutral-again"].equals(shots["open-neutral"])).toBe(true);
  expect(shots["closed-smile"].equals(shots["open-neutral"])).toBe(false);
  expect(shots["happy-smile"].equals(shots["happy-open"])).toBe(false);
  expect(shots["happy-open"].equals(shots["closed-smile"])).toBe(false);
  expect(errors, `page errors: ${errors.join(" | ")}`).toEqual([]);
});

for (const name of ["nia", "marcus"]) {
  test(`${name} reacts to a held grab, release and bank on Eastside`, async ({ page }) => {
    test.setTimeout(240000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.setViewportSize({ width: 640, height: 640 });
    await page.goto(`/?level=beltline-eastside&skater=${name}&run=free&quality=high&look=pbr&capture=1&mute=1&governor=0&traffic=0&skaters=0&peds=0&crowd=0&time=14&weather=clear`);
    await page.waitForFunction(() => window.__atl?.ready && __atl.skaterModel.loaded && __atl.level.props?.loaded, null, { timeout: 120000 });
    const ride = await page.evaluate(async () => {
      const a = window.__atl;
      const parts = [];
      a.scene.getObjectByName("skater-facing").traverse((mesh) => {
        if (mesh.isSkinnedMesh && mesh.morphTargetDictionary) parts.push(mesh);
      });
      // Some controls are split across the portrait, eye rims and lashes.
      const weight = (key) => Math.max(...parts.map((m) => m.morphTargetInfluences[m.morphTargetDictionary[key]] ?? 0));
      a.capture.hold(60);
      // Same jump twice. Keep TRICK down through the first touchdown only.
      a.runScript([
        { frames: 42, input: { push: true } },
        { frames: 1, input: { jump: true } },
        { frames: 8, input: {} },
        { frames: 34, input: { style1: true } },
        { frames: 28, input: {} },
        { frames: 1, input: { jump: true } },
        { frames: 8, input: {} },
        { frames: 7, input: { style1: true } },
        { frames: 200, input: {} },
      ]);
      const samples = [];
      for (let i = 0; i < 310; i++) {
        await a.capture.step();
        samples.push({
          clip: a.skaterModel.clip, pending: Boolean(a.skater.trickPend), score: a.combo.score,
          focus: weight("RLFocus"), lids: weight("Blink.L"), brow: weight("Concern"),
          smile: weight("Smile.L"), jaw: weight("Jaw"), grin: weight("RLGrin"),
        });
      }
      return samples;
    });
    expect(ride.find((f) => f.pending).focus).toBeGreaterThan(0.3);
    const rough = ride.findIndex((f) => f.clip === "land_stumble");
    const clean = ride.findIndex((f) => f.clip === "land");
    const bank = ride.findIndex((f) => f.score > 0);
    expect(rough).toBeGreaterThan(0);
    expect(clean).toBeGreaterThan(rough);
    expect(bank).toBeGreaterThan(clean);
    expect(ride[rough + 12].lids).toBeGreaterThan(0.65);
    expect(ride[rough + 12].brow).toBeGreaterThan(0.3);
    expect(ride[clean + 24].smile).toBeGreaterThan(0.5);
    expect(ride[bank + 32].jaw).toBeGreaterThan(name === "nia" ? 0.28 : 0.6);
    expect(ride[bank + 92].grin).toBeGreaterThan(0.65);
    expect(ride[bank + 92].jaw).toBeLessThan(0.03);
    expect(errors).toEqual([]);
  });
}

test("Marcus finishes a blink through a bank and releases the grin on takeoff", async ({ page }) => {
  await page.goto("/skater.html?skater=marcus");
  const poses = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const view = createSkaterView();
    const model = await loadSkaterModel("marcus", null, { chase: true });
    view.attachModel(model);
    const state = { position: [0, 0, 0], yaw: 0, speed: 6, tick: 0, state: "rolling" };
    const weight = (key) => Math.max(...model.skinnedMeshes.map((mesh) =>
      mesh.morphTargetInfluences?.[mesh.morphTargetDictionary?.[key]] ?? 0));
    function capture() {
      return {
        blink: weight("Blink.L"), jaw: weight("Jaw"), grin: weight("RLGrin"),
        focus: weight("RLFocus"), aim: [...model.controls.gaze.mm],
      };
    }
    function advance(frames, dt = 1 / 60) {
      for (let i = 0; i < frames; i++) {
        if (dt) state.tick++;
        view.sync(state, dt);
      }
      return capture();
    }
    // Start the cheer on the first half-closed frame of a natural blink.
    for (let i = 0; i < 310 && view.face.eyes !== "half"; i++) {
      state.tick++;
      view.sync(state, 1 / 60);
    }
    const beforeCheer = view.face.eyes;
    view.cheer();
    const blink = advance(5);
    const paused = advance(10, 0);
    const cheer = advance(27);
    const handoff = advance(40);
    // The 1.2 s cheer ends on frame 72. Interrupt the grin near its peak.
    const grin = advance(20);
    state.state = "air";
    const jump = advance(10);
    state.state = "rolling";
    view.respawn(state);
    return { beforeCheer, blink, paused, cheer, handoff, grin, jump, reset: capture() };
  });
  expect(poses.beforeCheer).toBe("half");
  expect(poses.blink.blink).toBeGreaterThan(0.9);
  expect(poses.paused).toEqual(poses.blink);
  expect(poses.cheer.blink).toBeLessThan(0.25);
  expect(poses.cheer.jaw).toBeGreaterThan(0.6);
  expect(poses.handoff.grin).toBeGreaterThan(0.65);
  expect(poses.grin.grin).toBeGreaterThan(0.65);
  expect(poses.grin.jaw).toBeLessThan(0.05);
  expect(poses.jump.focus).toBeGreaterThan(0.55);
  expect(poses.jump.grin).toBeLessThan(0.3);
  expect(poses.reset).toMatchObject({ jaw: 0, grin: 0, focus: 0, aim: [0, 0] });
});

test("compact Nia uses painted focus and wince poses and resets on respawn", async ({ page }) => {
  await page.goto("/skater.html?skater=nia&small=1");
  const poses = await page.evaluate(async () => {
    const { loadSkaterModel } = await import("/src/render/skater-model.js");
    const { createSkaterView } = await import("/src/render/skater-view.js");
    const view = createSkaterView();
    view.attachModel(await loadSkaterModel("nia", null, { small: true }));
    const state = { position: [0, 0, 0], yaw: 0, speed: 5, tick: 0, state: "rolling" };
    const advance = (frames) => {
      for (let i = 0; i < frames; i++) view.sync({ ...state, tick: ++state.tick }, 1 / 60);
      return view.face;
    };
    state.state = "air";
    const focus = advance(8);
    state.state = "rolling";
    state.landing = "stumble";
    const wince = advance(13);
    view.respawn(state);
    return [focus, wince, view.face];
  });
  expect(poses.map((pose) => pose.eyes)).toEqual(["half", "closed", "open"]);
});
