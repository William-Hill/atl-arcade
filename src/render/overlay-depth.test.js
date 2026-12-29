import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { DECAL_OFFSET_UNITS, applyDecalDepth, decalGaps, decalSide, heightNear, isGroundDecal, isPavement, triangleGrid, worldTriangles } from "./overlay-depth.js";

describe("ground decal names", () => {
  it("finds saw cuts, joints and crossing paint", () => {
    for (const name of ["Trail_Zone3_sawcut", "Trail_Zone3_sawcut001", "Trail_Zone3_sawcut.001", "Trail_South saw cut", "Trail_Bernina saw cuts", "Trail_Freedom_contraction_joints", "Trail_Angier control joints", "Trail_Joints", "Trail_Zone5 concrete scoring", "Trail_Z7 crossing bars", "Trail_Zone4 warm-white crosswalk paint", "Trail_Angier warm white crossing", "Trail_Zone1 worn pedestrian paint", "Trail_Junction_Tactile"]) {
      expect(isGroundDecal(name), name).toBe(true);
      expect(isPavement(name), name).toBe(false);
    }
  });

  it("finds the pavement", () => {
    for (const name of ["Trail_Zone3_brushed_concrete", "Trail_Freedom scored concrete", "Trail_Highland scored trail concrete PBR", "Park_Deck_1", "Park_path_concrete001", "Trail_Angier_Bank", "Trail_Z7 crossing table", "Trail_Ralph_McGill_Deck"]) {
      expect(isPavement(name), name).toBe(true);
      expect(isGroundDecal(name), name).toBe(false);
    }
  });

  it("leaves plants, rails, walls and buildings out of both", () => {
    for (const name of ["Trail_Angier_Grass_1", "Trail_South_blade_3", "Trail_McGruder dark iron yard rails PBR", "Ralph_landing_cast_retaining_wall", "Freedom_concrete_joints", "Excelsior Mill warm masonry joints", "Signal House paver joints", "Painted Park painted trim", "", undefined]) {
      expect(isGroundDecal(name), String(name)).toBe(false);
      expect(isPavement(name), String(name)).toBe(false);
    }
  });

  it("does not read the park name Painted as paint", () => {
    expect(isGroundDecal("Trail_Painted scored concrete PBR")).toBe(false);
    expect(isGroundDecal("Trail_Painted saw cuts")).toBe(true);
  });
});

// A flat square of 2 triangles at height y, from (x0, z0), `size` m wide.
function square(x0, z0, size, y) {
  return new Float32Array([x0, y, z0, x0 + size, y, z0, x0, y, z0 + size, x0 + size, y, z0, x0 + size, y, z0 + size, x0, y, z0 + size]);
}

describe("decal side", () => {
  const grid = triangleGrid([square(0, 0, 10, 5), square(20, 0, 10, 7)]);

  it("reads the pavement height under a point", () => {
    expect(heightNear(grid, 3, 5, 3)).toBeCloseTo(5);
    expect(heightNear(grid, 25, 7, 9)).toBeCloseTo(7);
    expect(heightNear(grid, 15, 5, 5)).toBeNull();
    expect(heightNear(grid, -40, 5, 5)).toBeNull();
  });

  it("picks the pavement nearest in height where two overlap", () => {
    const two = triangleGrid([square(0, 0, 10, 5), square(0, 0, 10, 9)]);
    expect(heightNear(two, 3, 5.2, 3)).toBeCloseTo(5);
    expect(heightNear(two, 3, 8.5, 3)).toBeCloseTo(9);
  });

  it("calls a sheet 9 mm under the pavement a groove sheet", () => {
    const gaps = decalGaps(square(1, 1, 8, 5 - 0.009), grid);
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toBeCloseTo(-0.009);
    expect(decalSide(gaps)).toBe("under");
  });

  it("calls paint 20 mm on the pavement paint", () => {
    expect(decalSide(decalGaps(square(21, 1, 4, 7.02), grid))).toBe("over");
  });

  it("calls paint with no pavement of the package under it paint", () => {
    const gaps = decalGaps(square(50, 50, 4, 5), grid);
    expect(gaps).toEqual([]);
    expect(decalSide(gaps)).toBe("over");
  });

  it("goes with the larger part of a sheet that crosses the pavement", () => {
    // 3 squares under, 1 square over.
    const soup = new Float32Array([...square(1, 1, 2, 4.995), ...square(4, 1, 2, 4.995), ...square(1, 4, 2, 4.995), ...square(4, 4, 2, 5.003)]);
    expect(decalSide(decalGaps(soup, grid))).toBe("under");
  });

  it("tests no more triangles than the limit", () => {
    const soup = new Float32Array(Array.from({ length: 40 }, () => [...square(1, 1, 2, 4.995)]).flat());
    expect(decalGaps(soup, grid)).toHaveLength(80);
    expect(decalGaps(soup, grid, { limit: 10 }).length).toBeLessThanOrEqual(10);
  });
});

describe("apply decal depth", () => {
  function plate(name, y, material = new THREE.MeshStandardMaterial(), size = 10) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(square(0, 0, size, 0), 3));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.y = y;
    return mesh;
  }

  it("reads the triangles of a mesh in world coordinates", () => {
    const group = new THREE.Group();
    group.position.set(100, 0, 0);
    const mesh = plate("Trail_Concrete", 5);
    group.add(mesh);
    group.updateWorldMatrix(true, true);
    const soup = worldTriangles(mesh);
    expect(soup).toHaveLength(18);
    expect([soup[0], soup[1], soup[2]]).toEqual([100, 5, 0]);
  });

  it("puts a groove sheet back and paint forward, and leaves the rest", () => {
    const model = new THREE.Group();
    const slab = plate("Trail_Zone3_brushed_concrete", 5);
    const cut = plate("Trail_Zone3_sawcut", 5 - 0.009);
    const paint = plate("Trail_Zone4_warm-white_crosswalk_paint", 5.02, undefined, 3);
    const wall = plate("Ralph_landing_cast_retaining_wall", 6);
    model.add(slab, cut, paint, wall);
    expect(applyDecalDepth(model)).toEqual({ under: 1, over: 1 });
    expect(cut.material.polygonOffset).toBe(true);
    expect(cut.material.polygonOffsetUnits).toBe(DECAL_OFFSET_UNITS);
    expect(paint.material.polygonOffsetUnits).toBe(-DECAL_OFFSET_UNITS);
    expect(DECAL_OFFSET_UNITS).toBeGreaterThan(0);
    // No slope term: it reorders the draped pavement at a grazing view.
    expect(cut.material.polygonOffsetFactor).toBe(0);
    expect(paint.material.polygonOffsetFactor).toBe(0);
    expect(cut.userData.groundDecal).toBe("under");
    expect(paint.userData.groundDecal).toBe("over");
    for (const other of [slab, wall]) {
      expect(other.material.polygonOffset).toBe(false);
      expect(other.userData.groundDecal).toBeUndefined();
    }
  });

  it("does not change a material that another mesh shares", () => {
    const shared = new THREE.MeshStandardMaterial();
    const model = new THREE.Group();
    const slab = plate("Trail_Concrete", 5, shared);
    const cut = plate("Trail_Joints", 4.99, shared);
    const cut2 = plate("Trail_Joints001", 4.99, shared);
    model.add(slab, cut, cut2);
    expect(applyDecalDepth(model)).toEqual({ under: 2, over: 0 });
    expect(slab.material).toBe(shared);
    expect(shared.polygonOffset).toBe(false);
    expect(cut.material).not.toBe(shared);
    // One clone for the two decals: one program, one render state.
    expect(cut2.material).toBe(cut.material);
  });

  it("reads the Blender name from userData when the loader keeps it there", () => {
    const model = new THREE.Group();
    const cut = plate("mesh_12", 5);
    cut.userData.name = "Trail_Highland sawcuts";
    model.add(cut);
    expect(applyDecalDepth(model)).toEqual({ under: 0, over: 1 });
  });

  it("does nothing on a package with no decal", () => {
    const model = new THREE.Group();
    model.add(plate("Trail_Concrete", 5));
    expect(applyDecalDepth(model)).toEqual({ under: 0, over: 0 });
  });
});

it("packs pavement queries without changing boundaries, height ties or triangle order", () => {
  const panels = [square(-4, -4, 10, 2), square(-2, -4, 8, 4)];
  const control = triangleGrid(panels), packed = triangleGrid(panels, true);
  expect(packed.pairs).toBeInstanceOf(Uint32Array);
  for (const y of [1, 3, 5]) {
    for (const x of [-6, -4, -2, -0.01, 0, 4, 6, 8]) {
      for (const z of [-6, -4, 0, 4, 6, 8]) {
        expect(heightNear(packed, x, y, z)).toBe(heightNear(control, x, y, z));
      }
    }
  }
  expect(heightNear(triangleGrid([], true), 0, 0, 0)).toBeNull();
  const sparse = triangleGrid([...panels, square(9000, 9000, 1, 17)], true);
  expect(sparse.cells).toBeInstanceOf(Map);
  expect(heightNear(sparse, 9000, 17, 9000)).toBe(17);
});
