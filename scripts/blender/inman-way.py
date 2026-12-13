"""Bake the Highland connector, Inman Way approaches and townhome frontage."""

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
RNG = Random(2449)


def surfaces(meshes, data):
    tint = kit["tint_surface"]
    concrete = scan("Trail_Inman scored concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    walk = scan("Trail_Inman sidewalk PBR", "concrete", "C1BEB3", 0.56, 0.57)
    asphalt = scan("Trail_Inman street asphalt PBR", "asphalt", "77746D", 0.86, 0.69)
    shoulder = scan("Trail_Inman compacted gravel PBR", "trail", "8B8174", 0.72, 0.61)
    turf = scan("Trail_Inman shaded bank PBR", "grass", "737F4D", 0.84, 0.48)
    kit["surface_alpha"](turf)
    joint = material("Trail_Inman saw cuts", "81796D", 0.96)
    tint(meshes, joint, data["seam"], grain=0.75, variation=0.04)
    tint(meshes, joint, data["sawcut"], grain=1.2, variation=0.11)
    for i, slab in enumerate(data["slabs"]):
        tint(meshes, concrete, slab, grain=0.74, variation=0.085, pour=0.019 * (1 + math.sin(i * 3.4)))
    for s in [data["link"], data["upperWalk"], *data["sidewalks"], *data["ramps"]]:
        tint(meshes, walk, s, grain=0.89, variation=0.095)
    for s in data["asphalt"]:
        tint(meshes, asphalt, s, grain=0.65, variation=0.095)
    for s in data["shoulder"]:
        tint(meshes, shoulder, s, grain=1.1, variation=0.20)
    for s in data["banks"]:
        tint(meshes, turf, s, grain=0.61, variation=0.23)


def connector(meshes, data):
    wood = scan("Inman connector weathered boardwalk PBR", "trail", "A5A797", 0.47, 0.40)
    span = material("Inman connector timber edging PBR", "827F6D", 0.77)
    stair = scan("Inman connector cast step concrete PBR", "concrete", "A6A69D", 0.61, 0.66)
    cheek = scan("Inman connector edge block PBR", "concrete", "A9A394", 0.63, 0.66)
    granite = [
        scan("Inman connector drainage granite PBR", ROOT / "assets/landmarks/textures/trim", "A29F94", 0.71, 0.73),
        material("Inman connector light rock PBR", "C0BBAE", 0.80),
        material("Inman connector cool rock PBR", "777B76", 0.86),
    ]
    angle = data["azimuth"]
    forward = Vector((math.cos(angle), 0, math.sin(angle)))
    across = Vector((-forward.z, 0, forward.x))
    up = Vector((0, 1, 0))
    boards = list(map(Vector, data["boardwalk"]))
    for p in boards:
        meshes.bar(wood, p - across * 1.42, p + across * 1.42, 0.092, 0.144)
    for a, b in zip(boards, boards[1:]):
        for side in [-1, 1]:
            margin = across * (1.46 * side) + up * 0.027
            meshes.bar(span, a + margin, b + margin, 0.13, 0.12)
    for step in data["steps"]:
        p = Vector(step["position"]) - up * 0.12
        meshes.bar(stair, p - across * 1.36, p + across * 1.36, 0.24, step["depth"] - 0.003)
    for run in data["cheek"]:
        nodes = list(map(Vector, run))
        for a, b in zip(nodes, nodes[1:]):
            offset = up * 0.10
            meshes.bar(cheek, a + offset, b + offset, 0.31, 0.20)
    for x, y, z, width in data["stone"]:
        seed = Vector((x, y, z))
        rotation = RNG.uniform(0, math.tau)
        bottom, middle = [], []
        for j in range(5):
            angle = rotation + j * math.tau / 5
            direction = Vector((math.cos(angle), 0, math.sin(angle)))
            bottom.append(seed + direction * width * RNG.uniform(0.36, 0.58))
            middle.append(seed + direction * width * RNG.uniform(0.32, 0.51) + up * width * RNG.uniform(0.33, 0.53))
        top = seed + up * width * RNG.uniform(0.60, 0.84)
        for j in range(5):
            k = (j + 1) % 5
            mat = RNG.choice(granite)
            meshes.face(mat, [bottom[k], bottom[j], middle[j], middle[k]], [(0, 0), (0.6, 0), (0.6, 0.5), (0, 0.5)])
            meshes.face(mat, [middle[k], middle[j], top], [(0, 0), (0.5, 0), (0.2, 0.6)])


def frontage(meshes, data):
    red = scan("Inman village red brick PBR", ROOT / "assets/landmarks/textures/brick", "A2614C", 0.66, 0.62)
    pale = scan("Inman village buff brick PBR", ROOT / "assets/landmarks/textures/brick", "AF927B", 0.65, 0.65)
    base = scan("Inman village foundation masonry PBR", ROOT / "assets/landmarks/textures/brick", "886E5D", 0.64, 0.58)
    trim = scan("Inman village light stone PBR", ROOT / "assets/landmarks/textures/trim", "DDD6C4", 0.55, 0.44)
    glass = [material(f"Inman village glass {i} PBR", c, 0.33 + 0.055 * i, metal=0.21)
             for i, c in enumerate(("4D6060", "646C66", "5D716B", "778781"))]
    door = material("Inman village painted doors PBR", "434A42", 0.53)
    iron = material("Inman village iron stair rails PBR", "373F38", 0.48, metal=0.45)
    brass = material("Inman village bronze hardware PBR", "AB905F", 0.40, metal=0.43)
    roof = scan("Inman village flat roof PBR", "asphalt", "BBB6AA", 0.65, 0.55)
    shell = data["townhouseShell"]
    corners = shell["corners"]
    edges = list(zip(corners, corners[1:] + corners[:1]))
    top = shell["base"] + shell["height"]
    for a, b in edges:
        wall, width = kit["wall_frame"](a, b)
        meshes.box(red, wall, width / 2, (top + shell["foot"]) / 2, 0.05, width + 0.06, top - shell["foot"], 0.26)
        meshes.box(trim, wall, width / 2, top - 0.20, 0.085, width + 0.15, 0.27, 0.45)
    signed_area = sum(a[0] * b[1] - b[0] * a[1] for a, b in edges)
    ring = corners[::-1] if signed_area > 0 else corners
    meshes.face(roof, [(x, top, z) for x, z in ring], [(x, z) for x, z in ring])
    for idx, wall in enumerate(data["facades"]):
        frame, length = kit["wall_frame"](wall["a"], wall["b"])
        ground = wall["base"]
        top = ground + wall["height"]
        face = 0.17
        count = max(2, round(length / 5.8))
        span = length / count
        for i in range(count):
            s = (i + 0.5) * span
            brick = red if i % 3 != 1 or idx else pale
            meshes.box(brick, frame, s, (ground + top) / 2 - 0.12, face, span + 0.012, wall["height"] + 0.22, 0.23)
            meshes.box(base, frame, s, ground + 0.51, face + 0.13, span, 1.22, 0.12)
            for h in (ground + 1.35, ground + 4.45, top - 0.49):
                meshes.box(trim, frame, s, h, face + 0.17, span + 0.014, 0.15, 0.26)
            meshes.box(trim, frame, s, top - 0.20, face + 0.24, span + 0.04, 0.24, 0.45)
            for j in range(5):
                meshes.box(trim, frame, s + (j - 2) * span / 5, top - 0.40, face + 0.28, 0.14, 0.31, 0.32)
            for floor in range(3):
                y = ground + 2.98 + floor * 3.09
                for j, x in enumerate([-0.29, 0.04, 0.29]):
                    if floor == 0 and j == 0 and idx == 0:
                        continue
                    h = 1.89 if floor < 2 else 1.69
                    w = 1.01
                    u = s + x * span
                    d = face + 0.15
                    meshes.box(trim, frame, u, y, d, w + 0.17, h + 0.15, 0.13)
                    meshes.box(glass[(i + j + floor) % len(glass)], frame, u, y, d + 0.082, w, h, 0.021)
                    meshes.box(trim, frame, u, y + 0.16, d + 0.101, w, 0.041, 0.044)
                    meshes.box(trim, frame, u, y, d + 0.101, 0.038, h, 0.04)
                    meshes.box(trim, frame, u, y - h / 2, d + 0.085, w + 0.19, 0.115, 0.19)
            if idx > 0:
                continue
            entry = s - 0.28 * span
            threshold = ground + 0.52
            entry_height = data["checks"]["propScale"]["entryHeight"]
            d = face + 0.18
            meshes.box(door, frame, entry, threshold + entry_height / 2, d, 0.98, entry_height, 0.13)
            meshes.box(brass, frame, entry + 0.30, threshold + 1.04, d + 0.09, 0.06, 0.13, 0.08)
            for offset in [-0.62, 0.62]:
                meshes.box(trim, frame, entry + offset, threshold + 1.03, d, 0.21, 2.13, 0.31)
            meshes.box(trim, frame, entry, threshold + 2.19, d + 0.03, 1.60, 0.20, 0.37)
            meshes.box(trim, frame, entry, threshold + 2.38, d + 0.13, 1.84, 0.18, 0.54)
            for step in range(4):
                height = 0.52 - 0.13 * step
                depth = d + 0.08 + step * 0.13
                meshes.box(base, frame, entry, ground + height / 2, depth, 1.44, height, 0.14)
                meshes.box(trim, frame, entry, ground + height - 0.015, depth, 1.51, 0.07, 0.16)
            for offset in [-0.73, 0.73]:
                a = frame(entry + offset, threshold + 0.90, d + 0.08)
                b = frame(entry + offset, ground + 1.03, d + 0.47)
                meshes.bar(iron, a, b, 0.046)
                for j in range(6):
                    tip = Vector(a).lerp(Vector(b), j / 5)
                    foot = tip - Vector((0, 0.84, 0))
                    meshes.bar(iron, foot, tip, 0.028)


def plants(meshes, data):
    tree_bark, twig, foliage, pale = kit["tree_materials"]()
    for mat in foliage:
        mat.node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"].default_value = 0.028
    for p in data["trees"]:
        kit["landscape_tree"](meshes, p, tree_bark, twig, foliage, pale, RNG, density=21)
    grass = [material(f"Trail_Inman native grasses {i} PBR", color, 0.89, emission=0.029)
             for i, color in enumerate(("5D7439", "748348", "838F51", "52683C"))]
    seeds = material("Trail_Inman seed heads PBR", "A89D62", 0.91, emission=0.035)
    kit["blade_drifts"](meshes, data["grass"], grass, seeds)


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/inman-way-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    surfaces(meshes, data)
    connector(meshes, data)
    montag["fence"](meshes, data)
    frontage(meshes, data)
    plants(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/inman-way/inman-way-pbr.glb")
