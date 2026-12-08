"""Bake the Ponce trail visual study. Run from the repo root with:
blender --background --factory-startup --python scripts/blender/ponce-trail.py
"""

import json
import math
import sys
from array import array
from pathlib import Path
from random import Random
from subprocess import check_output

import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets/landmarks/ponce-trial/ponce-trail.glb"
ANGIER_OUTPUT = OUTPUT.parent / "angier" / "angier-approach.glb"
JUNCTION_OUTPUT = OUTPUT.parent / "junction" / "angier-junction.glb"
COMMON_GROUND_OUTPUT = OUTPUT.parent / "common-ground" / "common-ground.glb"
TELEPHONE_FACTORY_OUTPUT = OUTPUT.parent / "telephone-factory" / "telephone-factory.glb"
RALPH_MCGILL_OUTPUT = OUTPUT.parent / "ralph-mcgill" / "ralph-mcgill-bridge.glb"
LEVEL = json.loads((ROOT / "levels/beltline-eastside/level.json").read_text())
MARKET = next(b for b in LEVEL["buildings"] if b["id"] == "w184803195")
RANDOM = Random(675)


def linear(hex_code):
    channels = [int(hex_code[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels), 1)


def material(name, color, roughness, metal=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = linear(color)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Emission Color"].default_value = linear(color)
    shader.inputs["Emission Strength"].default_value = emission
    return mat


def normal_map(mat, path, strength):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = bpy.data.images.load(str(path), check_existing=True)
    texture.image.colorspace_settings.name = "Non-Color"
    normal = nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = strength
    links.new(texture.outputs["Color"], normal.inputs["Color"])
    links.new(normal.outputs["Normal"], shader.inputs["Normal"])


def tinted_scan(path, name, color, detail):
    """Use a bundled CC0 scan for the grain and a photo-matched base color."""
    source = bpy.data.images.load(str(path))
    source.colorspace_settings.name = "Non-Color"
    pixels = array("f", [0]) * len(source.pixels)
    source.pixels.foreach_get(pixels)
    brightness = [0.2126 * r + 0.7152 * g + 0.0722 * b
                  for r, g, b in zip(pixels[::4], pixels[1::4], pixels[2::4])]
    mean = sum(brightness) / len(brightness)
    red, green, blue = (int(color[i:i + 2], 16) / 255 for i in (0, 2, 4))
    for index, value in enumerate(brightness):
        offset = detail * (value - mean)
        pixel = index * 4
        pixels[pixel] = max(0, min(1, red + offset))
        pixels[pixel + 1] = max(0, min(1, green + offset))
        pixels[pixel + 2] = max(0, min(1, blue + offset))
        pixels[pixel + 3] = 1
    image = bpy.data.images.new(name, width=source.size[0], height=source.size[1], alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(pixels)
    image.pack()
    bpy.data.images.remove(source)
    return image


def albedo_map(mat, image):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    color = nodes.new("ShaderNodeTexImage")
    color.image = image
    links.new(color.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])


def brick_material():
    mat = material("Weathered rose brick", "987267", 0.86)
    directory = ROOT / "assets/landmarks/textures/brick"
    albedo_map(mat, tinted_scan(directory / "color.jpg", "Ponce rose brick", "987267", 0.58))
    normal_map(mat, directory / "normal.jpg", 0.36)
    return mat


def blender_point(game_point):
    x, y, z = game_point
    return Vector((x, -z, y))


class Meshes:
    """Collect architecture into one static draw per material."""

    def __init__(self):
        self.parts = {}
        self.colors = {}

    def face(self, mat, corners, uv, colors=None):
        vertices, faces, uvs = self.parts.setdefault(mat, ([], [], []))
        faces.append(tuple(range(len(vertices), len(vertices) + len(corners))))
        vertices.extend(blender_point(p) for p in corners)
        uvs.extend(uv)
        if colors is not None:
            self.colors.setdefault(mat, []).extend(colors)

    def box(self, mat, frame, x, y, depth, width, height, thickness):
        a, b = x - width / 2, x + width / 2
        c, d = y - height / 2, y + height / 2
        e, f = depth - thickness / 2, depth + thickness / 2
        points = [frame(s, h, n) for n in (e, f) for h in (c, d) for s in (a, b)]
        # Game to Blender preserves handedness. Local s × local up = outward.
        for ids, extent in (
            ((4, 5, 7, 6), (width, height)), ((1, 0, 2, 3), (width, height)),
            ((0, 4, 6, 2), (thickness, height)), ((5, 1, 3, 7), (thickness, height)),
            ((6, 7, 3, 2), (width, thickness)), ((0, 1, 5, 4), (width, thickness)),
        ):
            u, v = (dimension / 1.4 for dimension in extent)
            self.face(mat, [points[i] for i in ids], [(0, 0), (u, 0), (u, v), (0, v)])

    def bar(self, mat, a, b, width, depth=None):
        a, b = Vector(a), Vector(b)
        span = b - a
        along = span.normalized()
        vertical = Vector((0, 1, 0)) if abs(along.y) < 0.99 else Vector((0, 0, 1))
        across = along.cross(vertical).normalized()
        up = across.cross(along)
        center = (a + b) * 0.5

        def frame(s, h, n):
            return center + along * s + up * h + across * n

        self.box(mat, frame, 0, 0, 0, span.length, width, width if depth is None else depth)

    def finish(self):
        for mat, (vertices, faces, uvs) in self.parts.items():
            mesh = bpy.data.meshes.new(mat.name)
            mesh.from_pydata(vertices, [], faces)
            uv = mesh.uv_layers.new(name="UVMap")
            for loop, coords in zip(uv.data, uvs):
                loop.uv = coords
            if mat in self.colors:
                colors = mesh.color_attributes.new(name="Ground tint", type="FLOAT_COLOR", domain="POINT")
                colors.data.foreach_set("color", [channel for color in self.colors[mat] for channel in color])
                mesh.color_attributes.active_color = colors
            mesh.update()
            obj = bpy.data.objects.new(mat.name, mesh)
            bpy.context.collection.objects.link(obj)
            obj.data.materials.append(mat)


def wall_frame(a, b):
    ax, az = a
    dx, dz = b[0] - ax, b[1] - az
    length = math.hypot(dx, dz)
    sx, sz = dx / length, dz / length

    def position(s, h, outward):
        return (ax + sx * s - sz * outward, h, az + sz * s + sx * outward)

    return position, length


def facade(meshes, a, b, first_floor, brick, stone, shadow, sash, glass):
    # Run the facade from south to north so its outer normal points east.
    frame, length = wall_frame(a, b)
    bay_count = round(length / 4.25)
    width = length / bay_count
    floor_height = 4.85
    top = 57.85
    meshes.box(brick, frame, length / 2, first_floor / 2, 0.57, length, first_floor, 0.16)
    meshes.box(stone, frame, length / 2, 1.10, 0.67, length, 2.2, 0.16)
    for floor in range(10):
        bottom = first_floor + floor * floor_height
        height = min(floor_height, top - bottom)
        if height < 1:
            break
        opening_bottom = bottom + 0.82
        opening_height = height - 1.72
        center_y = opening_bottom + opening_height / 2
        meshes.box(brick, frame, length / 2, bottom + 0.41, 0.63, length, 0.82, 0.35)
        meshes.box(brick, frame, length / 2, bottom + height - 0.45, 0.63, length, 0.90, 0.35)
        for index in range(bay_count):
            center = width * (index + 0.5)
            opening = width * 0.70
            masonry = (width - opening) / 2
            for s in (center - width / 2 + masonry / 2, center + width / 2 - masonry / 2):
                meshes.box(brick, frame, s, center_y, 0.66, masonry, opening_height, 0.42)
            meshes.box(shadow, frame, center, center_y, 0.51, opening, opening_height, 0.05)
            meshes.box(glass[(floor + index // 2) % len(glass)], frame, center, center_y, 0.56, opening - 0.14, opening_height - 0.15, 0.045)
            for bar in range(1, 10):
                x = center + opening * (bar / 10 - 0.5)
                weight = 0.046 if bar in (3, 6) else 0.023
                low, high = center_y - opening_height / 2, center_y + opening_height / 2
                meshes.face(sash, [frame(x - weight, low, 0.597), frame(x + weight, low, 0.597),
                                   frame(x + weight, high, 0.597), frame(x - weight, high, 0.597)],
                            [(0, 0), (1, 0), (1, 1), (0, 1)])
            for offset in (-0.25, 0, 0.25):
                y = center_y + opening_height * offset
                meshes.box(sash, frame, center, y, 0.60, opening, 0.035, 0.045)
            meshes.box(stone, frame, center, opening_bottom - 0.035, 0.82, opening + 0.16, 0.11, 0.26)
            meshes.box(stone, frame, center, opening_bottom + opening_height + 0.04, 0.79, opening + 0.14, 0.115, 0.19)
    for index in range(1, bay_count):
        center = width * index
        meshes.box(brick, frame, center, (top + 2.2) / 2, 0.94, 0.55, top - 4.0, 0.32)
        meshes.box(stone, frame, center, top - 1.05, 0.98, 0.68, 0.28, 0.29)


def sign(label, position, scale, mat, facing, compression=1):
    curve = bpy.data.curves.new(label, "FONT")
    curve.body = label
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.size = scale
    curve.space_character = 1.09
    curve.extrude = 0.036
    curve.offset = 0.017
    curve.resolution_u = 4
    obj = bpy.data.objects.new(label, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = blender_point(position)
    right = blender_point((-facing[2], 0, facing[0]))
    # Text X points north when the letters face east toward the trail.
    obj.rotation_euler = Matrix((-right, Vector((0, 0, 1)), blender_point(facing))).transposed().to_euler()
    obj.scale.x = compression
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)


def deck_screen(meshes, frame, sections, depth, bottom, wood, metal):
    for left, right in sections:
        center = (left + right) / 2
        for course in range(10):
            meshes.box(wood, frame, center, bottom + course * 0.184, depth, right - left, 0.105, 0.045)
        for s in range(math.ceil(left), math.floor(right) + 1, 3):
            meshes.box(metal, frame, s, bottom + 0.78, depth + 0.035, 0.07, 1.93, 0.075)


def entry_stairs(meshes, frame, center, deck_y, concrete, rail, marker):
    rise, step_depth, count = 0.174, 0.36, 8
    for step in range(count):
        top = deck_y - rise * step
        depth = -(step + 0.5) * step_depth
        meshes.box(concrete, frame, center, top - 0.48, depth, 5.4, 0.96, step_depth)
        for across in (-2.38, 0, 2.38):
            meshes.box(marker, frame, center + across, top + 0.006, depth, 0.10, 0.012, step_depth)
    for across in (-2.47, 0, 2.47):
        x = center + across
        start = frame(x, deck_y + 0.96, 0.4)
        end = frame(x, deck_y - rise * (count - 1) + 0.96, -count * step_depth)
        meshes.bar(rail, start, end, 0.061)
        for depth, height in ((0.4, deck_y), (-1.26, deck_y - 3 * rise), (-2.7, deck_y - 7 * rise)):
            meshes.box(rail, frame, x, height + 0.48, depth, 0.061, 0.98, 0.061)


def trestle(meshes, a, b, deck_y, timber, steel, rail):
    path, length = wall_frame(a, b)
    count = math.ceil(length / 0.195)
    stride = length / count
    for i in range(count):
        meshes.box(RANDOM.choice(timber), path, (i + 0.5) * stride, deck_y - 0.063, 0, stride - 0.007, 0.122, 3.65)
    for side in (-1.82, 1.82):
        for h, width in ((deck_y - 0.23, 0.32), (deck_y + 1.12, 0.066), (deck_y + 0.11, 0.045)):
            meshes.box(steel, path, length / 2, h, side, length, width, 0.078)
        for row in range(1, 7):
            meshes.box(rail, path, length / 2, deck_y + 0.14 + row * 0.135, side, length, 0.014, 0.015)
        for i in range(1, math.ceil(length / 1.75)):
            meshes.box(steel, path, i * 1.75, deck_y + 0.56, side, 0.045, 1.13, 0.046)


def shed(meshes, mats, timber):
    # The published site plan puts the long porch alongside the trail. The
    # current mapped footway fixes the position of the stairs and the Trestle.
    a, b = (-129.1, -890.2), (-109.6, -787.7)
    frame, length = wall_frame(a, b)
    deck_y, deck_depth = 9.76, 8.8
    stair_center = 15.2
    front, back = 0.34, deck_depth - 0.38
    outside = ((0.4, stair_center - 2.9), (stair_center + 2.9, length - 0.5))
    truss_bottom, truss_top = deck_y + 2.63, deck_y + 4.13
    steel, orange = mats["steel"], mats["orange"]

    # Timber boards over the raised porch, with a narrow charcoal fascia.
    for row in range(41):
        depth = (row + 0.5) * deck_depth / 41
        spans = math.ceil(length / 3.65)
        for i in range(spans):
            left, right = i * length / spans, (i + 1) * length / spans
            meshes.box(RANDOM.choice(timber), frame, (left + right) / 2, deck_y - 0.062, depth,
                       right - left - 0.009, 0.12, deck_depth / 41 - 0.008)
    for low, high in outside:
        meshes.box(timber[1], frame, (low + high) / 2, deck_y - 0.40, -0.018, high - low, 0.80, 0.135)
        for row in range(1, 7):
            meshes.box(mats["rail"], frame, (low + high) / 2, deck_y + 0.16 * row, 0.15,
                       high - low, 0.024 if row < 6 else 0.056, 0.034)
        for s in range(math.ceil(low), math.floor(high) + 1, 2):
            meshes.box(mats["rail"], frame, s, deck_y + 0.49, 0.15, 0.052, 1.02, 0.055)
    for left, right in ((0.4, stair_center - 2.9), (stair_center + 2.9, 34)):
        count = math.ceil((right - left) / 0.31)
        stride = (right - left) / count
        for i in range(count):
            meshes.box(RANDOM.choice(timber), frame, left + stride * (i + 0.5), deck_y - 1.35, -0.035,
                       stride - 0.006, 2.68, 0.15)
    entry_stairs(meshes, frame, stair_center, deck_y, mats["concrete"], mats["rail"], orange)

    # Open orange diagonal truss, black corrugated roof, and suspended red
    # letters are the three strongest cues in the contemporary site photos.
    for h in (truss_bottom, truss_top):
        meshes.box(orange, frame, length / 2, h, front, length - 0.2, 0.14, 0.14)
    bays = 35
    step = length / bays
    for i in range(bays + 1):
        s = min(length - 0.18, max(0.18, i * step))
        meshes.box(orange, frame, s, (truss_bottom + truss_top) / 2, front, 0.08, 1.53, 0.10)
        if i < bays:
            h1, h2 = (truss_bottom, truss_top) if i % 2 == 0 else (truss_top, truss_bottom)
            meshes.bar(orange, frame(s, h1, front), frame(min(length - 0.18, (i + 1) * step), h2, front), 0.068, 0.099)
        if i % 3 == 0:
            meshes.box(orange, frame, s, deck_y + 1.30, front, 0.16, 2.6, 0.16)
            meshes.box(steel, frame, s, deck_y + 2.17, back, 0.16, 4.34, 0.16)
            meshes.box(steel, frame, s, deck_y - 1.5, back, 0.25, 3.0, 0.25)
            meshes.box(steel, frame, s, truss_top - 0.035, deck_depth / 2, 0.14, 0.19, deck_depth)
            meshes.box(steel, frame, s + 0.18, truss_top - 0.37, 2.95, 0.027, 0.66, 0.027)
            meshes.box(mats["amber"], frame, s + 0.18, truss_top - 0.72, 2.95, 0.18, 0.12, 0.18)
    meshes.box(mats["roof"], frame, length / 2, truss_top + 0.16, deck_depth / 2,
               length + 0.45, 0.18, deck_depth + 0.85)
    meshes.box(mats["roof"], frame, length / 2, truss_top + 0.12, -0.45, length + 0.45, 0.29, 0.08)
    for i in range(1, math.ceil(length / 0.65)):
        meshes.box(mats["roof"], frame, i * 0.65, truss_top + 0.26, deck_depth / 2,
                   0.055, 0.04, deck_depth + 0.70)
    outward = ((b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length)
    sign("PONCE CITY MARKET", frame(stair_center + 1.1, truss_top - 0.52, front - 0.19),
         1.28, mats["red"], facing=outward, compression=0.68)

    deck_screen(meshes, frame, [(0.7, 12.35), (18.05, 32), (32.2, 62), (62.3, length - 1)],
                back, deck_y + 0.19, timber[2], steel)
    x, _, z = frame(stair_center, deck_y, deck_depth)
    trestle(meshes, (x, z), (-153.5, -876.35), deck_y, timber, steel, mats["rail"])

    # Open parking levels visible behind the south side in the front photo.
    for floor in range(4):
        top = deck_y + floor * 3.6 + 0.26
        meshes.box(mats["concrete"], frame, 47.5, top, 12.7, 39.0, 0.65, 4.2)
        if floor < 3:
            for s in range(28, 68, 6):
                meshes.box(mats["concrete"], frame, s, top + 1.65, 10.8, 0.52, 3.3, 0.61)
        else:
            meshes.box(mats["concrete"], frame, 47.5, top + 0.43, 10.67, 39.0, 0.76, 0.19)


def grass_tufts(meshes, spots, grass, blades=43):
    uv = [(0, 0), (1, 0), (0.9, 0.65), (0.5, 1), (0.1, 0.65)]
    for x, y, z in spots:
        for _ in range(blades):
            heading = RANDOM.uniform(0, math.tau)
            front, side = math.cos(heading), math.sin(heading)
            height = RANDOM.uniform(0.18, 0.46)
            radius = RANDOM.uniform(0.06, 0.24)
            width = RANDOM.uniform(0.006, 0.018)
            lean = RANDOM.uniform(0.10, 0.26)
            base_x, base_z = x + front * radius, z + side * radius
            mid_x, mid_z = base_x + front * lean * 0.43, base_z + side * lean * 0.43
            meshes.face(RANDOM.choice(grass), [(base_x - side * width, y, base_z + front * width),
                                                (base_x + side * width, y, base_z - front * width),
                                                (mid_x + side * width / 2, y + height * 0.65, mid_z - front * width / 2),
                                                (base_x + front * lean, y + height, base_z + side * lean),
                                                (mid_x - side * width / 2, y + height * 0.65, mid_z + front * width / 2)], uv)


def blade_drifts(meshes, spots, palette, seed_heads=None):
    tall = seed_heads is not None
    rand = Random(317 if tall else 885)
    for x, y, z, scale in spots:
        for i in range(16 if tall else 12):
            heading = rand.uniform(0, math.tau)
            along = Vector((math.cos(heading), 0, math.sin(heading)))
            across = Vector((-along.z, 0, along.x))
            height = scale * rand.uniform(0.36, 0.88) if tall else scale * rand.uniform(0.18, 0.41)
            width = scale * rand.uniform(0.013, 0.025)
            reach = height * rand.uniform(0.32, 0.68)
            root = Vector((x, y, z)) + along * rand.uniform(0.015, 0.11)
            knee = root + along * reach * 0.36 + Vector((0, height * 0.72, 0))
            tip = root + along * reach + Vector((0, height, 0))
            wobble = across * width * 0.6
            mat = rand.choice(palette)
            meshes.face(mat, [root - across * width, root + across * width, knee + wobble, knee - wobble],
                        [(0, 0), (1, 0), (0.75, 0.68), (0.25, 0.68)])
            meshes.face(mat, [knee - wobble, knee + wobble, tip], [(0.25, 0.68), (0.75, 0.68), (0.5, 1)])
            if tall and i % 4 == 0:
                tip += Vector((0, 0.045, 0))
                meshes.face(seed_heads, [tip - across * 0.015, tip - Vector((0, 0.056, 0)),
                                         tip + across * 0.014, tip + Vector((0, 0.081, 0))],
                            [(0, 0.5), (0.5, 0), (1, 0.5), (0.5, 1)])


def tint_surface(meshes, mat, geometry, *, grain=0.7, variation=0.10, pour=0):
    def tone(x, _, z, alpha):
        cloud = 0.56 * math.sin(x * 0.53 + z * 0.28) * math.cos(z * 0.37) + 0.44 * math.sin(z * 1.33 + x * 0.91)
        light = 1 - variation * (0.5 + 0.5 * cloud) - pour
        return (light, light * (1 - 0.11 * variation), light * (1 - 0.25 * variation), alpha)

    positions = geometry["positions"]
    indices = geometry["indices"]
    opacity = geometry.get("opacity")
    for i in range(0, len(indices), 3):
        tri = indices[i:i + 3]
        corners = [positions[3 * index:3 * index + 3] for index in tri]
        colors = [tone(*p, opacity[index] if opacity is not None else 1) for index, p in zip(tri, corners)]
        meshes.face(mat, corners, [(x * grain, -z * grain) for x, _, z in corners], colors)


def surface_alpha(mat):
    vertex_color = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    vertex_color.layer_name = "Ground tint"
    mat.node_tree.links.new(vertex_color.outputs["Alpha"], mat.node_tree.nodes.get("Principled BSDF").inputs["Alpha"])


def paved_trail(meshes, data):
    joint = material("Trail_Joints", "959287", 0.96, emission=0.09)
    concrete = material("Trail_Concrete", "D5CFC1", 0.89, emission=0.15)
    gravel = material("Trail_Gravel_Shoulder", "AA9679", 0.96, emission=0.12)
    mulch = material("Trail_Planting_Beds", "A08B6A", 0.96, emission=0.10)
    turf = material("Trail_Porch_Lawn", "8E975B", 0.95, emission=0.13)
    surface_alpha(turf)
    rope = material("Trail_Lawn_Rope", "6A5945", 0.92)
    short = [material(f"Trail_Sedge_{i + 1}", color, 0.94, emission=0.19)
             for i, color in enumerate(("789052", "9B9E62", "A99A6D"))]
    tall = [material(f"Trail_Meadow_{i + 1}", color, 0.94, emission=0.23)
            for i, color in enumerate(("AA9459", "C1AA79", "909653"))]
    seed_heads = material("Trail_Seed_Heads", "CAA875", 0.92, emission=0.19)
    for mat, scan, color, detail, bump in (
        (concrete, "concrete", "D6D0C3", 0.60, 0.37),
        (gravel, "trail", "B5A285", 0.64, 0.49),
        (mulch, "grass", "A38C6C", 0.53, 0.43),
        (turf, "grass", "8E9861", 0.70, 0.33),
    ):
        path = ROOT / "assets/ground" / scan
        albedo_map(mat, tinted_scan(path / "color.jpg", mat.name, color, detail))
        normal_map(mat, path / "normal.jpg", bump)

    def surface(mat, geometry, **options):
        tint_surface(meshes, mat, geometry, **options)

    for lawn in data["lawns"]:
        surface(turf, lawn, grain=0.68, variation=0.36)
    for shoulder in data["shoulders"]:
        surface(gravel, shoulder, grain=1.18, variation=0.18)
    surface(joint, data["joints"])
    for i, slab in enumerate(data["slabs"]):
        surface(concrete, slab, variation=0.15, pour=0.095 * (0.5 + 0.5 * math.sin(i * 2.2)))
    for entry in data["entries"]:
        surface(concrete, entry, pour=0.035)
    for bed in data["beds"]:
        surface(mulch, bed, variation=0.29)
    blade_drifts(meshes, data["shortGrass"], short)
    blade_drifts(meshes, data["tallGrass"], tall, seed_heads)
    signal = data["signal"]
    for lawn in signal["lawns"]:
        surface(turf, lawn, grain=0.68, variation=0.36)
    for i, slab in enumerate([*signal["slabs"], *signal["deckSlabs"]]):
        surface(concrete, slab, variation=0.15, pour=0.095 * (0.5 + 0.5 * math.sin((i + len(data["slabs"])) * 2.2)))
    for bed in signal["beds"]:
        surface(mulch, bed, variation=0.29)
    blade_drifts(meshes, signal["plants"], tall, seed_heads)
    south = data["south"]
    for lawn in south["lawns"]:
        surface(turf, lawn, grain=0.68, variation=0.36)
    for i, slab in enumerate(south["slabs"]):
        surface(concrete, slab, variation=0.17, pour=0.098 * (0.5 + 0.5 * math.sin(i * 2.2)))
    for seam in south["deckSeams"]:
        surface(joint, seam)
    for walk in south["walks"]:
        surface(concrete, walk, grain=0.77, variation=0.16, pour=0.041)
    for bed in south["beds"]:
        surface(mulch, bed, variation=0.29)
    blade_drifts(meshes, south["plants"], tall, seed_heads)
    court = data["court"]
    for lawn in court["lawns"]:
        surface(turf, lawn, grain=0.68, variation=0.36)
    for i, slab in enumerate(court["slabs"]):
        surface(concrete, slab, variation=0.14, pour=0.069 * (0.5 + 0.5 * math.sin(i * 2.2 + 0.5)))
    surface(concrete, court["walk"], grain=0.77, pour=0.046)
    for bed in court["beds"]:
        surface(mulch, bed, variation=0.28)
    blade_drifts(meshes, court["grasses"], tall, seed_heads)
    for posts in data["ropeRuns"]:
        tops = []
        for x, y, z in posts:
            base, top = (x, y, z), (x, y + 0.49, z)
            meshes.bar(rope, base, top, 0.026)
            tops.append(top)
        for a, b in zip(tops, tops[1:]):
            mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.16, (a[2] + b[2]) / 2)
            meshes.bar(rope, a, mid, 0.020)
            meshes.bar(rope, mid, b, 0.020)


def tapered_branch(meshes, bark, a, b, start_radius, end_radius):
    axis = (b - a).normalized()
    across = axis.orthogonal().normalized()
    other = axis.cross(across)
    sides = 6
    ring = [math.cos(i * math.tau / sides) * across + math.sin(i * math.tau / sides) * other for i in range(sides)]
    for i, first in enumerate(ring):
        second = ring[(i + 1) % sides]
        meshes.face(bark, [a + start_radius * first, a + start_radius * second,
                           b + end_radius * second, b + end_radius * first], [(0, 0), (1, 0), (1, 1), (0, 1)])


def leaf(meshes, mat, center, length, width, heading, pitch):
    across = Vector((-math.sin(heading), 0, math.cos(heading))) * width
    front = Vector((math.cos(heading), pitch, math.sin(heading))).normalized() * length
    meshes.face(mat, [center - front * 0.55, center + across, center + front,
                      center + front * 0.4 - across * 0.81], [(0, 0), (1, 0.5), (0.6, 1), (0, 0.65)])


def leaf_spray(meshes, center, radius, length, palette, rand, *, bloom=None, count=24):
    for _ in range(count):
        offset = Vector((rand.uniform(-1, 1), rand.uniform(-0.61, 0.61), rand.uniform(-1, 1))) * radius
        face = center + offset
        heading = rand.uniform(0, math.tau)
        size = length * rand.uniform(0.70, 1.31)
        leaf(meshes, rand.choice(palette), face, size, size * rand.uniform(0.32, 0.62), heading, rand.uniform(-0.67, 0.82))
        if bloom is not None and rand.random() < 0.15:
            flower = face + Vector((0, size * 0.24, 0))
            for turn in (heading, heading + math.pi / 2):
                leaf(meshes, bloom, flower, size * 0.41, size * 0.25, turn, 0.57)


def landscape_tree(meshes, p, bark, branch_bark, leaves, flowers, rand, *, density):
    species = p.get("species")
    pine = species == "pine"
    small = species in ("dogwood", "myrtle")
    bloom = flowers if small and p["along"] < 60 else None
    root = Vector((p["x"], p["y"] - 0.035, p["z"]))
    height = (10.0 if pine else 5.9 if small else 7.6) * p["scale"]
    reach = (1.54 if pine else 1.63 if small else 2.23) * p["scale"]
    girth = (0.23 if pine else 0.175 if small else 0.27) * p["scale"]
    lean = Vector((rand.uniform(-0.16, 0.16), 0, rand.uniform(-0.16, 0.16)))

    def spine(fraction):
        return root + Vector((0, height * fraction, 0)) + lean * (height * fraction * fraction)

    tapered_branch(meshes, bark, root, spine(0.40), girth, girth * 0.66)
    tapered_branch(meshes, branch_bark, spine(0.40), spine(0.68), girth * 0.66, girth * 0.37)
    tapered_branch(meshes, branch_bark, spine(0.68), spine(1.0), girth * 0.37, girth * 0.08)
    heading = rand.uniform(0, math.tau)
    for i in range(10):
        angle = heading + i * 2.39996 + rand.uniform(-0.28, 0.28)
        outward = Vector((math.cos(angle), 0, math.sin(angle)))
        lower = 0.61 if pine else 0.52
        along = lower + i * (0.84 - lower) / 9 + rand.uniform(-0.024, 0.024)
        origin = spine(along)
        reach_here = reach * (1.04 - 0.41 * (i / 9) ** 1.5) * rand.uniform(0.80, 1.15)
        turn = origin + outward * reach_here * 0.52 + Vector((0, height * rand.uniform(0.06, 0.091), 0))
        end = origin + outward * reach_here + Vector((0, height * rand.uniform(0.11, 0.17), 0))
        tapered_branch(meshes, branch_bark, origin, turn, girth * 0.38, girth * 0.20)
        tapered_branch(meshes, branch_bark, turn, end, girth * 0.20, girth * 0.055)
        side = Vector((-outward.z, 0, outward.x))
        for j in range(5):
            spread = rand.uniform(0.26, 0.56) * reach * (1 if j % 2 else -1)
            stem = turn.lerp(end, j / 5)
            tip = stem + side * spread + outward * rand.uniform(0.03, 0.51) + Vector((0, rand.uniform(0.22, 0.69), 0))
            tapered_branch(meshes, branch_bark, stem, tip, girth * 0.09, girth * 0.023)
            palette = leaves[:3] if pine else leaves[:4] if i < 4 else leaves[1:]
            leaf_spray(meshes, tip, reach * rand.uniform(0.26, 0.40), 0.24 if small else 0.31,
                       palette, rand, bloom=bloom, count=density)
    leaf_spray(meshes, spine(0.96), reach * 0.48, 0.28, leaves[1:], rand, bloom=bloom, count=round(density * 52 / 28))


def tree_materials():
    bark = material("Landscape_Tree_Bark", "64533A", 0.91, emission=0.035)
    branch_bark = material("Landscape_Tree_Branch", "7C6D54", 0.91, emission=0.035)
    leaves = [material(f"Landscape_Tree_Leaf_{i + 1}", color, 0.89, emission=0.15)
              for i, color in enumerate(("576B39", "76884A", "889653", "A1A468", "637A45"))]
    flowers = material("Landscape_Tree_Blossom", "D9D8B4", 0.9, emission=0.15)
    return bark, branch_bark, leaves, flowers


def landscape_foliage(meshes, data):
    bark, branch_bark, leaves, flowers = tree_materials()
    rand = Random(803)
    for p in data["trees"]:
        landscape_tree(meshes, p, bark, branch_bark, leaves, flowers, rand, density=28)

    shrubs = [material(f"Trail_Shrub_Leaf_{i + 1}", color, 0.91, emission=0.12)
              for i, color in enumerate(("788248", "5E713E", "939958"))]
    for x, y, z, scale in data["shrubs"]:
        root = Vector((x, y, z))
        for i in range(11):
            angle = i * 2.39996
            offset = Vector((math.cos(angle) * 0.46, rand.uniform(0.24, 0.71), math.sin(angle) * 0.46)) * scale
            tip = root + offset
            tapered_branch(meshes, branch_bark, root, tip, 0.021, 0.008)
            leaf_spray(meshes, tip, 0.34 * scale, 0.14 * scale, shrubs, rand, count=34)

    court_random = Random(815)
    for p in data["court"]["trees"]:
        landscape_tree(meshes, p, bark, branch_bark, leaves, flowers, court_random, density=19)


def ponce_office_wall(meshes, frame, length, span, concrete, trim, glass):
    # The concrete piers and continuous spandrels frame broad, industrial window bays.
    bays = round(length / 6.0)
    bay = length / bays
    sill = span["base"] + 5.30
    floors = 10
    rise = (span["top"] - sill) / floors
    meshes.box(concrete, frame, length / 2, (sill + span["foot"]) / 2, 0.04,
               length, sill - span["foot"], 0.17)
    for j in range(floors):
        floor = sill + j * rise
        meshes.box(concrete, frame, length / 2, floor + 0.36, 0.28, length, 0.72, 0.45)
        center = floor + (rise + 0.72) / 2
        for i in range(bays):
            x = (i + 0.5) * bay
            meshes.box(trim, frame, x, center, 0.045, bay + 0.02, rise - 0.54, 0.21)
            pane_width = (bay - 0.59) / 4
            for k in range(4):
                offset = (k - 1.5) * pane_width
                shade = min(j // 4 + int((i + 2 * j + k) % 7 == 6), len(glass) - 1)
                pane = glass[shade]
                meshes.box(pane, frame, x + offset, center, 0.166,
                           pane_width - 0.052, rise - 0.88, 0.052)
            for fraction in (0.22, 0.58):
                y = floor + 0.76 + (rise - 0.76) * fraction
                meshes.box(trim, frame, x, y, 0.206, bay - 0.55, 0.033, 0.023)
    meshes.box(concrete, frame, length / 2, span["top"] - 0.16, 0.29, length, 0.34, 0.44)
    for i in range(bays + 1):
        x = min(length - 0.22, max(0.22, i * bay))
        meshes.box(concrete, frame, x, (span["top"] + sill) / 2, 0.30, 0.48, span["top"] - sill, 0.54)


def ponce_steps(meshes, frame, x, width, start, deck, drop, steps, concrete, metal):
    for i in range(steps):
        tread = start + i * 0.35
        top = deck - (i + 1) * drop / steps
        meshes.box(concrete, frame, x, top - 0.23, tread + 0.175, width, 0.46, 0.36)
    for x_rail in (x - width / 2 + 0.18, x + width / 2 - 0.18):
        a = frame(x_rail, deck + 0.9, start - 0.10)
        b = frame(x_rail, deck - drop + 0.9, start + steps * 0.35)
        meshes.bar(metal, a, b, 0.041)
        meshes.bar(metal, frame(x_rail, deck - 0.05, start - 0.10), a, 0.038)
        meshes.bar(metal, frame(x_rail, deck - drop, start + steps * 0.35), b, 0.038)


def ponce_terrace_stair(meshes, frame, terrace, concrete, metal):
    # The exposed steel stair meets the raised terrace at the north end of the porch.
    x0, y0, depth = -7.72, 11.86, 4.86
    steps, run, width = 39, 0.28, 1.9
    rise = (terrace - y0) / steps
    top_x = x0 + steps * run
    for i in range(steps):
        x = x0 + (i + 0.5) * run
        y = y0 + (i + 1) * rise
        meshes.box(metal, frame, x, y - 0.075, depth, run + 0.014, 0.15, width)
    meshes.box(concrete, frame, top_x + 0.59, terrace - 0.16, depth, 1.18, 0.32, width + 0.14)
    for d in (depth - width / 2, depth + width / 2):
        meshes.bar(metal, frame(x0, y0 - 0.20, d), frame(top_x, terrace - 0.20, d), 0.25, 0.10)
        meshes.bar(metal, frame(x0, y0 + 1.03, d), frame(top_x, terrace + 1.03, d), 0.042)
        for i in range(0, steps + 1, 4):
            x = x0 + i * run
            y = y0 + i * rise
            meshes.bar(metal, frame(x, y, d), frame(x, y + 1.03, d), 0.039)
        meshes.bar(metal, frame(top_x, terrace + 1.03, d), frame(top_x + 1.18, terrace + 1.03, d), 0.042)
        meshes.bar(concrete, frame(top_x + 0.32, 12.52, d), frame(top_x + 0.32, terrace - 0.16, d), 0.29)


def ponce_frontage(meshes, span, concrete_texture):
    concrete = material("725 Cast Concrete", "C6C0B2", 0.89, emission=0.09)
    albedo_map(concrete, concrete_texture)
    trim = material("725 Dark Bronze Frames", "383B3A", 0.65, 0.14)
    canopy = material("725 Dark Canopy", "454647", 0.79, 0.05, emission=0.08)
    corten = material("725 Weathering Steel Planters", "7C513A", 0.87, emission=0.09)
    amber = material("725 Pendant Lenses", "EAC486", 0.62, emission=0.7)
    letters = material("725 Storefront Lettering", "E9E5DB", 0.7, emission=0.34)
    mulch = material("725 Planter Soil", "62503B", 0.94)
    timber = [material(f"725 Deck Board {i + 1}", color, 0.89, emission=0.17)
              for i, color in enumerate(("AC8564", "BA956F", "A37C5D"))]
    glass = [material(f"725 Office Glass {i + 1}", color, 0.39, 0.13, emission=0.26)
             for i, color in enumerate(("829CA8", "8FAABB", "7093A8", "80A8C0"))]
    retail = [material(f"725 Storefront Glass {i + 1}", color, 0.42, 0.1, emission=0.33)
              for i, color in enumerate(("697778", "7F8A85", "8A8B77"))]
    grasses = [material(f"725 Terrace Planting {i + 1}", color, 0.92, emission=0.13)
               for i, color in enumerate(("7D9053", "A6A473", "585F36"))]

    ring = span["ring"]
    frame, length = wall_frame(ring[0], ring[-1])
    ponce_office_wall(meshes, frame, length, span, concrete, trim, glass)
    north_frame, north_length = wall_frame(ring[1], ring[0])
    ponce_office_wall(meshes, north_frame, north_length, span, concrete, trim, glass)

    # A covered grocery porch carries the planted office terrace over the timber deck.
    start, end = 3.4, 51.0
    deck, roof = 14.55, 19.22
    deck_edge, roof_edge = 8.25, 6.45
    center = (start + end) / 2
    meshes.box(concrete, frame, center, deck - 1.39, deck_edge / 2, end - start, 2.58, deck_edge)
    n_boards = round(deck_edge / 0.19)
    board = deck_edge / n_boards
    for row in range(n_boards):
        position = board * (row + 0.5)
        joints = [start] + [start + 2.1 + (row % 3) * 0.91 + 4.35 * j for j in range(10)] + [end]
        for i, (a, b) in enumerate(zip(joints, joints[1:])):
            meshes.box(timber[(row + i * 3 + row // 3) % 3], frame, (a + b) / 2, deck - 0.052,
                       position, b - a - 0.009, 0.104, board - 0.01)
    meshes.box(canopy, frame, center, roof, roof_edge / 2, end - start + 1.0, 0.78, roof_edge)
    meshes.box(concrete, frame, center, roof + 0.42, roof_edge / 2, end - start + 1.02, 0.095, roof_edge + 0.02)
    retail_bay = (end - start) / 9
    for i in range(10):
        x = start + i * retail_bay
        meshes.box(concrete, frame, x, (roof + deck) / 2, roof_edge - 0.47,
                   0.51, roof - deck, 0.51)
        meshes.box(canopy, frame, x, roof - 0.62, roof_edge / 2, 0.29, 0.52, roof_edge - 0.16)
    for i in range(9):
        x = start + (i + 0.5) * retail_bay
        meshes.box(trim, frame, x, deck + 1.92, 0.23, retail_bay - 0.24, 3.82, 0.32)
        for k in range(4):
            pane = (retail_bay - 0.37) / 4
            offset = (k - 1.5) * pane
            meshes.box(retail[(2 * i + k) % 3], frame, x + offset, deck + 1.96, 0.421,
                       pane - 0.062, 3.43, 0.09)
        for y in (deck + 0.48, deck + 2.43, deck + 3.04):
            meshes.box(trim, frame, x, y, 0.483, retail_bay - 0.30, 0.066, 0.05)
        meshes.box(canopy, frame, x, deck + 3.48, 0.51, retail_bay - 0.29, 0.72, 0.16)
        meshes.bar(trim, frame(x, roof - 0.41, 4.4), frame(x, roof - 0.87, 4.4), 0.034)
        meshes.box(amber, frame, x, roof - 0.9, 4.4, 0.45, 0.08, 0.38)

    # Use plain lettering above the doors and model the access and planted edges from photos.
    origin = Vector(frame(0, 0, 0))
    facing = Vector(frame(0, 0, 1)) - origin
    sign("725 PONCE", frame(start + 4.5 * retail_bay, deck + 3.46, 0.62), 0.46, letters, facing)
    for x, width, drop in ((7.2, 4.6, 1.18), (18.6, 4.1, 0.92), (44.3, 3.6, 1.15)):
        ponce_steps(meshes, frame, x, width, deck_edge - 0.05, deck, drop, round(drop / 0.17), concrete, trim)

    terrace = roof + 0.47
    ponce_terrace_stair(meshes, frame, terrace, concrete, trim)
    meshes.bar(trim, frame(start, terrace + 1.03, roof_edge - 0.18),
               frame(end, terrace + 1.03, roof_edge - 0.18), 0.045)
    for i in range(25):
        x = start + i * (end - start) / 24
        meshes.bar(trim, frame(x, terrace, roof_edge - 0.18), frame(x, terrace + 1.03, roof_edge - 0.18), 0.041)
    for height in (0.30, 0.53, 0.76):
        meshes.bar(trim, frame(start, terrace + height, roof_edge - 0.18),
                   frame(end, terrace + height, roof_edge - 0.18), 0.021)

    spots = []
    planters = [(13, deck, 8, 4.5), (25, deck, 8, 5), (34, deck, 7.9, 5.6), (49, deck, 7.7, 2.5)]
    planters += [(x, terrace, 5.2, 2.8) for x in (6, 15, 27, 38, 48)]
    for x, y, depth, width in planters:
        meshes.box(corten, frame, x, y + 0.18, depth, width, 0.46, 1.19)
        meshes.box(mulch, frame, x, y + 0.411, depth, width - 0.07, 0.018, 1.12)
        for i in range(round(width * 3.4)):
            offset = -width / 2 + 0.18 + i * 0.28
            spots.append(frame(x + offset, y + 0.43, depth + 0.25 * math.sin(i * 2.1)))
    grass_tufts(meshes, spots, grasses, blades=25)


def ford_window(meshes, frame, center, opening, sill, spring, materials, shade, rise=0):
    """Eight-column steel sash, with a shallow segmental head on the upper floor."""
    trim, glazes = materials["sash"], materials["glass"]
    left, right = center - opening / 2, center + opening / 2
    radius = (opening * opening / 4 + rise * rise) / (2 * rise) if rise else 1

    def arch(x):
        return spring + rise - radius + math.sqrt(max(0, radius * radius - (x - center) ** 2)) if rise else spring

    columns = 8 if opening > 3.5 else 5
    rows = 5 if opening > 3.5 else 4
    uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    ground = 0.60
    for i in range(columns):
        x0, x1 = left + opening * i / columns, left + opening * (i + 1) / columns
        for j in range(rows):
            low = sill + (spring - sill) * j / rows
            y0 = arch(x0) if j == rows - 1 else sill + (spring - sill) * (j + 1) / rows
            y1 = arch(x1) if j == rows - 1 else y0
            pane = shade if (i + 2 * j + shade) % 7 else (shade + 1) % len(glazes)
            meshes.face(glazes[pane], [frame(x0, low, ground), frame(x1, low, ground),
                                       frame(x1, y1, ground), frame(x0, y0, ground)], uv)
    for i in range(columns + 1):
        x = left + opening * i / columns
        width = 0.078 if i in (0, columns // 2, columns) else 0.038
        meshes.box(trim, frame, x, (sill + arch(x)) / 2, 0.64, width, arch(x) - sill + 0.032, 0.073)
    for j in range(rows):
        y = sill + (spring - sill) * j / rows
        meshes.box(trim, frame, center, y, 0.64, opening, 0.038 if j else 0.09, 0.072)
    for i in range(columns):
        a = left + opening * i / columns
        b = left + opening * (i + 1) / columns
        meshes.bar(trim, frame(a, arch(a), 0.64), frame(b, arch(b), 0.64), 0.070)
        if rise:
            meshes.face(materials["stone"], [frame(a, arch(a), 0.86), frame(b, arch(b), 0.86),
                                             frame(b, spring + rise + 0.52, 0.86), frame(a, spring + rise + 0.52, 0.86)], uv)
            meshes.bar(materials["stone"], frame(a, arch(a) + 0.07, 0.87),
                       frame(b, arch(b) + 0.07, 0.87), 0.125, 0.17)


def ford_patios(meshes, frame, materials):
    timber, steel, zinc = materials["timber"], materials["sash"], materials["stone"]
    # Three terraces step along the footprint below the trail's grade changes.
    for first, last, deck, depth, rail in ((55.4, 68.6, 11.26, 4.8, steel),
                                          (69.05, 79.0, 11.58, 5.8, steel),
                                          (79.45, 90.55, 11.95, 6.15, zinc)):
        center = (first + last) / 2
        meshes.box(materials["base"], frame, center, deck - 0.97, depth / 2, last - first, 1.74, depth)
        boards = round(depth / 0.20)
        spacing = depth / boards
        for i in range(boards):
            joint = first + (last - first) * (0.40 + 0.09 * (i % 3))
            for j, (a, b) in enumerate(((first, joint), (joint + 0.014, last))):
                meshes.box(timber[(i + j) % len(timber)], frame, (a + b) / 2, deck - 0.058,
                           (i + 0.5) * spacing, b - a - 0.007, 0.116, spacing - 0.011)
        left, right = first + 0.15, last - 0.15
        rails = ((left, center - 0.88), (center + 0.88, right))
        for a, b in rails:
            for h in (0.15, 0.55, 1.02):
                meshes.bar(rail, frame(a, deck + h, depth), frame(b, deck + h, depth), 0.049 if h > 1 else 0.028)
            sections = max(1, round((b - a) / 1.5))
            for i in range(sections + 1):
                t = a + (b - a) * i / sections
                meshes.bar(rail, frame(t, deck, depth), frame(t, deck + 1.03, depth), 0.055)
        for s in (left, right):
            meshes.bar(rail, frame(s, deck + 1.02, depth), frame(s, deck + 1.02, 1.25), 0.047)
        for step in range(3):
            tread = deck - (step + 1) * 0.16
            bottom = deck - 1.30
            meshes.box(materials["base"], frame, center, (tread + bottom) / 2,
                       depth + (step + 0.5) * 0.27, 1.70, tread - bottom, 0.28)

        # Solid colors stand in for the clusters of seasonal café umbrellas in the photos.
        for i, (s, d) in enumerate(((first + 2.15, depth - 1.58), (last - 2.0, depth - 1.48))):
            canopy = materials["canvas"][(i + (0 if first < 79 else 2)) % 3]
            tip = frame(s, deck + 2.65, d)
            meshes.bar(steel, frame(s, deck, d), tip, 0.038)
            rim = [frame(s + 1.05 * math.cos(k * math.tau / 8), deck + 2.28,
                         d + 1.05 * math.sin(k * math.tau / 8)) for k in range(8)]
            for k, point in enumerate(rim):
                meshes.face(canopy, [tip, point, rim[(k + 1) % 8]], [(0.5, 1), (0, 0), (1, 0)])
            meshes.box(timber[0], frame, s, deck + 0.75, d, 0.72, 0.062, 0.72)
            for offset in (-0.59, 0.59):
                meshes.box(rail, frame, s + offset, deck + 0.44, d, 0.36, 0.042, 0.37)
                meshes.box(rail, frame, s + offset * 1.29, deck + 0.63, d, 0.042, 0.38, 0.36)
                for dz in (-0.13, 0.13):
                    meshes.bar(rail, frame(s + offset, deck + 0.02, d + dz),
                               frame(s + offset, deck + 0.43, d + dz), 0.026)


def ford_frontage(meshes, span):
    brick = material("Ford Factory red brick", "A7634F", 0.88, emission=0.07)
    stone = material("Ford Factory painted arch surrounds", "DEDAD1", 0.84, emission=0.13)
    white_brick = material("Ford Factory south return", "BCBDB6", 0.92, emission=0.06)
    brick_scan = ROOT / "assets/landmarks/textures/brick"
    albedo_map(brick, tinted_scan(brick_scan / "color.jpg", brick.name, "A6634E", 0.62))
    normal_map(brick, brick_scan / "normal.jpg", 0.35)
    albedo_map(white_brick, tinted_scan(brick_scan / "color.jpg", white_brick.name, "C6C5BE", 0.20))
    normal_map(white_brick, brick_scan / "normal.jpg", 0.23)
    sash = material("Ford Factory dark steel sash", "363E3A", 0.65, 0.12, emission=0.06)
    constone = material("Ford Factory limestone plinth", "A9A298", 0.91, emission=0.06)
    glass = [material(f"Ford Factory glazing {i + 1}", color, 0.41, 0.16, emission=0.23)
             for i, color in enumerate(("91ACA7", "78908F", "A2AAA0", "536667"))]
    tile = material("Ford Factory blue tile accents", "618EAA", 0.52, emission=0.21)
    tile_center = material("Ford Factory cream tile centers", "CFB883", 0.51, emission=0.23)
    navy = material("Ford Factory woven awnings", "30383D", 0.85, emission=0.09)
    teal = material("Ford Factory entrance lettering", "75B1B2", 0.68, emission=0.29)
    wood = [material(f"Ford Factory patio board {i + 1}", color, 0.83, emission=0.095)
            for i, color in enumerate(("9A806A", "AE9276", "A08873"))]
    canopies = [material(f"Ford Factory patio canvas {i + 1}", color, 0.85, emission=0.12)
                for i, color in enumerate(("B64D49", "A84746", "DBD8C7"))]
    mats = {"stone": stone, "sash": sash, "glass": glass, "timber": wood, "base": constone, "canvas": canopies}

    ring = span["ring"]
    frame, length = wall_frame(ring[0], ring[2])
    top, foot = span["top"], span["foot"]
    retail_top = 15.81
    meshes.box(brick, frame, length / 2, (retail_top + foot) / 2, 0.38, length, retail_top - foot, 0.28)
    meshes.box(brick, frame, length / 2, (30.20 + retail_top) / 2, 0.38, length, 30.20 - retail_top, 0.34)
    meshes.box(constone, frame, length / 2, 9.00, 0.54, length, 3.90, 0.20)
    for y, height, depth in ((15.72, 0.46, 0.86), (16.14, 0.26, 0.97),
                             (30.16, 0.18, 0.95), (30.69, 0.96, 0.85),
                             (31.32, 0.29, 1.04), (31.68, 0.26, 1.14)):
        meshes.box(stone, frame, length / 2, y, depth / 2, length, height, depth)
    meshes.box(brick, frame, length / 2, (31.81 + top) / 2, 0.32, length, top - 31.81, 0.67)
    meshes.box(stone, frame, length / 2, top - 0.02, 0.39, length + 0.10, 0.17, 0.82)

    bays = 15
    width = length / bays
    for i in range(bays):
        x = (i + 0.5) * width
        opening = width - 0.99
        for y0, y1, rise in ((16.58, 19.96, 0), (21.14, 24.51, 0), (25.76, 28.97, 0.69)):
            ford_window(meshes, frame, x, opening, y0, y1, mats, (i + round(y0)) % 3, rise)
            meshes.box(stone, frame, x, y0 - 0.047, 0.69, opening + 0.19, 0.11, 0.38)
            if not rise:
                next_sill = 21.14 if y0 < 20 else 25.76
                meshes.box(brick, frame, x, (y1 + next_sill) / 2, 0.55,
                           width + 0.024, next_sill - y1, 0.32)
        glass_base = 11.08 if i >= 9 else 12.55
        ford_window(meshes, frame, x, opening - 0.20, glass_base, retail_top - 0.24, mats, 3)
        for offset in (-0.26, 0.26):
            meshes.box(sash, frame, x + offset, glass_base + 1.05, 0.73, 0.054, 2.18, 0.081)
            meshes.box(constone, frame, x + offset * 0.76, glass_base + 1.11, 0.79, 0.037, 0.22, 0.050)

    for i in range(bays + 1):
        x = min(length - 0.24, max(0.24, i * width))
        meshes.box(brick, frame, x, 21.88, 0.62, 0.99 if 0 < i < bays else 0.48, 14.1, 0.58)
        meshes.box(stone, frame, x, 29.53, 0.69, 0.99 if 0 < i < bays else 0.48, 1.58, 0.37)
        if 0 < i < bays:
            meshes.box(tile, frame, x, 29.70, 0.887, 0.32, 0.29, 0.036)
            meshes.box(tile_center, frame, x, 29.70, 0.91, 0.13, 0.12, 0.026)

    # Dark shop canopies sit below the limestone belt course on the south half.
    for first, last in ((61.8, 68.3), (71.2, 74.92), (77.7, 84.38), (84.51, 90.91)):
        center = (first + last) / 2
        meshes.box(navy, frame, center, 16.05, 1.00, last - first, 0.15, 1.97)
        meshes.box(navy, frame, center, 15.59, 1.94, last - first, 0.89, 0.16)
        for x in (first + 0.12, last - 0.12):
            meshes.bar(sash, frame(x, 16.25, 0.59), frame(x, 15.20, 1.94), 0.045)
    facing = Vector(frame(0, 0, 1)) - Vector(frame(0, 0, 0))
    sign("FORD FACTORY LOFTS", frame(65.04, 15.68, 2.035), 0.38, teal, facing, 0.88)
    ford_patios(meshes, frame, mats)

    # The south wall is painted pale and visible on the approach to 725 Ponce.
    south, depth = wall_frame(ring[2], ring[4])
    meshes.box(white_brick, south, depth / 2, (top + foot) / 2, 0.40, depth, top - foot, 0.29)
    meshes.box(stone, south, depth / 2, top - 0.05, 0.44, depth, 0.19, 0.91)
    for x in (3.1, 8.0, 13.0, 18.2, 23.7, 29.5, 35.6):
        opening = 3.62 if x < 4 else 2.53
        for y in (16.54, 21.13, 25.78):
            ford_window(meshes, south, x, opening, y, y + 2.86, mats, 1 if x < 8 else 2)
            meshes.box(stone, south, x, y - 0.04, 0.57, opening + 0.17, 0.09, 0.24)


def signal_plaza(meshes, frame, deck, concrete_texture, materials):
    base, steel = materials["concrete"], materials["steel"]
    pavers = material("Signal House gray pavers", "AAA79F", 0.92, emission=0.047)
    albedo_map(pavers, concrete_texture)
    normal_map(pavers, ROOT / "assets/ground/concrete/normal.jpg", 0.39)
    joints = material("Signal House paver joints", "76716A", 0.95)
    planter = material("Signal House dark planters", "4F4940", 0.93, emission=0.06)
    chair = material("Signal House terracotta chairs", "BE7A5F", 0.81, emission=0.12)
    table = material("Signal House muted teal tables", "608680", 0.73, emission=0.08)
    bark = material("Signal House planter bark", "655844", 0.92)
    leaves = [material(f"Signal House patio foliage {i + 1}", color, 0.94, emission=0.13)
              for i, color in enumerate(("839451", "657943", "A6A76B"))]
    rand = Random(149)
    first, last, back = 2.2, 31.6, 0.50
    uv = [(0, 0), (1, 0), (1, 1), (0, 1)]

    def depth(s):
        return 8.40 + 4.75 * math.sin(math.pi * (s - first) / (last - first))

    def slab_point(s, row, height):
        # Bend the paver courses toward the outer edge of the terrace.
        return frame(s, height, back + (depth(s) - back) * row)

    for i in range(34):
        a, b = first + (last - first) * i / 34, first + (last - first) * (i + 1) / 34
        side_a, side_b = depth(a), depth(b)
        meshes.face(base, [frame(a, deck - 1.3, side_a), frame(b, deck - 1.3, side_b),
                           frame(b, deck + 0.035, side_b), frame(a, deck + 0.035, side_a)], uv)
        meshes.face(joints, [slab_point(a, 0, deck - 0.014), slab_point(a, 1, deck - 0.014),
                             slab_point(b, 1, deck - 0.014), slab_point(b, 0, deck - 0.014)], uv)
        meshes.bar(base, frame(a, deck + 0.045, side_a - 0.055), frame(b, deck + 0.045, side_b - 0.055), 0.11, 0.18)
    for end in (first, last):
        meshes.box(base, frame, end, deck - 0.61, depth(end) / 2, 0.095, 1.22, depth(end))

    rows, tile_width = 34, 0.51
    for row in range(rows):
        left = first + 0.006
        right = first + tile_width * (0.5 if row % 2 else 1)
        while left < last - 0.022:
            right = min(right, last - 0.010)
            r0, r1 = (row + 0.033) / rows, (row + 0.963) / rows
            corners = [slab_point(left, r0, deck), slab_point(left, r1, deck),
                       slab_point(right, r1, deck), slab_point(right, r0, deck)]
            gray = rand.uniform(0.47, 0.74)
            meshes.face(pavers, corners, [(x * 0.8, -z * 0.8) for x, _, z in corners], [(gray, gray, gray, 1)] * 4)
            left = right + 0.020
            right += tile_width

    # Dark trellises, tree circles, and painted café furniture are documented in the patio photo.
    for s in (6.8, 13.4, 20.4, 26.8):
        d = 8.7 if s < 24 else 7.4
        center = Vector(frame(s, deck + 0.005, d))
        tapered_branch(meshes, planter, center, center + Vector((0, 0.24, 0)), 0.62, 0.60)
        ring = [frame(s + math.cos(k * math.tau / 12) * 0.59, deck + 0.237, d + math.sin(k * math.tau / 12) * 0.59) for k in range(12)]
        for k, p in enumerate(ring):
            meshes.face(planter, [frame(s, deck + 0.237, d), ring[(k + 1) % 12], p], uv[:3])
        trunk_top = center + Vector((0.13, 3.65, 0.04))
        tapered_branch(meshes, bark, center, trunk_top, 0.104, 0.032)
        for i in range(7):
            heading = i * 2.39996
            branch = center + Vector((math.cos(heading) * 0.75, 2.58 + 0.16 * i, math.sin(heading) * 0.79))
            tapered_branch(meshes, bark, center.lerp(trunk_top, 0.52), branch, 0.035, 0.008)
            leaf_spray(meshes, branch, 0.72, 0.19, leaves, rand, count=31)
        leaf_spray(meshes, trunk_top, 0.50, 0.18, leaves, rand, count=32)

    for s, d in ((5.0, 5.8), (9.15, 9.25), (12.1, 6.4), (16.7, 9.75), (20.0, 5.7), (22.6, 10.2), (25.25, 6.0), (28.3, 8.4)):
        tapered_branch(meshes, table, Vector(frame(s, deck, d)), Vector(frame(s, deck + 0.76, d)), 0.081, 0.036)
        center = frame(s, deck + 0.76, d)
        rim = [frame(s + math.cos(i * math.tau / 10) * 0.35, deck + 0.76, d + math.sin(i * math.tau / 10) * 0.35) for i in range(10)]
        for i, p in enumerate(rim):
            meshes.face(table, [center, rim[(i + 1) % 10], p], uv[:3])
        for offset in (-0.62, 0.62):
            x = s + offset
            meshes.box(chair, frame, x, deck + 0.44, d, 0.35, 0.038, 0.39)
            meshes.box(chair, frame, x + math.copysign(0.13, offset), deck + 0.70, d, 0.042, 0.29, 0.39)
            for z in (d - 0.16, d + 0.16):
                meshes.bar(chair, frame(x - 0.12, deck + 0.01, z), frame(x + 0.11, deck + 0.45, z), 0.024)
                meshes.bar(chair, frame(x + 0.14, deck + 0.01, z), frame(x - 0.07, deck + 0.45, z), 0.024)

    for t in (5.53, 27.8):
        ponce_steps(meshes, frame, t, 3.35, depth(t) - 0.075, deck + 0.045, 0.65, 4, base, steel)


def signal_house(meshes, span, concrete_texture):
    concrete = material("Signal House light gray concrete", "BBBCB7", 0.88, emission=0.08)
    albedo_map(concrete, concrete_texture)
    steel = material("Signal House bronze-black rails and mullions", "454846", 0.63, 0.16, emission=0.055)
    metal = material("Signal House light metal cladding", "D0D0C6", 0.72, 0.24, emission=0.10)
    rib = material("Signal House metal panel seams", "A9ADAA", 0.74, 0.19, emission=0.07)
    shadow = material("Signal House window recess", "3C474B", 0.79, emission=0.08)
    warm = material("Signal House storefront lights", "D5B486", 0.62, emission=0.43)
    glass = [material(f"Signal House window glass {i + 1}", color, 0.34, 0.12, emission=0.20)
             for i, color in enumerate(("728C91", "66828D", "81928E", "526A73"))]

    ring = span["ring"]
    frame, width = wall_frame(ring[10], ring[9])
    deck, tower = 14.15, 31.30
    meshes.box(concrete, frame, width / 2, (tower + span["foot"]) / 2, 0.44, width, tower - span["foot"], 0.60)
    meshes.box(metal, frame, width / 2, tower + 0.38, 0.54, width, 0.90, 0.78)
    meshes.box(shadow, frame, width / 2, 20.15, 0.83, width - 0.32, 11.96, 0.56)
    meshes.box(metal, frame, width / 2, 24.30, 1.36, width, 0.52, 1.20)
    meshes.box(metal, frame, width / 2, 28.05, 1.27, width, 2.34, 1.15)
    meshes.box(concrete, frame, width / 2, (deck + 8.6) / 2, 0.76, width, deck - 8.6, 1.42)

    # High black transoms and multiple steel trellis frames along the patio glazing.
    bays = 8
    bay = 31.6 / bays
    for i in range(bays):
        x = (i + 0.5) * bay + 0.8
        meshes.box(steel, frame, x, 18.58, 1.22, bay - 0.20, 8.55, 0.36)
        for j in range(4):
            pane = bay / 4
            a = x + (j - 1.5) * pane
            meshes.box(glass[(i + j // 2) % len(glass)], frame, a, 16.77, 1.45, pane - 0.074, 4.42, 0.087)
            meshes.box(glass[(i + j // 2 + 1) % len(glass)], frame, a, 21.0, 1.45, pane - 0.071, 3.10, 0.084)
        for y in (15.30, 18.75, 19.49, 20.50, 21.69, 22.63):
            meshes.box(steel, frame, x, y, 1.51, bay - 0.12, 0.060, 0.051)
        meshes.bar(warm, frame(x - 0.56, 19.00, 2.56), frame(x + 0.56, 19.00, 2.56), 0.048)

    for i in range(bays + 1):
        x = i * bay + 0.8
        meshes.bar(steel, frame(x, deck, 4.58), frame(x, 21.87, 4.58), 0.137)
        meshes.bar(steel, frame(x, 23.12, 1.20), frame(x, 21.87, 4.58), 0.153)
    for i in range(37):
        x = 0.9 + i * 0.87
        meshes.bar(steel, frame(x, 22.87, 1.30), frame(x, 21.83, 4.59), 0.062)
    for n, y in ((1.34, 22.88), (2.92, 22.36), (4.59, 21.85)):
        meshes.bar(steel, frame(0.7, y, n), frame(32.6, y, n), 0.115)

    # The north core has pale corrugation and a ribbon window at trail level.
    core_start = 32.7
    core = (core_start + width) / 2
    meshes.box(metal, frame, core, 19.15, 1.48, width - core_start, 8.93, 1.12)
    meshes.box(shadow, frame, core, 17.18, 2.07, width - core_start - 0.53, 1.38, 0.105)
    for i in range(7):
        span_width = (width - core_start - 0.63) / 7
        x = core + (i - 3) * span_width
        meshes.box(glass[(i + 1) % len(glass)], frame, x, 17.18, 2.14, span_width - 0.076, 1.25, 0.058)
    for i in range(25):
        x = core_start + 0.12 + i * (width - core_start - 0.24) / 24
        meshes.box(rib, frame, x, 20.47, 2.065, 0.035, 5.90, 0.06)
    outline = Vector(frame(0, 0, 1)) - Vector(frame(0, 0, 0))
    sign("SIGNAL HOUSE", frame(core, 15.45, 2.083), 0.36, steel, outline, 0.94)

    # Cream fins frame the sawtooth window bays above the existing parking podium.
    floors, tower_bays = 14, 5
    tower_width, rise = (width - 0.4) / tower_bays, (span["top"] - tower - 0.5) / floors
    for i in range(tower_bays):
        x = i * tower_width + 0.22
        facade_depth = 0.92 + (0.21 if i % 2 else 0.0)
        meshes.box(shadow, frame, x + tower_width / 2, (span["top"] + tower) / 2, facade_depth - 0.18,
                   tower_width, span["top"] - tower, 0.44)
        meshes.box(metal, frame, x + 0.21, (span["top"] + tower) / 2, facade_depth + 0.22,
                   0.49, span["top"] - tower, 0.73)
        for j in range(floors):
            y = tower + rise * (j + 0.5)
            modules = 6
            pane = (tower_width - 0.65) / modules
            for k in range(modules):
                shade = glass[(i + k // 3 + j // 4) % len(glass)]
                meshes.box(shade, frame, x + 0.55 + (k + 0.5) * pane, y, facade_depth + 0.15,
                           pane - 0.062, rise - 0.18, 0.074)
            meshes.box(steel, frame, x + tower_width / 2, y + rise * 0.48, facade_depth + 0.22,
                       tower_width - 0.26, 0.10, 0.11)
            if i in (0, 2, 4):
                terrace = x + tower_width - 1.35
                meshes.box(metal, frame, terrace, y - rise * 0.39, facade_depth + 0.97, 1.82, 0.16, 1.63)
                meshes.box(steel, frame, terrace, y - rise * 0.39 + 0.91, facade_depth + 1.77, 1.82, 0.046, 0.046)
    meshes.box(metal, frame, width - 0.21, (span["top"] + tower) / 2, 1.04, 0.51, span["top"] - tower, 0.81)
    meshes.box(metal, frame, width / 2, span["top"] - 0.12, 0.78, width, 0.38, 1.34)

    signal_plaza(meshes, frame, deck, concrete_texture, {"concrete": concrete, "steel": steel})


def north_avenue_railings(meshes, signal, concrete_texture):
    stone = material("North Avenue parapet caps", "C1BEB1", 0.88, emission=0.06)
    albedo_map(stone, concrete_texture)
    steel = material("Trail_North_Avenue_Galvanized", "929996", 0.59, 0.24, emission=0.12)
    cable = material("Trail_North_Avenue_Cable_Infill", "757C78", 0.67, 0.20, emission=0.09)
    runs = [(points, 0.96, 0.35, True) for points in signal["spanRails"]]
    runs.append((signal["eastRail"], 0.17, 0.82, False))
    for points, curb, height, on_span in runs:
        for x, y, z in points:
            meshes.bar(steel, (x, y + curb - 0.06, z), (x, y + curb + height, z), 0.049)
            if on_span:
                meshes.bar(steel, (x, y + curb - 0.115, z), (x, y + curb + 0.075, z), 0.160)
        for p, q in zip(points, points[1:]):
            a, b = Vector(p), Vector(q)
            lower, top = Vector((0, curb, 0)), Vector((0, curb + height, 0))
            meshes.bar(stone, a + lower, b + lower, 0.12, 0.28)
            meshes.bar(steel, a + top, b + top, 0.049, 0.064)
            meshes.bar(steel, a + lower + Vector((0, 0.07, 0)), b + lower + Vector((0, 0.07, 0)), 0.03)
            count = max(2, round((b - a).length / (0.22 if on_span else 0.38)))
            rows = 2 if on_span else 1
            for row in range(rows):
                bottom = lower.lerp(top, (row + 0.14) / rows)
                ceiling = lower.lerp(top, (row + 1) / rows)
                for i in range(count):
                    left = a.lerp(b, (i + (0.5 if row else 0)) / count)
                    right = a.lerp(b, min(1, (i + (1.5 if row else 1)) / count))
                    meshes.bar(cable, left + bottom, right + ceiling, 0.006 if on_span else 0.009)
                    meshes.bar(cable, left + ceiling, right + bottom, 0.006 if on_span else 0.009)


def landing_hardscape(meshes, south, concrete_texture):
    base = material("South landing board formed concrete", "ADAC9F", 0.92, emission=0.063)
    joint = material("South landing concrete cap", "C6C3B4", 0.89, emission=0.075)
    steel = material("South landing powder coated steel", "4B504B", 0.68, 0.13, emission=0.060)
    leaves = [material(f"Trail_South_Landing_Shrub_{i + 1}", color, 0.92, emission=0.13)
              for i, color in enumerate(("688153", "899653", "A1A56B"))]
    albedo_map(base, concrete_texture)
    normal_map(base, ROOT / "assets/ground/concrete/normal.jpg", 0.31)
    albedo_map(joint, concrete_texture)

    for points in south["wallRuns"]:
        for i, point in enumerate(points):
            a = Vector(point)
            meshes.bar(steel, a + Vector((0, 0.39, 0)), a + Vector((0, 1.04, 0)), 0.041)
            if i == 0:
                continue
            b = Vector(points[i - 1])
            meshes.bar(base, a + Vector((0, 0.12, 0)), b + Vector((0, 0.12, 0)), 0.52, 0.31)
            meshes.bar(joint, a + Vector((0, 0.39, 0)), b + Vector((0, 0.39, 0)), 0.095, 0.35)
            for y in (0.70, 1.03):
                meshes.bar(steel, a + Vector((0, y, 0)), b + Vector((0, y, 0)), 0.037 if y > 1 else 0.021)

    corten = material("South landing weathering steel edge", "8C5B41", 0.91, emission=0.085)
    for first, last in zip(south["gardenEdge"], south["gardenEdge"][1:]):
        a, b = Vector(first), Vector(last)
        meshes.bar(corten, a + Vector((0, 0.18, 0)), b + Vector((0, 0.18, 0)), 0.49, 0.13)
        for i in range(7):
            p = a.lerp(b, (i + 0.3) / 7)
            meshes.bar(corten, p - Vector((0, 0.045, 0)), p + Vector((0, 0.43, 0)), 0.068)

    rand = Random(921)
    for x, y, z, size in south["shrubs"]:
        for i in range(7):
            angle = i * 2.39996
            top = Vector((x + math.cos(angle) * 0.42 * size, y + rand.uniform(0.32, 0.69), z + math.sin(angle) * 0.42 * size))
            leaf_spray(meshes, top, 0.27 * size, 0.12 * size, leaves, rand, count=25)


def mill_masonry(meshes, frame, length, bottom, top, stone, seed):
    rand = Random(seed)
    courses = max(1, round((top - bottom) / 0.31))
    rise = (top - bottom) / courses
    uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for j in range(courses):
        x = 0.0
        low = bottom + j * rise + 0.029
        high = low + rise - 0.049
        while x < length - 0.12:
            end = min(length - 0.025, x + rand.uniform(0.26, 0.91))
            y0, y1 = high + rand.uniform(-0.038, 0.036), high + rand.uniform(-0.032, 0.032)
            d = rand.uniform(0.57, 0.626)
            meshes.face(rand.choice(stone), [frame(x + 0.025, low, d), frame(end, low + 0.017, d),
                                             frame(end - 0.034, y1, d), frame(x + 0.036, y0, d)], uv)
            x = end + 0.039


def excelsior_mill(meshes, buildings):
    mortar = material("Excelsior Mill warm masonry joints", "837D70", 0.96, emission=0.065)
    stone = [material(f"Excelsior Mill stone {i + 1}", color, 0.93, emission=0.079)
             for i, color in enumerate(("B6A48A", "CBB797", "A1927F", "C3B8A4"))]
    for mat in stone:
        normal_map(mat, ROOT / "assets/ground/concrete/normal.jpg", 0.43)
    metal = material("Excelsior Mill painted clapboards", "AFB6B3", 0.88, emission=0.10)
    seams = material("Excelsior Mill siding shadow lines", "737D7E", 0.91, emission=0.065)
    steel = material("Excelsior Mill dark fascia and sash", "3C4441", 0.73, 0.12, emission=0.06)
    panes = [material(f"Excelsior Mill industrial glass {i + 1}", color, 0.39, 0.14, emission=0.19)
             for i, color in enumerate(("626F68", "8C998D", "72949A"))]

    # Detail the visible ends of the two mapped mill buildings without changing their roof heights.
    for part, visible in zip(buildings, (((1, 2), (2, 3), (0, 1)), ((3, 4), (4, 5), (5, 0)))):
        ring, floor, top = part["ring"], part["base"], part["top"]
        mid = floor + 4.5
        for face, (a, b) in enumerate(visible):
            frame, length = wall_frame(ring[a], ring[b])
            meshes.box(mortar, frame, length / 2, (mid + part["foot"]) / 2, 0.36, length, mid - part["foot"], 0.40)
            mill_masonry(meshes, frame, length, part["foot"] + 0.06, mid, stone, a * 13 + b * 37 + 443)
            meshes.box(metal, frame, length / 2, (top + mid) / 2, 0.46, length, top - mid, 0.34)
            lines = max(1, round((top - mid) / 0.21))
            for i in range(1, lines):
                y = mid + i * (top - mid) / lines
                meshes.box(seams, frame, length / 2, y, 0.636, length, 0.023, 0.024)
            meshes.box(steel, frame, length / 2, mid, 0.54, length, 0.22, 0.38)
            meshes.box(steel, frame, length / 2, top + 0.01, 0.44, length + 0.19, 0.26, 1.01)
            windows = max(2, round(length / 3.75))
            spacing = length / windows
            for i in range(windows):
                x, width = spacing * (i + 0.5), spacing * 0.56
                for starts, ends in ((floor + 0.70, mid - 0.59), (mid + 0.55, top - 0.82)):
                    height = ends - starts
                    y = starts + height / 2
                    meshes.box(steel, frame, x, y, 0.69, width + 0.12, height + 0.08, 0.095)
                    for j in range(4):
                        meshes.box(panes[(i + face + j // 3) % len(panes)], frame, x + (j - 1.5) * width / 4,
                                   y, 0.745, width / 4 - 0.035, height - 0.14, 0.035)
                    for row in (0.32, 0.65):
                        meshes.box(steel, frame, x, starts + height * row, 0.773, width, 0.048, 0.034)
                    meshes.box(steel, frame, x, starts - 0.01, 0.79, width + 0.16, 0.064, 0.17)

        frame, length = wall_frame(ring[visible[0][0]], ring[visible[0][1]])
        height = floor + 4.14
        meshes.box(steel, frame, length / 2, height, 1.52, length * 0.93, 0.22, 2.45)
        for i in range(5):
            x = (i + 0.205) * length / 4.42
            meshes.bar(steel, frame(x, floor + 0.12, 2.57), frame(x, height - 0.09, 2.57), 0.124)


def frontage_755_north(meshes, north, concrete_texture, faces=((2, 3), (0, 1), (1, 2))):
    pale = material("755 North pale fiber cement", "CAC4B6", 0.88, emission=0.10)
    clay = material("755 North warm brick", "A8755D", 0.89, emission=0.08)
    dark = material("755 North charcoal balcony rails", "494B49", 0.69, 0.16, emission=0.046)
    bronze = material("755 North graphite trim", "64655E", 0.75, emission=0.061)
    base = material("755 North cream retaining base", "AEAA99", 0.93, emission=0.06)
    glass = [material(f"755 North glazing {i + 1}", color, 0.39, 0.12, emission=0.20)
             for i, color in enumerate(("8B9992", "6C838D", "8D968D"))]
    directory = ROOT / "assets/landmarks/textures/brick"
    albedo_map(clay, tinted_scan(directory / "color.jpg", clay.name, "A9785D", 0.44))
    normal_map(clay, directory / "normal.jpg", 0.36)
    albedo_map(base, concrete_texture)

    # The west elevation is seen from the bridge and above the east verge.
    ring = north["ring"]
    for side, (a, b) in enumerate(faces):
        frame, length = wall_frame(ring[a], ring[b])
        floor, top = north["base"], north["top"]
        meshes.box(base, frame, length / 2, (north["foot"] + floor + 0.08) / 2, 0.34,
                   length, floor - north["foot"] + 0.08, 0.43)
        meshes.box(pale, frame, length / 2, (floor + top) / 2, 0.39, length, top - floor, 0.40)
        bays = max(1, round(length / 7.1))
        width = length / bays
        rise = (top - floor - 0.65) / 5
        for i in range(bays):
            x = (i + 0.5) * width
            projection = 0.69 if i % 3 != 2 else 0.65
            strip = clay if i % 3 != 1 else pale
            for offset in (-0.36, 0.36):
                meshes.box(strip, frame, x + offset * width, (floor + top) / 2, projection,
                           width * 0.28, top - floor - 0.24, 0.33)
            for j in range(5):
                y = floor + rise * (j + 0.50)
                opening = width * 0.43
                meshes.box(bronze, frame, x, y, 0.65, opening + 0.16, rise - 0.39, 0.14)
                for k in range(3):
                    panes = opening / 3
                    meshes.box(glass[(i + k // 2 + side) % len(glass)], frame, x + (k - 1) * panes,
                               y, 0.75, panes - 0.038, rise - 0.52, 0.047)
                if i % 3 == 1 and j > 0:
                    balcony = y - rise * 0.37
                    meshes.box(bronze, frame, x, balcony, 1.07, opening + 0.30, 0.16, 1.37)
                    meshes.box(dark, frame, x, balcony + 0.87, 1.74, opening + 0.3, 0.064, 0.052)
                    for k in range(7):
                        rail_x = x + (k / 6 - 0.5) * (opening + 0.26)
                        meshes.bar(dark, frame(rail_x, balcony + 0.06, 1.74), frame(rail_x, balcony + 0.87, 1.74), 0.031)
        meshes.box(pale, frame, length / 2, top - 0.12, 0.65, length + 0.07, 0.35, 0.68)


def north_line_frontage(meshes, building, concrete_texture, faces=((19, 0), (0, 1), (18, 19), (17, 18),
                                                               (16, 17), (15, 16), (14, 15), (13, 14),
                                                               (12, 13), (11, 12))):
    shell = material("North and Line limestone panels", "C5C0B5", 0.88, emission=0.088)
    bronze = material("North and Line dark bronze surrounds", "5B544B", 0.68, 0.15, emission=0.065)
    trim = material("North and Line horizontal accents", "8F8678", 0.81, emission=0.07)
    granite = [material(f"North and Line granite {i + 1}", color, 0.94, emission=0.063)
               for i, color in enumerate(("B2A99A", "9D9689", "C0B8A7"))]
    for mat in granite:
        albedo_map(mat, concrete_texture)
        normal_map(mat, ROOT / "assets/ground/concrete/normal.jpg", 0.29)
    glass = [material(f"North and Line glazing {i + 1}", color, 0.37, 0.13, emission=0.18)
             for i, color in enumerate(("788787", "6F7C76", "93988E"))]
    ring, floor, top = building["ring"], building["base"], building["top"]
    for a, b in faces:
        frame, length = wall_frame(ring[a], ring[b])
        belt = floor + 3.65
        meshes.box(trim, frame, length / 2, (building["foot"] + belt) / 2, 0.35,
                   length, belt - building["foot"], 0.41)
        mill_masonry(meshes, frame, length, floor - 2.18, belt, granite, a + 55)
        meshes.box(shell, frame, length / 2, (belt + top) / 2, 0.38, length, top - belt, 0.43)
        meshes.box(trim, frame, length / 2, belt, 0.56, length, 0.22, 0.77)
        bays = max(1, round(length / 6.2))
        step = length / bays
        rise = (top - belt - 0.25) / 3
        for i in range(bays):
            x = step * (i + 0.5)
            for j in range(4):
                center = floor + 1.77 if j == 0 else belt + rise * (j - 0.5)
                height = 3.02 if j == 0 else rise - 0.53
                width = step * (0.57 if j == 0 else 0.58 if i % 3 == 1 else 0.42)
                meshes.box(bronze, frame, x, center, 0.65, width + 0.17, height + 0.14, 0.145)
                for column in range(3):
                    pane = width / 3
                    meshes.box(glass[(i + j + column // 2) % len(glass)], frame, x + (column - 1) * pane,
                               center, 0.754, pane - 0.041, height, 0.050)
                meshes.box(bronze, frame, x, center + height * 0.30, 0.79, width, 0.052, 0.035)
                if j == 0:
                    meshes.box(bronze, frame, x, belt - 0.25, 1.08, width + 0.53, 0.13, 1.69)
                elif i % 3 == 1:
                    meshes.box(trim, frame, x, center - height / 2, 0.97, width + 0.26, 0.14, 1.08)
                    meshes.box(bronze, frame, x, center - height / 2 + 0.70, 1.48, width + 0.24, 0.046, 0.044)
                    if a not in (19, 0):
                        for k in range(5):
                            rail_x = x + (k / 4 - 0.5) * (width + 0.20)
                            meshes.bar(bronze, frame(rail_x, center - height / 2 + 0.055, 1.48),
                                       frame(rail_x, center - height / 2 + 0.70, 1.48), 0.025)
        meshes.box(bronze, frame, length / 2, top - 0.08, 0.49, length, 0.18, 0.74)


def north_line_landscape(meshes, court, concrete_texture):
    granite = material("North and Line garden wall granite", "A5A096", 0.92, emission=0.078)
    concrete = material("North and Line board-formed steps and caps", "C5BFB1", 0.87, emission=0.09)
    steel = material("North and Line weathered steel garden edge", "845C45", 0.89, emission=0.09)
    rail = material("North and Line path rail", "505650", 0.68, 0.16, emission=0.065)
    flower = material("Trail_North_Line_Lavender", "AB89AB", 0.89, emission=0.16)
    flower_light = material("Trail_North_Line_Lavender_Tips", "C5A3C0", 0.88, emission=0.17)
    leaves = [material(f"Trail_North_Line_Groundcover_{i + 1}", color, 0.92, emission=0.13)
              for i, color in enumerate(("768B58", "97A46D", "677A4A"))]
    albedo_map(granite, concrete_texture)
    normal_map(granite, ROOT / "assets/ground/concrete/normal.jpg", 0.46)
    albedo_map(concrete, concrete_texture)

    # The nearest raised bed uses the weathering-steel edge seen in the landscape photos.
    for i, points in enumerate(court["bedWalls"]):
        height = (0.47, 0.69, 0.36)[i]
        for start, end in zip(points, points[1:]):
            a, b = Vector(start), Vector(end)
            waist = Vector((0, height * 0.32, 0))
            if i == 0:
                meshes.bar(steel, a + waist, b + waist, height, 0.15)
                for k in range(8):
                    p = a.lerp(b, (k + 0.5) / 8)
                    meshes.bar(steel, p - Vector((0, 0.03, 0)), p + Vector((0, height * 0.82, 0)), 0.061)
            else:
                meshes.bar(granite, a + waist, b + waist, height, 0.32)
                cap = Vector((0, height * 0.77, 0))
                meshes.bar(concrete, a + cap, b + cap, 0.10, 0.37)

    for i, point in enumerate(court["walkRail"]):
        a = Vector(point)
        meshes.bar(rail, a + Vector((0, 0.06, 0)), a + Vector((0, 0.95, 0)), 0.041)
        if i == 0:
            continue
        b = Vector(court["walkRail"][i - 1])
        meshes.bar(concrete, a + Vector((0, 0.02, 0)), b + Vector((0, 0.02, 0)), 0.19, 0.24)
        for y in (0.29, 0.58, 0.95):
            offset = Vector((0, y, 0))
            meshes.bar(rail, a + offset, b + offset, 0.04 if y > 0.7 else 0.023)

    rand = Random(339)
    for x, y, z, scale in court["seedMounds"]:
        root = Vector((x, y, z))
        for i in range(6):
            turn = i * 2.39996
            drift = Vector((math.cos(turn) * 0.22, rand.uniform(0.12, 0.27), math.sin(turn) * 0.22)) * scale
            leaf_spray(meshes, root + drift, 0.22, 0.12, leaves, rand, count=22)
        for i in range(3):
            p = root + Vector((rand.uniform(-0.21, 0.21), 0, rand.uniform(-0.21, 0.21)))
            top = p + Vector((0.02, rand.uniform(0.35, 0.59), 0.04))
            tapered_branch(meshes, leaves[0], p, top, 0.014, 0.008)
            leaf_spray(meshes, top, 0.073, 0.061, [flower, flower_light], rand, count=21)


def angier_meadow(meshes, section):
    concrete = material("Trail_Angier_Concrete", "D2CCC1", 0.90, emission=0.14)
    shoulder = material("Trail_Angier_Porous_Shoulder", "807D72", 0.98, emission=0.09)
    bank = material("Trail_Angier_Bank", "7B8953", 0.96, emission=0.11)
    surface_alpha(bank)
    for mat, scan, color, detail, bump in (
        (concrete, "concrete", "D2CCC1", 0.62, 0.37),
        (shoulder, "trail", "807D72", 0.69, 0.58),
        (bank, "grass", "7B8953", 0.73, 0.40),
    ):
        path = ROOT / "assets/ground" / scan
        albedo_map(mat, tinted_scan(path / "color.jpg", mat.name, color, detail))
        normal_map(mat, path / "normal.jpg", bump)
    for i, slab in enumerate(section["slabs"]):
        tint_surface(meshes, concrete, slab, variation=0.13,
                     pour=0.041 * (0.5 + 0.5 * math.sin(i * 1.72)) + (i % 2) * 0.018)
    for strip in section["shoulders"]:
        tint_surface(meshes, shoulder, strip, grain=1.38, variation=0.22)
    for strip in section["banks"]:
        tint_surface(meshes, bank, strip, grain=0.73, variation=0.31)
    grasses = [material(f"Trail_Angier_Grass_{i + 1}", color, 0.95, emission=0.18)
               for i, color in enumerate(("77924D", "A4AD63", "87985C"))]
    seeds = material("Trail_Angier_Grass_Seeds", "BDA668", 0.95, emission=0.17)
    blade_drifts(meshes, section["grasses"], grasses, seeds)

    bark, branch_bark, leaves, blossoms = tree_materials()
    rng = Random(903)
    for p in section["trees"]:
        landscape_tree(meshes, p, bark, branch_bark, leaves, blossoms, rng, density=21)

    shrubs = [material(f"Trail_Angier_Shrub_{i + 1}", color, 0.93, emission=0.13)
              for i, color in enumerate(("65783D", "81924D", "A2A45B"))]
    pollen = material("Trail_Angier_Gold_Blooms", "BEA848", 0.95, emission=0.17)
    for n, (x, y, z, scale) in enumerate(section["shrubs"]):
        root = Vector((x, y, z))
        for i in range(8):
            angle = i * 2.39996
            tip = root + Vector((math.cos(angle) * 0.54, rng.uniform(0.24, 0.68), math.sin(angle) * 0.54)) * scale
            tapered_branch(meshes, branch_bark, root, tip, 0.013, 0.007)
            leaf_spray(meshes, tip, 0.24 * scale, 0.20 * scale, shrubs, rng, count=21,
                       bloom=pollen if n % 4 == 0 and i > 1 else None)


def angier_lights(meshes, lamps):
    pole = material("Landscape_Lamp_Pole", "58574F", 0.76, 0.22, emission=0.05)
    mount = material("Landscape_Lamp_Mount", "898478", 0.94, emission=0.06)
    lens = material("Landscape_Lamp_Lens", "C0BDAA", 0.74, 0.12, emission=0.05)
    up = Vector((0, 1, 0))
    for lamp in lamps:
        base = Vector(lamp["base"]) - up * 0.08
        x, z = lamp["center"]
        inward = Vector((x - base.x, 0, z - base.z)).normalized()
        head = base + up * 4.64
        tapered_branch(meshes, pole, base, head + up * 0.11, 0.065, 0.049)
        tapered_branch(meshes, mount, base - up * 0.10, base + up * 0.14, 0.19, 0.15)
        arm = head + inward * 0.43 + up * 0.085
        meshes.bar(pole, head - up * 0.08, arm, 0.078)
        meshes.bar(pole, arm - inward * 0.16, arm + inward * 0.28, 0.105, 0.22)
        lower = arm - up * 0.049
        meshes.bar(lens, lower - inward * 0.11, lower + inward * 0.26, 0.018, 0.177)


def park_gateway(meshes, section, concrete_texture):
    walk = material("Trail_Junction_Walks", "CFCCC1", 0.94, emission=0.12)
    structure = material("Gateway gray concrete", "B6B4A9", 0.90, emission=0.09)
    rails = material("Gateway charcoal rails", "484D49", 0.78, 0.21, emission=0.06)
    wire = material("Gateway woven infill", "686D66", 0.78, 0.20, emission=0.05)
    glass = material("Gateway green elevator glazing", "64837D", 0.37, 0.16, emission=0.16)
    tile = material("Trail_Junction_Tactile", "C7A452", 0.94, emission=0.12)
    for mat in (walk, structure):
        albedo_map(mat, concrete_texture)
        normal_map(mat, ROOT / "assets/ground/concrete/normal.jpg", 0.30)
    for slab in section["walks"]:
        tint_surface(meshes, walk, slab, grain=0.73, variation=0.13)

    gate = section["gate"]
    for entry in gate["approaches"]:
        frame, _ = wall_frame(entry["origin"], entry["toward"])
        y = entry["height"]
        meshes.box(tile, frame, 0, y, 0, 0.42, 0.020, 2.69)
        for row in range(4):
            for col in range(29):
                pin = Vector(frame((row - 1.5) * 0.10, y + 0.006, (col - 14) * 0.087))
                tapered_branch(meshes, tile, pin, pin + Vector((0, 0.021, 0)), 0.019, 0.014)

    frame, span = wall_frame(gate["start"], gate["end"])
    deck_y = gate["height"]
    lower_y = gate["ground"] + 0.07
    drop = deck_y - lower_y
    meshes.box(structure, frame, span / 2, deck_y - 0.13, 0, span + 0.12, 0.26, 3.08)
    for depth in (-1.48, 1.48):
        meshes.box(rails, frame, span / 2, deck_y - 0.32, depth, span + 0.02, 0.31, 0.16)
        meshes.bar(rails, frame(0.08, deck_y + 1.08, depth), frame(span, deck_y + 1.08, depth), 0.055)
        meshes.bar(rails, frame(0.08, deck_y + 0.12, depth), frame(span, deck_y + 0.12, depth), 0.041)
        for i in range(8):
            x = 0.08 + (span - 0.16) * i / 7
            meshes.bar(rails, frame(x, deck_y, depth), frame(x, deck_y + 1.1, depth), 0.053)
        for i in range(round(span / 0.125)):
            x = (i + 0.5) * 0.125
            meshes.bar(wire, frame(x, deck_y + 0.12, depth), frame(x, deck_y + 1.06, depth), 0.012)
        for i in range(1, 9):
            y = deck_y + 0.12 + i * 0.103
            meshes.bar(wire, frame(0.08, y, depth), frame(span, y, depth), 0.012)

    stairs_start = 0.3
    steps = max(1, round(drop / 0.158))
    run = (span - 0.45) / steps
    for i in range(steps):
        x = stairs_start + (i + 0.5) * run
        y = deck_y - (i + 1) * drop / steps
        for offset, width in ((3.15, 2.28), (1.90, 0.23), (4.40, 0.23)):
            meshes.box(structure, frame, x, y - 0.145, offset, run + 0.018, 0.29, width)
    for offset in (1.74, 3.13, 4.52):
        meshes.bar(rails, frame(stairs_start, deck_y + 0.92, offset),
                   frame(stairs_start + steps * run, lower_y + 0.92, offset), 0.042)
        for i in range(0, steps + 1, 4):
            x = stairs_start + i * run
            y = deck_y - i * drop / steps
            meshes.bar(rails, frame(x, y, offset), frame(x, y + 0.92, offset), 0.038)
    meshes.box(structure, frame, span - 0.66, lower_y - 0.20, 3.15, 2.64, 0.34, 2.81)

    shaft_x = span + 1.09
    roof = deck_y + 4.91
    for x in (shaft_x - 1.10, shaft_x + 1.10):
        for z in (-1.22, 1.22):
            meshes.bar(rails, frame(x, lower_y - 0.42, z), frame(x, roof, z), 0.16)
    for bottom, top in ((lower_y + 0.13, deck_y - 0.18),
                        (deck_y + 0.08, deck_y + 2.57), (deck_y + 2.75, roof - 0.20)):
        y = (top + bottom) / 2
        for depth in (-1.15, 1.15):
            meshes.box(glass, frame, shaft_x, y, depth, 2.14, top - bottom, 0.046)
            meshes.bar(rails, frame(shaft_x, bottom, depth), frame(shaft_x, top, depth), 0.045)
        for x in (shaft_x - 1.07, shaft_x + 1.07):
            meshes.box(glass, frame, x, y, 0, 0.05, top - bottom, 2.24)
            meshes.bar(rails, frame(x, bottom, 0), frame(x, top, 0), 0.050)
        meshes.box(rails, frame, shaft_x, top + 0.065, 0, 2.31, 0.13, 2.57)
    meshes.box(rails, frame, shaft_x - 0.19, roof, 0, 2.91, 0.27, 2.87)


def junction_frontages(meshes, office, common, concrete_texture):
    steel = material("Fourth Ward charcoal framing", "414A49", 0.69, 0.20, emission=0.09)
    louvers = material("Fourth Ward sunshades", "53605D", 0.74, 0.21, emission=0.065)
    glazing = [material(f"Fourth Ward glass {i + 1}", color, 0.38, 0.13, emission=0.14)
               for i, color in enumerate(("6B7E80", "71888D", "587074", "7E9190"))]
    concrete = material("Fourth Ward board formed podium", "B6AD9D", 0.86, emission=0.09)
    albedo_map(concrete, concrete_texture)
    base = office["base"]
    story = 3.36
    ring = office["ring"][::-1]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        frame, span = wall_frame(a, b)
        bays = max(1, round(span / 3.02))
        bay = span / bays
        meshes.box(concrete, frame, span / 2, (office["foot"] + base) / 2, 0.25, span, base - office["foot"], 0.54)
        for floor in range(11):
            y = base + floor * story
            inset = 0.22 if floor >= 8 else 0.79
            meshes.box(steel, frame, span / 2, y + 0.16, inset, span, 0.34, 0.65)
            for i in range(bays):
                x = (i + 0.5) * bay
                meshes.box(glazing[(i + floor // 2) % len(glazing)], frame, x, y + story / 2 + 0.08,
                           inset, bay - 0.081, story - 0.29, 0.15)
                meshes.bar(steel, frame(i * bay, y + 0.23, inset + 0.25),
                           frame(i * bay, y + story, inset + 0.25), 0.079)
            if 3 <= floor < 8:
                for course in range(7):
                    height = y + 0.38 + course * 0.42
                    meshes.box(louvers, frame, span / 2, height, inset + 0.43, span + 0.06, 0.076, 0.33)
        meshes.box(steel, frame, span / 2, base + 11 * story, 0.25, span, 0.39, 0.63)
    roof_y = base + 11 * story
    meshes.face(steel, [(x, roof_y, z) for x, z in ring], [(x / 4, z / 4) for x, z in ring])

    wall = material("Common Ground cream masonry", "C4B9A3", 0.89, emission=0.095)
    canopy = material("Common Ground dark fascia", "514B43", 0.80, 0.13, emission=0.07)
    albedo_map(wall, concrete_texture)
    for a, b in ((2, 1), (3, 2)):
        frame, span = wall_frame(common["ring"][a], common["ring"][b])
        low, top = common["foot"], common["top"]
        meshes.box(wall, frame, span / 2, (low + top) / 2, 0.34, span, top - low, 0.44)
        bays = max(1, round(span / 5.15))
        bay = span / bays
        for i in range(bays):
            x = (i + 0.5) * bay
            y = low + 3.61
            meshes.box(canopy, frame, x, y, 0.625, bay * 0.78, 4.32, 0.16)
            for col in range(3):
                for row in range(3):
                    meshes.box(glazing[(col + row + i) % 4], frame, x + (col - 1) * bay * 0.239,
                               y + (row - 1) * 1.36, 0.72, bay * 0.23, 1.29, 0.056)
        meshes.box(canopy, frame, span / 2, top - 0.56, 0.88, span + 0.08, 0.28, 1.51)


def patio_rail(meshes, frame, start, end, depth, deck, steel):
    for h in (0.27, 0.62, 1.04):
        meshes.bar(steel, frame(start, deck + h, depth), frame(end, deck + h, depth), 0.042 if h > 1 else 0.025)
    count = max(1, math.ceil((end - start) / 1.7))
    for i in range(count + 1):
        x = start + (end - start) * i / count
        meshes.bar(steel, frame(x, deck, depth), frame(x, deck + 1.04, depth), 0.044)


def factory_window(meshes, frame, x, y, width, height, depth, steel, glass, columns, rows):
    meshes.box(steel, frame, x, y, depth, width + 0.11, height + 0.11, 0.12)
    for row in range(rows):
        for col in range(columns):
            u = x + width * ((col + 0.5) / columns - 0.5)
            v = y + height * ((row + 0.5) / rows - 0.5)
            mat = glass[(row + col // 2 + round(x * 0.61)) % len(glass)]
            meshes.box(mat, frame, u, v, depth + 0.076, width / columns - 0.052, height / rows - 0.052, 0.039)


def beer_garden(meshes, frame, span, ground, concrete, steel, wood, foliage):
    lower = ground - 0.81
    start, end = -3.2, span + 0.14
    meshes.box(concrete, frame, (start + end) / 2, lower - 0.46, 7.92, end - start, 0.92, 7.42)
    meshes.box(concrete, frame, span / 2, ground - 0.27, 2.33, span + 0.40, 0.54, 3.85)
    for a, b in ((start + 0.18, end - 3.56), (end - 1.31, end - 0.13)):
        patio_rail(meshes, frame, a, b, 11.55, lower, steel)
    patio_rail(meshes, frame, 0.16, span - 3.39, 4.14, ground, steel)
    ponce_steps(meshes, frame, span - 1.66, 2.64, 4.23, ground, ground - lower, 5, concrete, steel)
    ponce_steps(meshes, frame, span - 2.31, 2.12, 11.54, lower, 0.48, 3, concrete, steel)
    for x, d in ((-0.9, 7.1), (2.45, 9.05), (6.55, 6.7), (9.41, 9.48), (12.4, 7.1)):
        meshes.box(wood, frame, x, lower + 0.74, d, 1.79, 0.091, 0.70)
        for edge in (-0.54, 0.54):
            leg = x + edge
            meshes.bar(steel, frame(leg, lower, d - 0.53), frame(leg, lower + 0.73, d - 0.17), 0.061)
            meshes.bar(steel, frame(leg, lower, d + 0.53), frame(leg, lower + 0.73, d + 0.17), 0.061)
            meshes.box(steel, frame, leg, lower + 0.40, d, 0.07, 0.061, 1.28)
        for offset in (-0.58, 0.58):
            meshes.box(wood, frame, x, lower + 0.45, d + offset, 1.81, 0.068, 0.28)
    rng = Random(481)
    for x, d in ((-1.99, 9.87), (1.30, 5.37), (5.4, 10.88), (9.3, 10.96), (span - 0.97, 5.46)):
        meshes.box(concrete, frame, x, lower + 0.28, d, 1.67, 0.56, 1.07)
        for i in range(7):
            tip = Vector(frame(x - 0.71 + i * 0.23, lower + rng.uniform(0.56, 0.92), d + rng.uniform(-0.29, 0.29)))
            leaf_spray(meshes, tip, 0.29, 0.17, foliage, rng, count=23)


def common_ground_frontages(meshes, section, concrete_texture):
    concrete = material("Common Ground poured concrete", "BDB7A8", 0.90, emission=0.10)
    masonry = material("Common Ground painted warehouse masonry", "CDC4AF", 0.89, emission=0.12)
    steel = material("Common Ground charcoal steel", "4F4D48", 0.78, 0.18, emission=0.08)
    roof = material("Common Ground roof panels", "726F61", 0.88, 0.12, emission=0.08)
    letters = material("New Realm raised ivory lettering", "EFE1BD", 0.76, emission=0.42)
    amber = material("New Realm patio string lights", "F1CC8E", 0.54, emission=0.58)
    wood = [material(f"New Realm timber {i + 1}", color, 0.91, emission=0.11)
            for i, color in enumerate(("946647", "A17657", "866149", "B28B64"))]
    glass = [material(f"Common Ground factory glass {i + 1}", color, 0.38, 0.10, emission=0.20)
             for i, color in enumerate(("576865", "6C7774", "8A9185", "777364"))]
    leaves = [material(f"New Realm planter foliage {i + 1}", color, 0.94, emission=0.15)
              for i, color in enumerate(("667B47", "87945A", "A5A46C"))]
    for mat in (concrete, masonry):
        albedo_map(mat, concrete_texture)
        normal_map(mat, ROOT / "assets/ground/concrete/normal.jpg", 0.29)
    walk = material("Trail_Common_Ground_Approaches", "C9C2AE", 0.93, emission=0.11)
    albedo_map(walk, concrete_texture)
    for slab in section["walks"]:
        tint_surface(meshes, walk, slab, grain=0.80, variation=0.14)

    warehouse = section["warehouse"]
    ring = warehouse["ring"]
    frame, span = wall_frame(ring[1], ring[0])
    deck, top = warehouse["base"], warehouse["top"]
    meshes.box(masonry, frame, span / 2, (warehouse["foot"] + top) / 2, 0.49, span + 0.05, top - warehouse["foot"], 0.59)
    meshes.box(concrete, frame, span / 2, deck - 0.53, 3.77, span - 0.35, 1.06, 7.00)
    meshes.box(steel, frame, span / 2, top - 0.77, 2.03, span + 0.12, 0.30, 3.65)
    bays = max(1, round(span / 5.25))
    bay = span / bays
    for i in range(bays):
        x = bay * (i + 0.5)
        factory_window(meshes, frame, x, deck + 2.37, bay * 0.77, 4.15, 0.84, steel, glass, 4, 3)
        factory_window(meshes, frame, x, deck + 5.37, bay * 0.72, 1.03, 0.85, steel, glass, 5, 2)
        meshes.box(concrete, frame, i * bay + 0.12, deck + 3.5, 1.03, 0.36, 6.96, 0.55)
        meshes.bar(steel, frame(x, top - 0.96, 0.77), frame(x, top - 0.96, 3.80), 0.077)
        if i % 4 != 2:
            patio_rail(meshes, frame, i * bay + 0.12, (i + 1) * bay - 0.12, 7.17, deck, steel)
        else:
            ponce_steps(meshes, frame, x, 3.13, 7.28, deck, 0.76, 5, concrete, steel)

    brewery = section["brewery"]
    ring = brewery["ring"]
    frame, span = wall_frame(ring[0], ring[3])
    base, top = brewery["base"], brewery["top"]
    meshes.box(masonry, frame, span / 2, (brewery["foot"] + top) / 2, 0.54, span + 0.05, top - brewery["foot"], 0.66)
    portal_width = span / 4
    for i in range(4):
        x = portal_width * (i + 0.5)
        factory_window(meshes, frame, x, base + 2.19, portal_width * 0.72, 3.93, 0.89, steel, glass, 3, 3)
        factory_window(meshes, frame, x, base + 4.77, portal_width * 0.79, 0.98, 0.90, steel, glass, 5, 2)
        meshes.box(concrete, frame, i * portal_width + 0.10, base + 2.73, 0.92, 0.36, 5.47, 0.41)
    soffit = base + 5.22
    meshes.box(steel, frame, span / 2, soffit, 2.08, span + 0.33, 0.24, 3.38)
    for i in range(round(span / 0.17)):
        x = (i + 0.55) * 0.17
        meshes.box(wood[(i * 7 + i // 4) % len(wood)], frame, x, soffit + 0.83, 3.82,
                   0.161, 1.54, 0.097)
        meshes.box(wood[(i + i // 5) % len(wood)], frame, x, soffit - 0.13, 2.19, 0.163, 0.046, 3.24)
    meshes.box(steel, frame, span / 2, soffit + 2.02, 3.75, span + 0.32, 0.87, 0.15)
    for i in range(round(span / 0.88) + 1):
        x = min(span + 0.12, i * 0.88 - 0.10)
        meshes.box(roof, frame, x, soffit + 2.04, 3.84, 0.78, 0.72, 0.073)
    meshes.box(roof, frame, span / 2, top - 0.15, 0.93, span + 0.18, 0.26, 1.91)
    patio_rail(meshes, frame, 0.04, span - 0.04, 1.81, top, steel)
    for start, end in ((0.55, span * 0.48), (span * 0.48, span - 0.55)):
        for t in (start, end):
            meshes.bar(steel, frame(t, top, 1.64), frame(t, top + 2.02, 1.64), 0.045)
        segments = 12
        points = [frame(start + (end - start) * i / segments,
                        top + 2.02 - 0.44 * math.sin(math.pi * i / segments), 1.64) for i in range(segments + 1)]
        for a, b in zip(points, points[1:]):
            meshes.bar(steel, a, b, 0.016)
            x, y, z = b
            tapered_branch(meshes, amber, Vector(b), Vector((x, y - 0.065, z)), 0.033, 0.024)
    direction = Vector(frame(0, 0, 1)) - Vector(frame(0, 0, 0))
    sign("NEW REALM", frame(span * 0.35, soffit + 0.85, 3.93), 0.94, letters, direction, 0.92)
    sign("BREWING", frame(span * 0.72, soffit + 1.05, 3.93), 0.52, letters, direction)
    sign("COMPANY", frame(span * 0.72, soffit + 0.51, 3.93), 0.52, letters, direction)
    beer_garden(meshes, frame, span, base, concrete, steel, wood[1], leaves)


def south_common_ground(meshes, warehouse, concrete_texture):
    exterior = material("South Common Ground painted masonry", "C4C0B2", 0.90, emission=0.10)
    concrete = material("South Common Ground patio concrete", "B7B2A3", 0.90, emission=0.09)
    steel = material("South Common Ground dark steel", "424947", 0.76, 0.18, emission=0.075)
    roof = material("South Common Ground light roof edge", "BCB9AC", 0.86, emission=0.08)
    glass = [material(f"South Common Ground storefront glass {i + 1}", color, 0.38, 0.14, emission=0.16)
             for i, color in enumerate(("646F72", "788687", "89948C", "737771"))]
    canvas = material("South Common Ground burgundy canvas", "82504D", 0.91, emission=0.095)
    warm = material("South Common Ground patio wood", "9D7655", 0.91, emission=0.10)
    for mat in (exterior, concrete):
        albedo_map(mat, concrete_texture)
        normal_map(mat, ROOT / "assets/ground/concrete/normal.jpg", 0.34)

    ring = warehouse["ring"]
    base, top = warehouse["base"], warehouse["top"]
    for a, b in ((2, 1), (1, 0)):
        frame, span = wall_frame(ring[a], ring[b])
        floor = warehouse["foot"]
        meshes.box(exterior, frame, span / 2, (floor + top) / 2, 1.12, span + 0.065, top - floor, 0.62)
        meshes.box(roof, frame, span / 2, top - 0.19, 0.70, span + 0.29, 0.27, 1.17)
        bays = max(1, round(span / 4.85))
        bay = span / bays
        meshes.box(steel, frame, span / 2, base + 4.96, 1.93, span + 0.09, 0.24, 3.50)
        for i in range(bays):
            x = (i + 0.5) * bay
            factory_window(meshes, frame, x, base + 2.28, bay * 0.85, 4.40, 1.53, steel, glass, 4, 3)
            factory_window(meshes, frame, x, base + 5.71, bay * 0.77, 0.97, 1.53, steel, glass, 5, 1)
            meshes.box(exterior, frame, i * bay + 0.10, base + 3.57, 1.61, 0.48, 7.14, 0.59)
            for h, d in ((4.83, 3.58), (4.31, 0.99)):
                meshes.bar(steel, frame(i * bay + 0.18, base + h, d),
                           frame(i * bay + 0.18, base + 4.84, 2.20), 0.069)

    frame, span = wall_frame(ring[2], ring[1])
    deck = base - 0.47
    meshes.box(concrete, frame, span / 2, deck - 0.38, 5.31, span - 0.52, 0.76, 9.36)
    direction = (Vector(ring[1]) - Vector(ring[2])).normalized()
    stairs = (Vector(warehouse["entrance"]) - Vector(ring[2])).dot(direction)
    for a, b in ((0.46, stairs - 1.64), (stairs + 1.64, span - 0.58)):
        if b > a + 0.05:
            patio_rail(meshes, frame, a, b, 9.91, deck, steel)
    ponce_steps(meshes, frame, stairs, 3.18, 9.99, deck, 0.52, 4, concrete, steel)
    for i, x in enumerate((6.5, 13.36, 20.80, 26.74, 31.8)):
        d = 5.7 + (i % 2) * 1.7
        meshes.box(warm, frame, x, deck + 0.73, d, 0.91, 0.073, 0.78)
        meshes.bar(steel, frame(x, deck, d), frame(x, deck + 0.72, d), 0.071)
        for offset in (-0.66, 0.66):
            meshes.box(steel, frame, x + offset, deck + 0.42, d, 0.30, 0.052, 0.35)
            meshes.bar(steel, frame(x + offset, deck, d), frame(x + offset, deck + 0.42, d), 0.038)
        if i % 2 == 0:
            cover = frame(x, deck + 2.76, d)
            meshes.bar(steel, frame(x, deck + 0.72, d), cover, 0.049)
            rim = [frame(x + 1.25 * math.cos(k * math.tau / 8), deck + 2.49,
                         d + 1.25 * math.sin(k * math.tau / 8)) for k in range(8)]
            for k, point in enumerate(rim):
                meshes.face(canvas, [cover, rim[(k + 1) % 8], point], [(0.5, 0.8), (1, 0), (0, 0)])


def telephone_factory_frontage(meshes, factory, concrete_texture):
    brick_map = ROOT / "assets/landmarks/textures/brick"
    buff = material("Telephone Factory warm buff brick", "B59A75", 0.90, emission=0.12)
    masonry = material("Telephone Factory limestone trim", "C7B698", 0.90, emission=0.10)
    steel = material("Telephone Factory steel sash", "4C504B", 0.77, 0.18, emission=0.07)
    glass = [material(f"Telephone Factory glazing {i + 1}", color, 0.38, 0.09, emission=0.16)
             for i, color in enumerate(("748581", "6D7D79", "91958C", "636F69"))]
    albedo_map(buff, tinted_scan(brick_map / "color.jpg", "Telephone Factory buff brick", "B69B76", 0.57))
    normal_map(buff, brick_map / "normal.jpg", 0.40)
    albedo_map(masonry, concrete_texture)
    ring = factory["ring"]
    base, top = factory["base"], factory["top"]
    for a, b in ((4, 5), (5, 6), (6, 0)):
        frame, span = wall_frame(ring[a], ring[b])
        meshes.box(buff, frame, span / 2, (factory["foot"] + top) / 2, 0.49, span + 0.05, top - factory["foot"], 0.56)
        meshes.box(masonry, frame, span / 2, base + 0.13, 0.68, span + 0.08, 0.29, 0.46)
        meshes.box(masonry, frame, span / 2, top - 0.16, 0.69, span + 0.07, 0.27, 0.41)
        bays = max(1, round(span / 4.23))
        bay = span / bays
        for i in range(bays):
            x = (i + 0.5) * bay
            for center in (base + 2.12, base + 5.98):
                width = bay * 0.78
                factory_window(meshes, frame, x, center, width, 2.84, 0.85, steel, glass, 4, 4)
                meshes.box(masonry, frame, x, center - 1.49, 0.90, width + 0.14, 0.12, 0.37)
            meshes.box(buff, frame, i * bay + 0.09, (base + top) / 2, 0.83, 0.36, top - base - 0.3, 0.34)
        if a == 5:
            meshes.box(masonry, frame, span / 2, base - 0.53, 2.68, span - 0.30, 1.06, 4.42)
            for x in (4.27, 13.77, 28.1, 39.46):
                patio_rail(meshes, frame, x, min(x + 7.2, span - 0.22), 4.81, base, steel)


def ralph_mcgill_bridge(meshes, section, concrete_texture):
    concrete = material("Ralph McGill cast concrete", "B8B7AD", 0.90, emission=0.08)
    deck = material("Trail_Ralph_McGill_Deck", "D2CCC0", 0.91, emission=0.13)
    steel = material("Ralph McGill dark galvanized steel", "575E5B", 0.71, 0.25, emission=0.075)
    wire = material("Ralph McGill welded wire", "737973", 0.78, 0.23, emission=0.09)
    girder_red = material("Ralph McGill oxide red girders", "854542", 0.83, 0.29, emission=0.054)
    for mat in (concrete, deck):
        albedo_map(mat, concrete_texture)
        normal_map(mat, ROOT / "assets/ground/concrete/normal.jpg", 0.38)
    for i, slab in enumerate(section["spanSlabs"]):
        tint_surface(meshes, deck, slab, grain=0.74, variation=0.12,
                     pour=0.041 * (0.5 + 0.5 * math.sin(i * 1.84)))

    up = Vector((0, 1, 0))
    post_base, lower, top = up * 0.11, up * 0.24, up * 1.21
    for rail in section["rails"]:
        for i, point in enumerate(rail):
            p = Vector(point)
            meshes.bar(steel, p + post_base, p + top, 0.059)
            meshes.bar(steel, p + up * 0.071, p + up * 0.107, 0.153)
            if i == 0:
                continue
            a = Vector(rail[i - 1])
            meshes.bar(concrete, a - up * 0.018, p - up * 0.018, 0.22, 0.186)
            meshes.bar(steel, a + top, p + top, 0.054, 0.069)
            meshes.bar(steel, a + lower, p + lower, 0.03)
            columns = max(2, round((p - a).length / 0.123))
            for j in range(1, columns):
                t = a.lerp(p, j / columns)
                meshes.bar(wire, t + lower, t + top, 0.009)
            for row in range(1, 9):
                h = lower.lerp(top, row / 9)
                meshes.bar(wire, a + h, p + h, 0.009)
            meshes.bar(concrete, a - up * 0.28, p - up * 0.28, 0.35, 0.23)

    first, last = section["bridgeEnds"]
    frame, length = wall_frame(first["point"], last["point"])
    half = section["width"] / 2
    for d in (-half + 0.28, 0, half - 0.28):
        for offset, height, width in ((0.56, 0.89, 0.1), (0.14, 0.116, 0.32), (1.03, 0.116, 0.33)):
            meshes.bar(girder_red, frame(0.03, first["girder"] - offset, d),
                       frame(length - 0.03, last["girder"] - offset, d), height, width)
    for x in (0.17, length - 0.17):
        end = first if x < length / 2 else last
        high = end["deck"] - 0.11
        low = min(end["ground"], high) - 2.8
        meshes.box(concrete, frame, x, (high + low) / 2, 0, 0.69, high - low, section["width"] + 0.79)
        for side in (-1, 1):
            d = side * (half + 0.18)
            back = -3.02 if x < length / 2 else length + 3.02
            meshes.bar(concrete, frame(x, high - 0.32, d),
                       frame(back, high - 0.49, side * (half + 0.81)), 0.73, 0.21)

    ralph_mcgill_railroad_span(meshes, frame, length, section, concrete)


def ralph_mcgill_railroad_span(meshes, frame, span, section, concrete):
    wood = [material(f"Railroad bridge timber {i + 1}", color, 0.94, emission=0.085)
            for i, color in enumerate(("837463", "92816C", "716557", "A7957C", "796F60"))]
    iron = material("Railroad bridge rail steel", "756052", 0.83, 0.21, emission=0.065)
    caps = material("Railroad bridge rail heads", "8D7C68", 0.76, 0.29, emission=0.072)
    girder = material("Railroad bridge ochre side plates", "AF8750", 0.86, 0.19, emission=0.064)
    gate = material("Railroad bridge wire gate", "7A7D74", 0.80, 0.20, emission=0.085)
    rng = Random(424)
    center = section["historicOffset"]
    width = section["historicWidth"]
    first, last = section["bridgeEnds"]
    first_y = first["deck"] - 0.25
    last_y = last["deck"] - 0.25

    def height(s):
        return first_y + (last_y - first_y) * (s / span)

    for x, ground in zip((0.09, span - 0.09), section["historicGround"]):
        top = height(x) - 0.99
        bottom = min(ground, top) - 0.56
        meshes.box(concrete, frame, x, (top + bottom) / 2, center, 0.61, top - bottom, width + 0.23)
        meshes.box(concrete, frame, x, top + 0.07, center, 0.73, 0.19, width + 0.35)
    for i in range(round(span / 0.225)):
        x = (i + 0.5) * 0.225
        meshes.box(rng.choice(wood), frame, x, height(x) - 0.067, center, 0.219, 0.134,
                   width + rng.uniform(-0.035, 0.064))
    for offset in (-0.716, 0.716):
        d = center + offset
        meshes.bar(iron, frame(0, first_y + 0.083, d), frame(span, last_y + 0.083, d), 0.133, 0.048)
        meshes.bar(caps, frame(0, first_y + 0.150, d), frame(span, last_y + 0.150, d), 0.036, 0.071)
        meshes.bar(iron, frame(0, first_y + 0.022, d), frame(span, last_y + 0.022, d), 0.036, 0.103)
    for d in (center - width / 2 + 0.065, center + width / 2 - 0.065):
        meshes.bar(girder, frame(0, first_y - 0.62, d), frame(span, last_y - 0.62, d), 0.97, 0.24)
        meshes.bar(wood[0], frame(0, first_y + 1.02, d), frame(span, last_y + 1.02, d), 0.11, 0.105)
        meshes.bar(wood[2], frame(0, first_y + 0.24, d), frame(span, last_y + 0.24, d), 0.073, 0.083)
        for i in range(round(span / 0.17)):
            x = (i + 0.4) * 0.17
            y = height(x)
            meshes.bar(rng.choice(wood), frame(x, y + 0.084, d), frame(x, y + 1.02, d),
                       0.082 if i % 10 == 0 else 0.049)
    for x in (0.18, span - 0.18):
        y = height(x)
        for h in (0.11, 1.08):
            meshes.bar(gate, frame(x, y + h, center - width / 2), frame(x, y + h, center + width / 2), 0.053)
        for i in range(31):
            d = center - width / 2 + width * i / 30
            meshes.bar(gate, frame(x, y + 0.10, d), frame(x, y + 1.08, d), 0.012)
        for h in (0.29, 0.48, 0.67, 0.86):
            meshes.bar(gate, frame(x, y + h, center - width / 2), frame(x, y + h, center + width / 2), 0.011)


def ralph_mcgill_frontages(meshes, section, concrete_texture):
    brick = material("Ralph McGill buff brick", "AE956F", 0.90, emission=0.11)
    stone = material("Ralph McGill limestone accents", "C4B9A3", 0.90, emission=0.10)
    metal = material("Ralph McGill black window frames", "4B504A", 0.83, 0.15, emission=0.07)
    glass = [material(f"Ralph McGill side window glass {i + 1}", c, 0.40, 0.12, emission=0.17)
             for i, c in enumerate(("758987", "818A7F", "63716E"))]
    brick_path = ROOT / "assets/landmarks/textures/brick"
    albedo_map(brick, tinted_scan(brick_path / "color.jpg", brick.name, "AF9671", 0.53))
    normal_map(brick, brick_path / "normal.jpg", 0.37)
    albedo_map(stone, concrete_texture)

    # The factory stair tower anchors the corner above the bridge approach.
    factory = section["factory"]
    ring = factory["ring"]
    frame, span = wall_frame(ring[6], ring[0])
    floor, cap = factory["base"] - 0.71, factory["top"] + 0.69
    center, width = span - 2.57, 5.08
    meshes.box(brick, frame, center, (floor + cap) / 2, 0.88, width, cap - floor, 1.14)
    meshes.box(stone, frame, center, cap - 0.09, 0.90, width + 0.25, 0.21, 1.32)
    for x in (center - 1.36, center, center + 1.36):
        meshes.box(stone, frame, x, floor + 4.08, 1.49, 1.19, 7.42, 0.27)
        factory_window(meshes, frame, x, floor + 4.09, 0.64, 6.77, 1.69, metal, glass, 2, 7)

    nugrape = section["nugrape"]
    ring = nugrape["ring"]
    for a, b in ((7, 0), (6, 7)):
        frame, span = wall_frame(ring[a], ring[b])
        base, top = nugrape["base"], nugrape["top"]
        meshes.box(brick, frame, span / 2, (nugrape["foot"] + top) / 2, 0.44, span + 0.02, top - nugrape["foot"], 0.61)
        meshes.box(stone, frame, span / 2, top - 0.19, 0.54, span + 0.15, 0.15, 0.82)
        count = max(1, round(span / 3.65))
        bay = span / count
        for i in range(count):
            x = (i + 0.5) * bay
            for y in (base + 1.38, base + 3.98, base + 6.58):
                factory_window(meshes, frame, x, y, bay * 0.67, 1.77, 0.86, metal, glass, 3, 3)
                meshes.box(stone, frame, x, y - 0.95, 0.90, bay * 0.67 + 0.17, 0.09, 0.27)


def clear_objects():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def bake_ponce(data):
    clear_objects()
    brick = brick_material()
    stone = material("Weathered limestone", "A7A098", 0.87)
    shadow = material("Recess shadow", "45494B", 0.95)
    sash = material("Steel factory sash", "404446", 0.55, 0.12)
    glass = [material(f"Factory glass {i + 1}", c, 0.24 + i * 0.09, 0.16)
             for i, c in enumerate(("93A6AE", "748C9E", "AEBAC0", "869499"))]
    concrete_texture = tinted_scan(ROOT / "assets/ground/concrete/color.jpg", "Light gray site concrete", "C6C1B4", 0.43)
    concrete = material("Shed cast concrete", "C6C1B4", 0.88)
    albedo_map(concrete, concrete_texture)
    mats = {
        "concrete": concrete,
        "steel": material("Trestle dark steel", "3A3835", 0.55, 0.23),
        "rail": material("Galvanized rail", "858787", 0.52, 0.25),
        "orange": material("Shed orange truss", "CF823F", 0.59, 0.08, emission=0.17),
        "roof": material("Shed charcoal decking", "34373C", 0.61, 0.17),
        "red": material("Shed red sign letters", "BE4232", 0.64, 0.08, emission=0.17),
        "amber": material("Pendant lenses", "E6C9AA", 0.52, emission=0.6),
    }
    timber = [material(f"Weathered wood {i + 1}", color, 0.87) for i, color in enumerate(("A39988", "8F8272", "786959"))]
    meshes = Meshes()
    ring = MARKET["outer"]
    facade(meshes, ring[0], ring[-1], 8.3, brick, stone, shadow, sash, glass)
    facade(meshes, ring[1], ring[0], 8.3, brick, stone, shadow, sash, glass)
    facade(meshes, ring[2], ring[1], 8.3, brick, stone, shadow, sash, glass)
    facade(meshes, ring[3], ring[2], 8.3, brick, stone, shadow, sash, glass)
    shed(meshes, mats, timber)
    paved_trail(meshes, data)
    landscape_foliage(meshes, data)
    ponce_frontage(meshes, data["ponce"], concrete_texture)
    ford_frontage(meshes, data["ford"])
    signal_house(meshes, data["signal"], concrete_texture)
    north_avenue_railings(meshes, data["signal"], concrete_texture)
    landing_hardscape(meshes, data["south"], concrete_texture)
    excelsior_mill(meshes, data["south"]["mill"])
    frontage_755_north(meshes, data["south"]["north"], concrete_texture)
    north_line_frontage(meshes, data["south"]["northLine"], concrete_texture)
    north_line_landscape(meshes, data["court"], concrete_texture)
    export_glb(meshes, OUTPUT)


def bake_angier(data):
    clear_objects()
    meshes = Meshes()
    concrete = tinted_scan(ROOT / "assets/ground/concrete/color.jpg", "Angier facade concrete", "C6C1B4", 0.43)
    angier_meadow(meshes, data["angier"])
    angier_lights(meshes, data["angier"]["lamps"])
    frontage_755_north(meshes, data["south"]["north"], concrete,
                       faces=((3, 4), (4, 5), (5, 6), (6, 7), (7, 8)))
    north_line_frontage(meshes, data["south"]["northLine"], concrete,
                        faces=((10, 11), (9, 10), (8, 9), (7, 8), (6, 7), (5, 6), (4, 5), (3, 4)))
    export_glb(meshes, ANGIER_OUTPUT)


def bake_junction(data):
    clear_objects()
    meshes = Meshes()
    concrete = tinted_scan(ROOT / "assets/ground/concrete/color.jpg", "Junction concrete", "C5C4BA", 0.52)
    section = data["junction"]
    angier_meadow(meshes, section)
    angier_lights(meshes, section["lamps"])
    park_gateway(meshes, section, concrete)
    junction_frontages(meshes, section["office"], section["commonGround"], concrete)
    export_glb(meshes, JUNCTION_OUTPUT)


def bake_common_ground(data):
    clear_objects()
    meshes = Meshes()
    concrete = tinted_scan(ROOT / "assets/ground/concrete/color.jpg", "Common Ground concrete", "C9C2B1", 0.54)
    section = data["commonGround"]
    angier_meadow(meshes, section)
    angier_lights(meshes, section["lamps"])
    common_ground_frontages(meshes, section, concrete)
    export_glb(meshes, COMMON_GROUND_OUTPUT)


def bake_telephone_factory(data):
    clear_objects()
    meshes = Meshes()
    concrete = tinted_scan(ROOT / "assets/ground/concrete/color.jpg", "Factory and south warehouse concrete", "C2BDAE", 0.51)
    section = data["telephoneFactory"]
    angier_meadow(meshes, section)
    angier_lights(meshes, section["lamps"])
    south_common_ground(meshes, section["warehouse"], concrete)
    telephone_factory_frontage(meshes, section["factory"], concrete)
    export_glb(meshes, TELEPHONE_FACTORY_OUTPUT)


def bake_ralph_mcgill(data):
    clear_objects()
    meshes = Meshes()
    concrete = tinted_scan(ROOT / "assets/ground/concrete/color.jpg", "Ralph McGill concrete", "CAC6B8", 0.49)
    section = data["ralphMcGill"]
    angier_meadow(meshes, section)
    angier_lights(meshes, section["lamps"])
    ralph_mcgill_frontages(meshes, section, concrete)
    ralph_mcgill_bridge(meshes, section, concrete)
    export_glb(meshes, RALPH_MCGILL_OUTPUT)


def export_glb(meshes, path):
    meshes.finish()
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True,
                             export_vertex_color="ACTIVE",
                             export_image_format="JPEG", export_jpeg_quality=88,
                             export_draco_mesh_compression_enable=True,
                             export_draco_mesh_compression_level=6, export_draco_position_quantization=20,
                             export_draco_normal_quantization=10, export_draco_texcoord_quantization=16)
    print(f"Wrote {path.name} ({path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    data = json.loads(check_output(["node", "scripts/ponce-trial-geometry.mjs"], cwd=ROOT))
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if args == ["angier"]:
        bake_angier(data)
    elif args == ["junction"]:
        bake_junction(data)
    elif args == ["common-ground"]:
        bake_common_ground(data)
    elif args == ["telephone-factory"]:
        bake_telephone_factory(data)
    elif args == ["ralph-mcgill"]:
        bake_ralph_mcgill(data)
    elif not args:
        bake_ponce(data)
        bake_angier(data)
        bake_junction(data)
        bake_common_ground(data)
        bake_telephone_factory(data)
        bake_ralph_mcgill(data)
    else:
        raise ValueError(f"Unknown Ponce trial section: {args}")
