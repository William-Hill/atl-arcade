"""Bake the route beside North Highland Steel and its BeltLine access path."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

from mathutils import Vector


study = run_path(str(Path(__file__).with_name("freedom-south.py")))
kit = study["kit"]
ROOT = kit["ROOT"]
material = kit["material"]
scan = study["scan_material"]
RNG = Random(740)


def trail(meshes, data):
    concrete = scan("Trail_Highland scored concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    gravel = scan("Trail_Highland gravel shoulder PBR", "trail", "8B806D", 0.70, 0.62)
    grass = scan("Trail_Highland meadow floor PBR", "grass", "747C48", 0.75, 0.42)
    kit["surface_alpha"](grass)
    joint = material("Trail_Highland saw cuts", "81796D", 0.96)
    surface = kit["tint_surface"]
    surface(meshes, joint, data["seam"], grain=0.75, variation=0.042)
    surface(meshes, joint, data["sawcut"], grain=1.2, variation=0.12)
    for i, slab in enumerate(data["slabs"]):
        surface(meshes, concrete, slab, grain=0.74, variation=0.08, pour=0.019 * (1 + math.sin(i * 3.4)))
    surface(meshes, concrete, data["connector"], grain=0.74, variation=0.09, pour=0.03)
    for shoulder in data["shoulders"]:
        surface(meshes, gravel, shoulder, grain=1.13, variation=0.18)
    for bank in data["banks"]:
        surface(meshes, grass, bank, grain=0.59, variation=0.24)


def facade(meshes, data):
    brick_path = ROOT / "assets/landmarks/textures/brick"
    brick = scan("Highland Steel terracotta brick PBR", brick_path, "B26B52", 0.65, 0.67)
    concrete = scan("Highland Steel cast base PBR", "concrete", "939087", 0.55, 0.45)
    panel = material("Highland Steel ribbed gray metal", "8A908F", 0.52, metal=0.55)
    rib = material("Highland Steel panel folds", "777F7C", 0.46, metal=0.52)
    steel = material("Highland Steel balcony and sash", "3C4442", 0.49, metal=0.56)
    glass = material("Highland Steel balcony glazing", "58636D", 0.29, metal=0.28)
    warm_glass = material("Highland Steel warm interior glazing", "777367", 0.34, metal=0.19)
    orange = material("Highland Steel orange bay accents", "B56B3F", 0.56, metal=0.25)
    flashing = material("Highland Steel parapet coping", "A8A79F", 0.57, metal=0.35)
    base, top = data["span"]["base"], data["span"]["top"]

    for route_index, (a, b, from_t, to_t) in enumerate(data["facing"]):
        a, b = [tuple((1 - t) * u + t * v for u, v in zip(a, b)) for t in (from_t, to_t)]
        frame, length = kit["wall_frame"](a, b)
        meshes.box(brick, frame, length / 2, (base + top) / 2, 0.125, length, top - base, 0.22)
        meshes.box(concrete, frame, length / 2, base - 1.36, 0.14, length, 2.72, 0.23)
        meshes.box(concrete, frame, length / 2, base + 0.07, 0.30, length, 0.18, 0.22)
        meshes.box(flashing, frame, length / 2, top + 0.02, 0.10, length, 0.155, 0.38)
        if length < 3.4:
            continue
        count = max(1, round(length / 4.3))
        pitch = length / count
        for i in range(count):
            s = (i + 0.5) * pitch
            balcony = (i + route_index) % 4 in (1, 2)
            if balcony:
                tall = top - base - 0.48
                meshes.box(panel, frame, s, base + tall / 2 + 0.20, 0.26, pitch * 0.84, tall, 0.13)
                for k in (-3, -2, 2, 3):
                    meshes.box(rib, frame, s + k * 0.44, base + tall / 2 + 0.20, 0.34, 0.025, tall, 0.025)
            for row in range(4):
                floor = base + 0.48 + row * 3.27
                y = floor + (1.29 if balcony else 1.48)
                width = min(pitch * 0.71, 2.35 if balcony else 1.70)
                height = 2.25 if balcony else 1.34
                skin = 0.36 if balcony else 0.28
                meshes.box(steel, frame, s, y, skin, width + 0.09, height + 0.09, 0.09)
                meshes.box(warm_glass if (i * 3 + row) % 7 == 0 else glass, frame, s, y, skin + 0.064, width, height, 0.04)
                meshes.box(steel, frame, s, y, skin + 0.092, 0.046, height, 0.048)
                if balcony:
                    balcony_width = min(pitch * 0.79, 3.1)
                    meshes.box(concrete, frame, s, floor + 0.18, 0.91, balcony_width, 0.17, 1.17)
                    meshes.box(orange if (i + row) % 4 == 0 else steel, frame, s, floor + 0.43, 1.49,
                               balcony_width, 0.35, 0.05)
                    rail_y = floor + 1.24
                    meshes.bar(steel, frame(s - balcony_width / 2, rail_y, 1.48),
                               frame(s + balcony_width / 2, rail_y, 1.48), 0.043)
                    for j in range(9):
                        x = s + (j / 8 - 0.5) * balcony_width
                        meshes.bar(steel, frame(x, floor + 0.27, 1.48), frame(x, rail_y, 1.48), 0.022)
                    for sign in (-1, 1):
                        x = s + sign * balcony_width / 2
                        meshes.bar(steel, frame(x, rail_y, 0.30), frame(x, rail_y, 1.48), 0.04)
                else:
                    meshes.box(concrete, frame, s, y - height / 2 - 0.075, skin + 0.06,
                               width + 0.16, 0.105, 0.19)


def landscaping(meshes, data):
    grasses = [material(f"Trail_Highland grass blade {i}", c, 0.90, emission=0.03)
               for i, c in enumerate(("647A3B", "778848", "889653", "68733B"))]
    seeds = material("Trail_Highland seed heads", "AB9C6B", 0.90, emission=0.04)
    kit["blade_drifts"](meshes, data["grass"], grasses, seeds)
    bark = material("Landscape_Tree_Highland bark", "665641", 0.90)
    branch = material("Landscape_Tree_Highland branches", "77684C", 0.90)
    leaf = [material(f"Landscape_Tree_Highland canopy {i}", c, 0.78, emission=0.035)
            for i, c in enumerate(("485E33", "596E3A", "6A7E3F", "82934E", "8C9B56"))]
    blossom = material("Landscape_Tree_Highland spring foliage", "ABB36C", 0.85, emission=0.06)
    for tree in data["trees"]:
        kit["landscape_tree"](meshes, tree, bark, branch, leaf, blossom, RNG, density=16)
    for x, y, z, scale in data["shrubs"]:
        root = Vector((x, y, z))
        for i in range(5):
            a = i * 2.39996 + 1.19 * z
            upper = root + Vector((math.cos(a) * 0.44, RNG.uniform(0.25, 0.78), math.sin(a) * 0.44)) * scale
            kit["tapered_branch"](meshes, branch, root, upper, 0.022, 0.006)
            kit["leaf_spray"](meshes, upper, scale * 0.22, scale * 0.22, leaf, RNG, count=13)


def wayfinding(meshes, data):
    x, y, z = data["marker"]
    frame, _ = kit["wall_frame"]((x, z), (x + 0.96, z + 0.27))
    metal = material("Highland access powder-coated uprights", "3C4B43", 0.53, metal=0.43)
    enamel = material("Highland access sign text", "E3DCC9", 0.70)
    for s in (-0.49, 0.49):
        meshes.box(metal, frame, s, y + 0.90, 0, 0.056, 1.82, 0.062)
    meshes.box(metal, frame, 0, y + 1.67, 0, 1.26, 0.39, 0.06)
    kit["sign"]("NORTH HIGHLAND", frame(0, y + 1.74, -0.047), 0.112, enamel, (0.27, 0, -0.96))
    kit["sign"]("BELTLINE ACCESS", frame(0, y + 1.60, -0.047), 0.083, enamel, (0.27, 0, -0.96))


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/highland-steel-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    trail(meshes, data)
    facade(meshes, data)
    landscaping(meshes, data)
    wayfinding(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/highland-steel/highland-steel-pbr.glb")
