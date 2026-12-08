"""Rebuild the Zone 6 packages in headless Blender 5.3.

  "/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup \
      --python-exit-code 22 --python scripts/zones/eastside-zone-6/bake.py
"""

import json
import math
import sys
from pathlib import Path
from runpy import run_path
from subprocess import check_output

ROOT = Path(__file__).resolve().parents[3]
SOURCE = Path(__file__).resolve().parent
OUT = ROOT / "assets/landmarks/eastside-zone-6"
# The earlier trail passes hold the photo-referenced builders for the Inman
# Way townhomes, the Inman Village Curve townhomes and Ladybird Grove.
curve = run_path(str(ROOT / "scripts/blender/inman-curve.py"))
way = run_path(str(ROOT / "scripts/blender/inman-way.py"))
ladybird = run_path(str(ROOT / "scripts/blender/inman-south.py"))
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


def main():
    # An argument can send the assets to a scratch directory for review.
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    destination = Path(args[0]).resolve() if args else OUT
    data = node(SOURCE / "geometry.mjs")
    files = {"village": "inman-village", "mid": "lake-avenue-mid", "east": "lake-avenue-east",
             "ladybird": "ladybird-grove"}
    for name, file in files.items():
        kit["clear_objects"]()
        meshes = kit["Meshes"]()
        if name == "ladybird":
            grove(meshes)
        else:
            pavement(meshes, data[name])
        if name == "village":
            trail(meshes, data)
            village(meshes)
        kit["export_glb"](meshes, destination / f"{file}.glb")


if __name__ == "__main__":
    main()
