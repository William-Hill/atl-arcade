import { afterEach, expect, it, vi } from "vitest";
import { BoxGeometry, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { createResidency, phonePropMaps, planSizes } from "./phone-residency.js";
import { useResidency } from "./phone-streaming.js";

afterEach(() => vi.unstubAllGlobals());

function decode(w, h = w) {
  return { width: w, height: h, close: vi.fn() };
}
function install() {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async (_, opts) => decode(opts.resizeWidth, opts.resizeHeight)),
  );
}
function scene(blob, offset = 0, width = 1024) {
  const t = new Texture(decode(width));
  t.offset.x = offset;
  const root = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: t }));
  const image = { uri: "texture.webp" };
  const parser = { json: { textures: [{ source: 0 }], images: [image] }, associations: new Map([[t, { textures: 0 }]]) };
  return [root, parser, new Map([[image, blob]])];
}
async function settle(manager, x = 0) {
  for (let i = 0; i < 32; i++) {
    manager.update(new Vector3(x, 0, 0));
    if (!manager.info.pending && !manager.info.queued) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("did not settle");
}

it("is explicitly opt-in and limited to the Eastside PBR phone tier", () => {
  const query = new URLSearchParams("residency=1");
  expect(useResidency(query, true, "phone")).toBe(true);
  expect(useResidency(query, false, "phone")).toBe(false);
  expect(useResidency(query, true, "high")).toBe(false);
  expect(useResidency(new URLSearchParams(), true, "phone")).toBe(false);
  expect(useResidency(new URLSearchParams("residency=true"), true, "phone")).toBe(false);
});
it("budgets mipmaps, gives priority to near maps, and avoids switching back at the same boundary", () => {
  const list = Array.from({ length: 115 }, (_, i) => ({ max: 1024, color: i % 2 === 0, size: 48, distance: i }));
  planSizes(list);
  expect(list.reduce((sum, r) => sum + Math.ceil((r.target ** 2 * 16) / 3), 0)).toBeLessThanOrEqual(50 * 1024 ** 2);
  expect(list[0].target).toBeGreaterThan(list.at(-1).target);
  expect(planSizes([{ max: 1024, size: 1024, distance: 22 }])[0].target).toBe(1024);
  expect(planSizes([{ max: 1024, size: 512, distance: 22 }])[0].target).toBe(512);
});
it("shares matching maps, protects the winner of a retry and releases the final owner", async () => {
  install();
  const pool = createResidency(),
    file = new Blob();
  const a = scene(file),
    b = scene(file),
    c = scene(file, 0.25);
  await Promise.all([a, b, c].map((args) => pool.register(...args)));
  const t = a[0].material.map;
  expect(t).toBe(b[0].material.map);
  expect(t).not.toBe(c[0].material.map);
  expect(pool.info.unique).toBe(2);
  pool.release(b[0]);
  expect(t.image.close).not.toHaveBeenCalled();
  await settle(pool);
  expect(t.image.width).toBe(1024);
  const original = t.image;
  await settle(pool, 600);
  expect(original.close).toHaveBeenCalledOnce();
  expect(t.image.width).toBe(48);
  await settle(pool, 0);
  expect(t.image.width).toBe(1024);
  pool.release(a[0]);
  pool.release(c[0]);
  expect(pool.info.bytes).toBe(0);
  expect(t.image.close).toHaveBeenCalledOnce();
});
it("drops a stale promotion after a fast move without reviving discarded textures", async () => {
  install();
  const pool = createResidency(),
    a = scene(new Blob());
  await pool.register(...a);
  let resolve;
  createImageBitmap.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
  pool.update(new Vector3(0, 0, 0));
  pool.update(new Vector3(600, 0, 0));
  const late = decode(1024);
  resolve(late);
  await settle(pool, 600);
  expect(late.close).toHaveBeenCalledOnce();
  expect(a[0].material.map.image.width).toBe(48);
  pool.release(a[0]);
  expect(pool.info.unique).toBe(0);
});
it("keeps a valid preview when a promotion fails", async () => {
  install();
  const pool = createResidency(),
    a = scene(new Blob());
  await pool.register(...a);
  createImageBitmap.mockRejectedValueOnce(new Error("decode failed"));
  await settle(pool);
  expect(pool.info.errors).toBe(1);
  expect(a[0].material.map.image.width).toBe(48);
  expect(a[0].material.map.image.close).not.toHaveBeenCalled();
});
it("retains the prop aspect ratio and texture sampler", async () => {
  install();
  const [obj] = scene(new Blob(), 0.375);
  obj.material.map.image.height = 512;
  obj.material.normalMap = new Texture(decode(512));
  await phonePropMaps(obj);
  expect(obj.material.map.image).toMatchObject({ width: 512, height: 256 });
  expect(obj.material.map.offset.x).toBe(0.375);
  expect(obj.material.normalMap.image.width).toBe(256);
});
it("leaves originals intact when a browser ignores bitmap resizing", async () => {
  install();
  const pool = createResidency(),
    a = scene(new Blob()),
    original = a[0].material.map.image;
  createImageBitmap.mockImplementation(async () => decode(1024));
  await pool.register(...a);
  await pool.phonePropMaps(a[0]);
  expect(pool.info.errors).toBe(2);
  expect(pool.info.unique).toBe(0);
  expect(a[0].material.map.image).toBe(original);
  expect(original.close).not.toHaveBeenCalled();
});

it("keeps a distant package's shared map sharp while the nearby owner is live", async () => {
  install();
  const pool = createResidency(), file = new Blob();
  const far = scene(file), near = scene(file);
  far[0].position.x = 600;
  await pool.register(...far);
  await pool.register(...near);
  await settle(pool);
  const t = far[0].material.map;
  expect(t).toBe(near[0].material.map);
  expect(t.image.width).toBe(1024);
  pool.release(near[0]);
  await settle(pool);
  expect(t.image.width).toBe(48);
  await settle(pool, 600);
  expect(t.image.width).toBe(1024);
  pool.release(far[0]);
});

it("closes a late decode when the last package is discarded during promotion", async () => {
  install();
  const pool = createResidency(), args = scene(new Blob());
  await pool.register(...args);
  const preview = args[0].material.map.image;
  let resolve;
  createImageBitmap.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
  pool.update(new Vector3());
  expect(pool.info.pending).toBe(1);
  pool.release(args[0]);
  expect(preview.close).toHaveBeenCalledOnce();
  const late = decode(1024);
  resolve(late);
  await settle(pool);
  expect(late.close).toHaveBeenCalledOnce();
  expect(pool.info).toMatchObject({ errors: 0, pending: 0, unique: 0, bytes: 0 });
});

it("retries detail and eviction on revisits after transient decode failures", async () => {
  install();
  const pool = createResidency(), args = scene(new Blob());
  await pool.register(...args);
  const t = args[0].material.map;
  createImageBitmap.mockRejectedValueOnce(new Error("promotion failed"));
  await settle(pool);
  expect(t.image.width).toBe(48);
  await settle(pool, 600);
  await settle(pool);
  expect(t.image.width).toBe(1024);
  createImageBitmap.mockRejectedValueOnce(new Error("demotion failed"));
  await settle(pool, 600);
  expect(t.image.width).toBe(1024);
  await settle(pool);
  await settle(pool, 600);
  expect(t.image.width).toBe(48);
  expect(pool.info.errors).toBe(2);
});

it("does not strand earlier owners when an embedded buffer cannot be read", async () => {
  install();
  const pool = createResidency(), args = scene(new Blob());
  const [root, parser] = args;
  const normal = new Texture(decode(1024));
  root.material.normalMap = normal;
  parser.associations.set(normal, { textures: 1 });
  parser.json.textures.push({ source: 1 });
  parser.json.images.push({ bufferView: 0 });
  parser.getDependency = async () => { throw new Error("buffer unavailable"); };
  await pool.register(...args);
  expect(pool.info.errors).toBe(1);
  expect(normal.image.close).not.toHaveBeenCalled();
  pool.release(root);
  expect(pool.info).toMatchObject({ unique: 0, bytes: 0 });
});
