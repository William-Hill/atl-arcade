"""Bake Angier and Historic Fourth Ward Park with the shared Eastside PBR kit.

From the repo root:
  blender -b --factory-startup --python-exit-code 1 -P scripts/zones/eastside-zone-2/bake.py
Optional arguments after -- name packages to rebuild: west park gateway east.
"""
import json
from math import cos, hypot, pi, sin
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output
import sys

import bpy

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "assets/landmarks/eastside-zone-2"
kit = run_path(str(ROOT / "scripts/blender/ponce-trail.py"))
material = kit["material"]
wall_frame = kit["wall_frame"]
tint = kit["tint_surface"]


def image_scan(name, directory, color, strength, size=512):
    image = kit["tinted_scan"](directory / "color.jpg", name, color, strength)
    image.scale(size, size)
    image.pack()
    return image


def faced(name, color, directory, details=0.42, roughness=0.9):
    mat = material(name, color, roughness, emission=0.035)
    kit["albedo_map"](mat, image_scan(name, directory, color, details))
    # Keep the filtered shared normal map small in the streamed overlay.
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.load(str(directory / "normal.jpg"), check_existing=True)
    if image.size[0] > 512:
        image.scale(512, 512)
        image.pack()
    image.colorspace_settings.name = "Non-Color"
    tex.image = image
    normal = mat.node_tree.nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = 0.32
    mat.node_tree.links.new(tex.outputs["Color"], normal.inputs["Color"])
    mat.node_tree.links.new(normal.outputs["Normal"], mat.node_tree.nodes.get("Principled BSDF").inputs["Normal"])
    return mat


def finish_paving(meshes, data):
    ground = ROOT / "assets/ground"
    styles = {
        "concrete": (faced("Trail_Angier brushed pale concrete", "CFC8B7", ground / "concrete"), 0.78),
        "joint": (material("Trail_Angier control joints", "938D84", 0.94), 0.9),
        "brick": (faced("Trail_Clear Creek warm clay unit pavers", "9E6951", ROOT / "assets/landmarks/textures/brick", 0.72), 1.10),
        "tactile": (material("Trail_Angier ochre tactile panels", "CA9B55", 0.9), 0.85),
        "paint": (material("Trail_Angier warm white crossing", "F0EDE3", 0.9, emission=0.06), 0.78),
    }
    for channel, mesh in data["channels"].items():
        mat, grain = styles[channel]
        tint(meshes, mat, mesh, grain=grain, variation=0.08)


def steps(meshes, flights, concrete, steel):
    for stair in flights:
        path = stair["stations"]
        width = stair["width"]
        for index, (a, b) in enumerate(zip(path, path[1:])):
            dx = b[0] - a[0]
            dz = b[2] - a[2]
            if hypot(dx, dz) < 0.015:
                continue
            frame, length = wall_frame((a[0], a[2]), (b[0], b[2]))
            top = max(a[1], b[1]) + 0.08
            meshes.box(concrete, frame, length / 2, top - 0.17, 0, length + 0.045, 0.34, width)
            for side in [-1, 1]:
                offset = side * (width / 2 - 0.14)
                meshes.bar(steel, frame(0, a[1] + 0.92, offset), frame(length, b[1] + 0.92, offset), 0.042)
                if index % 5 == 0:
                    meshes.bar(steel, frame(0, a[1] + 0.12, offset), frame(0, a[1] + 0.92, offset), 0.047)


def rails(meshes, paths, steel):
    for deck in paths:
        for run in deck:
            for i, a in enumerate(run):
                x, y, z = a
                meshes.bar(steel, (x, y + 0.98, z), (x, y + 1.20, z), 0.036)
                if i == 0:
                    continue
                bx, by, bz = run[i - 1]
                meshes.bar(steel, (bx, by + 1.20, bz), (x, y + 1.20, z), 0.048)
                meshes.bar(steel, (bx, by + 1.08, bz), (x, y + 1.08, z), 0.018)


def shoreline(meshes, data):
    # Reflection bands, ripples and fountain spray are geometry and material.
    # The water has a small seeded normal texture. It uses no photo pixels.
    water = material("Trail_Clear Creek water", "385F59", 0.33, metal=0.19, emission=0.045)
    size = 96
    normal = bpy.data.images.new("Clear Creek tileable ripple normal", width=size, height=size, alpha=False)
    normal.colorspace_settings.name = "Non-Color"
    values = []
    for j in range(size):
        v = j * 2 * pi / size
        for i in range(size):
            u = i * 2 * pi / size
            values.extend((0.50 + 0.085 * cos(3 * u + 2 * v) + 0.03 * cos(6 * u - 4 * v),
                           0.50 + 0.09 * sin(2 * u - 3 * v) + 0.04 * cos(4 * u + 5 * v), 0.98, 1))
    normal.pixels.foreach_set(values)
    normal.pack()
    tex = water.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = normal
    bump = water.node_tree.nodes.new("ShaderNodeNormalMap")
    bump.inputs["Strength"].default_value = 0.12
    water.node_tree.links.new(tex.outputs["Color"], bump.inputs["Color"])
    water.node_tree.links.new(bump.outputs["Normal"], water.node_tree.nodes.get("Principled BSDF").inputs["Normal"])
    tint(meshes, water, data["water"], grain=0.13, variation=0.24)
    bed = faced("Trail_Clear Creek wet slate gravel", "676854", ROOT / "assets/ground/concrete", 0.74)
    tint(meshes, bed, data["wetBank"], grain=0.54, variation=0.34)
    seep = [material(f"Landscape_Grass_Clear_Creek_{index}", color, 0.92, emission=0.04)
            for index, color in enumerate(("687249", "7A824E", "7B8559", "9C965A"))]
    seeds = material("Landscape_Grass_Clear_Creek_seed_heads", "AD9B63", 0.94)
    kit["blade_drifts"](meshes, data["reeds"], seep, seeds)
    stone = faced("Clear Creek muted granite coping", "AAA298", ROOT / "assets/ground/concrete", 0.72)
    tint(meshes, stone, data["coping"], grain=0.63, variation=0.20)
    shelf = material("Clear Creek stone-faced bank blocks", "9B8D7A", 0.95)
    edge = material("Clear Creek stone cap", "B7AEA0", 0.87)
    steel = material("Clear Creek stainless cable guards", "626D6C", 0.52, metal=0.42)
    rails(meshes, data["deckRails"], steel)

    # Broad amphitheater terraces at the south end. The path and staircase
    # continue at each end of each tier. The bank geometry uses the DEM.
    for y, z, rx in [(7.25, -350.0, 13.0), (7.55, -346.7, 15.4), (7.84, -343.2, 18.4)]:
        points = [(-167 + rx * sin(i * 0.09), y, z + 3.0 * cos(i * 0.12)) for i in range(-12, 13)]
        for a, b in zip(points, points[1:]):
            frame, length = wall_frame((a[0], a[2]), (b[0], b[2]))
            meshes.box(shelf, frame, length / 2, y - 0.38, 0, length + 0.025, 0.72, 0.78)
            meshes.box(edge, frame, length / 2, y, 0, length + 0.035, 0.16, 0.89)

    # Low stone cheeks frame the north fountain channel and south terraces.
    for index, (a, b) in enumerate(zip(data["bank"], data["bank"][1:])):
        if not (-495 < a[2] < -482 or -367 < a[2] < -360):
            continue
        frame, length = wall_frame((a[0], a[2]), (b[0], b[2]))
        top = (a[1] + b[1]) * 0.5 + 0.33
        meshes.box(shelf, frame, length / 2, top - 0.28, 0.15, length - 0.025, 0.56, 0.54)
        if index % 2 == 0:
            meshes.box(edge, frame, length / 2, top + 0.02, 0.15, length - 0.016, 0.09, 0.57)

    fountain = material("Trail_Clear Creek fountain droplets", "BCD9D6", 0.29, emission=0.16)
    ripple = material("Trail_Clear Creek fountain rings", "80A8A2", 0.25, metal=0.21)
    rng = Random(24)
    x, y, z = -168.45, data["water"]["positions"][1] + 0.045, -477.5
    for plume in range(28):
        bearing = plume * 2 * pi / 28
        reach = rng.uniform(0.65, 2.4)
        rise = rng.uniform(0.55, 1.85) + 1.7 * (1 - reach / 2.5)
        points = [(x + reach * t * cos(bearing), y + 4 * rise * t * (1 - t),
                   z + reach * t * sin(bearing)) for t in (i / 12 for i in range(13))]
        for i, (a, b) in enumerate(zip(points, points[1:])):
            if i not in (5, 8, 11) or plume % 3 == 0:
                meshes.bar(fountain, a, b, 0.012 + 0.011 * (1 - i / 12))
    for radius in (1.1, 2.02, 2.57, 3.1, 4.05):
        ring = [(x + radius * cos(i * pi / 25), y - 0.015, z + radius * sin(i * pi / 25)) for i in range(51)]
        for i, (a, b) in enumerate(zip(ring, ring[1:])):
            if i % 9 < 7:
                meshes.bar(ripple, a, b, 0.012, 0.023)


def plantings(meshes, data):
    mats = [material(f"Landscape_Grass_Angier_{i}", color, 0.94, emission=0.075)
            for i, color in enumerate(("657745", "798650", "8D9455", "A1A064", "5D744D"))]
    seeds = material("Landscape_Grass_Angier_Seedheads", "BAA56E", 0.94, emission=0.095)
    kit["blade_drifts"](meshes, data["plants"], mats, seeds)
    pole = material("Landscape_Lamp_Angier graphite", "3A4843", 0.69, metal=0.27)
    lens = material("Landscape_Lamp_Angier frosted lens", "DDD1AF", 0.51, emission=0.18)
    for x, y, z in data["lamps"]:
        meshes.bar(pole, (x, y, z), (x, y + 3.12, z), 0.095)
        meshes.bar(pole, (x, y + 3.08, z), (x + 0.30, y + 3.08, z), 0.079)
        meshes.bar(lens, (x + 0.1, y + 3.045, z), (x + 0.34, y + 3.045, z), 0.061)


def public_frontage(meshes, data, concrete, category):
    brick = category == "factory"
    color = "B59A76" if brick else "D0C7B8"
    texture = ROOT / ("assets/landmarks/textures/brick" if brick else "assets/ground/concrete")
    masonry = faced(f"Angier {category} street frontage", color, texture, 0.58)
    steel = material(f"Angier {category} charcoal frames", "434644", 0.68, metal=0.20)
    glazing = [material(f"Angier {category} glass {i}", hue, 0.37, metal=0.14, emission=0.095)
               for i, hue in enumerate(("6A7A7C", "788686", "687876", "8A9188"))]
    timber = material(f"Angier {category} finish timber", "996D48", 0.85)

    for index, side in enumerate(data["facade"]):
        frame, span = wall_frame(side["a"], side["b"])
        foot = min(point[1] for point in side["contact"])
        base = data["base"]
        top = data["top"] - 0.17 if category in ("brewery", "factory") else base + 6.1
        # Keep the original roof, upper courses and the existing trail side.
        meshes.box(masonry, frame, span / 2, (foot + top) / 2, 0.39, span - 0.055, top - foot, 0.72)
        bays = max(2, round(span / (4.25 if brick else 4.65)))
        bay = span / bays
        for i in range(bays):
            x = (i + 0.5) * bay
            floor = 3.7 if brick else 3.55
            courses = max(1, round((top - base) / floor))
            for story in range(courses):
                y = base + (story + 0.50) * (top - base) / courses
                kit["factory_window"](meshes, frame, x, y, bay * 0.73, 2.60 if brick else 2.47,
                                      0.81, steel, glazing, 4, 3 if brick else 2)
                meshes.box(concrete, frame, x, y - 1.32, 0.85, bay * 0.80, 0.105, 0.29)
            meshes.box(concrete if brick else steel, frame, i * bay + 0.05, (base + top) / 2, 0.78, 0.30, top - base, 0.31)
        meshes.box(concrete, frame, span / 2, top, 0.82, span, 0.18, 0.41)

        if category == "brewery" and index == 1:
            for i in range(9):
                x = span * 0.48 + i * 0.19
                meshes.box(timber, frame, x, base + 3.25, 0.92, 0.15, 5.28, 0.13)
            meshes.box(steel, frame, span / 2, base + 3.43, 1.13, span - 0.45, 0.24, 1.17)
            facing = [end - start for end, start in zip(frame(0, 0, 1), frame(0, 0, 0))]
            kit["sign"]("NEW REALM", frame(span / 2, base + 3.95, 1.05), 0.39, steel, facing)
        if brick and index == 0:
            # The south entrance has the limestone vertical surround and
            # industrial dark sash visible on the Ralph McGill frontage.
            for side in [-1, 1]:
                meshes.box(concrete, frame, span * 0.55 + side * 1.33, base + 3.53, 1.11, 0.32, 7.04, 0.55)
                meshes.box(glazing[0], frame, span * 0.55 + side * 1.74, base + 3.60, 1.04, 0.29, 6.35, 0.18)
            meshes.box(steel, frame, span * 0.55, base + 2.03, 0.96, 2.28, 4.06, 0.14)
            kit["factory_window"](meshes, frame, span * 0.55, base + 2.13, 1.98, 3.78, 1.04,
                                  steel, glazing, 2, 5)


def sign_at_gateway(meshes, ground):
    board = material("Angier park slate wayfinding", "344641", 0.82)
    letters = material("Angier park ivory wayfinding", "EBEBDB", 0.73, emission=0.10)
    x, y, z = (12.1, ground, -494.95)
    frame, length = wall_frame((x, z + 1), (x, z - 1))
    for offset in (-0.67, 0.67):
        meshes.box(board, frame, length / 2 + offset, y + 0.72, 0, 0.08, 1.44, 0.1)
    meshes.box(board, frame, length / 2, y + 1.28, 0, 1.72, 0.68, 0.09)
    kit["sign"]("HISTORIC", (x + 0.052, y + 1.46, z), 0.13, letters, (1, 0, 0))
    kit["sign"]("FOURTH WARD PARK", (x + 0.052, y + 1.22, z), 0.135, letters, (1, 0, 0))


def bake(name, data):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    meshes = kit["Meshes"]()
    finish_paving(meshes, data)
    concrete = faced("Angier architectural cast concrete", "BDB5A7", ROOT / "assets/ground/concrete")
    if name == "park":
        shoreline(meshes, data)
    if "plants" in data:
        plantings(meshes, data)
    if "stairs" in data:
        steps(meshes, data["stairs"], concrete, material("Angier dark galvanized stair rails", "475451", 0.54, metal=0.20))
    if "brewery" in data:
        public_frontage(meshes, data["brewery"], concrete, "brewery")
        for office in data["offices"]:
            public_frontage(meshes, office, concrete, "office")
        sign_at_gateway(meshes, data["signY"])
    if "factory" in data:
        public_frontage(meshes, data["factory"], concrete, "factory")
    kit["export_glb"](meshes, OUT / f"{name}.glb")


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/zones/eastside-zone-2/geometry.mjs"], cwd=ROOT))
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else data
    for name in names:
        bake(name, data[name])
