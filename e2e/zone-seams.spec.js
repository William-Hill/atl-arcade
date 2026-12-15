import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// #484 and #490: the join of the geodata level and the streamed Ralph McGill
// art, and the view tests at the bridge, the Willoughby connector and the
// look-back shots.
//
// The spec holds the two art files of the bridge (a delayed load), so it
// sees the fallback and the swap in one page. It writes its captures and its
// numbers to the Playwright output directory.

const QUERY = "level=beltline&skater=nia&quality=high&governor=0&run=free&mute=1&view=fixed&npcs=0&peds=0&cars=0&skaters=0&wind=0";
const RALPH_BRIDGE = "w83291376";
// Only the two GLB files. A card image has the same name as the bridge
// file, and the dev server serves "<file>.glb?import&url" as a module of the
// page: a hold on that request stops the page load.
const HELD = /(ralph-mcgill-bridge|eastside-zone3\/corridor)\.glb(?:\?retry=\d+)?$/;

// Each shot: the skater place (the art loads by it), the camera place and
// height above the ground, and the look point.
const SHOTS = {
  // Grazing views of the base and detail bridge join, from each approach.
  "north-approach": { skater: [212, -318], cam: [203, 1.6, -329], look: [236, 0.2, -290] },
  "south-approach": { skater: [240, -285], cam: [250, 1.6, -272], look: [214, 0.2, -316] },
  // The south landing: retaining wall, saw cuts, and the trail past it.
  "south-landing": { skater: [262, -257], cam: [240, 1.6, -285], look: [300, 0.2, -195] },
  // A steep view of the saw cuts, where a small depth gap is hardest to hold.
  "landing-overhead": { skater: [262, -257], cam: [250, 30, -272], look: [280, 0, -232] },
};

// The three matched camera angles of #490.
const ANGLES = {
  bridge: { skater: [240, -285], cam: [250, 1.8, -272], look: [214, 0.6, -316] },
  connector: { skater: [322, -126], cam: [330, 1.8, -128], look: [290, 0.4, -125] },
  "look-back": { skater: [262, -257], cam: [276, 1.8, -236], look: [236, 0.6, -290] },
};

// The collision samples: the bridge deck, both landings, the trail and the
// connector mouth.
const SAMPLES = [
  [201.73, -330.77], [205, -326], [212, -318], [218, -311], [225, -303], [231, -296], [236, -290], [241, -284], [248, -275],
  [256, -265], [265, -253], [276, -236], [288, -218], [320, -126], [311, -122.5], [300, -122.5],
];

// The flicker limits on a hardware GPU, as a part of the art ground pixels
// in the view. steepGain: the most decal flicker at the steep view as a
// fraction of a deliberately coplanar control.
const LIMITS = { decal: 0.02, ground: 0.025, steepGain: 0.6 };
// The ride: the camera places along each approach view, in meters.
const RIDE = [0, 4, 8, 12, 16, 20, 24];

// A progress line: one run takes many minutes on a software GPU.
const started = Date.now();
const step = (text) => console.log(`[zone-seams ${Math.round((Date.now() - started) / 1000)} s] ${text}`);

function collectErrors(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

// Holds each request that matches `pattern` until release() is called.
async function holdFiles(page, pattern) {
  let open = false;
  const waiting = [];
  const held = [];
  await page.route(pattern, (route) => {
    held.push(new URL(route.request().url()).pathname);
    if (open) route.continue();
    else waiting.push(route);
  });
  return {
    held,
    async release() {
      open = true;
      await Promise.all(waiting.splice(0).map((route) => route.continue()));
    },
  };
}

async function openLevel(page, extra = "") {
  await page.goto(`/?${QUERY}${extra}`);
  step("page open");
  await page.waitForFunction(() => window.__atl?.ready && window.__atl.level.props?.loaded, null, { timeout: 240000, polling: 200 });
  step("level ready");
  // The page tools: the camera pose, the scene audit, the frame wait.
  await page.evaluate(async () => {
    const THREE = await import("/@id/three");
    const { isPavement } = await import("/src/render/overlay-depth.js");
    const scene = window.__atl.scene;
    const frames = (n) => new Promise((resolve) => {
      const step = () => (n-- > 0 ? requestAnimationFrame(step) : resolve());
      step();
    });
    const shownInTree = (o) => {
      for (let p = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    const label = (o) => {
      const names = [];
      for (let p = o; p && p !== scene; p = p.parent) names.unshift(p.name || p.type);
      return names.slice(0, 3).join("/");
    };
    const pose = (shot) => {
      const height = (x, z) => window.__atl.level.sample(x, z)?.height ?? 23;
      const cam = [shot.cam[0], height(shot.cam[0], shot.cam[2]) + shot.cam[1], shot.cam[2]];
      const look = [shot.look[0], height(shot.look[0], shot.look[2]) + shot.look[1], shot.look[2]];
      return { cam, look };
    };
    const boxes = new WeakMap();
    const shadowLights = [];
    window.__seams = {
      frames,
      pose,
      place(shot) {
        const [x, z] = shot.skater;
        window.__atl.resetSkater([x, (window.__atl.level.sample(x, z)?.height ?? 23) + 0.1, z], 0);
      },
      async aim(shot, yaw = 0) {
        const { cam, look } = pose(shot);
        // `yaw` turns the look point around the camera (the look-back turn).
        const dx = look[0] - cam[0];
        const dz = look[2] - cam[2];
        const x = cam[0] + dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const z = cam[2] + dx * Math.sin(yaw) + dz * Math.cos(yaw);
        window.__atl.setFixedCamera(...cam, x, look[1], z);
        await frames(3);
        return { cam, look: [x, look[1], z] };
      },
      // Compares what the renderer draws with what is in the view.
      //   vanished: not drawn, but a vertex is in the view (a bound that hides).
      //   loose: drawn, but the box of the mesh is out of the view (a bound that keeps).
      audit({ cam, look }) {
        const canvas = document.querySelector("canvas");
        const camera = new THREE.PerspectiveCamera(60, canvas.width / canvas.height, 0.1, 650);
        camera.position.set(...cam);
        camera.lookAt(...look);
        camera.updateMatrixWorld(true);
        scene.updateMatrixWorld(true);
        const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const v = new THREE.Vector3();
        const out = { meshes: 0, drawn: 0, vanished: [], loose: [], looseTriangles: 0 };
        scene.traverse((o) => {
          if (!o.isMesh || o.isBatchedMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry?.attributes?.position || !shownInTree(o)) return;
          // A shadow proxy is on a layer that the main camera does not draw (#199).
          // The ground cull sets the mask to 0; a proxy has a mask without bit 0.
          if (o.layers.mask !== 0 && !(o.layers.mask & 1)) return;
          out.meshes += 1;
          let box = boxes.get(o.geometry);
          if (!box) boxes.set(o.geometry, (box = new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position)));
          const boxSeen = frustum.intersectsBox(box.clone().applyMatrix4(o.matrixWorld));
          const drawn = o.layers.test(camera.layers) && (!o.frustumCulled || frustum.intersectsObject(o));
          const position = o.geometry.attributes.position;
          const triangles = (o.geometry.index ? o.geometry.index.count : position.count) / 3;
          if (drawn) out.drawn += 1;
          if (drawn && !boxSeen) {
            out.loose.push(label(o));
            out.looseTriangles += triangles;
          }
          if (!drawn && boxSeen) {
            const step = Math.max(1, Math.floor(position.count / 4000));
            for (let i = 0; i < position.count; i += step) {
              if (frustum.containsPoint(v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld))) {
                out.vanished.push(label(o));
                break;
              }
            }
          }
        });
        return out;
      },
      // True when the named mesh of the art is drawn and a vertex of it is in the view.
      inView({ cam, look }, name) {
        const canvas = document.querySelector("canvas");
        const camera = new THREE.PerspectiveCamera(60, canvas.width / canvas.height, 0.1, 650);
        camera.position.set(...cam);
        camera.lookAt(...look);
        camera.updateMatrixWorld(true);
        const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const o = scene.getObjectByName(name);
        if (!o || !shownInTree(o) || !o.layers.test(camera.layers)) return false;
        const position = o.geometry.attributes.position;
        const v = new THREE.Vector3();
        for (let i = 0; i < position.count; i += 1) {
          if (frustum.containsPoint(v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld))) return true;
        }
        return false;
      },
      // Hides the pavement and the decals of the art ("ground"), only the
      // decals ("decal"), or nothing (null). With `geodata`, it also hides
      // the geodata ground (the surface tiles). Plants and rails stay.
      hideGround(what, geodata = false) {
        scene.traverse((o) => {
          if (!o.isMesh) return;
          const geo = /^(surface|markings)-/.test(o.name);
          const decal = Boolean(o.userData.groundDecal);
          if (!geo && !(/Eastside/.test(label(o)) && (decal || isPavement(o.name)))) return;
          const hide = geo ? geodata : what === "ground" || (what === "decal" && decal);
          if (hide) {
            o.userData.seamsVisible ??= o.visible;
            o.visible = false;
          } else if (o.userData.seamsVisible !== undefined) {
            o.visible = o.userData.seamsVisible;
            delete o.userData.seamsVisible;
          }
        });
      },
      // Stops all that moves with no camera move: the skater (and her
      // shadow) and the cloud clock of the sky. The shadow pass shows the
      // skater's shadow stand-in (a skinned mesh) for each shadow map, so
      // the skinned meshes also stop casting.
      still() {
        scene.traverse((o) => {
          if (!o.isSkinnedMesh) return;
          o.visible = false;
          o.castShadow = false;
        });
        const sky = window.__atl.sky;
        if (sky && !sky.seamsStill) {
          const update = sky.update.bind(sky);
          sky.update = (camera) => update(camera, 0);
          sky.seamsStill = true;
        }
      },
      // Shadow-map changes can look like a decal flip in paired captures.
      // Keep the lighting, but disable shadow casting while measuring depth.
      depthShadows(on) {
        if (on) {
          for (const light of shadowLights.splice(0)) light.castShadow = true;
          return;
        }
        scene.traverse((o) => {
          if (o.isLight && o.castShadow) {
            shadowLights.push(o);
            o.castShadow = false;
          }
        });
      },
      // Turns the depth offset of the decals off (as before #484) or on.
      decalDepth(on) {
        scene.traverse((o) => {
          if (o.isMesh && o.userData.groundDecal) o.material.polygonOffset = on;
        });
      },
      // The polygon offset of each pavement and decal mesh of the art now in the scene.
      depthOrder() {
        const out = {};
        scene.traverse((o) => {
          if (!o.isMesh || !/^(Trail|Park_Deck|Park_path)/.test(o.name) || !/Eastside/.test(label(o))) return;
          out[label(o)] = { decal: o.userData.groundDecal ?? null, offset: o.material.polygonOffset, factor: o.material.polygonOffsetFactor, units: o.material.polygonOffsetUnits };
        });
        return out;
      },
      collision(samples) {
        return {
          colliders: window.__atl.physics.colliderCount,
          byId: window.__atl.physics.collidersById,
          ground: samples.map(([x, z]) => {
            const g = window.__atl.level.sample(x, z);
            return g ? { id: g.id, height: g.height, normal: g.normal } : null;
          }),
        };
      },
      shown(name) {
        const o = scene.getObjectByName(name);
        return o ? shownInTree(o) : null;
      },
    };
  });
}

const rendererName = (page) => page.evaluate(() => {
  const gl = document.querySelector("canvas").getContext("webgl2");
  return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
});

const artState = (page) => page.evaluate(() => window.__atl.level.zone3);

async function waitForArt(page, names, state = "ready") {
  step(`wait for ${names.join(", ")}: ${state}`);
  await page.waitForFunction(([list, want]) => list.every((name) => window.__atl.level.zone3[name] === want), [names, state], { timeout: 600000, polling: 250 });
  await page.evaluate(() => window.__seams.frames(3));
}

async function capture(page, name) {
  step(`capture ${name}`);
  await page.evaluate(() => window.__seams.frames(3));
  await page.screenshot({ path: test.info().outputPath(`${name}.jpg`), type: "jpeg", quality: 88, timeout: 180000 });
}

// The flicker when the camera moves by about 1 mm. A stable surface gives
// few changed pixels: the picture moves by much less than one pixel, so
// only thin edges change. A pair of faces at one depth gives patches,
// because the winner changes with each move.
//
// At each of the three camera places, four shots: all, the decals hidden,
// the geodata ground hidden, and the geodata ground and the art ground
// hidden. A pixel is art ground when the last two shots differ, in all three
// places (so a leaf or a post that moves in front of the ground is not
// counted). With the geodata ground hidden, the mask does not change when
// the geodata ground wins the depth test in a frame, so that flicker counts.
//   groundFlips: art ground pixels whose brightness changes by more than 20.
//   decalPixels: art ground pixels where a decal shows in a place.
//   decalFlips: decal pixels where the decal shows in some places only.
async function flicker(page, shot) {
  return page.evaluate(async (shot) => {
    const tools = window.__seams;
    const frames = [];
    const canvas = document.querySelector("canvas");
    const { width, height } = canvas;
    const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
    const { cam, look } = tools.pose(shot);
    tools.depthShadows(false);
    try {
      for (const d of [0, 0.0008, 0.0016]) {
        window.__atl.setFixedCamera(cam[0] + d, cam[1] + d, cam[2], look[0] + d, look[1] + d, look[2]);
        const shots = [];
        for (const [hide, geodata] of [[null, false], ["decal", false], [null, true], ["ground", true]]) {
          tools.hideGround(hide, geodata);
          // Read the rendered canvas in the frame callback, before the
          // browser clears its drawing buffer. Exclude the animated HUD.
          await tools.frames(3);
          context.drawImage(canvas, 0, 0);
          shots.push(context.getImageData(0, 0, width, height).data);
        }
        frames.push(shots);
      }
    } finally {
      tools.hideGround(null);
      tools.depthShadows(true);
    }
    const differ = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24;
    const out = { artGroundPixels: 0, groundFlips: 0, decalPixels: 0, decalFlips: 0 };
    for (let i = 0; i < frames[0][0].length; i += 4) {
      if (!frames.every(([, , noGeo, noGeoNoGround]) => differ(noGeo, noGeoNoGround, i))) continue;
      out.artGroundPixels += 1;
      let low = 255;
      let high = 0;
      for (const [all] of frames) {
        const l = 0.3 * all[i] + 0.59 * all[i + 1] + 0.11 * all[i + 2];
        low = Math.min(low, l);
        high = Math.max(high, l);
      }
      if (high - low > 20) out.groundFlips += 1;
      const decal = frames.map(([all, noDecal]) => differ(all, noDecal, i));
      if (decal.some(Boolean)) {
        out.decalPixels += 1;
        if (!decal.every(Boolean)) out.decalFlips += 1;
      }
    }
    return out;
  }, shot);
}

// The height of the geodata ground over the art pavement, on a 1 m grid
// of the box [west, east, north, south]: at each point and pavement mesh,
// the geodata height minus the pavement height. A positive gap puts the
// geodata ground in front of the art.
async function groundOverArt(page, box) {
  return page.evaluate(async ([west, east, north, south]) => {
    const THREE = await import("/@id/three");
    const { isPavement } = await import("/src/render/overlay-depth.js");
    const scene = window.__atl.scene;
    scene.updateMatrixWorld(true);
    const shown = (o) => {
      for (let p = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    // The ground cull takes a mesh out of the view layer; the ray test needs it.
    const culled = [];
    const ground = [];
    scene.traverse((o) => {
      if (!o.isMesh || !shown(o) || !(/^surface-/.test(o.name) || isPavement(o.name))) return;
      ground.push(o);
      if (o.layers.mask === 0) {
        culled.push(o);
        o.layers.mask = 1;
      }
    });
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const byMesh = {};
    for (let z = north; z <= south; z += 1) {
      for (let x = west; x <= east; x += 1) {
        ray.set(new THREE.Vector3(x, 80, z), down);
        const hits = ray.intersectObjects(ground, false);
        const geo = hits.find((h) => /^surface-/.test(h.object.name));
        if (!geo) continue;
        for (const h of hits) {
          if (!isPavement(h.object.name)) continue;
          (byMesh[h.object.name] ??= []).push(geo.point.y - h.point.y);
        }
      }
    }
    for (const o of culled) o.layers.mask = 0;
    const out = {};
    for (const [name, gaps] of Object.entries(byMesh)) {
      gaps.sort((a, b) => a - b);
      const mm = (v) => Math.round(v * 1000);
      out[name] = { points: gaps.length, under: gaps.filter((g) => g > 0).length, minMm: mm(gaps[0]), medianMm: mm(gaps[Math.floor(gaps.length / 2)]), maxMm: mm(gaps.at(-1)) };
    }
    return out;
  }, box);
}

// Check every measured triangle in the shipped package. The material's
// offset alone cannot detect a mesh with triangles on both sides.
async function checkDecals(page, expected) {
  const depths = await page.evaluate(async (names) => {
    const { decalGaps, isPavement, triangleGrid, worldTriangles } = await import("/src/render/overlay-depth.js");
    const results = [];
    window.__atl.scene.traverse((mesh) => {
      if (!mesh.isMesh || !names.includes(mesh.name)) return;
      const pavement = mesh.parent.children.filter((o) => o.isMesh && isPavement(o.name));
      const grid = triangleGrid(pavement.map(worldTriangles));
      const gaps = decalGaps(worldTriangles(mesh), grid);
      const material = mesh.material;
      results.push({
        name: mesh.name,
        side: mesh.userData.groundDecal,
        units: material.polygonOffset && material.polygonOffsetUnits,
        min: gaps[0],
        max: gaps.at(-1),
        samples: gaps.length,
      });
    });
    return results;
  }, Object.keys(expected));
  for (const [name, { side, count = 1 }] of Object.entries(expected)) {
    const matches = depths.filter((row) => row.name === name);
    expect(matches, name).toHaveLength(count);
    for (const row of matches) {
      expect(row.samples, name).toBeGreaterThan(0);
      expect(row.side, name).toBe(side);
      expect(row.units, name).toBe(side === "under" ? 2 : -2);
      if (side === "under") expect(row.max, name).toBeLessThan(0);
      else expect(row.min, name).toBeGreaterThan(0);
    }
  }
  step(JSON.stringify(depths));
}

test("#484: the Ralph McGill join holds its surface and its collision through a delayed swap", async ({ page }) => {
  test.setTimeout(900000);
  const errors = collectErrors(page);
  const gate = await holdFiles(page, HELD);
  await openLevel(page);
  const report = { renderer: await rendererName(page), held: gate.held, collision: {}, depthOrder: {}, flips: {} };

  // 1. The delayed load: the art files do not arrive. The geodata bridge
  // and trail stay in view, with no missing piece.
  await page.evaluate(async (shot) => {
    window.__seams.place(shot);
    await window.__seams.aim(shot);
  }, SHOTS["north-approach"]);
  await waitForArt(page, ["ralph-mcgill", "corridor"], "loading");
  expect(await page.evaluate((id) => window.__seams.shown(`building-${id}`), RALPH_BRIDGE)).toBe(true);
  // The top tread and both handrails used to reach the centerline of
  // w83294499. Check the stair landing before the bridge art can cover it.
  await page.waitForFunction(() => window.__atl.level.zone2.east === "ready", null, { timeout: 120000 });
  const clearance = await page.evaluate(async () => {
    window.__atl.scene.updateMatrixWorld(true);
    const { worldTriangles } = await import("/src/render/overlay-depth.js");
    const { projectOnLine } = await import("/src/playtest/trail-script.js");
    const approach = [[179.55, -355.9], [201.73, -330.77], [215.45, -314.33]];
    const east = window.__atl.scene.getObjectByName("Eastside Zone 2 east");
    return ["Angier_architectural_cast_concrete", "Angier_dark_galvanized_stair_rails"].map((name) => {
      const vertices = worldTriangles(east.getObjectByName(name));
      let nearest = Infinity;
      for (let i = 0; i < vertices.length; i += 3) {
        nearest = Math.min(nearest, projectOnLine(approach, vertices[i], vertices[i + 2]).d);
      }
      return nearest;
    });
  });
  for (const distance of clearance) expect(distance).toBeGreaterThan(4.3 / 2);
  report.stairClearance = clearance;
  const fallback = await page.evaluate((samples) => window.__seams.collision(samples), SAMPLES);
  expect(fallback.ground.every(Boolean)).toBe(true);
  for (const name of ["north-approach", "south-approach"]) {
    await page.evaluate(async (shot) => {
      window.__seams.place(shot);
      await window.__seams.aim(shot);
    }, SHOTS[name]);
    await capture(page, `${name}-fallback`);
  }
  expect((await artState(page))["ralph-mcgill"]).toBe("loading");
  report.fallbackGroundCull = await page.evaluate(() => window.__atl.level.groundCull);

  // 2. The files arrive. The swap hides the geodata bridge structure in the
  // frame that shows the art, and the collision does not change.
  await gate.release();
  await waitForArt(page, ["ralph-mcgill", "corridor"]);
  expect(await page.evaluate((id) => window.__seams.shown(`building-${id}`), RALPH_BRIDGE)).toBe(false);
  expect(await page.evaluate(() => window.__seams.shown("ralph-mcgill"))).toBe(true);
  // One deck surface: the older deck paving is hidden under the corridor paving.
  expect(await page.evaluate(() => window.__seams.shown("Trail_Ralph_McGill_Deck"))).toBe(false);
  expect(await page.evaluate(() => window.__seams.shown("Trail_Zone3_brushed_concrete"))).toBe(true);
  const active = await page.evaluate((samples) => window.__seams.collision(samples), SAMPLES);
  expect(active).toEqual(fallback);
  report.collision = { colliders: active.colliders, samples: SAMPLES.length, same: true };

  // 3. The depth order: the saw cut sheet lies under the pavement, so it
  // has a constant offset away from the camera. The pavement keeps its depth.
  const order = await page.evaluate(() => window.__seams.depthOrder());
  report.depthOrder = order;
  await checkDecals(page, { Trail_Zone3_sawcut: { side: "under" } });
  expect(order["Eastside zone 3/corridor/Trail_Zone3_sawcut"]).toEqual({ decal: "under", offset: true, factor: 0, units: 2 });
  expect(order["Eastside zone 3/corridor/Trail_Zone3_brushed_concrete"]).toMatchObject({ decal: null, offset: false });
  for (const [name, entry] of Object.entries(order)) {
    expect(entry.decal !== null, name).toBe(/joint|saw_?cut|scoring|crossing_(bars|paint)|crosswalk_paint|pedestrian_paint|white_crossing|tactile/i.test(name));
    expect(entry.offset, name).toBe(entry.decal !== null);
    if (entry.decal) expect(entry.units, name).toBe(entry.decal === "under" ? 2 : -2);
  }

  // Reject both missing art and the old approach buried under the
  // geodata trail. Check the same 1 m grid as the original wedge report.
  report.groundOverArt = await groundOverArt(page, [190, 245, -340, -290]);
  for (const [mesh, minimum] of Object.entries({
    Trail_Angier_Concrete: 90,
    Trail_Angier_Porous_Shoulder: 20,
    Trail_Zone3_brushed_concrete: 190,
  })) {
    const surface = report.groundOverArt[mesh];
    expect(surface?.points, mesh).toBeGreaterThanOrEqual(minimum);
    expect(surface.under, mesh).toBe(0);
  }

  // 4. Before and after at each view: the same page and camera, with the
  // decal offset off (as before this change) and on. The flicker count needs
  // a hardware GPU: on the software GPU (SwiftShader) one count takes about
  // 15 minutes, and its noise is larger than the limits. There the spec
  // makes the captures only.
  const hardware = !/SwiftShader|llvmpipe|Basic Render Driver|WARP/i.test(report.renderer);
  if (!hardware) test.info().annotations.push({ type: "skip", description: "#484 flicker limits: no hardware GPU" });
  await page.evaluate(() => window.__seams.still());
  for (const [name, shot] of Object.entries(SHOTS)) {
    await page.evaluate((s) => window.__seams.place(s), shot);
    await waitForArt(page, ["ralph-mcgill", "corridor"]);
    const flips = {};
    for (const mode of ["before", "after"]) {
      await page.evaluate(async ([s, on]) => {
        window.__seams.decalDepth(on);
        await window.__seams.aim(s);
      }, [shot, mode === "after"]);
      await capture(page, `${name}-${mode}`);
      if (hardware) flips[mode] = await flicker(page, shot);
    }
    if (!hardware) continue;
    report.flips[name] = flips;
    const { after } = flips;
    expect(after.artGroundPixels, `${name}: the art ground is in the view`).toBeGreaterThan(20000);
    expect(after.decalPixels, name).toBeGreaterThan(0);
    expect(after.decalFlips, `${name}: decal pixels that flicker`).toBeLessThanOrEqual(after.artGroundPixels * LIMITS.decal);
    expect(after.groundFlips, `${name}: art ground pixels that flicker`).toBeLessThanOrEqual(after.artGroundPixels * LIMITS.ground);
  }
  // A clean 9 mm recess can be stable even with the offset off. Raise
  // the sheet flush with the panels for a known-bad depth control.
  const steep = report.flips["landing-overhead"];
  if (hardware) {
    const moveSheet = (dy) => page.evaluate((dy) => {
      const sheet = window.__atl.scene.getObjectByName("Trail_Zone3_sawcut");
      sheet.position.y += dy;
      sheet.material.polygonOffset = dy < 0;
    }, dy);
    await moveSheet(0.009);
    try {
      steep.coplanar = await flicker(page, SHOTS["landing-overhead"]);
    } finally {
      await moveSheet(-0.009);
    }
    expect(steep.coplanar.decalFlips).toBeGreaterThan(steep.coplanar.artGroundPixels * LIMITS.decal);
    expect(steep.after.decalFlips).toBeLessThanOrEqual(steep.coplanar.decalFlips * LIMITS.steepGain);
  }

  // 5. Sample both directions with depth offsets active.
  report.ride = [];
  for (const approach of hardware ? ["north-approach", "south-approach"] : []) {
    const { cam, look } = SHOTS[approach];
    const ahead = [look[0] - cam[0], look[2] - cam[2]];
    const length = Math.hypot(...ahead);
    for (const meters of RIDE) {
      const t = meters / length;
      const at = ([x, y, z]) => [x + ahead[0] * t, y, z + ahead[1] * t];
      const [x, , z] = at(cam);
      const shot = { skater: [x, z], cam: at(cam), look: at(look) };
      await page.evaluate((s) => window.__seams.place(s), shot);
      const flips = await flicker(page, shot);
      report.ride.push({ approach, meters, ...flips });
      const label = approach + " at " + meters + " m";
      expect(flips.artGroundPixels, label).toBeGreaterThan(20000);
      expect(flips.decalPixels, label).toBeGreaterThan(0);
      expect(flips.decalFlips, label).toBeLessThanOrEqual(flips.artGroundPixels * LIMITS.decal);
      expect(flips.groundFlips, label).toBeLessThanOrEqual(flips.artGroundPixels * LIMITS.ground);
    }
  }

  expect(await page.evaluate((samples) => window.__seams.collision(samples), SAMPLES)).toEqual(fallback);
  writeFileSync(test.info().outputPath("seams.json"), `${JSON.stringify(report, null, 2)}\n`);
  expect(errors.filter((text) => /zone 3|Eastside|WebGL/i.test(text))).toEqual([]);
});

test("#484: a failed art load keeps the geodata bridge and the collision", async ({ page }) => {
  test.setTimeout(600000);
  await page.route(/ralph-mcgill-bridge\.glb(?:\?retry=\d+)?$/, (route) => route.abort());
  await openLevel(page);
  await page.evaluate((shot) => window.__seams.place(shot), SHOTS["north-approach"]);
  const before = await page.evaluate((samples) => window.__seams.collision(samples), SAMPLES);
  await waitForArt(page, ["ralph-mcgill"], "failed");
  await page.evaluate((shot) => window.__seams.aim(shot), SHOTS["north-approach"]);
  expect(await page.evaluate((id) => window.__seams.shown(`building-${id}`), RALPH_BRIDGE)).toBe(true);
  expect(await page.evaluate((samples) => window.__seams.collision(samples), SAMPLES)).toEqual(before);
  await capture(page, "north-approach-failed-load");
});

test("#490: the view tests at the bridge, the connector and the look-back turn", async ({ page }) => {
  test.setTimeout(900000);
  const errors = collectErrors(page);
  await openLevel(page);
  const report = { angles: {}, turn: [] };

  for (const [name, shot] of Object.entries(ANGLES)) {
    await page.evaluate((s) => window.__seams.place(s), shot);
    await waitForArt(page, ["ralph-mcgill", "corridor"]);
    // Other art of the zone can arrive during the measurement and add draw
    // calls. Wait for the stream to settle. Then read the sphere test, the
    // box test, and the sphere test again: the last pair is the comparison.
    await page.waitForFunction(() => Object.values(window.__atl.level.zone3).every((state) => state !== "loading"), null, { timeout: 900000, polling: 500 });
    await page.evaluate(() => window.__seams.frames(30));
    const row = {};
    for (const mode of ["first", "box", "sphere"]) {
      const result = await page.evaluate(async ([s, on]) => {
        window.__atl.level.setGroundCull(on);
        const view = await window.__seams.aim(s);
        await window.__seams.frames(3);
        return { audit: window.__seams.audit(view), info: window.__atl.rendererInfo, cull: window.__atl.level.groundCull };
      }, [shot, mode === "box"]);
      row[mode] = { calls: result.info.calls, triangles: result.info.triangles, meshes: result.audit.meshes, drawn: result.audit.drawn, loose: result.audit.loose.length, looseTriangles: result.audit.looseTriangles, hidden: result.cull.hidden, vanished: result.audit.vanished };
      // No bound hides a mesh that is in the view.
      expect(result.audit.vanished, `${name} (${mode}): meshes in the view that are not drawn`).toEqual([]);
    }
    // The box test draws no more than the sphere test, and it leaves no
    // registered ground mesh drawn out of the view.
    row.settled = row.first.calls === row.sphere.calls;
    delete row.first;
    expect(row.box.calls).toBeLessThanOrEqual(row.sphere.calls);
    expect(row.box.loose).toBeLessThanOrEqual(row.sphere.loose);
    report.angles[name] = row;
    await capture(page, `angle-${name}`);
  }

  // The look-back turn: from the trail south of the landing, turn the camera
  // from the way ahead to the bridge behind. At each step, nothing in the
  // view is missing, and the rail and the wall of the bridge are in the last frames.
  const shot = ANGLES["look-back"];
  await page.evaluate((s) => window.__seams.place(s), shot);
  await waitForArt(page, ["ralph-mcgill", "corridor"]);
  // The last angle reading left the sphere test on. The turn uses the box test.
  await page.evaluate(() => window.__atl.level.setGroundCull(true));
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const yaw = Math.PI * (1 - i / steps); // 180 degrees away, then to the bridge.
    const result = await page.evaluate(async ([s, angle]) => {
      const view = await window.__seams.aim(s, angle);
      await window.__seams.frames(3);
      return {
        audit: window.__seams.audit(view),
        info: window.__atl.rendererInfo,
        hidden: window.__atl.level.groundCull.hidden,
        rail: window.__seams.inView(view, "Ralph_McGill_dark_galvanized_steel"),
        wall: window.__seams.inView(view, "Ralph_landing_cast_retaining_wall"),
        deck: window.__seams.inView(view, "Trail_Zone3_brushed_concrete"),
      };
    }, [shot, yaw]);
    expect(result.audit.vanished, `turn step ${i}: meshes in the view that are not drawn`).toEqual([]);
    report.turn.push({ step: i, degreesFromBridge: Math.round((yaw * 180) / Math.PI), calls: result.info.calls, triangles: result.info.triangles, hidden: result.hidden, rail: result.rail, wall: result.wall, deck: result.deck });
    if (i % 2 === 0) await capture(page, `turn-${String(i).padStart(2, "0")}`);
  }
  const last = report.turn.at(-1);
  expect(last.rail && last.wall && last.deck).toBe(true);
  // The view away from the bridge hides ground that the view of it shows.
  expect(report.turn[0].hidden).toBeGreaterThan(0);

  writeFileSync(test.info().outputPath("culling.json"), `${JSON.stringify(report, null, 2)}\n`);
  expect(errors.filter((text) => /zone 3|Eastside|WebGL/i.test(text))).toEqual([]);
});

test("#484: the loaded approach joints, Highland cuts and Irwin tactile plates keep their depth", async ({ page }) => {
  test.setTimeout(600000);
  await openLevel(page);
  await page.evaluate(() => window.__seams.still());
  const shots = [
    { skater: [-95.31, -822.05], decals: { Trail_Zone1_recessed_control_joints: { side: "over", count: 2 } } },
    { skater: [198, 336], decals: { Trail_Highland_center_sawcut: { side: "over" }, Trail_Highland_recessed_joints: { side: "under" } } },
    { skater: [-151.81, 799.3], decals: { Trail_Z7_tactile_plates: { side: "over" } } },
  ];
  for (const { skater, decals } of shots) {
    await page.evaluate(([x, z]) => {
      window.__seams.place({ skater: [x, z] });
      const y = window.__atl.level.sample(x, z).height;
      window.__atl.setFixedCamera(x, y + 8, z - 2, x, y, z);
    }, skater);
    await page.waitForFunction((decals) => Object.entries(decals).every(([name, { count = 1 }]) =>
      window.__atl.scene.getObjectsByProperty("name", name).length >= count
    ), decals, { timeout: 120000, polling: 250 });
    await checkDecals(page, decals);
  }

  const visible = await page.evaluate(async () => {
    const game = window.__atl;
    const plates = game.scene.getObjectByName("Trail_Z7_tactile_plates");
    const x = -151.81, z = 799.3;
    const y = game.level.sample(x, z).height;
    const canvas = document.querySelector("canvas");
    const size = 320;
    const ctx = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true });
    const read = async (show) => {
      plates.visible = show;
      await window.__seams.frames(4);
      ctx.drawImage(canvas, (canvas.width - size) / 2, (canvas.height - size) / 2, size, size, 0, 0, size, size);
      return ctx.getImageData(0, 0, size, size).data;
    };
    const counts = [];
    window.__seams.depthShadows(false);
    try {
      for (const height of [30, 110]) {
        game.setFixedCamera(x, y + height, z - 1, x, y, z);
        const a = await read(true);
        const b = await read(false);
        const c = await read(true);
        // Each end of the crossing has its own plate.
        const countsByEnd = [0, 0];
        for (let i = 0; i < a.length; i += 4) {
          const diff = (p, q) => Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
          if (diff(a, b) > 60 && diff(a, c) < 8) countsByEnd[i < a.length / 2 ? 0 : 1] += 1;
        }
        counts.push(countsByEnd);
      }
    } finally {
      plates.visible = true;
      window.__seams.depthShadows(true);
    }
    return counts;
  });
  step("Irwin plate pixels at 30 m and 110 m: " + JSON.stringify(visible));
  for (const pixels of visible.flat()) expect(pixels).toBeGreaterThan(5);
});
