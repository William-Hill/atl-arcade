"""Rebuild the Zone 6 packages in headless Blender 5.3.

  "/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup \
      --python-exit-code 22 --python scripts/zones/eastside-zone-6/bake.py
"""

import json
import math
import sys
from random import Random
from pathlib import Path
from runpy import run_path
from subprocess import check_output

from mathutils import Vector

ROOT = Path(__file__).resolve().parents[3]
SOURCE = Path(__file__).resolve().parent
OUT = ROOT / "assets/landmarks/eastside-zone-6"
# The earlier trail passes hold the photo-referenced builders for the Inman
# Way townhomes, the Inman Village Curve townhomes and Ladybird Grove.
curve = run_path(str(ROOT / "scripts/blender/inman-curve.py"))
way = run_path(str(ROOT / "scripts/blender/inman-way.py"))
ladybird = run_path(str(ROOT / "scripts/blender/inman-south.py"))
montag = curve["montag"]
kit = curve["kit"]
scan = curve["scan"]
material = kit["material"]


def node(script):
    return json.loads(check_output(["node", str(script)], cwd=ROOT))


def pavement(meshes, shapes):
    concrete = scan("Trail_Zone6 cast sidewalk", "concrete", "C2BDB0", 0.58, 0.56)
    asphalt = scan("Trail_Zone6 neutral asphalt", "asphalt", "696E6C", 0.88, 0.66)
    for name, mat in (("roads", asphalt), ("walks", concrete), ("ramps", concrete)):
        for geometry in shapes[name]:
            kit["tint_surface"](meshes, mat, geometry, grain=0.78, variation=0.052)


def trail(meshes, data):
    # The same recipe as the Zone 5 trail, so the two sides match at x = -50 m.
    concrete = scan("Trail_Zone6 Inman weathered concrete", "concrete", "BDBCB0", 0.51, 0.48)
    gravel = scan("Trail_Zone6 aggregate shoulder", "trail", "858273", 0.80, 0.62)
    joints = material("Trail_Zone6 concrete scoring", "858478", 0.93)
    for i, slab in enumerate(data["slabs"]):
        kit["tint_surface"](meshes, concrete, slab, grain=0.79, variation=0.1,
                            pour=0.017 * math.sin(i * 1.25))
    for geometry in data["joints"]:
        kit["tint_surface"](meshes, joints, geometry)
    for geometry in data["gravel"]:
        kit["tint_surface"](meshes, gravel, geometry, grain=0.88, variation=0.14)
    greens = [material(f"Landscape_Zone6 verge {i}", color, 0.92, emission=0.024)
              for i, color in enumerate(("58663D", "707B48", "818C50", "96936A"))]
    kit["blade_drifts"](meshes, data["grass"], greens)


def village(meshes):
    # Refit the two townhome kits to the production terrain. The footprints,
    # the wall heights and the door grades come from the level data.
    homes = node(ROOT / "scripts/inman-curve-geometry.mjs")
    curve["townhomes"](meshes, homes)
    court = scan("Trail_Zone6 warm courtyard walk", "concrete", "CAC0A8", 0.61, 0.59)
    for geometry in [homes["courtWalk"], *homes["courtLeads"]]:
        kit["tint_surface"](meshes, court, geometry, grain=0.89, variation=0.10)
    curve["montag"]["fence"](meshes, homes)
    way["frontage"](meshes, node(ROOT / "scripts/inman-way-geometry.mjs"))


def grove(meshes):
    data = node(ROOT / "scripts/inman-south-geometry.mjs")
    ladybird["architecture"](meshes, data["shell"])
    ladybird["grove"](meshes, data)
    gravel = scan("Trail_Zone6 Ladybird patio gravel", "trail", "A49776", 0.79, 0.62)
    timber = scan("Trail_Zone6 Ladybird weathered deck", "trail", "766A50", 0.70, 0.62)
    kit["tint_surface"](meshes, gravel, data["gravelPatio"], grain=0.96, variation=0.17)
    kit["tint_surface"](meshes, timber, data["deckSurface"], grain=1.52, variation=0.14)


def mariposa(meshes):
    # The Montag Circle frontage of the Montag trial pass, less the ground that
    # zone 4 draws: the trail slabs, its shoulders and the access spur. The
    # mapped trees stay the props of the level.
    data = json.loads(check_output(["node", "scripts/montag-access-geometry.mjs"], cwd=ROOT))
    tint = kit["tint_surface"]
    sidewalk = scan("Trail_Montag sidewalk PBR", "concrete", "C1BEB3", 0.59, 0.57)
    asphalt = scan("Trail_Montag unmarked asphalt PBR", "asphalt", "77746D", 0.86, 0.69)
    bank = scan("Trail_Montag planted bank PBR", "grass", "758150", 0.81, 0.47)
    kit["surface_alpha"](bank)
    for piece in data["streets"]:
        tint(meshes, asphalt, piece, grain=0.66, variation=0.10)
    for piece in [*data["sidewalks"], *data["ramps"]]:
        tint(meshes, sidewalk, piece, grain=0.94, variation=0.10)
    for piece in data["verge"]:
        tint(meshes, bank, piece, grain=0.62, variation=0.24)
    montag["fence"](meshes, data)
    montag["mariposa"](meshes, data, parapet=True)
    montag["pool_structure"](meshes, data)
    rng = Random(1831)
    twig = material("Landscape_Tree_Montag branch PBR", "76674E", 0.86)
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


def main():
    # An argument can send the assets to a scratch directory for review. More
    # arguments name the packages to rebuild, for example `-- out mariposa`.
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    destination = Path(args[0]).resolve() if args else OUT
    data = node(SOURCE / "geometry.mjs")
    files = {"village": "inman-village", "mid": "lake-avenue-mid", "east": "lake-avenue-east",
             "ladybird": "ladybird-grove", "mariposa": "mariposa"}
    for name, file in files.items():
        if args[1:] and name not in args[1:]:
            continue
        kit["clear_objects"]()
        meshes = kit["Meshes"]()
        if name == "ladybird":
            grove(meshes)
        elif name == "mariposa":
            mariposa(meshes)
        else:
            pavement(meshes, data[name])
        if name == "village":
            trail(meshes, data)
            village(meshes)
        kit["export_glb"](meshes, destination / f"{file}.glb")


if __name__ == "__main__":
    main()
