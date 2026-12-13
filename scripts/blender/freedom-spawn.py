"""Bake the Freedom Parkway spawn art from the Eastside Trail level."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

from mathutils import Vector


kit = run_path(str(Path(__file__).with_name("ponce-trail.py")))
ROOT = kit["ROOT"]
Meshes = kit["Meshes"]
material = kit["material"]
wall_frame = kit["wall_frame"]
sign = kit["sign"]


def scanned(name, source, color, strength, glow=0):
    mat = material(name, color, 0.89, emission=glow)
    folder = ROOT / "assets/ground" / source
    kit["albedo_map"](mat, kit["tinted_scan"](folder / "color.jpg", name, color, 0.54))
    kit["normal_map"](mat, folder / "normal.jpg", strength)
    return mat


def vertical(meshes, mat, point, low, high, width, depth=None):
    if high <= low:
        return
    x, _, z = point
    frame, _ = wall_frame((x, z), (x + 1, z))
    meshes.box(mat, frame, 0, (low + high) / 2, 0, width, high - low, depth or width)


def offset(point, y):
    return Vector(point) + Vector((0, y, 0))


def ribbon_bar(meshes, mat, points, drop, width, depth):
    for a, b in zip(points, points[1:]):
        meshes.bar(mat, offset(a, drop), offset(b, drop), width, depth)


def bridge_details(meshes, bridges, concrete, trim, shadow, steel):
    for bridge in bridges:
        road = bridge["kind"] == "street"
        for side in bridge["fascia"]:
            ribbon_bar(meshes, concrete, side, 0.40, 0.98, 0.11)
            ribbon_bar(meshes, trim, side, -0.10, 0.14, 0.15)
            ribbon_bar(meshes, shadow, side, 0.09, 0.055, 0.13)
            if road:
                for p in side[2:-2:4]:
                    vertical(meshes, shadow, p, p[1] + 0.12, p[1] + 0.78, 0.018, 0.025)
        for beam in bridge["girders"]:
            ribbon_bar(meshes, shadow, beam, -0.112, 0.23, 0.58 if road else 0.37)
            ribbon_bar(meshes, concrete, beam, -0.36 if road else -0.24, 0.56 if road else 0.38, 0.32)
            ribbon_bar(meshes, trim, beam, -0.62 if road else -0.44, 0.17, 0.62 if road else 0.41)
        for pier in bridge["piers"]:
            meshes.bar(concrete, offset(pier["cap"][0], -0.87), offset(pier["cap"][1], -0.87), 0.94, 1.13)
            meshes.bar(trim, offset(pier["cap"][0], -1.35), offset(pier["cap"][1], -1.35), 0.07, 1.18)
            for column in pier["columns"]:
                foot, soffit = column["foot"], column["soffit"]
                ground = foot[1]
                if soffit - ground < 1.92:
                    continue
                vertical(meshes, shadow, foot, ground - 0.13, ground + 0.19, 1.11 if road else 0.91)
                vertical(meshes, concrete, foot, ground + 0.10, soffit - 0.93, 0.80 if road else 0.64)
                vertical(meshes, trim, foot, soffit - 1.48, soffit - 1.05, 0.94 if road else 0.78)
                vertical(meshes, steel, foot, soffit - 0.62, soffit - 0.52, 0.61, 0.52)


def painted_panel(meshes, frame, x, low, width, height, palette, charge):
    """Make original painted shapes for the container wall."""
    y = low + height / 2
    ground, accent, bright = palette
    meshes.box(ground, frame, x, y, 1.245, width, height, 0.022)
    for k in range(7):
        start = x - width / 2 + (k + 0.23) * width / 7
        reach = width / 7
        verts = [frame(start, low + height * 0.16, 1.26),
                 frame(start + reach * 0.62, low + height * 0.16, 1.26),
                 frame(start + reach * 0.99, low + height * 0.88, 1.26),
                 frame(start + reach * 0.37, low + height * 0.88, 1.26)]
        meshes.face(accent if (k + charge) % 3 else bright, verts, [(0, 0), (1, 0), (1, 1), (0, 1)])


def market_stall(meshes, point, offset_index, palette, materials):
    x, y, z = point
    frame, _ = wall_frame((x, z), (x, z - 1))
    steel, ink, ivory, timber, glass, vermilion, pale, black = materials
    shell, _, _ = palette
    length, height, width = 6.06, 2.59, 2.44
    base = y + 0.045
    meshes.box(shell, frame, 0, base + height / 2, 0, length, height, width)
    for end in (-1, 1):
        for side in (-1, 1):
            meshes.box(steel, frame, end * 3.01, base + height / 2, side * 1.211, 0.105, height + 0.10, 0.10)
            meshes.box(steel, frame, 0, base + (0.05 if end < 0 else height - 0.01), side * 1.215, length + 0.05, 0.11, 0.10)
    for i in range(36):
        t = -2.92 + i * 0.167
        for side in (-1, 1):
            if side > 0 and -1.51 < t < 1.95:
                continue
            meshes.box(palette[1] if i % 9 == 0 else shell, frame, t, base + 1.31, side * 1.232, 0.049, 2.32, 0.037)
    for a, length_panel in [(-2.22, 1.38), (2.47, 0.88)]:
        painted_panel(meshes, frame, a, base + 0.18, length_panel, 2.18, palette, offset_index)
    painted_panel(meshes, frame, 0.18, base + 0.18, 3.33, 0.81, palette, offset_index + 1)
    painted_panel(meshes, frame, 0.19, base + 2.12, 3.41, 0.28, palette, offset_index + 1)
    meshes.box(ink, frame, 0.19, base + 1.56, 1.256, 3.52, 1.16, 0.045)
    meshes.box(glass, frame, 0.23, base + 1.57, 1.287, 3.28, 0.99, 0.02)
    for i in range(5):
        meshes.box(ivory, frame, -1.43 + i * 0.82, base + 1.58, 1.319, 0.051, 1.07, 0.055)
    for h in (1.055, 1.55, 2.085):
        meshes.box(ivory, frame, 0.20, base + h, 1.314, 3.42, 0.047, 0.055)
    meshes.box(timber, frame, 0.21, base + 1.035, 1.45, 3.56, 0.085, 0.43)
    for pos, h, scale in ((-1.19, 1.38, 0.32), (-0.75, 1.27, 0.17), (0.81, 1.31, 0.23)):
        meshes.box(ivory, frame, pos, base + h, 1.334, scale, 0.20, 0.02)
    for post in (-2.87, 0, 2.87):
        meshes.box(steel, frame, post, base + 2.79, 1.16, 0.048, 0.55, 0.048)
    meshes.box(black, frame, 0, base + 3.009, 1.183, 5.84, 0.64, 0.074)
    meshes.box(vermilion, frame, -1.07, base + 3.009, 1.227, 3.50, 0.563, 0.02)
    meshes.box(pale, frame, 1.81, base + 3.009, 1.227, 1.99, 0.563, 0.02)
    sign("Marketplace", frame(-1.05, base + 3.075, 1.253), 0.345, ivory, (1, 0, 0))
    sign("FREEDOM PKWY", frame(-1.14, base + 2.84, 1.254), 0.14, ivory, (1, 0, 0))
    sign("MARKET KITCHEN" if offset_index else "LOCAL FOOD", frame(1.83, base + 2.999, 1.253), 0.13, ink, (1, 0, 0))
    for side in (-1, 1):
        s = side * 2.87
        meshes.bar(steel, frame(s, base + 3.33, 1.18), frame(s, base + 2.67, -1.14), 0.045)


def market_tent(meshes, point, width, fabric, seam, frame_mat):
    x, y, z = point
    corners = [(x + dx * width, y + 2.08, z + dz * width)
               for dx, dz in [(-0.5, -0.5), (-0.5, 0.5), (0.5, 0.5), (0.5, -0.5)]]
    peak = (x, y + 2.84, z)
    for i, point in enumerate(corners):
        next_point = corners[(i + 1) % len(corners)]
        meshes.face(fabric, [next_point, point, peak], [(0, 0), (1, 0), (0.5, 1)])
        meshes.face(fabric, [point, next_point, peak], [(0, 0), (1, 0), (0.5, 1)])
        meshes.bar(seam, point, next_point, 0.165, 0.052)
        meshes.bar(seam, point, peak, 0.025)
        vertical(meshes, frame_mat, point, y, y + 2.08, 0.047)


def plaza_furniture(meshes, data, materials):
    steel, ink, ivory, timber, glass, vermilion, pale, black = materials
    tent_mat = material("Marketplace ochre canopy fabric", "E8AF38", 0.85, emission=0.14)
    tent_seam = material("Marketplace ochre canopy seams", "B37B22", 0.86, emission=0.08)
    for p in data["tents"]:
        market_tent(meshes, p, 3.20, tent_mat, tent_seam, ivory)
    for x, y, z in data["tables"]:
        frame, _ = wall_frame((x, z), (x + 1, z))
        meshes.box(vermilion, frame, 0, y + 0.99, 0, 0.82, 0.065, 0.74)
        vertical(meshes, steel, (x, y, z), y + 0.06, y + 0.97, 0.11)
        meshes.box(steel, frame, 0, y + 0.05, 0, 0.56, 0.058, 0.51)
    for x, y, z in data["bins"]:
        vertical(meshes, ink, (x, y, z), y, y + 0.82, 0.48)
        vertical(meshes, steel, (x, y, z), y + 0.78, y + 0.87, 0.51)
        for i in range(4):
            vertical(meshes, steel, (x + 0.25, y, z - 0.18 + i * 0.12), y + 0.09, y + 0.77, 0.022)
    lens = material("Underpass warm fixture", "F2D29C", 0.62, emission=0.72)
    for x, y, z in data["lights"]:
        vertical(meshes, steel, (x, y, z), y, y + 3.55, 0.103)
        meshes.bar(steel, (x, y + 3.52, z), (x + 0.52, y + 3.52, z), 0.08)
        meshes.bar(lens, (x + 0.50, y + 3.49, z), (x + 0.74, y + 3.49, z), 0.051, 0.14)
    for x, y, z in data["bicycleRacks"]:
        path = [(x + 0.28 * math.cos(i * math.pi / 7), y + 0.57 + 0.23 * math.sin(i * math.pi / 7), z) for i in range(8)]
        path = [(path[0][0], y, z), *path, (path[-1][0], y, z)]
        ribbon_bar(meshes, steel, path, 0, 0.052, 0.052)
    for i, (x, y, z) in enumerate(data["waysigns"]):
        frame, _ = wall_frame((x, z), (x + 1, z))
        vertical(meshes, steel, (x, y, z), y - 0.14, y + 1.98, 0.083)
        meshes.box(ink, frame, 0, y + 1.77, 0, 0.95, 0.41, 0.065)
        sign("MARKETPLACE" if i == 0 else "FREEDOM PARK", frame(0, y + 1.81, -0.045), 0.124, ivory, (0, 0, -1))
        sign("AT THE BRIDGE" if i == 0 else "TRAIL", frame(0, y + 1.66, -0.045), 0.091, ivory, (0, 0, -1))


def bake(data):
    kit["clear_objects"]()
    meshes = Meshes()
    pavement = scanned("Trail_Freedom scored concrete", "concrete", "BFBDB2", 0.42, 0.11)
    gravel = scanned("Trail_Freedom gravel apron", "trail", "ABA48F", 0.67, 0.15)
    seam = material("Trail_Freedom contraction joints", "827E72", 0.94, emission=0.10)
    kit["tint_surface"](meshes, seam, data["base"], grain=0.5, variation=0.08)
    for i, slab in enumerate(data["slabs"]):
        kit["tint_surface"](meshes, pavement, slab, grain=0.74, variation=0.11, pour=0.018 * (1 + math.sin(i * 1.72)))
    for area in [*data["shoulders"], data["plaza"], data["gravelApron"]]:
        kit["tint_surface"](meshes, gravel, area, grain=1.22, variation=0.18)

    grasses = [material(f"Freedom grasses {i}", c, 0.96, emission=0.14)
               for i, c in enumerate(("648145", "84944B", "A4A764"))]
    kit["blade_drifts"](meshes, data["plants"], grasses, material("Freedom seed heads", "C4AE72", 0.89, emission=0.19))

    concrete = scanned("Freedom abutments and girders", "concrete", "ACA798", 0.28, 0.095)
    shadow = material("Freedom concrete joints", "7B776A", 0.96, emission=0.075)
    trim = material("Freedom beam flanges", "BBB3A0", 0.90, emission=0.09)
    steel = material("Freedom steel frames", "3E4542", 0.73, 0.23, 0.05)
    bridge_details(meshes, data["bridges"], concrete, trim, shadow, steel)

    materials = (steel, material("Market painted lettering board", "223C40", 0.88, emission=0.11),
                 material("Market cream trim", "F2E8D2", 0.77, emission=0.26),
                 material("Market varnished counter", "8B603D", 0.65, emission=0.14),
                 material("Market shaded windows", "575F55", 0.44, 0.14, 0.21),
                 material("Market vermilion enamel", "BF482D", 0.82, emission=0.22),
                 material("Market warm pale sign", "E3C58F", 0.88, emission=0.17),
                 material("Market dark sign back", "272824", 0.79, emission=0.08))
    for i, (point, colors) in enumerate(zip(data["furniture"]["stalls"],
                                      [("257B76", "CE5775", "F0AE48"), ("2F5280", "44A1A0", "E6AD3C")])):
        palette = [material(f"Market stall {i + 1} paint {j + 1}", color, 0.84, emission=0.18)
                   for j, color in enumerate(colors)]
        market_stall(meshes, point, i, palette, materials)
    plaza_furniture(meshes, data["furniture"], materials)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/freedom-spawn/freedom-spawn.glb")


if __name__ == "__main__":
    bake(json.loads(check_output(["node", "scripts/freedom-spawn-geometry.mjs"], cwd=ROOT)))
