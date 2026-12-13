"""Bake the PBR trail, connections, and Arboretum south of Freedom Parkway."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

import bpy
from mathutils import Vector


kit = run_path(str(Path(__file__).with_name("ponce-trail.py")))
ROOT = kit["ROOT"]
material = kit["material"]
RNG = Random(904)


def scan_material(name, source, tint, grain, normal_strength):
    mat = material(name, tint, 0.9)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    folder = ROOT / "assets/ground" / source
    color = kit["tinted_scan"](folder / "color.jpg", name, tint, grain)
    color.scale(512, 512)
    color.pack()
    kit["albedo_map"](mat, color)
    for channel, file in [("Normal", "normal.jpg"), ("Roughness", "rough.jpg")]:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(folder / file), check_existing=True)
        tex.image.colorspace_settings.name = "Non-Color"
        if tuple(tex.image.size) != (512, 512):
            tex.image.scale(512, 512)
            tex.image.pack()
        if channel == "Normal":
            normal = nodes.new("ShaderNodeNormalMap")
            normal.inputs["Strength"].default_value = normal_strength
            links.new(tex.outputs["Color"], normal.inputs["Color"])
            links.new(normal.outputs["Normal"], shader.inputs["Normal"])
        else:
            links.new(tex.outputs["Color"], shader.inputs["Roughness"])
    return mat


def trail_surfaces(meshes, data):
    pavement = scan_material("Trail_South scored concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    shoulder = scan_material("Trail_South aggregate shoulder PBR", "trail", "8A8172", 0.68, 0.63)
    meadow = scan_material("Trail_South meadow ground PBR", "grass", "778556", 0.83, 0.38)
    kit["surface_alpha"](meadow)
    joint = material("Trail_South saw cut", "81796D", 0.96)
    surface = kit["tint_surface"]
    surface(meshes, joint, data["seam"], grain=0.75, variation=0.043)
    for i, slab in enumerate(data["slabs"]):
        surface(meshes, pavement, slab, grain=0.74, variation=0.08, pour=(1 + math.sin(i * 3.4)) * 0.019)
    surface(meshes, joint, data["sawcut"], grain=1.3, variation=0.14)
    for shape in data["stone"]:
        surface(meshes, shoulder, shape, grain=1.16, variation=0.19)
    for shape in data["paths"]:
        surface(meshes, pavement, shape, grain=0.74, variation=0.11, pour=0.04)
    for shape in data["banks"]:
        surface(meshes, meadow, shape, grain=0.59, variation=0.33)


def arboretum(meshes, data):
    grass = [material(f"Trail_South blade {i + 1}", c, 0.88, emission=0.03)
             for i, c in enumerate(("6D803E", "8A944D", "A7A961", "586736"))]
    seeds = material("Trail_South tawny seed heads", "BCA879", 0.93, emission=0.032)
    kit["blade_drifts"](meshes, data["grass"], grass, seeds)

    bark = material("Landscape_Tree_Arboretum Bark", "665746", 0.91)
    twig = material("Landscape_Tree_Arboretum Branch", "88765C", 0.89)
    leaves = [material(f"Landscape_Tree_Arboretum Leaf {i + 1}", c, 0.76, emission=0.036)
              for i, c in enumerate(("44582E", "556839", "667641", "7A8650", "8E995E"))]
    flowers = material("Landscape_Tree_Arboretum Blossoms", "D4C7AA", 0.85, emission=0.044)
    for tree in data["trees"]:
        kit["landscape_tree"](meshes, tree, bark, twig, leaves, flowers, RNG, density=17)

    shrubs = [material(f"Arboretum sumac foliage {i + 1}", c, 0.78, emission=0.025)
              for i, c in enumerate(("4A6338", "657943", "839351"))]
    flower = material("Arboretum gold wildflower", "C7A751", 0.87, emission=0.06)
    for x, y, z, scale in data["brush"]:
        root = Vector((x, y, z))
        for branch in range(6):
            a = branch * 2.39996 + x * 0.41
            crown = root + Vector((math.cos(a) * 0.43, RNG.uniform(0.28, 0.79), math.sin(a) * 0.43)) * scale
            kit["tapered_branch"](meshes, twig, root, crown, 0.024, 0.006)
            kit["leaf_spray"](meshes, crown, 0.22 * scale, 0.19 * scale, shrubs, RNG, count=17)
    for x, y, z, scale in data["blooms"]:
        root = Vector((x, y, z))
        for i in range(4):
            a = i * 2.39996
            top = root + Vector((math.cos(a) * 0.16, RNG.uniform(0.36, 0.82), math.sin(a) * 0.16)) * scale
            kit["tapered_branch"](meshes, grass[0], root, top, 0.012, 0.005)
            for turn in (0.5, 2.05):
                kit["leaf"](meshes, flower, top, 0.082, 0.049, a + turn, 0.3)


def wayfinding(meshes, data):
    metal = material("Arboretum powder-coated wayfinding", "35433E", 0.53, metal=0.29)
    enamel = material("Arboretum warm sign lettering", "E4DFCC", 0.76)
    panel = material("Arboretum forest-green panel", "3D5448", 0.65, metal=0.12)
    for key, first, second in [("marker", "FREEDOM PARK TRAIL", "BERNINA AVENUE"),
                               ("photoPost", "BELTLINE ARBORETUM", "SUCCESSION HILL")]:
        x, y, z = data[key]
        frame, _ = kit["wall_frame"]((x, z), (x + 1, z))
        low = key == "photoPost"
        height = 1.26 if low else 1.74
        width = 0.74 if low else 1.20
        for side in (-1, 1):
            meshes.box(metal, frame, side * width * 0.31, y + height / 2, 0, 0.052, height, 0.067)
        meshes.box(panel, frame, 0, y + height - 0.18, 0, width, 0.39, 0.065)
        kit["sign"](first, frame(0, y + height - 0.122, -0.049), 0.079 if low else 0.105, enamel, (0, 0, -1))
        kit["sign"](second, frame(0, y + height - 0.245, -0.049), 0.073 if low else 0.087, enamel, (0, 0, -1))


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/freedom-south-geometry.mjs"], cwd=ROOT))
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    trail_surfaces(meshes, data)
    arboretum(meshes, data)
    wayfinding(meshes, data)
    kit["export_glb"](meshes, ROOT / "assets/landmarks/freedom-south/freedom-south-pbr.glb")
