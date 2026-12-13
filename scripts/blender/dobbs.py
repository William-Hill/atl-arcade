"""Bake the Dobbs access, Virginia Cotton Docks, and Rathbun patio."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

from mathutils import Vector


montag = run_path(str(Path(__file__).with_name("montag-access.py")))
kit = montag["kit"]
ROOT = kit["ROOT"]
material = kit["material"]
scan = montag["scan"]
RNG = Random(6837)
UP = Vector((0, 1, 0))


def paving(meshes, data):
    tint = kit["tint_surface"]
    concrete = scan("Trail_Dobbs weathered concrete PBR", "concrete", "BDBCB0", 0.51, 0.48)
    fine = scan("Trail_Dobbs cast sidewalk and access PBR", "concrete", "C6C1B3", 0.58, 0.57)
    asphalt = scan("Trail_Dobbs neutral asphalt PBR", "asphalt", "696E6C", 0.88, 0.66)
    gravel = scan("Trail_Dobbs gravel shoulder PBR", "trail", "858273", 0.80, 0.62)
    join = material("Trail_Dobbs concrete scoring PBR", "858478", 0.93)
    tint(meshes, join, data["seam"], grain=0.82, variation=0.13)
    for cut in data["sawcut"]:
        tint(meshes, join, cut, grain=0.82, variation=0.13)
    for i, slab in enumerate(data["slabs"]):
        tint(meshes, concrete, slab, grain=0.79, variation=0.10, pour=0.021 * math.sin(i * 2.5))
    for path in data["walks"] + data["ramps"] + data["links"]:
        tint(meshes, fine, path, grain=0.80, variation=0.105)
    for road in data["roads"]:
        tint(meshes, asphalt, road, grain=0.74, variation=0.17)
    for shoulder in data["shoulders"]:
        tint(meshes, gravel, shoulder, grain=0.88, variation=0.20)


def roof_panel(meshes, mat, frame, lo, hi, near, far, high_y, low_y):
    positions = [frame(lo, low_y, far), frame(hi, low_y, far),
                 frame(hi, high_y, near), frame(lo, high_y, near)]
    meshes.face(mat, positions, [(0, 0), ((hi - lo) / 1.4, 0), ((hi - lo) / 1.4, far - near), (0, far - near)])


def roof_polygon(meshes, mat, ring, top):
    meshes.face(mat, [(x, top, z) for x, z in ring], [(x * 0.53, z * 0.53) for x, z in ring])


def cotton_docks(meshes, buildings):
    brick_dir = ROOT / "assets/landmarks/textures/brick"
    main = scan("Cotton Docks warm red common brick PBR", brick_dir, "945E49", 0.69, 0.67)
    recess = scan("Cotton Docks brick piers PBR", brick_dir, "825544", 0.75, 0.66)
    stone = scan("Cotton Docks stone loading platform PBR", "concrete", "736E5E", 0.77, 0.68)
    curb = scan("Cotton Docks concrete platform cap PBR", "concrete", "AEA28D", 0.63, 0.60)
    olive = material("Cotton Docks painted metal canopy PBR", "697555", 0.62, metal=0.35)
    flashing = material("Cotton Docks dull green flashing PBR", "5A644F", 0.66, metal=0.26)
    roof = scan("Cotton Docks pale warehouse roof PBR", "concrete", "B9B7AA", 0.71, 0.62)
    sash = material("Cotton Docks steel window sash PBR", "515C52", 0.56, metal=0.27)
    glass = material("Cotton Docks window glass PBR", "576968", 0.43, metal=0.22)
    door = material("Cotton Docks gray olive loading doors PBR", "4D584E", 0.67)

    for index, building in enumerate(buildings):
        ring = building["ring"]
        base, foot = building["base"], building["foot"]
        low_roof = base + 5.85 + 0.19 * (index % 3)
        roof_polygon(meshes, roof, ring, low_roof - 0.07)
        for a, b in zip(ring, ring[1:] + ring[:1]):
            frame, width = kit["wall_frame"](a, b)
            outward_x = (a[1] - b[1]) / width
            meshes.box(main, frame, width / 2, (foot + low_roof) / 2, -0.026, width + 0.028, low_roof - foot, 0.165)
            meshes.box(recess, frame, width / 2, low_roof - 0.16, 0.09, width + 0.06, 0.23, 0.23)
            if outward_x < 0.72 or width < 6.0:
                continue
            floor = base - 0.16
            meshes.box(stone, frame, width / 2, (foot + floor) / 2, 0.84, width - 0.08, floor - foot, 1.93)
            meshes.box(curb, frame, width / 2, floor + 0.04, 0.91, width, 0.14, 2.04)
            roof_y = floor + 3.81
            roof_panel(meshes, olive, frame, 0, width, 0.04, 2.23, roof_y + 0.35, roof_y)
            meshes.bar(flashing, frame(0, roof_y - 0.028, 2.24), frame(width, roof_y - 0.028, 2.24), 0.091)
            for j in range(0, int(width / 0.42) + 1):
                s = min(width, j * 0.42)
                meshes.bar(flashing, frame(s, roof_y + 0.363, 0.04), frame(s, roof_y + 0.012, 2.23), 0.018)
            count = max(1, round(width / 4.15))
            bay = width / count
            for j in range(count):
                s = (j + 0.5) * bay
                meshes.box(recess, frame, s - bay / 2 + 0.13, floor + 2.2, 0.115, 0.25, 4.4, 0.29)
                if (j + index) % 3 == 1:
                    meshes.box(curb, frame, s, floor + 1.23, 0.126, 1.41, 2.43, 0.23)
                    meshes.box(door, frame, s, floor + 1.18, 0.255, 1.19, 2.27, 0.11)
                    meshes.box(glass, frame, s, floor + 1.86, 0.32, 0.71, 0.52, 0.04)
                else:
                    kit["factory_window"](meshes, frame, s, floor + 2.12, 2.01, 2.12, 0.122, sash, [glass], 6, 5)
            if index == 0:
                for j in range(4):
                    y = floor - 0.12 - j * 0.16
                    meshes.box(stone, frame, 2.16, y - 0.27, 1.90 + j * 0.28, 1.31, 0.54, 0.31)
                for s in (1.49, 2.84):
                    meshes.bar(sash, frame(s, floor + 0.92, 1.65), frame(s, floor + 0.37, 2.86), 0.041)


def rathbun(meshes, shell, patio):
    brick_dir = ROOT / "assets/landmarks/textures/brick"
    main = scan("Rathbun mottled red industrial brick PBR", brick_dir, "9E6650", 0.74, 0.69)
    pier = scan("Rathbun warm brick fireplace PBR", brick_dir, "B37E5D", 0.73, 0.64)
    slab = scan("Rathbun patio slab PBR", "concrete", "ACA795", 0.62, 0.62)
    cladding = material("Rathbun corrugated zinc PBR", "A3A39A", 0.64, metal=0.37)
    rib = material("Rathbun weathered zinc ribs PBR", "898B82", 0.61, metal=0.37)
    steel = material("Rathbun black coated steel PBR", "39403D", 0.55, metal=0.47)
    glass = material("Rathbun steel sash glazing PBR", "535C56", 0.39, metal=0.20)
    wood = scan("Rathbun ipe drink rail PBR", "trail", "97694B", 0.55, 0.60)
    roof = scan("Rathbun pale flat roof PBR", "concrete", "BCBBAF", 0.70, 0.57)
    lamp = material("Rathbun amber patio lights PBR", "F2C282", 0.41, emission=0.24)
    dark = material("Rathbun hearth recess PBR", "40322A", 0.93)
    ring = shell["ring"]
    foot = shell["foot"]
    y = patio["ground"]
    brick_top = y + 5.06
    roof_polygon(meshes, roof, ring, brick_top - 0.08)
    for a, b in zip(ring, ring[1:] + ring[:1]):
        frame, length = kit["wall_frame"](a, b)
        meshes.box(main, frame, length / 2, (foot + brick_top) / 2, -0.04, length + 0.08, brick_top - foot, 0.24)
        meshes.box(pier, frame, length / 2, brick_top - 0.22, 0.098, length + 0.12, 0.31, 0.22)
        if (b[1] - a[1]) / length < 0.48:
            continue
        count = max(1, round(length / 4.2))
        for j in range(count):
            s = (j + 0.52) * length / count
            kit["factory_window"](meshes, frame, s, y + 2.14, 1.69, 2.02, 0.13, steel, [glass], 4, 4)

    frame, _ = kit["wall_frame"](patio["a"], patio["b"])
    # The overhead volume is inset behind the brick wall and canopy.
    lo, hi = 3.0, 24.2
    metal_top = y + 9.42
    meshes.box(cladding, frame, (lo + hi) / 2, (brick_top + metal_top) / 2, -4.52,
               hi - lo, metal_top - brick_top, 7.8)
    for j in range(int((hi - lo) / 0.27) + 1):
        s = lo + j * 0.27
        meshes.box(rib, frame, s, (brick_top + metal_top) / 2, -0.567, 0.043, metal_top - brick_top, 0.058)
    meshes.box(steel, frame, (lo + hi) / 2, metal_top, -4.50, hi - lo + 0.14, 0.13, 8.00)

    start, stop, far = patio["from"], patio["canopyEnd"], patio["depth"]
    meshes.box(slab, frame, (start + stop) / 2, y - 0.11, far * 0.52, stop - start, 0.25, far)
    meshes.box(slab, frame, (stop + patio["to"]) / 2, y - 0.17, 1.86, patio["to"] - stop, 0.22, 3.63)
    roof_panel(meshes, steel, frame, start - 0.12, stop + 0.37, 0.08, far + 0.19, y + 3.99, y + 3.70)
    for j in range(13):
        s = start + j * (stop - start) / 12
        meshes.bar(steel, frame(s, y + 3.94, 0.10), frame(s, y + 3.66, far + 0.18), 0.09)
        if j % 3 == 0:
            meshes.bar(steel, frame(s, y, far - 0.28), frame(s, y + 3.73, far - 0.28), 0.112)
            meshes.bar(steel, frame(s, y + 2.88, far - 0.28), frame(s + 0.62, y + 3.67, far - 0.28), 0.071)
        for n in (1.15, 2.65, 3.91):
            meshes.bar(lamp, frame(s, y + 3.65, n), frame(s, y + 3.60, n), 0.048)
    meshes.bar(steel, frame(start, y + 3.68, far + 0.16), frame(stop + 0.36, y + 3.68, far + 0.16), 0.14)
    hearth = start + 3.2
    meshes.box(pier, frame, hearth, y + 0.56, far - 0.61, 2.10, 1.12, 1.16)
    meshes.box(pier, frame, hearth, y + 2.12, far - 0.61, 1.18, 3.18, 0.83)
    meshes.box(pier, frame, hearth, y + 4.04, far - 0.61, 0.83, 1.19, 0.75)
    meshes.box(dark, frame, hearth, y + 0.56, far + 0.009, 0.99, 0.61, 0.078)
    for a, b in ((start, hearth - 1.04), (hearth + 1.11, stop - 0.15), (stop + 0.68, patio["to"] - 0.4)):
        d = far - 0.10 if b < stop else 3.48
        meshes.bar(wood, frame(a, y + 1.06, d), frame(b, y + 1.06, d), 0.083, 0.14)
        count = max(1, math.ceil((b - a) / 1.73))
        for j in range(count + 1):
            s = a + (b - a) * j / count
            meshes.bar(steel, frame(s, y - 0.03, d), frame(s, y + 1.05, d), 0.045)
    for s in (3.3, 9.45, 12.0, 17.0, 21.8, 25.4, 29.0, 33.1):
        meshes.box(wood, frame, s, y + 0.71, 2.25, 0.78, 0.071, 0.71)
        for side in (-1, 1):
            meshes.box(steel, frame, s + side * 0.34, y + 0.33, 2.25, 0.049, 0.66, 0.59)


def planting(meshes, data):
    bark, branch, leaves, flower = kit["tree_materials"]()
    for mat in leaves:
        mat.node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"].default_value = 0.025
    for tree in data["trees"]:
        kit["landscape_tree"](meshes, tree, bark, branch, leaves, flower, RNG, density=18)
    grasses = [material(f"Trail_Dobbs grass shade {i} PBR", color, 0.91, emission=0.022)
               for i, color in enumerate(("58663D", "707B48", "818C50", "96936A"))]
    seeds = material("Trail_Dobbs native seed heads PBR", "9E956F", 0.92, emission=0.026)
    kit["blade_drifts"](meshes, data["pathSpots"], grasses, seeds)
    hedge = [material(f"Trail_Dobbs hedge leaves {i} PBR", color, 0.85)
             for i, color in enumerate(("506243", "66754B", "7D8053"))]
    for i, v in enumerate(data["terrace"]["edge"]):
        if i % 5 == 1:
            continue
        p = Vector(v)
        kit["leaf_spray"](meshes, p + UP * (0.22 + RNG.random() * 0.23), 0.30, 0.18, hedge, RNG, count=24)


def main():
    data = json.loads(check_output(["node", "scripts/dobbs-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    paving(meshes, data)
    cotton_docks(meshes, data["cotton"])
    rathbun(meshes, data["steak"], data["terrace"])
    planting(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/dobbs/dobbs-pbr.glb")


if __name__ == "__main__":
    main()
