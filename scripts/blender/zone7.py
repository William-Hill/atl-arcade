"""Rebuild the portable Zone 7 scenes and Draco GLBs on the Eastside grid."""

import json
import math
import os
import sys
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

import bpy
from mathutils import Vector

study = run_path(str(Path(__file__).with_name("dobbs.py")))
kit = study["kit"]
root = kit["ROOT"]
material = kit["material"]
scan = study["scan"]
brick_scan = root / "assets/landmarks/textures/brick"
output = root / "assets/landmarks/zone7"
up = Vector((0, 1, 0))


def surface_batch(meshes, mat, geometry, grain=0.78, variation=0.09):
    for mesh in geometry:
        kit["tint_surface"](meshes, mat, mesh, grain=grain, variation=variation)


def paving(meshes, shapes):
    concrete = scan("Trail_Z7 McGruder concrete", "concrete", "BEBBB1", 0.56, 0.47)
    sidewalk = scan("Trail_Z7 cast sidewalk", "concrete", "C2BDB0", 0.58, 0.56)
    pavers = scan("Trail_Z7 market and Stockyard hardscape", "concrete", "AEA99B", 0.57, 0.49)
    shoulder = scan("Trail_Z7 packed aggregate", "trail", "8D8978", 0.82, 0.62)
    joint = material("Trail_Z7 control joints", "827C71", 0.93)
    plate = scan("Trail_Z7 crossing table", "concrete", "9D9990", 0.62, 0.50)
    white = material("Trail_Z7 crossing bars", "EFECE1", 0.84)
    tactile = material("Trail_Z7 tactile plates", "A95B45", 0.84)
    surface_batch(meshes, joint, shapes["joints"], variation=0.035)
    for index, slab in enumerate(shapes["concrete"]):
        kit["tint_surface"](meshes, concrete, slab, grain=0.82, variation=0.07,
                            pour=0.018 * math.sin((index // 2) * 2.8))
    for mat, key in [(sidewalk, "walks"), (shoulder, "shoulders"), (plate, "plate"),
                     (white, "paint"), (pavers, "pavers"), (tactile, "tactile")]:
        surface_batch(meshes, mat, shapes[key], variation=0.045)


def facade_materials():
    return {
        "brick": scan("Zone7 common red brick", brick_scan, "9B6750", 0.68, 0.62),
        "stockyard": scan("Zone7 Stockyard red brick", brick_scan, "A06652", 0.71, 0.70),
        "stone": scan("Zone7 cast stone", "concrete", "ABA69B", 0.55, 0.50),
        "roof": scan("Zone7 pale rolled roofing", "concrete", "A9A89F", 0.53, 0.56),
        "iron": material("Zone7 painted charcoal steel", "494842", 0.57, metal=0.35),
        "frame": material("Zone7 galvanized window sash", "898D84", 0.56, metal=0.3),
        "wood": material("Zone7 honey oak storefront", "AE815A", 0.67),
        "white": material("Zone7 enamel lettering", "E6DBBC", 0.59),
        "liner": material("Zone7 storefront recess", "343A38", 0.80),
        "glass": [material(f"Zone7 glass {i}", shade, 0.34 + i * 0.035, metal=0.23)
                  for i, shade in enumerate(("444E4B", "667775", "556965", "799086"))],
    }


def shell(meshes, data, variant, mats):
    body, metal = mats["brick"], mats["iron"]
    roof, stone, glass = mats["roof"], mats["stone"], mats["glass"]
    y0, top = data["foot"], data["top"]
    surface_batch(meshes, roof, [data["roof"]], grain=0.59, variation=0.05)
    for wall in data["walls"]:
        a, b = wall["a"], wall["b"]
        frame, span = kit["wall_frame"](a, b)
        nx, nz = wall["outward"]
        grades = wall["bayGrade"]
        bay = span / len(grades)
        storefront = span >= 6 and (variant != "stove" or nx < -0.5 or nz < -0.75)
        wall_mat = mats["stockyard"] if variant == "stove" else metal if variant == "southRetail" else body
        if variant == "junction":
            wall_mat = mats["liner"]
        meshes.box(wall_mat, frame, span / 2, (y0 + top) / 2, -0.14, span, top - y0, 0.29)
        meshes.box(metal, frame, span / 2, top - 0.12, 0.035, span + 0.10, 0.25, 0.24)
        if bay < 1.7:
            continue
        for i, grade in enumerate(grades):
            s = (i + 0.5) * bay
            entrance = max(y0 + 0.5, grade + 0.08)
            upper_start = data["base"] + (3.7 if variant == "junction" else 3.2)
            head = min(top - 0.68, entrance + 3.1, upper_start - 0.22)
            if storefront and head - entrance > 1.4:
                trim = mats["wood"] if variant == "southRetail" else mats["frame"]
                meshes.box(mats["liner"], frame, s, (head + entrance) / 2, 0.037,
                           bay * 0.83, head - entrance + 0.16, 0.09)
                kit["factory_window"](meshes, frame, s, (head + entrance) / 2, bay * 0.76,
                                      head - entrance, 0.098, trim, glass, 4, 3)
                meshes.box(stone, frame, s, entrance - 0.05, 0.115, bay * 0.79, 0.11, 0.25)
                if variant in {"stove", "southRetail"} and i % 3 == 1:
                    meshes.box(metal, frame, s, head + 0.20, 0.63, bay * 0.81, 0.14, 1.24)
                    for offset in (-0.32, 0.32):
                        meshes.bar(metal, frame(s + bay * offset, head + 0.67, 0.10),
                                   frame(s + bay * offset, head + 0.19, 1.21), 0.042)
            if variant == "stove":
                meshes.box(body, frame, s + bay * 0.47, (entrance + top) / 2, 0.047, 0.29, top - entrance, 0.14)
                continue
            floors = [upper_start + offset for offset in
                      ([0, 2.9, 5.8, 8.7] if variant == "junction" else [0, 2.44])]
            for floor in floors:
                if floor + 1.37 >= top - 0.25:
                    break
                width = bay * (0.9 if variant == "junction" else 0.71)
                kit["factory_window"](meshes, frame, s, floor + 0.68, width, 1.36, 0.075,
                                      metal, glass, 3, 1)
                meshes.box(stone, frame, s, floor - 0.05, 0.064, bay * 0.99, 0.11, 0.31)
            if variant == "junction":
                pier_top = top - 0.22
                meshes.box(stone, frame, s + bay * 0.46, (entrance + pier_top) / 2,
                           0.115, 0.35, pier_top - entrance, 0.31)
        if variant == "gravel" and nx < -0.75 and span > 22:
            kit["sign"]("THE GRAVEL BUILDING", frame(span * 0.47, top - 0.60, 0.19), 0.46, mats["white"], (nx, 0, nz))
        if variant == "junction" and nx > 0.77 and span > 20 and a[1] < 835 and b[1] < 835:
            kit["sign"]("JUNCTION", frame(span * 0.53, top - 0.66, 0.23), 0.63, mats["white"], (nx, 0, nz))
        if variant == "stove" and nx < -0.75 and span > 70:
            kit["sign"]("STOVE WORKS", frame(span * 0.69, top - 0.70, 0.22), 0.79, mats["white"], (nx, 0, nz))
        if variant == "southRetail" and nx > 0.75 and span > 22:
            kit["sign"]("STUDIOPLEX", frame(span * 0.64, top - 0.55, 0.19), 0.68, mats["white"], (nx, 0, nz))


def ring_band(meshes, mat, center, low, high, inner, outer, sides=28):
    for i in range(sides):
        a, b = (i / sides) * math.tau, ((i + 1) / sides) * math.tau
        def point(angle, radius, height):
            return center + Vector((radius * math.cos(angle), height, radius * math.sin(angle)))
        meshes.face(mat, [point(a, inner, low), point(a, outer, high),
                          point(b, outer, high), point(b, inner, low)],
                    [(i / 4, 0), (i / 4, (high - low) / 1.4), ((i + 1) / 4, (high - low) / 1.4), ((i + 1) / 4, 0)])


def tower(meshes, position, mats):
    center = Vector(position)
    stone = mats["stone"]
    cap = material("Zone7 historic tower cap", "736356", 0.77, metal=0.13)
    ring_band(meshes, stone, center, -0.8, 14.7, 2.06, 1.85)
    ring_band(meshes, cap, center, 14.65, 14.94, 1.9, 1.9)
    ring_band(meshes, stone, center, 14.94, 23.66, 2.14, 2.15)
    ring_band(meshes, cap, center, 23.60, 23.86, 2.22, 2.27)
    ring_band(meshes, cap, center, 23.86, 25.14, 2.27, 0.01)


def streetscape(meshes, data, mats):
    steel = mats["iron"]
    post = material("Zone7 crossing sign reflector", "D5C44F", 0.64)
    face = material("Zone7 crossing sign back", "69706A", 0.72, metal=0.2)
    for index, p in enumerate(data["crossingPosts"]):
        p = Vector(p)
        meshes.bar(steel, p, p + up * 3.09, 0.067)
        center = p + up * 2.63
        axis = Vector((0, 0, 1))
        toward = Vector(((1 if index else -1), 0, 0))
        for offset, mat in [(0.035, post), (-0.014, face)]:
            c = center + toward * offset
            board = [c + up * 0.34, c + axis * 0.34, c - up * 0.34, c - axis * 0.34]
            meshes.face(mat, board if index else board[::-1], [(0, 1), (1, 1), (1, 0), (0, 0)])
        a = center + toward * 0.051
        meshes.bar(steel, a - up * 0.16, a + up * 0.16, 0.038)
        for h in (-0.16, 0.16):
            tip = a + up * h
            for side in (-1, 1):
                meshes.bar(steel, tip, tip - up * math.copysign(0.095, h) + axis * side * 0.090, 0.035)

    # Three low steps on the link east of the trail. The Lake/Krog sidewalk
    # is the signed through skate line. These treads follow the OSM step way.
    a, b = data["stairs"]
    frame, span = kit["wall_frame"]([a[0], a[2]], [b[0], b[2]])
    for i in range(3):
        tread = span / 3
        y = a[1] + (b[1] - a[1]) * i / 3
        meshes.box(mats["stone"], frame, (i + 0.5) * tread, y - 0.05, 0, tread, 0.23, 2.24)
    for side in [-1.19, 1.19]:
        for s in [0.26, span - 0.26]:
            y = a[1] + (b[1] - a[1]) * s / span
            p = Vector(frame(s, y, side))
            meshes.bar(steel, p, p + up * 0.96, 0.049)
        meshes.bar(steel, frame(0.13, a[1] + 0.96, side), frame(span - 0.13, b[1] + 0.96, side), 0.046)

    greens = [material(f"Trail_Z7 verge grass {i}", c, 0.91, emission=0.019)
              for i, c in enumerate(("59694A", "667849", "809052", "8C9165"))]
    kit["blade_drifts"](meshes, data["grass"], greens)
    rng = Random(847)
    bark, twig, leaves, blooms = kit["tree_materials"]()
    for i, p in enumerate(data["southTrees"]):
        tree = {"x": p[0], "y": p[1], "z": p[2], "yaw": i, "scale": 0.71 + 0.07 * (i % 3), "kind": "tree_tall"}
        kit["landscape_tree"](meshes, tree, bark, twig, leaves, blooms, rng, density=11)


def save(meshes, name, output_dir):
    path = output_dir / f"{name}.glb"
    kit["export_glb"](meshes, path)
    # Pack the shared scans so the Blender source can travel with the GLB.
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.use_file_compression = True
    bpy.ops.wm.save_as_mainfile(filepath=str(output_dir / f"{name}.blend"), compress=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    destination = Path(argv[0]).resolve() if argv else output
    data = json.loads(check_output([os.environ.get("ZONE7_NODE", "node"), "scripts/zone7/geometry.mjs"], cwd=root))
    destination.mkdir(parents=True, exist_ok=True)
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    paving(meshes, data["shapes"])
    mats = facade_materials()
    for name, architecture in data["architecture"].items():
        shell(meshes, architecture, name, mats)
    tower(meshes, data["waterTower"], mats)
    streetscape(meshes, data, mats)
    save(meshes, "irwin-krog", destination)
    for name, surfaces in data["blocks"].items():
        kit["clear_objects"]()
        meshes = kit["Meshes"]()
        walk = scan(f"Trail_Z7 {name} sidewalk", "concrete", "C2BDB0", 0.58, 0.56)
        surface_batch(meshes, walk, surfaces)
        save(meshes, f"{name}-sidewalks", destination)


if __name__ == "__main__":
    main()
