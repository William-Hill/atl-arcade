"""Bake the Painted Park frontage, local streets, and Eastside Trail surfaces."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

import bpy
from mathutils import Quaternion, Vector


study = run_path(str(Path(__file__).with_name("freedom-south.py")))
kit = study["kit"]
ROOT = kit["ROOT"]
material = kit["material"]
scan = study["scan_material"]
RNG = Random(1019)


def surfaces(meshes, data):
    trail = scan("Trail_Painted scored concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    footway = scan("Trail_Painted sidewalk and ramps PBR", "concrete", "B7B4AA", 0.54, 0.57)
    asphalt = scan("Trail_Painted street asphalt PBR", "asphalt", "72716C", 0.86, 0.69)
    service = scan("Trail_Painted unmarked service pavement PBR", "asphalt", "7A7972", 0.84, 0.73)
    gravel = scan("Trail_Painted aggregate shoulder PBR", "trail", "8B8274", 0.73, 0.63)
    turf = scan("Trail_Painted courtyard turf PBR", "grass", "798548", 0.78, 0.48)
    bank = scan("Trail_Painted planted verge PBR", "grass", "737C4D", 0.82, 0.50)
    kit["surface_alpha"](bank)
    joint = material("Trail_Painted saw cuts", "81796D", 0.96)
    surface = kit["tint_surface"]

    surface(meshes, joint, data["seam"], grain=0.75, variation=0.042)
    surface(meshes, joint, data["sawcut"], grain=1.2, variation=0.12)
    for i, slab in enumerate(data["slabs"]):
        surface(meshes, trail, slab, grain=0.74, variation=0.09, pour=0.019 * (1 + math.sin(i * 3.4)))
    for key in ("entry", "court", "circulator", "courtSpur"):
        surface(meshes, footway, data[key], grain=0.85, variation=0.083)
    for road in data["roads"]["access"]:
        surface(meshes, service, road, grain=0.62, variation=0.11)
    for road in data["roads"]["public"]:
        surface(meshes, asphalt, road, grain=0.64, variation=0.095)
    for shape in [*data["sidewalks"], *data["ramps"]]:
        surface(meshes, footway, shape, grain=0.85, variation=0.10)
    for shoulder in data["edgeBands"]:
        surface(meshes, gravel, shoulder, grain=1.13, variation=0.18)
    for shape in data["banks"]:
        surface(meshes, bank, shape, grain=0.59, variation=0.25)
    surface(meshes, turf, data["garden"], grain=0.74, variation=0.08)


def railings(meshes, data, iron):
    for run in data["fence"]:
        for idx, (x, y, z) in enumerate(run):
            if idx == 0:
                continue
            a = Vector(run[idx - 1])
            b = Vector((x, y, z))
            for height in (0.20, 0.88, 1.23):
                shift = Vector((0, height, 0))
                meshes.bar(iron, a + shift, b + shift, 0.027)
            for j in range(4):
                root = a.lerp(b, j / 4)
                width = 0.048 if j == 0 and idx % 3 == 1 else 0.018
                meshes.bar(iron, root + Vector((0, 0.10, 0)), root + Vector((0, 1.30, 0)), width)


def gate(meshes, data, iron, lettering):
    [a, b] = data["gate"]
    frame, width = kit["wall_frame"]((a[0], a[2]), (b[0], b[2]))
    floor = (a[1] + b[1]) / 2
    facing = Vector((a[2] - b[2], 0, b[0] - a[0])).normalized()
    for s in (0.02, width - 0.02):
        for n in (-0.14, 0.14):
            meshes.box(iron, frame, s, floor + 0.94, n, 0.068, 1.91, 0.065)
        for h in (0.20, 0.69, 1.15, 1.60):
            meshes.box(iron, frame, s, floor + h, 0, 0.063, 0.038, 0.30)

    center = width / 2
    spring = floor + 1.83
    for depth, radius in [(-0.14, center - 0.02), (0.14, center - 0.02), (-0.14, center - 0.19), (0.14, center - 0.19)]:
        points = [frame(center + math.cos(i * math.pi / 24) * radius,
                        spring + math.sin(i * math.pi / 24) * radius, depth)
                  for i in range(25)]
        for p, q in zip(points, points[1:]):
            meshes.bar(iron, p, q, 0.045)
    for i in range(13):
        angle = math.pi * i / 12
        def frame_radial(r, n):
            return frame(center + r * math.cos(angle), spring + r * math.sin(angle), n)
        meshes.bar(iron, frame_radial(center - 0.19, 0.14), frame_radial(center - 0.02, 0.14), 0.028)
        meshes.bar(iron, frame_radial(center - 0.02, -0.14), frame_radial(center - 0.02, 0.14), 0.025)

    for char, angle in zip("PAINTED PARK", [2.58 - 2.02 * i / 11 for i in range(12)]):
        if char == " ":
            continue
        r = center + 0.105
        kit["sign"](char, frame(center + r * math.cos(angle), spring + r * math.sin(angle), 0.187), 0.261,
                    lettering, facing)
        text = bpy.context.view_layer.objects.active
        normal = kit["blender_point"](facing).normalized()
        roll = Quaternion(normal, angle - math.pi / 2)
        text.rotation_euler = (roll @ text.rotation_euler.to_quaternion()).to_euler()


def gazebo(meshes, data, trim, dark, roof, paving):
    a, b = data["gazebo"]
    frame, _ = kit["wall_frame"]((a[0], a[2]), (b[0], b[2]))
    y = (a[1] + b[1]) / 2
    width, depth = 4.15, 3.25
    meshes.box(paving, frame, 0, y + 0.14, 0, width + 0.26, 0.29, depth + 0.27)
    meshes.box(paving, frame, 0, y + 0.07, 1.90, width + 0.27, 0.14, 0.37)
    for s in (-1.96, 1.96):
        for n in (-1.48, 1.48):
            meshes.box(trim, frame, s, y + 1.57, n, 0.17, 2.51, 0.17)
    meshes.box(trim, frame, 0, y + 0.64, -1.57, width, 0.72, 0.13)
    meshes.box(trim, frame, 0, y + 2.82, 0, width + 0.29, 0.19, depth + 0.23)
    ceiling = y + 2.89
    ridge = y + 4.00
    for side in (-1, 1):
        a, b = frame(side * 2.31, ceiling, -1.84), frame(side * 2.31, ceiling, 1.84)
        c, d = frame(0, ridge, 1.84), frame(0, ridge, -1.84)
        panel = [a, b, c, d] if side == 1 else [d, c, b, a]
        meshes.face(roof, panel, [(0, 0), (2, 0), (2, 3), (0, 3)])
        for i in range(1, 7):
            u = i / 7
            h = (1 - u) * ceiling + u * ridge + 0.023
            meshes.bar(dark, frame(side * 2.31 * (1 - u), h, -1.84), frame(side * 2.31 * (1 - u), h, 1.84), 0.027)
    for edge in (-1.86, 1.86):
        meshes.face(trim, [frame(-2.19, ceiling, edge), frame(2.19, ceiling, edge), frame(0, ridge - 0.05, edge)],
                    [(0, 0), (2, 0), (1, 0.6)])
        for s in [-1.6, -1.05, -0.53, 0, 0.53, 1.05, 1.6]:
            meshes.bar(trim, frame(s, ceiling, edge + 0.032), frame(s, ridge - abs(s) * 0.51 - 0.06, edge + 0.032), 0.054)


def porch(meshes, data, trim, iron, stone, brick, glass):
    a, b = data["solarium"]
    frame, length = kit["wall_frame"]((a[0], a[2]), (b[0], b[2]))
    y = (a[1] + b[1]) / 2
    # The trail-facing glazed room has a stone stack, light muntins and a
    # recessed covered lower porch. Its street-side mass stays on the map.
    depth = -0.31
    meshes.box(brick, frame, length * 0.51, y + 3.60, depth - 0.24, length + 0.30, 7.08, 0.65)
    meshes.box(iron, frame, length * 0.51, y + 7.29, depth - 0.03, length + 0.67, 0.67, 0.58)
    meshes.box(stone, frame, length * 0.47, y + 4.13, depth + 0.51, 1.26, 8.26, 0.64)
    meshes.box(iron, frame, length * 0.47, y + 8.29, depth + 0.51, 1.49, 0.27, 0.92)
    for center in (length * 0.11, length * 0.23, length * 0.34, length * 0.59, length * 0.72, length * 0.86):
        for floor in (y + 1.60, y + 5.37):
            width, height = 1.45, 2.55
            meshes.box(trim, frame, center, floor, depth + 0.17, width + 0.15, height + 0.14, 0.14)
            meshes.box(glass, frame, center, floor, depth + 0.268, width, height, 0.045)
            for x in (-width / 3, 0, width / 3):
                meshes.box(trim, frame, center + x, floor, depth + 0.31, 0.039, height, 0.028)
            for h in (-height / 3, 0, height / 3):
                meshes.box(trim, frame, center, floor + h, depth + 0.31, width, 0.037, 0.028)
    meshes.box(iron, frame, length / 2, y + 3.13, depth + 0.79, length + 0.21, 0.22, 1.54)
    for x in (0.23, length * 0.30, length * 0.68, length - 0.23):
        meshes.box(iron, frame, x, y + 1.54, depth + 1.39, 0.098, 3.08, 0.109)


def landscape(meshes, data):
    grass = [material(f"Trail_Painted perennial grass {i}", c, 0.89, emission=0.034)
             for i, c in enumerate(("617A3B", "788A47", "8D9350", "566B39"))]
    seed = material("Trail_Painted meadow seed heads", "AFA067", 0.91, emission=0.037)
    kit["blade_drifts"](meshes, data["grass"], grass, seed)
    bark = material("Landscape_Tree_Painted bark", "6F5B44", 0.91)
    twig = material("Landscape_Tree_Painted branch", "78644A", 0.89)
    foliage = [material(f"Landscape_Tree_Painted leaf {i}", c, 0.78, emission=0.031)
               for i, c in enumerate(("3E5A31", "516B37", "657F42", "78934D", "8B9955"))]
    pale = material("Landscape_Tree_Painted pale foliage", "ADB477", 0.83, emission=0.055)
    for tree in data["trees"]:
        kit["landscape_tree"](meshes, tree, bark, twig, foliage, pale, RNG, density=15)
    x, y, z = data["parkTree"]
    tree = {"x": x, "y": y, "z": z, "scale": 0.62, "species": "oak", "along": 9.0}
    kit["landscape_tree"](meshes, tree, bark, twig, foliage, pale, RNG, density=17)
    shrub = [material(f"Painted Park hedge leaf {i}", c, 0.81, emission=0.03)
             for i, c in enumerate(("3E5735", "546D36", "668341"))]
    for hedge in data["hedge"]:
        for i, point in enumerate(hedge):
            x, y, z = point
            for j in range(3):
                crown = Vector((x + 0.16 * math.sin(i + j), y + 0.43 + j * 0.37, z + 0.08 * math.cos(i - j)))
                kit["leaf_spray"](meshes, crown, 0.39, 0.263, shrub, RNG, count=21)
    for x, y, z, size in data["shrubs"]:
        root = Vector((x, y, z))
        for i in range(5):
            angle = i * 2.39996 + z * 0.5
            crown = root + Vector((math.cos(angle) * 0.43, RNG.uniform(0.26, 0.74), math.sin(angle) * 0.43)) * size
            kit["tapered_branch"](meshes, twig, root, crown, 0.018, 0.006)
            kit["leaf_spray"](meshes, crown, 0.23 * size, 0.22 * size, shrub, RNG, count=13)


def structures(meshes, data):
    iron = material("Painted Park black iron", "373D36", 0.45, metal=0.49)
    cream = material("Painted Park painted trim", "D8D5C6", 0.56)
    roof = scan("Painted Park dark slate PBR", "trail", "5F615A", 0.59, 0.46)
    stone_dir = ROOT / "assets/landmarks/textures/trim"
    brick_dir = ROOT / "assets/landmarks/textures/brick"
    stone = scan("Painted Park limestone PBR", stone_dir, "9A9688", 0.62, 0.67)
    brick = scan("Painted Park masonry PBR", brick_dir, "8D5F4C", 0.61, 0.65)
    glass = material("Painted Park solarium glass", "566C68", 0.23, metal=0.28)
    railings(meshes, data, iron)
    gate(meshes, data, iron, cream)
    gazebo(meshes, data, cream, iron, roof, stone)
    porch(meshes, data, cream, iron, stone, brick, glass)
    courtyard_benches(meshes, data["parkTree"], iron)


def courtyard_benches(meshes, center, iron):
    wood = material("Painted Park timber seating", "946447", 0.70)
    center = Vector(center)

    def point(radius, angle, height):
        return center + Vector((radius * math.cos(angle), height, radius * math.sin(angle)))

    for heading in (0.12, 2.03, 4.17):
        angles = [heading - 0.54 + i * 0.18 for i in range(7)]
        for a, b in zip(angles, angles[1:]):
            for radius in (1.35, 1.45, 1.55, 1.65):
                meshes.bar(wood, point(radius, a, 0.49), point(radius, b, 0.49), 0.071)
            for height in (0.64, 0.75, 0.86):
                meshes.bar(wood, point(1.69, a, height), point(1.69, b, height), 0.067)
        for angle in (angles[0], angles[3], angles[-1]):
            meshes.bar(iron, point(1.68, angle, 0.06), point(1.68, angle, 0.90), 0.048)
            meshes.bar(iron, point(1.33, angle, 0.07), point(1.33, angle, 0.47), 0.048)


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/painted-park-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    surfaces(meshes, data)
    structures(meshes, data)
    landscape(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/painted-park/painted-park-pbr.glb")
