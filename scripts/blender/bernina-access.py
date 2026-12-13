"""Bake the PBR Eastside Trail, Bernina Avenue access, and Beech Circle."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

from mathutils import Vector


study = run_path(str(Path(__file__).with_name("freedom-south.py")))
kit = study["kit"]
material = study["material"]
scan = study["scan_material"]
ROOT = kit["ROOT"]
RNG = Random(319)


def paving(meshes, data):
    # Continue the preceding concrete mix through both mapped access paths.
    concrete = scan("Trail_Bernina scored concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    gravel = scan("Trail_Bernina granite aggregate PBR", "trail", "8E8C80", 0.72, 0.65)
    soil = scan("Trail_Bernina woodland floor PBR", "grass", "686E48", 0.78, 0.44)
    kit["surface_alpha"](soil)
    seams = material("Trail_Bernina saw cuts", "81796D", 0.96)
    mulch = material("Trail_Bernina beech well", "68503A", 0.97)
    surface = kit["tint_surface"]
    surface(meshes, seams, data["seam"], grain=0.75, variation=0.043)
    surface(meshes, seams, data["sawcut"], grain=1.3, variation=0.14)
    for i, slab in enumerate(data["slabs"]):
        surface(meshes, concrete, slab, grain=0.74, variation=0.08, pour=(1 + math.sin(i * 3.4)) * 0.019)
    for path in data["paths"]:
        surface(meshes, concrete, path, grain=0.74, variation=0.10, pour=0.03)
    for joint in data["accessJoints"]:
        surface(meshes, seams, joint, grain=0.75, variation=0.065)
    for shape in [*data["shoulders"], data["courtPath"]]:
        surface(meshes, gravel, shape, grain=1.16, variation=0.18)
    surface(meshes, gravel, data["court"], grain=1.45, variation=0.15)
    surface(meshes, mulch, data["bed"], grain=1.45, variation=0.21)
    for bank in data["banks"]:
        surface(meshes, soil, bank, grain=0.59, variation=0.28)


def beech_circle(meshes, data):
    stone_mat = scan("Beech Circle rough gray granite PBR", "concrete", "94988F", 0.69, 0.77)
    for i, stone in enumerate(data["stones"]):
        angle = stone["angle"]
        x, y, z = stone["xyz"]
        height = 0.30 + RNG.uniform(0, 0.17)
        width = 0.28 + RNG.uniform(0, 0.12)
        length = 0.48 + RNG.uniform(0, 0.33)
        tangent = Vector((-math.sin(angle), 0, math.cos(angle)))
        outward = Vector((math.cos(angle), 0, math.sin(angle)))
        root = Vector((x, y - 0.16, z))
        corners = [(-0.58, -0.14), (-0.33, -0.5), (0.36, -0.46), (0.54, -0.13),
                   (0.44, 0.35), (0.05, 0.52), (-0.46, 0.32)]
        lower = [root + tangent * u * length + outward * v * width for u, v in corners]
        upper = [
            root + tangent * (u * 0.86 + 0.035) * length + outward * (v * 0.78 - 0.03) * width
            + Vector((0, height + 0.047 * math.sin(j * 2.1 + i), 0))
            for j, (u, v) in enumerate(corners)
        ]
        meshes.face(stone_mat, upper, [(u + 0.55, v + 0.5) for u, v in corners])
        for j in range(len(corners)):
            n = (j + 1) % len(corners)
            meshes.face(stone_mat, [lower[j], lower[n], upper[n], upper[j]], [(0, 0), (0.7, 0), (0.7, 0.6), (0, 0.6)])


def woodland(meshes, data):
    grass = [material(f"Trail_Bernina woodland grass {i}", c, 0.88, emission=0.033)
             for i, c in enumerate(("68783C", "7B8B46", "8F9354", "556739"))]
    seeds = material("Trail_Bernina seed heads", "AC9C68", 0.89, emission=0.035)
    kit["blade_drifts"](meshes, data["grass"], grass, seeds)
    bark = material("Landscape_Tree_Bernina oak bark", "62543F", 0.92)
    beech_bark = material("Landscape_Tree_Bernina beech bark", "858479", 0.92)
    twigs = material("Landscape_Tree_Bernina twigs", "766649", 0.89)
    leaves = [material(f"Landscape_Tree_Bernina leaf {i}", c, 0.77, emission=0.03)
              for i, c in enumerate(("3E562F", "516B32", "677D39", "798D41", "829043"))]
    flowers = material("Landscape_Tree_Bernina pale leaves", "A1AB5E", 0.89, emission=0.038)
    for tree in data["trees"]:
        trunk = beech_bark if tree.get("species") == "beech" else bark
        kit["landscape_tree"](meshes, tree, trunk, twigs, leaves, flowers, RNG, density=16)

    understory = [material(f"Bernina understory leaf {i}", c, 0.88, emission=0.03)
                  for i, c in enumerate(("455D38", "617942", "70874A"))]
    for x, y, z, size in data["shrubs"]:
        root = Vector((x, y, z))
        for i in range(5):
            a = i * 2.39996 + x * 0.71
            crown = root + Vector((math.cos(a) * 0.42, RNG.uniform(0.35, 0.75), math.sin(a) * 0.42)) * size
            kit["tapered_branch"](meshes, twigs, root, crown, 0.016, 0.006)
            kit["leaf_spray"](meshes, crown, size * 0.27, size * 0.21, understory, RNG, count=13)
    x, y, z = data["beech"]
    for i in range(11):
        a = i * 2.39996
        height = 0.24 + 0.10 * math.sin(i)
        kit["leaf_spray"](meshes, Vector((x + math.cos(a) * 0.47, y + height, z + math.sin(a) * 0.47)),
                          0.24, 0.12, understory, RNG, count=14)


def signs(meshes, data):
    metal = material("Bernina powder-coated steel", "3C4237", 0.49, metal=0.38)
    panel = material("Bernina forest-green sign", "365343", 0.66)
    ink = material("Bernina natural-white enamel", "E3DDCB", 0.76)
    for key, width, height, heading, caption in [
        ("marker", 1.29, 1.80, "BERNINA AVENUE", "ELIZABETH STREET"),
        ("label", 0.8, 1.07, "BEECH CIRCLE", "BELTLINE ARBORETUM"),
    ]:
        x, y, z = data[key]
        frame, _ = kit["wall_frame"]((x, z), (x + 0.97, z + 0.25))
        for side in (-1, 1):
            meshes.box(metal, frame, side * width * 0.30, y + height / 2, 0, 0.046, height, 0.055)
        meshes.box(panel, frame, 0, y + height - 0.19, 0, width, 0.36, 0.064)
        kit["sign"](heading, frame(0, y + height - 0.125, -0.048), width * 0.082, ink, (0, 0, -1))
        kit["sign"](caption, frame(0, y + height - 0.257, -0.048), width * 0.064, ink, (0, 0, -1))


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/bernina-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    paving(meshes, data)
    beech_circle(meshes, data)
    woodland(meshes, data)
    signs(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/bernina-access/bernina-access-pbr.glb")
