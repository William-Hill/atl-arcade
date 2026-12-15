"""Bake the Highland Avenue PBR overpass and its Eastside Trail approaches."""

import json
import math
from pathlib import Path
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
    concrete = scan("Trail_Highland scored trail concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    sidewalk = scan("Trail_Highland sidewalk concrete PBR", "concrete", "C0BBB0", 0.56, 0.55)
    asphalt = scan("Trail_Highland roadway asphalt PBR", "asphalt", "75736F", 0.85, 0.65)
    shoulders = scan("Trail_Highland fine aggregate PBR", "trail", "908574", 0.69, 0.62)
    earth = scan("Trail_Highland planted bank PBR", "grass", "788153", 0.83, 0.54)
    kit["surface_alpha"](earth)
    recess = material("Trail_Highland recessed joints", "80776B", 0.94)
    center_cut = material("Trail_Highland center sawcut", "80776B", 0.94)

    # The recess lies under the slabs. The center line sits on top.
    # Different materials keep them in separate meshes during the bake.
    tint(meshes, recess, data["seam"], grain=0.75, variation=0.039)
    tint(meshes, center_cut, data["sawcut"], grain=1.3, variation=0.10)
    for i, slab in enumerate(data["slabs"]):
        tint(meshes, concrete, slab, grain=0.74, variation=0.085, pour=0.019 * (1 + math.sin(i * 3.4)))
    for piece in [data["roadway"]["surface"], *data["roadway"]["approaches"]]:
        tint(meshes, asphalt, piece, grain=0.64, variation=0.09)
    for walk in data["sidewalks"]:
        for piece in [walk["surface"], *walk["approaches"]]:
            tint(meshes, sidewalk, piece, grain=0.94, variation=0.10)
    for piece in data["shoulders"]:
        tint(meshes, shoulders, piece, grain=1.1, variation=0.18)
    for piece in data["banks"]:
        tint(meshes, earth, piece, grain=0.59, variation=0.24)
    grass = [material(f"Trail_Highland perennial grass {i}", color, 0.9, emission=0.028)
             for i, color in enumerate(("586E3B", "6C8040", "888D4E", "53683A"))]
    seed = material("Trail_Highland grass seed heads", "AE9F68", 0.91, emission=0.035)
    kit["blade_drifts"](meshes, data["grass"], grass, seed)


def quad(meshes, mat, points, repeat=1.0):
    a, b, c, d = map(Vector, points)
    u, v = (b - a).length / repeat, (d - a).length / repeat
    meshes.face(mat, [a, b, c, d], [(0, 0), (u, 0), (u, v), (0, v)])


def highway(meshes, data, cement):
    guard = scan("Highland dark concrete parapet PBR", "concrete", "535954", 0.69, 0.59)
    handrail = material("Highland painted handrail PBR", "B9B9AE", 0.52, metal=0.35)
    for rows in data["shoulderRails"]:
        for a, b in zip(rows, rows[1:]):
            corners = [a["road"], a["walk"], b["walk"], b["road"]]
            if a["road"][2] > a["walk"][2]:
                corners.reverse()
            quad(meshes, cement, corners, 1.3)
            a_curb = Vector(a["road"]).lerp(Vector(a["walk"]), 0.72)
            b_curb = Vector(b["road"]).lerp(Vector(b["walk"]), 0.72)
            meshes.bar(cement, a_curb, b_curb, 0.10, 0.135)
    up = Vector((0, 1, 0))
    for rows in data["rails"]:
        points = list(map(Vector, rows))
        for i, (a, b) in enumerate(zip(points, points[1:])):
            meshes.bar(guard, a + up * 0.275, b + up * 0.275, 0.57, 0.27)
            meshes.bar(cement, a + up * 0.571, b + up * 0.571, 0.06, 0.31)
            meshes.bar(handrail, a + up * 0.859, b + up * 0.859, 0.055)
            base = a + up * 0.57
            meshes.bar(handrail, base, base + up * 0.29, 0.049)
            if i == 0 or i == len(points) - 2:
                post = b if i else a
                meshes.bar(cement, post - up * 0.38, post + up * 0.61, 0.32)


def structure(meshes, data, cement):
    steel = material("Highland weathered steel girders PBR", "594C42", 0.66, metal=0.56)
    lower_flange = material("Highland girder flange PBR", "554C43", 0.59, metal=0.52)
    soffit = material("Highland corrugated soffit PBR", "626059", 0.73, metal=0.30)
    rib = material("Highland corrugation seams PBR", "4C4D48", 0.70, metal=0.37)
    bearings = material("Highland steel bearing plates PBR", "493D35", 0.65, metal=0.47)
    masonry = scan("Highland rusticated abutments PBR", ROOT / "assets/landmarks/textures/brick", "98795C", 0.61, 0.67)

    rows = data["underside"]
    for a, b in zip(rows, rows[1:]):
        for k in ("north", "south"):
            meshes.bar(cement, (a["x"], a["y"] - 0.12, a[k]), (b["x"], b["y"] - 0.12, b[k]), 0.44, 0.31)
        quad(meshes, soffit, [(a["x"], a["y"] - 0.20, a["north"]), (b["x"], b["y"] - 0.20, b["north"]),
                              (b["x"], b["y"] - 0.20, b["south"]), (a["x"], a["y"] - 0.20, a["south"])], 1.5)
        for i in range(1, 5):
            u = i / 5
            x = (1 - u) * a["x"] + u * b["x"]
            y = (1 - u) * a["y"] + u * b["y"] - 0.218
            north = (1 - u) * a["north"] + u * b["north"]
            south = (1 - u) * a["south"] + u * b["south"]
            meshes.bar(rib, (x, y, north), (x, y, south), 0.036, 0.041)

    beam_rows = rows[::8]
    for a, b in zip(beam_rows, beam_rows[1:]):
        for i in range(11):
            fraction = (i + 0.21) / 10.43
            an = a["north"] + (a["south"] - a["north"]) * fraction
            bn = b["north"] + (b["south"] - b["north"]) * fraction
            for mat, rise, height, width in [(steel, -0.45, 0.48, 0.11), (lower_flange, -0.715, 0.078, 0.32),
                                             (steel, -0.228, 0.055, 0.28)]:
                meshes.bar(mat, (a["x"], a["y"] + rise, an), (b["x"], b["y"] + rise, bn), height, width)

    def xyz(x, y, z):
        return Vector((x, y, z))

    for wall in data["abutments"]:
        x, north, south, low, high = (wall[k] for k in ("x", "north", "south", "footing", "top"))
        meshes.bar(masonry, (x, (low + high) / 2, north), (x, (low + high) / 2, south), high - low, 0.95)
        meshes.bar(cement, (x, high - 0.18, north - 0.08), (x, high - 0.18, south + 0.08), 0.35, 1.18)
    pigments = [material(f"Highland original mural paint {i}", color, 0.83)
                for i, color in enumerate(("B9AE8B", "578B8D", "376E79", "C19153", "E3C989", "627487"))]
    for i, bent in enumerate(data["bents"]):
        a, b = map(Vector, bent["cap"])
        meshes.bar(cement, a, b, 0.78, 1.04)
        for j, p in enumerate(bent["posts"]):
            x, y, z = p
            upper = a.y - 0.14
            meshes.bar(cement, p, (x, upper, z), 0.75, 0.71)
            meshes.bar(cement, (x, y + 0.11, z), (x, y + 0.35, z), 0.88, 0.92)
            meshes.bar(bearings, (x, a.y + 0.42, z), (x, a.y + 0.59, z), 0.70, 1.04)
            # Original abstract treatment, painted on the faces toward the path.
            face_x = x + (0.356 if i == 0 else -0.356)
            for k in range(7):
                base = y + 0.33 + (upper - y - 0.30) * k / 7
                end = y + 0.33 + (upper - y - 0.30) * (k + 1) / 7
                rise = 0.11 * math.sin(k * 1.84 + j)
                panel = [xyz(face_x, base, z - 0.367), xyz(face_x, base + rise, z + 0.367),
                         xyz(face_x, end + 0.11 * math.sin((k + 1) * 1.84 + j), z + 0.367),
                         xyz(face_x, end, z - 0.367)]
                quad(meshes, pigments[(k + 2 * j + i) % len(pigments)], panel[::-1] if i == 0 else panel)
        for k in range(14):
            lo, hi = a.lerp(b, k / 14), a.lerp(b, (k + 1) / 14)
            x = a.x + (0.522 if i == 0 else -0.522)
            rise = 0.25 * math.sin(k * 1.1)
            panel = [xyz(x, lo.y - 0.36, lo.z), xyz(x, hi.y - 0.36, hi.z),
                     xyz(x, hi.y + 0.10 + rise, hi.z), xyz(x, lo.y + 0.10 + 0.25 * math.sin((k - 1) * 1.1), lo.z)]
            quad(meshes, pigments[(k + i) % len(pigments)], panel[::-1] if i == 0 else panel)


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/highland-bridge-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    cement = scan("Highland weathered cast concrete PBR", "concrete", "AAA292", 0.66, 0.72)
    surfaces(meshes, data)
    highway(meshes, data, cement)
    structure(meshes, data, cement)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/highland-bridge/highland-bridge-pbr.glb")
