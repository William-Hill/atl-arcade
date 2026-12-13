"""Bake the zone 3 collections in world coordinates and pack their source scans."""

import json
import math
import os
from pathlib import Path
from runpy import run_path
from subprocess import check_output

import bpy

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets/landmarks/eastside-zone3"
kit = run_path(str(ROOT / "scripts/blender/ponce-trail.py"))
pbr = run_path(str(ROOT / "scripts/blender/freedom-south.py"))
material = kit["material"]
scan = pbr["scan_material"]
surface = kit["tint_surface"]
wall_frame = kit["wall_frame"]


def horizontal_frame(x, z, degrees):
    angle = math.radians(degrees)
    return wall_frame((x, z), (x + math.cos(angle), z + math.sin(angle)))[0]


def plaza_mesh(data, mat, name):
    positions = data["positions"]
    indices = data["indices"]
    points = [(x, -z, y + 0.015) for x, y, z in zip(positions[::3], positions[1::3], positions[2::3])]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], [indices[i:i + 3] for i in range(0, len(indices), 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        poly.use_smooth = True
    for loop in mesh.loops:
        x, z, _ = points[loop.vertex_index]
        uv.data[loop.index].uv = (0.65 * x, 0.65 * z)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)


def trail(meshes, data, palette):
    concrete, aggregate, joints, _, green, heads, steel = palette
    surface(meshes, joints, data["base"], variation=0.04)
    for i, slab in enumerate(data["slabs"]):
        surface(meshes, concrete, slab, grain=0.74, variation=0.075,
                pour=0.009 * (1 + math.sin(math.floor(i / 2) * 1.72 + (i % 2) * 0.42)))
    for shoulder in data["gutter"]:
        surface(meshes, aggregate, shoulder, grain=1.2, variation=0.14)
    kit["blade_drifts"](meshes, data["plants"], green, heads)
    cap = material("Ralph landing cast retaining wall", "9E978A", 0.88) if data["skirts"] else None
    for edge in data["skirts"]:
        for i, (a, b) in enumerate(zip(edge, edge[1:])):
            # Cast retaining cap tapers below the verge. Its two ends clear
            # the existing bridge's physical parapet and the walking span.
            height = 0.35 * max(0.1, 1 - i / (len(edge) - 1))
            frame, length = wall_frame((a[0], a[2]), (b[0], b[2]))
            meshes.box(cap, frame, length / 2, (a[1] + b[1] + height - 0.3) / 2,
                       0, length + 0.012, height + 0.3, 0.25)
            meshes.bar(steel, (a[0], a[1] + height, a[2]), (b[0], b[1] + height, b[2]), 0.045, 0.24)


def frontage(meshes, data, steel):
    body = material("Block Lofts limestone white", "B6B4AB", 0.86)
    brick = material("Block Lofts gray masonry", "77746B", 0.82)
    oxide = material("Block Lofts oxide siding", "815044", 0.85)
    glass = material("Block Lofts window in shade", "444F52", 0.32, 0.13)
    points = data["outer"]
    twice_area = sum(ax * bz - az * bx for (ax, az), (bx, bz) in zip(points, points[1:] + points[:1]))
    for a, b in zip(points, points[1:] + points[:1]):
        middle_x = (a[0] + b[0]) / 2
        if middle_x < 225 or max(a[1], b[1]) < -229:
            continue
        # Only the exposed east and south faces visible from the public paths.
        frame, length = wall_frame(*(b, a) if twice_area > 0 else (a, b))
        ox, _, oz = frame(0, 0, 1)
        sx, _, sz = frame(0, 0, 0)
        if ox - sx < 0.25 and oz - sz < 0.35 or length < 4:
            continue
        bottom = data["base"]
        floor = (data["top"] - bottom) / 4
        bays = max(1, round(length / 4.15))
        bay = length / bays
        for i in range(bays):
            loc = (i + 0.5) * bay
            for j in range(4):
                y = bottom + (j + 0.5) * floor
                color = (brick if j == 0 else oxide) if i % 5 == 2 else body
                meshes.box(color, frame, loc, y, 0.08, bay + 0.02, floor + 0.02, 0.17)
                meshes.box(steel, frame, loc, y + 0.22, 0.184, bay * 0.57, floor * 0.66, 0.11)
                meshes.box(glass, frame, loc, y + 0.22, 0.246, bay * 0.50, floor * 0.59, 0.08)
                meshes.box(steel, frame, loc, y + 0.22, 0.297, 0.050, floor * 0.59, 0.075)
                if j and i % 3 != 2:
                    deck = y - floor * 0.29
                    meshes.box(brick, frame, loc, deck, 0.55, bay * 0.74, 0.15, 0.94)
                    meshes.box(steel, frame, loc, deck + 0.93, 0.99, bay * 0.74, 0.06, 0.05)
                    for r in range(8):
                        meshes.box(steel, frame, loc + (r / 7 - 0.5) * bay * 0.73,
                                   deck + 0.47, 0.99, 0.035, 0.93, 0.04)


def board(meshes, anchor, yaw, lines, palette):
    x, y, z = anchor
    steel, ink, cream = palette
    frame = horizontal_frame(x, z, yaw)
    for x_offset in (-0.59, 0.59):
        meshes.box(steel, frame, x_offset, y + 0.76, 0, 0.06, 1.72, 0.07)
    meshes.box(ink, frame, 0, y + 1.50, 0, 1.72, 0.47, 0.060)
    angle = math.radians(yaw)
    for side in (-1, 1):
        normal = (-math.sin(angle) * side, 0, math.cos(angle) * side)
        kit["sign"](lines[0], frame(0, y + 1.57, side * 0.039), 0.125, cream, normal)
        kit["sign"](lines[1], frame(0, y + 1.41, side * 0.039), 0.104, cream, normal)


def skatepark(meshes, data, palette):
    _, aggregate, _, path, _, _, steel = palette
    concrete = material("Park cast concrete detail", "ACA99D", 0.87)
    park_concrete = scan("Park_Deck cast concrete", "concrete", "C7C5BB", 0.42, 0.23)
    for i, deck in enumerate(data["parkDecks"]):
        plaza_mesh(deck, park_concrete, f"Park_Deck {i + 1}")
    for edge in data["coping"]:
        for a, b in zip(edge, edge[1:]):
            if a is not None and b is not None:
                meshes.bar(steel, a, b, 0.055)
    for i, geometry in enumerate(data["parkPaths"]):
        surface(meshes, aggregate if i == 1 else path, geometry, grain=1.05, variation=0.12)

    pad = data["pad"]
    x, y, z = pad["position"]
    width, height, depth = pad["size"]
    frame = horizontal_frame(x, z, 0)
    meshes.box(concrete, frame, 0, y, 0, width, height, depth)
    for side in (-1, 1):
        meshes.box(steel, frame, 0, y + height / 2 - 0.028, side * (depth / 2 - 0.02), width, 0.054, 0.04)

    ink = material("Park forest green enamel", "334A3E", 0.83)
    cream = material("Park ivory lettering", "E5DFC9", 0.72)
    wood = material("Park oiled cedar", "886449", 0.84)
    fixtures = material("Park lantern diffusers", "E7E5D5", 0.52)
    place = data["parkLook"]
    board(meshes, place["trailSign"], 32, ("THOMAS TAYLOR", "SKATEPARK"), (steel, ink, cream))
    board(meshes, place["eastSign"], -14, ("THOMAS TAYLOR", "MEMORIAL SKATEPARK"), (steel, ink, cream))
    board(meshes, place["westSign"], 86, ("SKATEPARK", "ATHLETIC FIELD"), (steel, ink, cream))
    for x, y, z in place["lights"]:
        frame = horizontal_frame(x, z, -25)
        meshes.box(concrete, frame, 0, y + 0.13, 0, 0.46, 0.36, 0.46)
        meshes.box(steel, frame, 0, y + 3.6, 0, 0.12, 7.1, 0.12)
        meshes.box(steel, frame, 0, y + 7.03, 0, 1.12, 0.073, 0.12)
        for side in (-1, 1):
            meshes.box(steel, frame, 0.49 * side, y + 6.98, 0.15, 0.38, 0.17, 0.32)
            meshes.box(fixtures, frame, 0.49 * side, y + 6.886, 0.15, 0.31, 0.024, 0.23)
    for x, y, z in place["seating"]:
        frame = horizontal_frame(x, z, -12)
        for s in (-0.71, 0.71):
            meshes.box(steel, frame, s, y + 0.22, 0, 0.065, 0.44, 0.35)
        meshes.box(wood, frame, 0, y + 0.45, 0, 1.9, 0.078, 0.43)
        meshes.box(wood, frame, 0, y + 0.73, 0.24, 1.9, 0.16, 0.065)
    x, y, z = place["shelter"]
    frame = horizontal_frame(x, z, -14)
    for u in (-3.23, 0, 3.23):
        for v in (-1.15, 1.15):
            meshes.box(steel, frame, u, y + 1.4, v, 0.11, 2.86, 0.11)
    for v in (-1.13, 1.13):
        meshes.box(steel, frame, 0, y + 2.86, v, 7.3, 0.18, 0.13)
    for i in range(19):
        meshes.box(wood, frame, (i - 9) * 0.39, y + 2.98, 0, 0.17, 0.10, 2.8)


def bake(name, build, palette):
    meshes = kit["Meshes"]()
    prev = set(bpy.context.scene.objects)
    build(meshes, palette)
    meshes.finish()
    objects = set(bpy.context.scene.objects) - prev
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in sorted(objects, key=lambda obj: obj.name):
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        collection.objects.link(obj)
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT / f"{name}.glb"), export_format="GLB", use_selection=True,
        export_image_format="JPEG", export_jpeg_quality=88, export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6, export_draco_position_quantization=20,
        export_draco_normal_quantization=10, export_draco_texcoord_quantization=16,
    )


def main():
    raw = check_output([os.getenv("ATL_ZONE3_NODE", "node"), "scripts/zone3/geometry.mjs"], cwd=ROOT)
    data = json.loads(raw)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    kit["clear_objects"]()
    cream = scan("Trail_Zone3 brushed concrete", "concrete", "C1BFB3", 0.46, 0.41)
    aggregate = scan("Trail_Zone3 aggregate", "trail", "99917C", 0.65, 0.43)
    joints = material("Trail_Zone3 sawcut", "898278", 0.93)
    path = scan("Park path concrete", "concrete", "B3B0A3", 0.50, 0.36)
    green = [material(f"Native bunchgrass {i}", c, 0.9, emission=0.055)
             for i, c in enumerate(("687646", "84934D", "A2A361", "526640"))]
    heads = material("Bunchgrass seed heads", "BEAA77", 0.91, emission=0.08)
    steel = material("Powder-coated and galvanized steel", "555C54", 0.68, 0.18)
    palette = (cream, aggregate, joints, path, green, heads, steel)

    def corridor(meshes, materials):
        trail(meshes, data["corridor"], materials)
        surface(meshes, cream, data["bridgePaving"], grain=0.74, variation=0.042)
        for geometry in data["corridorPaths"]:
            surface(meshes, path, geometry, grain=0.74)
        frontage(meshes, data["blockLofts"], steel)

    def south(meshes, materials):
        trail(meshes, data["south"], materials)
        for geometry in data["southPaths"] + data["freedomPaths"]:
            surface(meshes, path, geometry, grain=0.74)

    bake("corridor", corridor, palette)
    bake("skatepark", lambda meshes, materials: skatepark(meshes, data, materials), palette)
    bake("south-join", south, palette)
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "eastside-zone3.blend"), compress=True)


if __name__ == "__main__":
    main()
