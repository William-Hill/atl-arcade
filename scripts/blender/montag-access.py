"""Bake the Montag Circle access, trailside landscaping, and Mariposa frontage."""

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


def surfaces(meshes, data):
    tint = kit["tint_surface"]
    pavement = scan("Trail_Montag scored concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    sidewalk = scan("Trail_Montag sidewalk PBR", "concrete", "C1BEB3", 0.59, 0.57)
    asphalt = scan("Trail_Montag unmarked asphalt PBR", "asphalt", "77746D", 0.86, 0.69)
    shoulder = scan("Trail_Montag gravel edge PBR", "trail", "8C8273", 0.67, 0.61)
    bank = scan("Trail_Montag planted bank PBR", "grass", "758150", 0.81, 0.47)
    kit["surface_alpha"](bank)
    joint = material("Trail_Montag sawcut", "81796D", 0.96)
    tint(meshes, joint, data["seam"], grain=0.75, variation=0.04)
    tint(meshes, joint, data["sawcut"], grain=1.2, variation=0.10)
    for i, slab in enumerate(data["slabs"]):
        tint(meshes, pavement, slab, grain=0.74, variation=0.085, pour=0.019 * (1 + math.sin(i * 3.4)))
    tint(meshes, pavement, data["path"], grain=0.85, variation=0.10)
    for piece in [*data["streets"], data["shared"]]:
        tint(meshes, asphalt, piece, grain=0.66, variation=0.10)
    for piece in [*data["sidewalks"], *data["ramps"]]:
        tint(meshes, sidewalk, piece, grain=0.94, variation=0.10)
    for piece in data["shoulder"]:
        tint(meshes, shoulder, piece, grain=1.05, variation=0.19)
    for piece in data["verge"]:
        tint(meshes, bank, piece, grain=0.62, variation=0.24)


def fence(meshes, data):
    rail = material("Montag galvanized fence rails PBR", "92948A", 0.47, metal=0.52)
    wire = material("Montag fence wire PBR", "898E84", 0.68, metal=0.45)
    foot = scan("Montag concrete fence pads PBR", "concrete", "AFAB9C", 0.63, 0.53)
    up = Vector((0, 1, 0))
    for idx, run in enumerate(data["fence"]):
        points = list(map(Vector, run))
        panels = zip(points, points[1:])
        for a, b in panels:
            for h, width in ((0.09, 0.025), (1.07, 0.048)):
                meshes.bar(rail, a + up * h, b + up * h, width)
            if idx == 1:
                continue
            span = (b - a).length
            mesh_spacing = 0.145
            for direction in [-1, 1]:
                for i in range(-8, int(span / mesh_spacing) + 9):
                    start = i * mesh_spacing
                    m = 0.83 * direction
                    low = max(0, min((0 - start) / m, (span - start) / m))
                    high = min(0.94, max((0 - start) / m, (span - start) / m))
                    if high - low < 0.025:
                        continue
                    p = a.lerp(b, (start + m * low) / span) + up * (0.10 + low)
                    q = a.lerp(b, (start + m * high) / span) + up * (0.10 + high)
                    meshes.bar(wire, p, q, 0.007)
        for i, point in enumerate(points):
            diameter = 0.064 if i % 4 == 0 else 0.046
            meshes.bar(rail, point - up * 0.035, point + up * 1.10, diameter)
            meshes.bar(foot, point - up * 0.055, point + up * 0.025, 0.17)


def mariposa(meshes, data, parapet=False):
    brick = scan("Mariposa fired red brick PBR", ROOT / "assets/landmarks/textures/brick", "A1624F", 0.51, 0.53)
    base_brick = scan("Mariposa base brick PBR", ROOT / "assets/landmarks/textures/brick", "735646", 0.67, 0.64)
    stucco = scan("Mariposa sand stucco PBR", "concrete", "D2C3A4", 0.46, 0.43)
    band = scan("Mariposa upper trim PBR", "concrete", "DFDCD0", 0.45, 0.41)
    cap = material("Mariposa painted cornice PBR", "E2DED1", 0.62)
    recess = material("Mariposa balcony recesses PBR", "4B483C", 0.78)
    iron = material("Mariposa dark balcony metal PBR", "41423B", 0.56, metal=0.35)
    glass = [material(f"Mariposa glazing {i} PBR", color, 0.30 + i * 0.061, metal=0.22)
             for i, color in enumerate(("435753", "6E7770", "687477", "4F625F", "829592"))]
    steel = material("Mariposa door pull PBR", "ADADA1", 0.40, metal=0.35)

    for idx, info in enumerate(data["facades"]):
        a, b = info["a"], info["b"]
        frame, length = kit["wall_frame"]((a[0], a[2]), (b[0], b[2]))
        # Survey-scale massing follows the building outline. Photo-guided
        # masonry and openings add depth to the two street-facing walls.
        base = min(a[1], b[1])
        # With `parapet`, the walls go up to the roof of the level building.
        roof = info["top"] if parapet else base + info["height"]
        skin = 0.45
        # With `parapet`, the brick and the bays also go up to the stucco band.
        top = roof - 0.87 if parapet else base + 13.25
        meshes.box(brick, frame, length / 2, (base - 0.05 + top) / 2, skin, length, top - base + 0.05, 0.22)
        meshes.box(base_brick, frame, length / 2, base + 0.80, skin + 0.15, length, 1.70, 0.16)
        meshes.box(stucco, frame, length / 2, roof - 0.48, skin + 0.12, length, 0.78, 0.19)
        meshes.box(cap, frame, length / 2, roof - 0.01, skin + 0.24, length + 0.14, 0.15, 0.42)
        count = round(length / (4.30 if idx == 0 else 4.55))
        spacing = length / count
        for i in range(count):
            center = (i + 0.5) * spacing
            bay = i % 4 in (1, 2)
            facade = band if i % 5 == 0 else stucco
            w = spacing * (0.81 if bay else 0.69)
            face = 0.72
            bay_top = top if parapet else base + 12.83
            meshes.box(facade, frame, center, (base + 0.69 + bay_top) / 2, 0.62, w, bay_top - base - 0.69, 0.20)
            floor_height = 3.17
            for floor in range(4):
                floor_y = base + 0.47 + floor * floor_height
                if bay and floor > 0 and (i + floor) % 4 != 0:
                    balcony(meshes, frame, center, floor_y, w, face, cap, glass[(floor + i) % len(glass)], iron, recess)
                    continue
                if floor == 0 and (i % 7 == 0 or idx == 1 and i == 3):
                    opening(meshes, frame, center, floor_y + 1.06, face, 1.89, 2.12, band, recess, glass[1])
                    for dx in [-0.12, 0.12]:
                        meshes.bar(steel, frame(center + dx, floor_y + 0.86, face + 0.18),
                                   frame(center + dx, floor_y + 1.21, face + 0.18), 0.021)
                    continue
                for dx in [-0.68, 0.68]:
                    pane = glass[(i + floor * 3 + int(dx > 0)) % len(glass)]
                    opening(meshes, frame, center + dx, floor_y + 1.54, face, 1.08, 1.81, band, recess, pane)


def opening(meshes, frame, s, y, depth, w, h, trim, gasket, glass):
    meshes.box(trim, frame, s, y, depth, w + 0.13, h + 0.11, 0.087)
    meshes.box(gasket, frame, s, y, depth + 0.056, w, h, 0.022)
    meshes.box(glass, frame, s, y, depth + 0.073, w - 0.12, h - 0.11, 0.022)
    meshes.box(trim, frame, s, y, depth + 0.089, 0.034, h - 0.12, 0.028)
    meshes.box(trim, frame, s, y + 0.17, depth + 0.088, w - 0.065, 0.033, 0.025)
    meshes.box(trim, frame, s, y - h / 2, depth + 0.05, w + 0.21, 0.095, 0.18)


def balcony(meshes, frame, s, y, w, depth, trim, glass, iron, recess):
    opening(meshes, frame, s, y + 1.12, depth, w - 0.34, 2.25, trim, recess, glass)
    meshes.box(recess, frame, s, y + 2.31, depth + 0.44, w, 0.11, 0.95)
    meshes.box(trim, frame, s, y - 0.035, depth + 0.46, w + 0.06, 0.17, 1.01)
    d = depth + 0.94
    for h in (0.12, 0.99):
        meshes.box(iron, frame, s, y + h, d, w - 0.02, 0.042, 0.041)
    for j in range(12):
        dx = (j / 11 - 0.5) * (w - 0.05)
        meshes.box(iron, frame, s + dx, y + 0.55, d, 0.025, 0.93, 0.025)
    for side in (-1, 1):
        meshes.bar(iron, frame(s + side * w / 2, y + 0.99, depth), frame(s + side * w / 2, y + 0.99, d), 0.04)


def pool_structure(meshes, data):
    walls = scan("Mariposa pool structure stucco PBR", "concrete", "C6B898", 0.52, 0.54)
    roof = scan("Mariposa pool structure roof PBR", "asphalt", "817D71", 0.65, 0.44)
    fascia = material("Mariposa pool structure fascia PBR", "E2DED1", 0.62)
    points = data["poolStructure"]
    edges = list(zip(points, points[1:] + points[:1]))
    base = min(y for _, y, _ in points)
    top = base + 3.20
    for a, b in edges:
        frame, span = kit["wall_frame"]((a[0], a[2]), (b[0], b[2]))
        meshes.box(walls, frame, span / 2, base + 1.42, 0, span, 2.97, 0.24)
        meshes.box(fascia, frame, span / 2, top - 0.15, 0, span + 0.09, 0.30, 0.48)
    signed_area = sum(a[0] * b[2] - b[0] * a[2] for a, b in edges)
    ring = points[::-1] if signed_area > 0 else points
    meshes.face(roof, [(x, top, z) for x, _, z in ring], [(x, z) for x, _, z in ring])


def plants(meshes, data):
    rng = Random(1831)
    bark = material("Landscape_Tree_Montag bark PBR", "685B46", 0.89)
    twig = material("Landscape_Tree_Montag branch PBR", "76674E", 0.86)
    foliage = [material(f"Landscape_Tree_Montag leaves {i} PBR", color, 0.79, emission=0.026)
               for i, color in enumerate(("3B5633", "576F39", "657A3C", "74894C", "879955"))]
    flower = material("Landscape_Tree_Montag light foliage PBR", "BFC086", 0.84, emission=0.053)
    for tree in data["trees"]:
        kit["landscape_tree"](meshes, tree, bark, twig, foliage, flower, rng, density=21)
    grass = [material(f"Trail_Montag blades {i}", color, 0.91, emission=0.03)
             for i, color in enumerate(("566B3A", "6C8247", "899451", "4F6438"))]
    seed = material("Trail_Montag seed bunches", "B19E61", 0.91, emission=0.043)
    kit["blade_drifts"](meshes, data["grass"], grass, seed)
    shrub = [material(f"Trail_Montag groundcover {i}", color, 0.86, emission=0.032)
             for i, color in enumerate(("51673A", "677C40", "7B8849"))]
    for x, y, z, size in data["shrubs"]:
        root = Vector((x, y, z))
        for i in range(4):
            angle = i * 2.39996 + x
            crown = root + Vector((math.cos(angle) * 0.38, rng.uniform(0.24, 0.71), math.sin(angle) * 0.38)) * size
            kit["tapered_branch"](meshes, twig, root, crown, 0.016, 0.004)
            kit["leaf_spray"](meshes, crown, 0.24 * size, 0.18 * size, shrub, rng, count=13)


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/montag-access-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    surfaces(meshes, data)
    fence(meshes, data)
    mariposa(meshes, data)
    pool_structure(meshes, data)
    plants(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/montag-access/montag-access-pbr.glb")
