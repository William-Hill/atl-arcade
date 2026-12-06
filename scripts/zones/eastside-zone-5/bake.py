"""Rebuild the Zone 5 packages in headless Blender 5.3."""

import json
import math
import sys
from pathlib import Path
from runpy import run_path
from subprocess import check_output

ROOT = Path(__file__).resolve().parents[3]
SOURCE = Path(__file__).resolve().parent
OUT = ROOT / "assets/landmarks/eastside-zone-5"
dobbs = run_path(str(ROOT / "scripts/blender/dobbs.py"))
kit = dobbs["kit"]
scan = dobbs["scan"]
material = kit["material"]


def pavement(meshes, shapes):
    concrete = scan("Trail_Zone5 cast sidewalk", "concrete", "C2BDB0", 0.58, 0.56)
    asphalt = scan("Trail_Zone5 neutral asphalt", "asphalt", "696E6C", 0.88, 0.66)
    stripes = material("Trail_Zone5 worn white crossing paint", "EFECE1", 0.84)
    for name, mat in (("roads", asphalt), ("walks", concrete), ("ramps", concrete), ("paint", stripes)):
        for geometry in shapes[name]:
            kit["tint_surface"](meshes, mat, geometry, grain=0.78, variation=0.052)


def trail(meshes, data):
    concrete = scan("Trail_Zone5 Dobbs weathered concrete", "concrete", "BDBCB0", 0.51, 0.48)
    gravel = scan("Trail_Zone5 aggregate shoulder", "trail", "858273", 0.80, 0.62)
    joints = material("Trail_Zone5 concrete scoring", "858478", 0.93)
    for i, slab in enumerate(data["slabs"]):
        kit["tint_surface"](meshes, concrete, slab, grain=0.79, variation=0.1,
                            pour=0.017 * math.sin(i * 1.25))
    for geometry in data["joints"]:
        kit["tint_surface"](meshes, joints, geometry)
    for geometry in data["gravel"]:
        kit["tint_surface"](meshes, gravel, geometry, grain=0.88, variation=0.14)
    greens = [material(f"Landscape_Zone5 verge {i}", color, 0.92, emission=0.024)
              for i, color in enumerate(("58663D", "707B48", "818C50", "96936A"))]
    kit["blade_drifts"](meshes, data["grass"], greens)


def dock_frontage(meshes, docks):
    # Refit the existing trail-facing warehouse kit to the production terrain.
    # The west and north-facing windows read from the street and its narrow walk.
    dobbs["cotton_docks"](meshes, docks)
    metal = material("Cotton Docks olive steel frames", "515C52", 0.56, metal=0.27)
    glass = material("Cotton Docks neutral warm glass", "65726C", 0.43, metal=0.22)
    lintel = material("Cotton Docks weathered stone lintels", "AEA28D", 0.70)
    for i, dock in enumerate(docks):
        ring = dock["ring"]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            frame, span = kit["wall_frame"](a, b)
            nx = (a[1] - b[1]) / span
            nz = (b[0] - a[0]) / span
            if span < 8 or (nx > -0.65 and (i != 0 or nz > -0.7)):
                continue
            bays = max(1, round(span / 5.2))
            for bay in range(bays):
                s = (bay + 0.5) * span / bays
                y = dock["base"] + 2.42
                kit["factory_window"](meshes, frame, s, y, 1.72, 1.78, 0.105, metal, [glass], 4, 4)
                meshes.box(lintel, frame, s, y - 0.95, 0.15, 1.96, 0.15, 0.29)
                meshes.box(lintel, frame, s, y + 0.94, 0.14, 1.95, 0.15, 0.24)


def main():
    # Arguments can redirect the assets to a scratch directory for review.
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    destination = Path(args[0]).resolve() if args else OUT
    data = json.loads(check_output(["node", str(SOURCE / "geometry.mjs")], cwd=ROOT))
    for name, section in [("dobbs", "dobbs"), ("west-blocks", "west")]:
        kit["clear_objects"]()
        meshes = kit["Meshes"]()
        pavement(meshes, data[section])
        if section == "dobbs":
            trail(meshes, data)
            dock_frontage(meshes, data["cotton"])
        kit["export_glb"](meshes, destination / f"{name}.glb")


if __name__ == "__main__":
    main()
