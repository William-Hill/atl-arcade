"""Bake the two Eastside zone 1 assets and pack their editable Blender files."""

import json
import math
from pathlib import Path
from runpy import run_path
from subprocess import check_output

import bpy

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "assets/landmarks/eastside-zone-1"
kit = run_path(str(ROOT / "scripts/blender/ponce-trail.py"))
material = kit["material"]
wall_frame = kit["wall_frame"]


def brushed(name, color):
    mat = material(name, color, 0.87, emission=0.03)
    directory = ROOT / "assets/ground/concrete"
    scan = kit["tinted_scan"](directory / "color.jpg", name, color, 0.43)
    scan.scale(512, 512)
    scan.pack()
    kit["albedo_map"](mat, scan)
    kit["normal_map"](mat, directory / "normal.jpg", 0.24)
    return mat


def street_surfaces(meshes, surfaces, bridges=(), paint=None):
    concrete = brushed("Trail_Zone1 pale brushed concrete", "C5BFB3")
    joints = material("Trail_Zone1 recessed control joints", "888079", 0.93)
    warning = material("Trail_Zone1 ochre detectable warnings", "C19656", 0.92, emission=0.07)
    kit["tint_surface"](meshes, concrete, surfaces["slabs"], grain=0.67, variation=0.10)
    kit["tint_surface"](meshes, joints, surfaces["joints"], grain=0.67, variation=0.10)
    kit["tint_surface"](meshes, warning, surfaces["warning"], grain=0.95, variation=0.08)
    for bridge in bridges:
        kit["tint_surface"](meshes, concrete, bridge["slabs"], grain=0.67, variation=0.085)
        kit["tint_surface"](meshes, joints, bridge["joints"], grain=0.67, variation=0.10)
    if paint:
        stripe = material("Trail_Zone1 worn pedestrian paint", "EBE7D7", 0.91)
        kit["tint_surface"](meshes, stripe, paint, grain=0.86, variation=0.075)


def north_bridge(meshes, data):
    cap = material("North Avenue limestone-cast cap", "BFB9A9", 0.88)
    galvanized = material("North Avenue galvanized steel", "7B817B", 0.59, metal=0.27)
    granite = [material(f"North Avenue granite {index}", color, 0.9)
               for index, color in enumerate(("8E8478", "A39A8A", "918E81", "ACA18F"))]
    for bridge in data["bridges"]:
        for edge in bridge["guard"]:
            for a, b in zip(edge, edge[1:]):
                ax, ay, az = a
                bx, by, bz = b
                low, high = (ax, ay + 1.015, az), (bx, by + 1.015, bz)
                meshes.bar(cap, low, high, 0.07, 0.28)
                meshes.bar(galvanized, (ax, ay + 1.19, az), (bx, by + 1.19, bz), 0.047)
                meshes.bar(galvanized, low, (ax, ay + 1.19, az), 0.051)
            x, y, z = edge[-1]
            meshes.bar(galvanized, (x, y + 1.015, z), (x, y + 1.19, z), 0.051)
    for abutment in data["abutments"]:
        x, z = abutment["center"]
        nx, nz = abutment["across"]
        width = abutment["width"]
        y0, y1 = abutment["bottom"], abutment["top"]
        frame, _ = wall_frame((x, z), (x + nx, z + nz))
        meshes.box(cap, frame, 0, y1, 0, width + 0.12, 0.25, 0.75)
        count = max(1, math.ceil((y1 - y0) / 0.29))
        rows = (y1 - y0) / count
        for row in range(count):
            span = width / 7
            for column in range(7):
                y = y0 + (row + 0.5) * rows
                offset = -width / 2 + (column + 0.5) * span
                stone = granite[(3 * row + column) % len(granite)]
                meshes.box(stone, frame, offset, y, 0, span - 0.016, rows - 0.014, 0.63)


def exterior_edges(building):
    ring = building["outer"]
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))
    if area > 0:
        ring = ring[::-1]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        yield a, b, *wall_frame(a, b)


def pane(meshes, frame, x, y, depth, width, height, surround, glass, divisions):
    meshes.box(surround, frame, x, y, depth, width, height, 0.13)
    clear_width = (width - 0.17) / divisions
    for i in range(divisions):
        column = x - width / 2 + 0.085 + (i + 0.5) * clear_width
        meshes.box(glass[(i + divisions) % len(glass)], frame, column, y, depth + 0.075,
                   clear_width - 0.055, height - 0.16, 0.035)


def market_frontage(meshes, building):
    concrete = brushed("725 Ponce street-facing cast-in-place concrete", "ACA79B")
    frame_metal = material("725 Ponce storefront dark bronze", "3E4242", 0.55, metal=0.22)
    glass = [material(f"725 Ponce street glass {index}", color, 0.36, metal=0.16, emission=0.12)
             for index, color in enumerate(("5F717D", "79888A", "6A7B83"))]
    for a, b, frame, length in exterior_edges(building):
        # Dress the North Avenue return and Ford Place elevation. The porch
        # side keeps the original 725 Ponce trail facade.
        if min(a[1], b[1]) < -730 and min(a[0], b[0]) < 0:
            continue
        base = building["base"]
        meshes.box(concrete, frame, length / 2, (building["foot"] + building["top"]) / 2,
                   0.10, length, building["top"] - building["foot"], 0.29)
        bays = max(1, round(length / 4.5))
        width = length / bays
        for i in range(bays):
            x = (i + 0.5) * width
            if max(a[1], b[1]) - min(a[1], b[1]) < 9 and 2 <= i < bays - 2:
                pane(meshes, frame, x, base + 2.14, 0.3, width - 0.36, 2.89, frame_metal, glass, 3)
                meshes.box(frame_metal, frame, x, base + 3.86, 0.55, width - 0.13, 0.15, 0.95)
            else:
                meshes.box(frame_metal, frame, x, base + 3.4, 0.27, width - 0.56, 0.47, 0.055)
        meshes.box(concrete, frame, length / 2, building["top"] - 0.13, 0.23, length, 0.28, 0.66)


def excelsior_street(meshes, buildings):
    mortar = material("Excelsior street-side lime mortar", "ABA294", 0.94)
    stone = [material(f"Excelsior street-side rubble {index}", color, 0.95)
             for index, color in enumerate(("827C6E", "A09787", "95836E", "B0A28C", "9D958B"))]
    casing = material("Excelsior street-side industrial sash", "474843", 0.6, metal=0.15)
    glazing = [material("Excelsior street-side industrial glass", "727F7F", 0.39, metal=0.1)]
    for building in buildings:
        for a, b, frame, length in exterior_edges(building):
            # North elevation only. The separate prior study owns the trail
            # side and continues across the Angier boundary.
            if length < 7 or max(a[1], b[1]) > -675 or frame(length / 2, 0, 1)[2] >= (a[1] + b[1]) / 2 - 0.3:
                continue
            base = building["base"]
            head = min(building["top"] - 0.2, base + 5.3)
            lift = head - building["foot"]
            meshes.box(mortar, frame, length / 2, building["foot"] + lift / 2, 0.085, length, lift, 0.24)
            rows = max(1, round(lift / 0.42))
            cols = max(1, round(length / 0.88))
            for row in range(rows):
                y = building["foot"] + (row + 0.5) * lift / rows
                for col in range(cols):
                    x = (col + 0.5) * length / cols
                    tone = stone[(3 * row + col * 7 + row // 3) % len(stone)]
                    meshes.box(tone, frame, x, y, 0.215, length / cols - 0.034, lift / rows - 0.035, 0.07)
            bays = max(1, round(length / 4.0))
            for i in range(bays):
                x = (i + 0.5) * length / bays
                pane(meshes, frame, x, base + 2.29, 0.30, min(1.55, length / bays - 0.18), 2.05, casing, glazing, 3)


def mass_timber(meshes, building):
    zinc = material("619 Ponce weathering zinc", "686E71", 0.64, metal=0.29)
    trim = material("619 Ponce graphite profiles", "424A50", 0.59, metal=0.28)
    pine = material("619 Ponce exposed pine", "B88858", 0.82)
    ash = material("619 Ponce sunshade and retail portal", "D1C5AF", 0.81)
    glass = [material(f"619 Ponce storefront glass {i}", color, 0.33, metal=0.17, emission=0.10)
             for i, color in enumerate(("617783", "879DA9", "758C9A"))]
    for a, b, frame, length in exterior_edges(building):
        base = building["base"]
        podium = 5.45
        stories = (building["top"] - base - podium) / 3
        meshes.box(zinc, frame, length / 2, (building["foot"] + building["top"]) / 2,
                   0.11, length, building["top"] - building["foot"], 0.28)
        count = round(length / 4.4)
        width = length / count
        for i in range(count):
            x = (i + 0.5) * width
            meshes.box(pine, frame, x - width / 2 + 0.14, base + podium / 2, 0.32, 0.41, podium, 0.46)
            pane(meshes, frame, x, base + 2.18, 0.31, width - 0.41, 3.65, trim, glass, 3)
            for storey in range(3):
                y = base + podium + (storey + 0.51) * stories
                pane(meshes, frame, x, y, 0.29, width - 0.42, stories - 0.48, trim, glass, 3)
                for step in range(4):
                    meshes.box(ash, frame, x, y - 0.22 + 0.13 * step, 0.53, width - 0.58, 0.033, 0.39)
        for floor in range(4):
            meshes.box(trim, frame, length / 2, base + podium + floor * stories - 0.16,
                       0.33, length, 0.20, 0.46)
        if max(a[1], b[1]) < -940:
            # The pale gabled portal on the public Ponce facade.
            x = length * 0.23
            y = base + 0.30
            left, right, peak = -3.0, 3.0, 5.2
            for p, q in zip([(left, 0), (left, 3.8), (0, peak), (right, 3.8)],
                            [(left, 3.8), (0, peak), (right, 3.8), (right, 0)]):
                meshes.bar(ash, frame(x + p[0], y + p[1], 0.8), frame(x + q[0], y + q[1], 0.8), 0.27, 0.74)
            meshes.box(ash, frame, length * 0.61, base + 4.62, 0.37, length * 0.55, 0.82, 0.3)
            kit["sign"]("POTTERY BARN", frame(length * 0.61, base + 4.64, 0.54), 0.56, trim,
                        (-(b[1] - a[1]) / length, 0, (b[0] - a[0]) / length))


def bake():
    data = json.loads(check_output(["node", "scripts/zones/eastside-zone-1/geometry.mjs"], cwd=ROOT))
    for key in ("north", "ponce"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        meshes = kit["Meshes"]()
        config = data[key]
        street_surfaces(meshes, config["surfaces"], config.get("bridges", ()), config.get("paint"))
        if key == "north":
            north_bridge(meshes, config)
            market_frontage(meshes, config["grocery"])
            excelsior_street(meshes, config["mill"])
        else:
            mass_timber(meshes, config["timber"])
        kit["export_glb"](meshes, OUT / f"{key}-approaches.glb")
        bpy.ops.file.pack_all()
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT / f"{key}-approaches.blend"), compress=True)


if __name__ == "__main__":
    bake()
