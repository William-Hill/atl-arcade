"""Bake the McGruder connector and venue frontages to compressed glTF."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

from mathutils import Vector


dobbs = run_path(str(Path(__file__).with_name("dobbs.py")))
kit = dobbs["kit"]
ROOT = kit["ROOT"]
material = kit["material"]
scan = dobbs["scan"]
UP = Vector((0, 1, 0))
RNG = Random(5721)


def surfaces(meshes, data):
    tint = kit["tint_surface"]
    concrete = scan("Trail_McGruder scored trail concrete PBR", "concrete", "BEBBB1", 0.56, 0.47)
    concrete_edge = scan("Trail_McGruder sidewalk concrete PBR", "concrete", "C2BDB0", 0.58, 0.56)
    asphalt = scan("Trail_McGruder mottled parking asphalt PBR", "asphalt", "6C716D", 0.86, 0.63)
    gravel = scan("Trail_McGruder Bicycle Barn yard gravel PBR", "trail", "A09A83", 0.86, 0.72)
    shoulder = scan("Trail_McGruder packed trail shoulders PBR", "trail", "8D8978", 0.82, 0.62)
    seam = material("Trail_McGruder fine concrete joints", "8C8679", 0.93)
    tint(meshes, seam, data["seam"], grain=0.79, variation=0.12)
    for cut in data["sawcut"]:
        tint(meshes, seam, cut, grain=0.94, variation=0.14)
    for i, slab in enumerate(data["slabs"]):
        tint(meshes, concrete, slab, grain=0.82, variation=0.08, pour=0.018 * math.sin(i * 2.8))
    for walk in [*data["plannedWalk"], data["access"], data["islandEdge"]]:
        tint(meshes, concrete_edge, walk, grain=0.88, variation=0.105)
    for road in [data["lotMesh"], *data["roadMeshes"]]:
        tint(meshes, asphalt, road, grain=0.68, variation=0.16)
    for edge in data["shoulders"]:
        tint(meshes, shoulder, edge, grain=0.91, variation=0.17)
    tint(meshes, gravel, data["gravelYard"], grain=0.89, variation=0.18)
    stop = material("Trail_McGruder concrete wheel stops PBR", "ACA597", 0.82)
    for a, b in data["wheelStops"]:
        meshes.bar(stop, a, b, 0.115, 0.158)


def barn(meshes, shell, ends):
    olive = scan("Bicycle Barn painted olive siding PBR", "concrete", "889271", 0.64, 0.46)
    roof = [material(f"Bicycle Barn seam roof {i} PBR", tone, 0.67, metal=0.33)
            for i, tone in enumerate(("9B9C8E", "A7A596", "8D9186", "ACA995", "A59F8C", "918C7D"))]
    rib = material("Bicycle Barn standing seams PBR", "7B8174", 0.71, metal=0.32)
    curb = scan("Bicycle Barn concrete footing PBR", "concrete", "A9A192", 0.64, 0.53)
    liner = material("Bicycle Barn shadowed entry PBR", "3E4438", 0.78)
    glass = material("Bicycle Barn factory sash glass PBR", "58665E", 0.46, metal=0.21)
    cream = material("Bicycle Barn painted sign board PBR", "D9D5B9", 0.62)
    trim = material("Bicycle Barn window and sign trim PBR", "4D5846", 0.57, metal=0.33)
    base, foot = shell["base"], shell["foot"]
    west, east = ends
    left = Vector((east[0][0] - west[0][0], 0, east[0][1] - west[0][1])).normalized()
    n = 16

    def arch(end, across, y):
        return Vector((end[0][0] + (end[1][0] - end[0][0]) * across,
                       y, end[0][1] + (end[1][1] - end[0][1]) * across))

    for side in range(2):
        roof_left = side / 2
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            f0, f1 = roof_left + 0.5 * t0, roof_left + 0.5 * t1
            h0 = base + 1.24 + 4.18 * math.sin(math.pi * t0) ** 0.81
            h1 = base + 1.24 + 4.18 * math.sin(math.pi * t1) ** 0.81
            w0, w1 = arch(west, f0, h0), arch(west, f1, h1)
            e0, e1 = arch(east, f0, h0), arch(east, f1, h1)
            for rib_index in range(14):
                # Panel breaks run along both barrel roofs.
                a, b = rib_index / 14, (rib_index + 1) / 14
                vertices = [w0.lerp(e0, a), w1.lerp(e1, a), w1.lerp(e1, b), w0.lerp(e0, b)]
                meshes.face(roof[(rib_index + (i // 4) * 2 + side) % len(roof)], vertices,
                            [(0, 0), (1, 0), (1, 1), (0, 1)])
                if i % 2 == 0:
                    meshes.bar(rib, vertices[0] + UP * 0.014, vertices[-1] + UP * 0.014, 0.028)
            for end_index, end in enumerate((west, east)):
                p, q = arch(end, f0, h0), arch(end, f1, h1)
                poly = [p, q, arch(end, f1, foot), arch(end, f0, foot)]
                if end_index == 0:
                    poly.reverse()
                meshes.face(olive, poly, [(0, 1), (1, 1), (1, 0), (0, 0)])
    for pair in [[west[0], east[0]], [east[1], west[1]]]:
        frame, length = kit["wall_frame"](*pair)
        meshes.box(olive, frame, length / 2, (foot + base + 1.39) / 2, -0.015, length, base + 1.39 - foot, 0.135)
        meshes.box(curb, frame, length / 2, base - 0.19, 0.12, length, 0.56, 0.24)
    for end, normal in ((west, -left), (east, left)):
        first, second = (end[1], end[0]) if normal.dot(left) > 0 else (end[0], end[1])
        frame, span = kit["wall_frame"](first, second)
        for i in range(2):
            middle = span * (0.25 + 0.5 * i)
            meshes.box(liner, frame, middle, base + 1.35, 0.13, 2.07, 2.60, 0.22)
            kit["factory_window"](meshes, frame, middle + 2.55, base + 1.67, 1.78, 1.37, 0.16, trim, [glass], 4, 3)
            kit["factory_window"](meshes, frame, middle, base + 3.25, 2.38, 1.14, 0.17, trim, [glass], 4, 2)
            meshes.box(rib, frame, middle, base + 2.59, 1.05, 3.05, 0.15, 1.78)
            for offset in (-1.22, 1.22):
                meshes.bar(trim, frame(middle + offset, base, 1.70), frame(middle + offset, base + 2.55, 1.70), 0.067)
        center = span * 0.25
        meshes.box(cream, frame, center, base + 4.31, 0.16, 3.56, 0.78, 0.085)
        kit["sign"]("BICYCLE BARN", frame(center, base + 4.32, 0.23), 0.42, trim, tuple(normal), compression=0.79)


def oasis(meshes, data):
    pale = scan("130 Krog painted masonry PBR", ROOT / "assets/landmarks/textures/brick", "B6B3A1", 0.66, 0.51)
    brick = scan("130 Krog warm brick PBR", ROOT / "assets/landmarks/textures/brick", "986450", 0.72, 0.65)
    roof = scan("130 Krog pale coated roof PBR", "concrete", "BBBAB0", 0.68, 0.54)
    yellow = material("130 Krog chartreuse painted panels PBR", "9C9D54", 0.63)
    blue = material("130 Krog glazed blue-green trim PBR", "4B7881", 0.55, metal=0.27)
    red = material("130 Krog metal coping PBR", "7E4538", 0.64)
    sash = material("130 Krog pale steel sash PBR", "A9AF9D", 0.52, metal=0.30)
    glass = [material(f"130 Krog window glass {i} PBR", c, 0.32 + 0.04 * i, metal=0.22)
             for i, c in enumerate(("60766D", "788777", "647D7C"))]
    ring = data["ring"]
    y = data["base"]
    top = y + 6.45
    dobbs["roof_polygon"](meshes, roof, ring, top - 0.095)
    for a, b in zip(ring, ring[1:] + ring[:1]):
        frame, width = kit["wall_frame"](a, b)
        outward_x = (a[1] - b[1]) / width
        meshes.box(pale if outward_x < 0.55 else brick, frame, width * 0.5, (top + data["foot"]) / 2,
                   -0.04, width + 0.07, top - data["foot"], 0.22)
        meshes.box(red, frame, width * 0.5, top - 0.098, 0.07, width + 0.125, 0.185, 0.27)
        count = max(1, round(width / 4.11))
        bay = width / count
        for i in range(count):
            s = (i + 0.5) * bay
            if outward_x < -0.58:
                meshes.box(blue if i % 2 == 0 else yellow, frame, s, y + 4.92, 0.096, bay + 0.01, 1.15, 0.135)
                kit["factory_window"](meshes, frame, s, y + 2.82, bay * 0.83, 3.08, 0.122, sash, glass, 5, 4)
                meshes.box(red, frame, s, y + 1.65, 0.81, bay * 0.92, 0.13, 1.26)
            elif outward_x < 0.4:
                kit["factory_window"](meshes, frame, s, y + 3.18, bay * 0.53, 1.51, 0.125, sash, glass, 4, 3)


def details(meshes, data):
    iron = material("Landscape_Furniture_McGruder steel PBR", "465049", 0.55, metal=0.42)
    rubber = material("Landscape_Furniture_McGruder tire PBR", "383C34", 0.83)
    colors = [material(f"Landscape_Furniture_McGruder bike enamel {i} PBR", c, 0.42, metal=0.30)
              for i, c in enumerate(("C7A644", "347F7A", "93664E", "55725D", "809397"))]
    for row in data["bikeRows"]:
        for i, p in enumerate(row):
            # Retail racks and bicycle silhouettes stay on the gravel forecourt.
            p = Vector(p)
            x_axis = Vector((0.39 + 0.03 * (i % 4), 0, 1)).normalized()
            bases = [p - x_axis * 0.55, p + x_axis * 0.55]
            hubs = [v + UP * 0.303 for v in bases]
            for q in hubs:
                points = [q + 0.295 * (x_axis * math.cos(j * math.tau / 13) + UP * math.sin(j * math.tau / 13)) for j in range(13)]
                for a, b in zip(points, points[1:] + points[:1]):
                    meshes.bar(rubber, a, b, 0.038)
            saddle = p - x_axis * 0.24 + UP * 0.83
            steer = p + x_axis * 0.36 + UP * 0.86
            low = p + UP * 0.31
            for a, b in ((hubs[0], saddle), (saddle, steer), (hubs[0], low), (low, saddle), (low, steer), (steer, hubs[1])):
                meshes.bar(colors[i % len(colors)], a, b, 0.036)
            across = UP.cross(x_axis)
            meshes.bar(iron, steer - across * 0.21, steer + across * 0.21, 0.036)
            meshes.bar(rubber, saddle - x_axis * 0.085, saddle + x_axis * 0.115, 0.066, 0.091)
    metal = material("Trail_McGruder dark iron yard rails PBR", "51574C", 0.58, metal=0.39)
    rail = list(map(Vector, data["fence"]))
    for i, p in enumerate(rail):
        meshes.bar(metal, p, p + UP * 1.07, 0.057)
        if i:
            for h in (0.29, 0.99, 1.065):
                meshes.bar(metal, rail[i-1] + UP * h, p + UP * h, 0.042)
    bark, twig, leaves, blooms = kit["tree_materials"]()
    for mat in leaves:
        mat.node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"].default_value = 0.024
    for tree in data["trees"]:
        kit["landscape_tree"](meshes, tree, bark, twig, leaves, blooms, RNG, density=16)
    hedge = [material(f"Trail_McGruder hedge {i} PBR", c, 0.84)
             for i, c in enumerate(("556343", "758349", "819052"))]
    for p in data["shrubs"]:
        for i in range(5):
            center = Vector(p) + Vector((RNG.uniform(-0.63, 0.63), 0.37 + 0.11 * i, RNG.uniform(-0.63, 0.63)))
            kit["leaf_spray"](meshes, center, 0.49, 0.24, hedge, RNG, count=25)
    blades = [material(f"Trail_McGruder verge grass {i} PBR", c, 0.92, emission=0.024)
              for i, c in enumerate(("56623A", "647145", "849057", "96916B"))]
    kit["blade_drifts"](meshes, data["grass"], blades)


def main():
    data = json.loads(check_output(["node", "scripts/mcgruder-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    surfaces(meshes, data)
    dobbs["cotton_docks"](meshes, [data["dock"]])
    barn(meshes, data["barn"], data["barnEnds"])
    oasis(meshes, data["oasis"])
    details(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/mcgruder/mcgruder-pbr.glb")


if __name__ == "__main__":
    main()
