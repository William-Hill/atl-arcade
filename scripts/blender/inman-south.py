"""Bake the trail-side parking court and Ladybird Grove approach to glTF."""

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
RNG = Random(2241)
UP = Vector((0, 1, 0))


def paving(meshes, data):
    tint = kit["tint_surface"]
    concrete = scan("Trail_Ladybird scored concrete PBR", "concrete", "BEBBB0", 0.50, 0.51)
    join = material("Trail_Ladybird concrete joints", "898677", 0.92)
    asphalt = scan("Trail_Ladybird parking asphalt PBR", "asphalt", "707577", 0.87, 0.66)
    sidewalk = scan("Trail_Ladybird curb and sidewalk PBR", "concrete", "C8C4B8", 0.58, 0.58)
    paint = material("Trail_Ladybird worn stall paint PBR", "D0CBBA", 0.90)
    gravel = scan("Trail_Ladybird gravel shoulders PBR", "trail", "898572", 0.75, 0.73)
    court = scan("Trail_Ladybird warm patio gravel PBR", "trail", "A49776", 0.79, 0.62)
    timber = scan("Trail_Ladybird weathered deck PBR", "trail", "766A50", 0.70, 0.62)

    tint(meshes, join, data["seam"], grain=0.95, variation=0.12)
    tint(meshes, join, data["sawcut"], grain=0.95, variation=0.10)
    for i, slab in enumerate(data["concrete"]):
        tint(meshes, concrete, slab, grain=0.77, variation=0.10, pour=0.022 * math.sin(i * 2.7))
    tint(meshes, asphalt, data["parking"], grain=0.85, variation=0.20)
    for stripe in data["markings"]:
        tint(meshes, paint, stripe, grain=0.89, variation=0.19)
    for walk in [data["curb"], *data["localWalk"], *data["ramps"], *data["access"]]:
        tint(meshes, sidewalk, walk, grain=0.84, variation=0.11)
    for verge in data["shoulder"]:
        tint(meshes, gravel, verge, grain=0.89, variation=0.15)
    tint(meshes, court, data["gravelPatio"], grain=0.96, variation=0.17)
    tint(meshes, timber, data["deckSurface"], grain=1.52, variation=0.14)


def architecture(meshes, shell):
    brick_path = ROOT / "assets/landmarks/textures/brick"
    brick = scan("Ladybird painted industrial brick PBR", brick_path, "B0A58D", 0.62, 0.57)
    brick_dark = scan("Ladybird brick foundation PBR", brick_path, "8B7761", 0.78, 0.61)
    trim = material("Ladybird forest-painted frames PBR", "505647", 0.64)
    iron = material("Ladybird steel mullions PBR", "333A32", 0.54, metal=0.38)
    glazing = material("Ladybird lanai glazing PBR", "65776D", 0.42, metal=0.19)
    shade = material("Ladybird lanai interior recess", "4A4B3A", 0.88)
    roof = scan("Ladybird standing-seam roof PBR", "concrete", "B6B7AF", 0.60, 0.57)
    metal = material("Ladybird flashing PBR", "939086", 0.64, metal=0.32)

    points = shell["outer"]
    base, foot, top = (shell[n] for n in ("base", "foot", "top"))
    for a, b in zip(points, points[1:] + points[:1]):
        frame, length = kit["wall_frame"](a, b)
        outward_x = (a[1] - b[1]) / length
        patio_face = (a[0] + b[0]) / 2 > -99 and outward_x > -0.12
        meshes.box(brick, frame, length / 2, (foot + top) / 2, -0.035, length + 0.06, top - foot, 0.24)
        meshes.box(brick_dark, frame, length / 2, base + 0.27, 0.10, length, 0.78, 0.19)
        meshes.box(metal, frame, length / 2, top - 0.1, 0.06, length + 0.22, 0.18, 0.29)
        if not patio_face or length < 3.1:
            continue
        count = max(1, round(length / 2.74))
        bay = length / count
        for j in range(count):
            center = (j + 0.5) * bay
            opened = bay * 0.81
            meshes.box(trim, frame, center, base + 1.69, 0.16, opened + 0.16, 2.77, 0.19)
            meshes.box(shade, frame, center, base + 1.71, 0.267, opened, 2.54, 0.037)
            for k in range(3):
                pane = opened / 3
                offset = (k - 1) * pane
                meshes.box(glazing, frame, center + offset, base + 1.77, 0.30, pane - 0.052, 2.38, 0.025)
                meshes.box(iron, frame, center + offset - pane / 2, base + 1.71, 0.33, 0.057, 2.59, 0.047)
            for dy in (0.53, 1.48, 2.96):
                meshes.box(iron, frame, center, base + dy, 0.33, opened + 0.08, 0.063, 0.051)
            if max(a[1], b[1]) < 553:
                continue
            meshes.box(trim, frame, center, base + 5.57, 0.132, opened * 0.65, 1.34, 0.15)
            meshes.box(glazing, frame, center, base + 5.57, 0.218, opened * 0.61, 1.20, 0.029)
            meshes.box(iron, frame, center, base + 5.57, 0.251, 0.045, 1.22, 0.035)
        if length > 5.0:
            meshes.box(metal, frame, length * 0.5, base + 3.26, 0.73, length + 0.03, 0.16, 1.38)
            meshes.box(trim, frame, length * 0.5, base + 3.20, 1.40, length + 0.05, 0.13, 0.07)
    meshes.face(roof, [(x, top - 0.02, z) for x, z in points], [(x * 0.65, z * 0.65) for x, z in points])


def grove(meshes, data):
    canvas = [material(f"Ladybird ochre umbrella canvas {i} PBR", color, 0.83)
              for i, color in enumerate(("C49B43", "D7B153", "DCB65B"))]
    wood = scan("Ladybird weathered picnic wood PBR", "trail", "9D7C51", 0.64, 0.55)
    iron = material("Ladybird patio iron and cable PBR", "494B3A", 0.62, metal=0.31)
    fence = scan("Ladybird stained timber fence PBR", "trail", "645641", 0.74, 0.56)
    bulb = material("Ladybird lamp glass PBR", "E5CB98", 0.48, emission=0.14)
    for i, p in enumerate(data["umbrellas"]):
        origin = Vector(p)
        tip = origin + UP * 2.62
        meshes.bar(iron, origin + UP * 0.10, tip, 0.046)
        count = 8
        ring = [origin + Vector((1.34 * math.cos(j * math.tau / count), 2.17, 1.34 * math.sin(j * math.tau / count)))
                for j in range(count)]
        for j in range(count):
            a, b = ring[j], ring[(j + 1) % count]
            mat = canvas[(i + j % 2) % len(canvas)]
            meshes.face(mat, [tip, b, a], [(0.5, 0.98), (1, 0), (0, 0)])
            meshes.bar(iron, tip - UP * 0.028, a - UP * 0.018, 0.015)
        angle = 0.21 * i
        direction = Vector((math.cos(angle), 0, math.sin(angle)))
        across = UP.cross(direction)
        for height, span, depth, shift in ((0.76, 1.53, 0.73, 0), (0.46, 1.55, 0.25, -0.58), (0.46, 1.55, 0.25, 0.58)):
            center = origin + UP * height + across * shift
            meshes.bar(wood, center - direction * span / 2, center + direction * span / 2, 0.073, depth)
        for sign in (-1, 1):
            leg = origin + direction * (sign * 0.52)
            for side in (-1, 1):
                meshes.bar(iron, leg + across * (side * 0.62), leg + UP * 0.72 + across * (side * 0.27), 0.065)
    posts = list(map(Vector, data["patioLine"]))
    for i, p in enumerate(posts):
        meshes.bar(fence, p, p + UP * 1.04, 0.090)
        if i == 0:
            continue
        a = posts[i - 1]
        for height in (0.20, 0.76, 1.00):
            meshes.bar(fence, a + UP * height, p + UP * height, 0.06)
        if i % 2 == 0:
            continue
        middle = (a + p) / 2
        meshes.bar(bulb, middle + UP * 0.79, middle + UP * 0.94, 0.066)
    if len(posts) < 12:
        return
    lamps = [p for i, p in enumerate(posts) if i % 4 == 0]
    for i, p in enumerate(lamps):
        meshes.bar(iron, p + UP, p + UP * 3.68, 0.056)
        if i == 0:
            continue
        a = lamps[i - 1]
        previous = a + UP * 3.68
        for j in range(1, 13):
            t = j / 12
            q = a.lerp(p, t) + UP * (3.68 - 0.30 * math.sin(math.pi * t))
            meshes.bar(iron, previous, q, 0.014)
            if j % 3 == 1:
                meshes.bar(bulb, q - UP * 0.08, q - UP * 0.022, 0.052)
            previous = q


def planting(meshes, data):
    bark, branch, leaves, pale = kit["tree_materials"]()
    for mat in leaves:
        mat.node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"].default_value = 0.024
    for p in data["trees"]:
        kit["landscape_tree"](meshes, p, bark, branch, leaves, pale, RNG, density=19)
    grasses = [material(f"Trail_Ladybird blade color {i} PBR", color, 0.93, emission=0.024)
               for i, color in enumerate(("525D36", "687448", "778049", "909257"))]
    seeds = material("Trail_Ladybird grass seed heads PBR", "A49970", 0.91, emission=0.025)
    kit["blade_drifts"](meshes, data["grassSpots"], grasses, seeds)


def main():
    data = json.loads(check_output(["node", "scripts/inman-south-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    paving(meshes, data)
    architecture(meshes, data["shell"])
    grove(meshes, data)
    planting(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/inman-south/inman-south-pbr.glb")


if __name__ == "__main__":
    main()
